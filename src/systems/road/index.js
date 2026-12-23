import * as THREE from 'three';
import { clamp } from '../../core/rng.js';
import { makeTextures } from './textures.js';
import { createZones } from './zones.js';
import { makeRoadMaterial } from './roadMaterial.js';
import { makeStructMaterial } from './structMaterial.js';
import { createBuilder } from './geo.js';
import { buildRoad, buildPebbles } from './roadMesh.js';
import { buildBarriers } from './barriers.js';
import { buildRamps } from './ramps.js';
import { buildBridge, buildGallery, buildFinish } from './structures.js';
import { buildFurniture, buildPaint } from './furniture.js';
import { makeAtlas, createSigns } from './atlas.js';

export async function create(ctx) {
  const { track, scene } = ctx, pause = () => new Promise(r => setTimeout(r)); const tm = {}; let t0 = performance.now(); const lap = n => { const t = performance.now(); tm[n] = Math.round(t - t0); t0 = t; };
  const tex = await makeTextures(ctx); lap('textures'); await pause();
  const Z = createZones(track), B = createBuilder(ctx), colliders = [];
  { const s = (Z.gal.s0 + Z.gal.s1) / 2; let side = ctx.terrain?.gallerySide; if (!side) { let a = 0; for (const o of [10, 16, 24]) { const p = B.P(s, o), q = B.P(s, -o); a += B.ground(p.x, p.z, 0) - B.ground(q.x, q.z, 0); } side = a < 0 ? -1 : 1; } Z.galSide = side; }
  const atlas = makeAtlas(ctx, Z), c = atlas.cells.chevR; atlas.cells.chevL = [c[0] + c[2], c[1], -c[2], c[3], c[4]]; const D = createSigns(atlas, ctx.uniforms); D.cells = atlas.cells; lap('atlas'); await pause();
  const roadMat = makeRoadMaterial(tex, ctx), structMat = makeStructMaterial(tex), paintMat = makeRoadMaterial(tex, ctx, { decal: atlas.mask });
  const group = new THREE.Group(); group.name = 'road'; scene.add(group); group.add(buildRoad(ctx, B, Z, roadMat)); lap('mesh'); await pause();
  await buildBarriers(ctx, B, Z, pause); lap('barriers'); await pause();
  buildRamps(ctx, B, D); buildBridge(ctx, B, Z); lap('ramps+bridge'); await pause();
  buildGallery(ctx, B, Z, D, colliders); buildFinish(ctx, B, D, colliders); lap('gallery+finish'); await pause();
  buildFurniture(ctx, B, Z, D, colliders); lap('furniture'); await pause();
  let tris = 0; for (const [i, g] of B.chunks) { if (!g.n) continue; const m = new THREE.Mesh(g.build(), structMat); m.name = 'road-struct' + i; m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(m); tris += g.ni / 3; } B.chunks.clear();
  group.add(D.build(), buildPaint(ctx, B, Z, atlas, paintMat)); lap('build');
  const pebbles = buildPebbles(ctx, B, Z, tex, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .92 })); group.add(pebbles.group);

  // --- gameplay / audio queries: same noise field and thresholds as the shader
  const nd = tex.noise.image.data, smp = (u, v, ch) => { u = (u - Math.floor(u)) * 256 - .5; v = (v - Math.floor(v)) * 256 - .5; const x = Math.floor(u), y = Math.floor(v), a = u - x, b = v - y, q = (i, j) => nd[(((y + j) & 255) * 256 + ((x + i) & 255)) * 4 + ch]; return ((q(0, 0) * (1 - a) + q(1, 0) * a) * (1 - b) + (q(0, 1) * (1 - a) + q(1, 1) * a) * b) / 255; };
  const st = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, zebras = [6640, 6850, 7075, 7245], out = { type: 'asphalt', wet: 0 };
  /** reuses one result object: read it immediately */
  function surfaceAt(s, d) { const i = clamp(s | 0, 0, Z.N - 1), h = track.halfWidth(s), ad = Math.abs(d); out.type = 'asphalt'; const wz = Z.wet[i], sL = s % 192; out.wet = wz > .01 ? st(1.02 - wz, 1.18 - wz, smp(d / 21 + sL / 96, sL / 48, 0) * .62 + smp(d / 9.6 + .2, sL / 24 + .2, 1) * .38) : 0;
    if (ad > h) out.type = Z.vill[i] && ad < h + track.SHOULDER ? 'cobble' : 'gravel';
    else { for (const r of track.ramps) if (s >= r.s && s <= r.s + r.length && Math.abs(d - r.d) <= r.width / 2) { out.type = r.style === 'wood' ? 'wood' : 'steel'; out.wet = 0; return out; }
      if (ad < .075 && (Z.pass[i] > .75 || s % 12 > 3 && s % 12 < 9) || Math.abs(ad - (h - .26)) < .085 || Math.abs(s - track.finishS) < 1.4) out.type = 'paint'; else for (const z of zebras) if (s > z && s < z + 4 && (((d + h) / (2 * h) * 7) % 1 + 1) % 1 > .25 && (((d + h) / (2 * h) * 7) % 1) < .77) out.type = 'paint'; }
    return out; }
  const obstacles = []; const api = { surfaceAt, zones: Z, obstacles, colliders, gallerySide: Z.galSide, addObstacleInfo(o) { obstacles.push(o); }, textures: tex, materials: { road: roadMat, struct: structMat }, stats: { tris, tm } };
  ctx.road = api;
  return { ...api, group, update() { pebbles.update(ctx.Q.has('roadview') ? +ctx.Q.get('roadview').split(',')[0] : ctx.player.s); } };
}
