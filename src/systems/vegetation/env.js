// World queries for placement: terrain height/biome (defensive), exact road-edge distance, exclusions.
import * as THREE from 'three';
import { clamp, fbm2, smoothstep } from '../../core/rng.js';

export const yieldTask = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });

export function createEnv(ctx) {
  const { track } = ctx, S = track.samples, T = ctx.terrain, TR = 96; // TR: radius in which the road raster is valid
  const C = 4, b = track.bounds, gx0 = b.minX - TR - 8, gz0 = b.minZ - TR - 8;
  const W = Math.ceil((b.maxX - b.minX + 2 * TR + 16) / C), H = Math.ceil((b.maxZ - b.minZ + 2 * TR + 16) / C);
  const rd = new Float32Array(W * H).fill(1e6), rj = new Int16Array(W * H).fill(-1), RC = Math.ceil(TR / C);
  for (let j = 0; j < S.n; j += 3) { const px = (S.px[j] - gx0) / C - .5, pz = (S.pz[j] - gz0) / C - .5, cx = Math.round(px), cz = Math.round(pz);
    for (let a = -RC; a <= RC; a++) { const zz = cz + a; if (zz < 0 || zz >= H) continue; const dz = zz - pz, dz2 = dz * dz; let o = zz * W + cx - RC;
      for (let k = -RC; k <= RC; k++, o++) { const dx = cx + k - px, D = dx * dx + dz2; if (D < rd[o]) { rd[o] = D; rj[o] = j; } } } }
  for (let i = 0; i < rd.length; i++) rd[i] = Math.sqrt(rd[i]) * C;
  const road = { s: 0, d: 0, e: 1e6, y: 0 }; // e = distance outside the asphalt edge, d signed lateral
  /** nearest road info into shared `road` object */
  function roadAt(x, z) { const i = (x - gx0) / C | 0, k = (z - gz0) / C | 0;
    if (x < gx0 || z < gz0 || i >= W || k >= H || rj[k * W + i] < 0) { road.e = road.d = 1e6; road.s = -1; road.y = 0; return road; }
    const j0 = rj[k * W + i]; let bj = j0, bD = Infinity;
    for (let j = Math.max(0, j0 - 6), e = Math.min(S.n - 1, j0 + 6); j <= e; j++) { const dx = S.px[j] - x, dz = S.pz[j] - z, D = dx * dx + dz * dz; if (D < bD) { bD = D; bj = j; } }
    const h = S.heading[bj], c = Math.cos(h), s = Math.sin(h), dx = x - S.px[bj], dz = z - S.pz[bj], lat = dx * c + dz * s, along = dx * s - dz * c;
    const end = (bj === 0 && along < 0) || (bj === S.n - 1 && along > 0), D = end ? Math.sqrt(bD) : Math.abs(lat);
    road.s = clamp(bj + along, 0, track.length); road.d = Math.sign(lat || 1) * D; road.y = S.py[bj] + along * S.grade[bj]; road.e = D - track.halfWidth(bj); return road; }
  /** coarse unsigned distance to road centreline (4 m raster) */
  const roadDist = (x, z) => { const i = (x - gx0) / C | 0, k = (z - gz0) / C | 0; return x < gx0 || z < gz0 || i >= W || k >= H ? 1e6 : rd[k * W + i]; };

  const fallbackH = (x, z) => { const r = roadAt(x, z); const n = fbm2(x * .006, z * .006, 4) * 26; if (r.s < 0) return 560 + n * 4; const k = smoothstep(1, 60, r.e); return r.y - .05 + n * k * .8 + k * r.e * .1; };
  const heightAt = T?.heightAt ? (x, z) => T.heightAt(x, z) : fallbackH;
  const _b = { grass: 1, rock: 0, snow: 0, forest: 0, scree: 0 };
  const biomeAt = T?.biomeAt ? (x, z) => T.biomeAt(x, z) ?? _b : (x, z) => { const r = roadAt(x, z), f = r.s > 3286 && r.s < 5274 ? 1 : smoothstep(-.05, .3, fbm2(x * .004 + 9, z * .004, 3)); _b.forest = f; _b.grass = 1; return _b; };
  const waterY = T?.waterY ?? -1e9;
  const isWater = T?.isWater ? (x, z) => T.isWater(x, z) : () => false;
  const nv = new THREE.Vector3();
  const normalAt = T?.normalAt ? (x, z, o = nv) => T.normalAt(x, z, o) ?? o : (x, z, o = nv) => o.set(heightAt(x - .5, z) - heightAt(x + .5, z), 1, heightAt(x, z - .5) - heightAt(x, z + .5)).normalize();
  const slopeAt = (x, z) => { const n = normalAt(x, z, nv); return Math.sqrt(Math.max(0, 1 - n.y * n.y)) / Math.max(n.y, .05); }; // tan
  // exclusions hashed on a 32 m grid; new ones may be appended later by props
  const ex = new Map(); let exN = 0; const EC = 32;
  function syncExclusions() { const E = ctx.exclusions; if (E.length === exN) return false; for (; exN < E.length; exN++) { const q = E[exN], r = q.r ?? 3; for (let a = Math.floor((q.x - r - 2) / EC); a <= Math.floor((q.x + r + 2) / EC); a++) for (let c = Math.floor((q.z - r - 2) / EC); c <= Math.floor((q.z + r + 2) / EC); c++) { const k = a * 65537 + c; (ex.get(k) ?? ex.set(k, []).get(k)).push(q); } } return true; }
  syncExclusions();
  /** >0 = metres outside the closest exclusion (capped 2), <=0 inside */
  function exclusion(x, z) { const l = ex.get(Math.floor(x / EC) * 65537 + Math.floor(z / EC)); if (!l) return 2; let m = 2; for (let i = 0; i < l.length; i++) { const q = l[i], dx = q.x - x, dz = q.z - z, r = (q.r ?? 3) + 2, D = dx * dx + dz * dz; if (D < r * r) m = Math.min(m, Math.sqrt(D) - r + 2); } return m; }
  const bd = T?.bounds, bounds = bd ? { x0: bd.minX, z0: bd.minZ, x1: bd.minX + bd.sizeX, z1: bd.minZ + bd.sizeZ } : { x0: b.minX - 500, z0: b.minZ - 500, x1: b.maxX + 500, z1: b.maxZ + 500 };
  const inSection = (s, m = 0) => { for (const q of track.sections) if (s > q.s0 - m && s < q.s1 + m) return q.type; return null; };
  /** width of paved sidewalk beyond the normal shoulder (village street); the verge starts outside it */
  const vill = track.sections.find(q => q.type === 'village'), pavement = s => vill && s > vill.s0 - 8 && s < vill.s1 + 8 ? 2.95 * smoothstep(vill.s0 - 8, vill.s0 - 2, s) * smoothstep(vill.s1 + 8, vill.s1 + 2, s) : 0;
  return { pavement, roadAt, roadDist, heightAt, biomeAt, waterY, isWater, normalAt, slopeAt, exclusion, syncExclusions, bounds, inSection, fake: !T?.heightAt };
}
