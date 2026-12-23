import * as THREE from 'three';
import { rng, noise2, clamp } from '../../core/rng.js';
/* Swept road ribbon, 1 m stations; |d| <= half + shoulder is exactly the physics plane, beyond it a ragged skirt dives under the terrain. */
export function buildRoad(ctx, B, Z, mat) {
  const { track } = ctx, CH = B.CH, half = track.halfWidth, group = new THREE.Group(), LEN = Math.floor(track.length), p = new THREE.Vector3(); group.name = 'road-surface';
  const M = 15; // columns
  for (let c = 0; c * CH < LEN; c++) { const s0 = c * CH, s1 = Math.min(LEN, s0 + CH), n = s1 - s0 + 1, P = new Float32Array(n * M * 3), NR = new Int8Array(n * M * 4), R = new Float32Array(n * M * 4), Zo = new Uint8Array(n * M * 4), Z2 = new Uint8Array(n * M * 4), T = new Int8Array(n * M * 4), I = new Uint16Array((n - 1) * (M - 1) * 6); let k = 0;
    for (let j = 0; j < n; j++) { const s = s0 + j, f = B.fr(s), h = half(s), e = h + .92, br = Z.bri && s > Z.bri.s0 - 7 && s < Z.bri.s1 + 7, ga = Z.cover[Math.min(s, Z.N - 1)] > 0;
      for (let i = 0; i < M; i++) { const sd = i < 7 ? -1 : 1, a = i < 7 ? 6 - i : i - 8; const wob = noise2(s * .31, sd * 7 + 2) * .16 + noise2(s * .09, sd * 5) * .16; let d, y = 0;
        if (i === 7) d = 0; else if (a === 0) d = sd * h * .5; else if (a === 1) d = sd * (h - .3); else if (a === 2) d = sd * (h + .06); else if (a === 3) d = sd * e; else if (a === 4) { d = sd * (e + (br || ga ? .1 : .32 + wob)); y = br || ga ? 0 : -.055; } else if (a === 5) { d = sd * (e + (br || ga ? .2 : .85 + wob * 1.4)); y = br || ga ? 0 : -.30; } else { d = sd * (e + (br || ga ? .3 : 1.7)); y = br || ga ? -.05 : -1.5; }
        const q = j * M + i; B.P(s, d, y, p); P[q * 3] = p.x; P[q * 3 + 1] = p.y; P[q * 3 + 2] = p.z; const tl = y < -.2 ? .5 : y < 0 ? .22 : 0; const nx = f.U.x + f.R.x * sd * tl, ny = f.U.y + f.R.y * sd * tl, nz = f.U.z + f.R.z * sd * tl, l = 127 / Math.hypot(nx, ny, nz); NR[q * 4] = nx * l; NR[q * 4 + 1] = ny * l; NR[q * 4 + 2] = nz * l;
        R[q * 4] = j; R[q * 4 + 1] = d; R[q * 4 + 2] = h; R[q * 4 + 3] = s0; zone(Z, s, d, Zo, Z2, q * 4, ctx); T[q * 4] = f.T.x * 127; T[q * 4 + 1] = f.T.y * 127; T[q * 4 + 2] = f.T.z * 127; }
      if (j) for (let i = 0; i < M - 1; i++) { const a = (j - 1) * M + i; I[k++] = a; I[k++] = a + 1; I[k++] = a + M + 1; I[k++] = a; I[k++] = a + M + 1; I[k++] = a + M; } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(NR, 4, true)); g.setAttribute('aRoad', new THREE.BufferAttribute(R, 4)); g.setAttribute('aZone', new THREE.BufferAttribute(Zo, 4, true)); g.setAttribute('aZone2', new THREE.BufferAttribute(Z2, 4, true)); g.setAttribute('aT', new THREE.BufferAttribute(T, 4, true)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = false; m.name = 'road' + c; m.matrixAutoUpdate = false; group.add(m); }
  return group;
}
export function zone(Z, s, d, A, A2, o) { const i = clamp(s | 0, 0, Z.N - 1); A[o] = Z.pass[i] * 255; A[o + 1] = Z.wet[i] * 255; A[o + 2] = Z.skid[i] * 255; A[o + 3] = Z.vill[i] * 255; A2[o] = Z.age[i] * 255;
  const side = Z.galSide ?? 1, cv = Z.cover[i]; A2[o + 1] = cv * clamp(.30 + .04 * d * side, .14, .5) * 255; A2[o + 2] = 0; A2[o + 3] = 0; }

/* Loose stones on the verge: real geometry, only the chunks near the camera are drawn. */
export function buildPebbles(ctx, B, Z, tex, mat) {
  const r = rng(4242), CH = 48, geo = pebbleGeo(), list = [], N = ctx.quality.name === 'low' ? 420 : 1500, m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), p = new THREE.Vector3(), col = new THREE.Color(), group = new THREE.Group(); group.name = 'road-pebbles';
  const LEN = B.track.length;
  // a handful of shared variants re-used along the road would tile; instead chunks are filled lazily when first approached
  const fill = c => { const s0 = c * CH, im = new THREE.InstancedMesh(geo, mat, N); let n = 0; const rr = rng(4242 + c * 97); for (let i = 0; i < N; i++) { const s = s0 + rr() * CH; if (s > LEN) continue; const zi = Math.min(Z.N - 1, s | 0); if (Z.vill[zi] || Z.cover[zi] > .5 && rr() < .8) continue; const cl = noise2(s * .8, 5) * .5 + .5; if (rr() > .35 + cl) continue; const sd = rr() < .5 ? -1 : 1, h = B.half(s), t = rr(); let d = h - .10 + 1.05 * Math.pow(t, .8) * (rr() < .06 ? -.8 : 1); if (d < h - .8) d = h - .3; const big = rr() < .05; const sz = (big ? .022 + rr() * .03 : .006 + rr() * rr() * .016); B.P(s, sd * d, sz * .28, p); e.set(rr() * 6.3, rr() * 6.3, rr() * 6.3); q.setFromEuler(e); sc.set(sz * (.8 + rr() * .6), sz * (.55 + rr() * .4), sz * (.8 + rr() * .6)); m.compose(p, q, sc); im.setMatrixAt(n, m); const v = .16 + rr() * .34; col.setRGB(v * 1.03, v * .97, v * .88); im.setColorAt(n++, col); }
    im.count = n; im.castShadow = false; im.receiveShadow = true; im.computeBoundingSphere(); return im; };
  const act = new Map(); let lastC = -99; void r; void list; void tex;
  return { group, update(s) { const c = Math.floor(s / CH); const near = (s - c * CH) / CH > .5 ? 1 : -1; const key = c * 2 + (near > 0 ? 1 : 0); if (key === lastC) return; lastC = key; const want = near > 0 ? [c, c + 1] : [c, c - 1]; for (const [k, v] of act) if (Math.abs(k - c) > 2) { group.remove(v); v.dispose(); act.delete(k); } else v.visible = want.includes(k); for (const k of want) if (k >= 0 && k * CH < LEN && !act.has(k)) { const im = fill(k); act.set(k, im); group.add(im); break; } if (want.some(k => k >= 0 && k * CH < LEN && !act.has(k))) lastC = -99; } };
}
function pebbleGeo() { const g = new THREE.IcosahedronGeometry(1, 0), a = g.attributes.position, r = rng(5), seen = new Map(); for (let i = 0; i < a.count; i++) { const k = a.getX(i).toFixed(2) + a.getY(i).toFixed(2) + a.getZ(i).toFixed(2); if (!seen.has(k)) seen.set(k, .75 + r() * .45); const f = seen.get(k); a.setXYZ(i, a.getX(i) * f, a.getY(i) * f, a.getZ(i) * f); } g.computeVertexNormals(); g.deleteAttribute('uv'); return g; }
