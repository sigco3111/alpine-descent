// Scene-graph side of a vehicle: LOD meshes sharing geometry per type, one material set per vehicle.
import * as THREE from 'three';
import { bodyMaterial, glassMaterial, vehicleUniforms } from './materials.js';
import { createAtlas, blobTexture } from './atlas.js';
import { plateOffset } from './layout.js';
export const LOD_D = [26, 95];
const SHADOW_ONLY = 30; // layer no view camera enables; the shadow camera sees every layer
export function createFactory(ctx) {
  const types = {}, atlas = createAtlas(ctx.renderer), blobMat = new THREE.MeshBasicMaterial({ map: blobTexture(), color: 0x000000, transparent: true, opacity: .82, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 }), blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const geo = () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); return g; };
  const set = (g, d) => { g.setAttribute('position', new THREE.BufferAttribute(d.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(d.n, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(d.uv, 2)); g.setAttribute('aCol', new THREE.BufferAttribute(d.c, 4, true)); g.setAttribute('aSurf', new THREE.BufferAttribute(d.s, 4, true)); if (d.w) g.setAttribute('aWheel', new THREE.BufferAttribute(d.w, 4)); g.setIndex(new THREE.BufferAttribute(d.i, 1)); g.computeBoundingSphere(); g.computeBoundingBox(); };
  const type = t => types[t] ??= { body: [geo(), geo(), geo()], glass: geo(), wheels: [geo(), geo()], tr: { body: [geo(), geo(), geo()], wheels: [geo(), geo()] }, info: null };
  function fill(r) { const T = type(r.type), l = r.lod; T.info ??= r.info; set(T.body[l], r.geo.body); if (r.geo.glass) set(T.glass, r.geo.glass); if (r.geo.wheels) set(T.wheels[l], r.geo.wheels); if (r.trailer) { set(T.tr.body[l], r.trailer.body); if (r.trailer.wheels) set(T.tr.wheels[l], r.trailer.wheels); } }
  const list = Object.keys(SPECS).flatMap(t => [0, 1, 2].map(lod => ({ type: t, lod }))); list.sort((a, b) => b.lod - a.lod);
  const coarse = list.filter(j => j.lod).length; const done = new Promise(res => { let left = coarse, q = [...list]; const n = Math.min(4, Math.max(2, (navigator.hardwareConcurrency ?? 4) - 3)); const fin = r => { fill(r); if (r.lod === 0) type(r.type).fine = true; else if (--left === 0) res(); }; const local = async j => { const { build } = await import('./models.js'); fin(build(j.type, j.lod)); };
    for (let i = 0; i < n; i++) { let w, cur; const next = () => { cur = q.shift(); cur ? w.postMessage(cur) : w.terminate(); }; try { w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); w.onmessage = e => { fin(e.data); next(); }; w.onerror = e => { console.error('[traffic worker]', e.message, e.filename, e.lineno); const j = cur; w.terminate(); if (j) local(j).then(() => { while (q.length) { const k = q.shift(); local(k); } }); }; next(); } catch { while (q.length) local(q.shift()); } } });
  // up close the hero mesh is drawn once; the cascades get the 15x lighter LOD1 as a shadow-only stand-in
  const proxy = (body, wheels, l) => { for (let i = 0; i < 3; i++) { body[i].visible = i === l || l === 0 && i === 1; body[i].castShadow = i > 0; } wheels[0].visible = l === 0; wheels[0].castShadow = false; wheels[1].visible = l < 2; for (const m of [body[1], wheels[1]]) m.layers.set(l === 0 ? SHADOW_ONLY : 0); };
  function make(t) { const T = type(t), u = vehicleUniforms(), mb = bodyMaterial(atlas, u), mw = bodyMaterial(atlas, u, true), mg = glassMaterial(atlas, u), root = new THREE.Group(), node = new THREE.Group(); root.name = 'veh:' + t; root.add(node);
    const mk = (g, m, p, sh) => { const o = new THREE.Mesh(g, m); o.castShadow = sh; o.receiveShadow = true; o.matrixAutoUpdate = false; p.add(o); return o; }; const V = { type: t, T, u, root, node, body: T.body.map(g => mk(g, mb, node, true)), glass: mk(T.glass, mg, node, false), wheels: T.wheels.map(g => mk(g, mw, root, true)), blob: mk(blobGeo, blobMat, root, false), lod: -1 }; V.glass.renderOrder = 2; V.blob.receiveShadow = false; V.blob.renderOrder = 1;
    if (t === 'tractor') { const uT = { ...u, uWheel: { value: new THREE.Vector3() } }, tb = bodyMaterial(atlas, uT), tw = bodyMaterial(atlas, uT, true), g = new THREE.Group(); V.tr = { root: g, u: uT, body: T.tr.body.map(q => mk(q, tb, g, true)), wheels: T.tr.wheels.map(q => mk(q, tw, g, true)), blob: mk(blobGeo, blobMat, g, false) }; V.tr.blob.renderOrder = 1; g.visible = false; ctx.scene.add(g); V.tr.blob.matrix.compose(new THREE.Vector3(0, .025, -3.4), new THREE.Quaternion(), new THREE.Vector3(3.1, 1, 6.2)); }
    root.visible = false; ctx.scene.add(root);
    V.setup = () => { const h = T.info.half; V.blob.matrix.compose(new THREE.Vector3(0, .025, t === 'tractor' ? 2.4 : 0), new THREE.Quaternion(), t === 'tractor' ? new THREE.Vector3(2.7, 1, 4) : new THREE.Vector3(h[0] * 2 * 1.42, 1, h[2] * 2 * 1.14)); };
    V.paint = (rnd) => { const S = SPECS[t], p = S.paint[rnd() * S.paint.length | 0]; u.uPaint.value.set(p[0]); u.uPaint2.value.set(p[2] ?? S.second ?? 0xe8e2d2); u.uVeh.value.set(p[1], 1, S.dirt ?? .55, 0); u.uShirt.value.set([0x2f4a6b, 0x7a2222, 0xd8d4c8, 0x39503a, 0x1c1d22, 0xb7863a][rnd() * 6 | 0]); const o = plateOffset(rnd() * 8 | 0); u.uPlate.value.set(o[0], o[1], 0); };
    V.setLod = l => { if (l === 0 && !T.fine) l = 1; if (V.lod === l) return; V.lod = l; proxy(V.body, V.wheels, l); V.glass.visible = l === 0; V.blob.visible = l < 2; if (V.tr) { proxy(V.tr.body, V.tr.wheels, l); V.tr.blob.visible = l < 2; } }; V.setLod(1); return V; }
  return { make, done, types };
}
// paint: [hex, metallic, second?]; n = pool size; speed factor vs. limit; weights per lane
export const SPECS = {
  coupe: { n: 3, v: 1.22, on: 1, same: .5, dirt: .25, paint: [[0x8f0f12, .35], [0xb8bcc0, .8], [0x0f3a2a, .55], [0x14365e, .6], [0xd0980c, .1], [0x1b1c20, .6]] },
  hatch: { n: 4, v: 1.05, on: 1.5, same: .4, paint: [[0x2d5f93, .6], [0xa81a18, .15], [0xdcdcd8, 0], [0x5a6064, .7], [0x7fa3a8, .5], [0x23262b, .6]] },
  suv: { n: 4, v: 1.02, on: 1.3, same: .4, dirt: .8, paint: [[0x32443a, .55], [0xc9cbc9, .7], [0x1c2734, .6], [0x6e5a45, .6], [0xe2e1dc, 0], [0x3b3d40, .65]] },
  roadster: { n: 2, v: .92, on: .6, same: .5, dirt: .12, paint: [[0x7d0d10, 0], [0x12382c, 0], [0xd9d2bd, 0], [0x7fa9b8, 0]] },
  camper: { n: 2, v: .8, on: .7, same: 1, dirt: .3, paint: [[0xefe9d9, 0, 0x2f8f8c], [0xefe9d9, 0, 0xc4552a], [0xf0ead8, 0, 0x6d9a5f], [0xefe9d9, 0, 0x3b6fa3]] },
  van: { n: 2, v: .98, on: .9, same: .3, paint: [[0xe9e9e6, 0]] },
  bus: { n: 2, v: .84, on: .8, same: .55, dirt: .3, second: 0xb5170f, paint: [[0xf5b400, 0]] },
  truck: { n: 2, v: .78, on: .6, same: .6, dirt: .7, paint: [[0x1e5b3b, .1], [0x1d4a80, .2], [0xc8c9c6, .3], [0xa33216, .1]] },
  tractor: { n: 1, v: .5, on: 0, same: .6, dirt: .9, paint: [[0x2c6b2a, 0], [0xa52015, 0]] },
  moto: { n: 3, v: 1.2, on: .9, same: .7, dirt: .2, paint: [[0xb4b8bc, .7], [0x9a1512, .3], [0x1f3f6e, .5], [0x1b1c1f, .5]] },
};
