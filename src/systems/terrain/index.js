import * as THREE from 'three';
import { LEVELS, WATER_Y, lakeDist } from './layout.js';
import { generate } from './generate.js';
import { buildField, NT } from './field.js';
import { patchGeometry, buildBounds, createSelector } from './mesh.js';
import { createMaterial } from './material.js';
import { createWater } from './water.js';
import { bakeSurface } from './surface.js';

export async function create(ctx) {
  const { scene, camera, quality, renderer } = ctx, times = {}; let t0 = performance.now(); const mark = k => { const t = performance.now(); times[k] = t - t0 | 0; t0 = t; }, yieldFn = () => new Promise(r => setTimeout(r));
  const gen = await generate(ctx, mark), { H, dep } = gen;
  const F = await buildField(ctx, H, yieldFn); mark('field'); const { heightAt } = F;
  const tex = (a, w, h, fmt, type = THREE.FloatType, filt = THREE.NearestFilter) => { const t = new THREE.DataTexture(a, w, h, fmt, type); t.minFilter = t.magFilter = filt; t.generateMipmaps = false; t.needsUpdate = true; return t; };
  const hTex = H.map(a => tex(a, 2048, 2048, THREE.RedFormat, THREE.FloatType, THREE.LinearFilter)), atlTex = tex(F.atlas, F.W, F.AH, THREE.RGFormat, THREE.FloatType, THREE.LinearFilter), idxTex = tex(Float32Array.from(F.index, v => v + 1), NT, NT, THREE.RedFormat);
  const V3 = new THREE.Vector3();
  const normalAt = (x, z, out = new THREE.Vector3()) => { const e = .6; return out.set(heightAt(x - e, z) - heightAt(x + e, z), 2 * e, heightAt(x, z - e) - heightAt(x, z + e)).normalize(); };
  const surf = await bakeSurface(ctx, { hTex, dep, F, heightAt }); mark('surface');
  const slopeAt = (x, z) => { normalAt(x, z, V3); return Math.sqrt(Math.max(0, 1 - V3.y * V3.y)) / Math.max(V3.y, .02); };
  const isWater = (x, z) => heightAt(x, z) < WATER_Y - .02 && lakeDist(x, z) < 120;
  const terrain = ctx.terrain = { heightAt, normalAt, slopeAt, biomeAt: surf.biomeAt(slopeAt), heightTex: hTex[0], bounds: { minX: -4098, minZ: -4098, sizeX: 8192, sizeZ: 8192 }, waterY: WATER_Y, maxHeight: 3900, isWater, gallerySide: F.gallerySide, gorgePath: F.gorgePath, riverPath: F.riverPath };
  const shared = { tH0: { value: hTex[0] }, tH1: { value: hTex[1] }, tH2: { value: hTex[2] }, tAtl: { value: atlTex }, tIdx: { value: idxTex }, uCamT: { value: new THREE.Vector3() }, ...surf.uniforms };
  const { material, reflMaterial, reflCam } = await createMaterial(ctx, shared, F); mark('material');
  const MAX = 1600, geo = patchGeometry(MAX), mesh = new THREE.Mesh(geo, material); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = false; mesh.name = 'terrain'; mesh.matrixAutoUpdate = false; scene.add(mesh);
  const bounds = buildBounds(H), sel = createSelector(bounds, F.index, quality.name === 'low' ? 110 : quality.name === 'medium' ? 150 : 200, MAX);
  const water = createWater(ctx, { shared, F, heightAt, surf, terrain, bounds, mesh, reflMaterial, reflCam, isWater, index: F.index }); mark('water');
  let nodes = 0; console.info('[terrain]', JSON.stringify(times), 'resid', gen.r1 | 0, gen.r2 | 0, 'tiles', F.tiles.length);
  if (ctx.Q.has('tdebug')) (await import('./debug.js')).debug(ctx, terrain, H, surf);
  return { ...terrain, mesh, material, water, times,
    update(dt, t) { shared.uCamT.value.setFromMatrixPosition(camera.matrixWorld); nodes = sel.select(geo, camera); this.nodes = nodes; water.update(dt, t); },
    ready() { water.ready?.(); }, resize(w, h, d) { water.resize?.(w, h, d); } };
}
