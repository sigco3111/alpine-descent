// CPU heightfield: 4 m base grid + sparse 1 m tiles along the road, conformed to the road (cut, fill, ditch, gallery cliff, bridge gorge).
import { noise2, fbm2, ridged2, smoothstep as ss, clamp, lerp } from '../../core/rng.js';
import { LEVELS, GORGE, RIVER, WATER_Y, RAVINE, polyDist, at, densify, wander } from './layout.js';
export const TILE = 64, AP = 1, TS = TILE + 1 + AP * 2, NT = 128, RAD = 62, EXT = 4096; // tile texels: -AP .. TILE+AP
const G2 = wander(densify(GORGE, 8), 24, p => ss(230, 420, Math.abs(p[0] - 1560))), R2 = wander(densify(RIVER, 10), 55, p => ss(-960, -650, p[0]));
const ledge = (h, x, z) => { const t = h / 5.5 + noise2(x / 31, z / 31) * 1.3 + noise2(x / 8, z / 8) * .35, i = Math.floor(t), f = t - i; return h + (ss(.25, .75, f) - f) * 4.2; }; // stepped strata
export async function buildField(ctx, H, yieldFn) {
  const { track } = ctx, { px, py, pz, n, heading, bank, grade, curvature } = track.samples, base = H[0], N = 2048;
  const bridge = track.sections.find(s => s.type === 'bridge'), gal = track.sections.find(s => s.type === 'gallery'), gallerySide = 1;
  const hw = new Float32Array(n), tb = new Float32Array(n), rx = new Float32Array(n), rz = new Float32Array(n), brW = new Float32Array(n), gaW = new Float32Array(n), cut = [new Float32Array(n), new Float32Array(n)], fil = [new Float32Array(n), new Float32Array(n)];
  for (let j = 0; j < n; j++) { hw[j] = track.halfWidth(j); tb[j] = Math.tan(bank[j]) * Math.cos(Math.atan(grade[j])); rx[j] = Math.cos(heading[j]); rz[j] = Math.sin(heading[j]); brW[j] = 1 - ss(bridge.s0 + 5, bridge.s0 + 15, j) * (1 - ss(bridge.s1 - 15, bridge.s1 - 5, j)); gaW[j] = ss(gal.s0 - 26, gal.s0 + 6, j) * (1 - ss(gal.s1 - 6, gal.s1 + 30, j));
    for (const k of [0, 1]) { const q = noise2(j / 70 + k * 40, 3.3), vil = ss(6450, 6600, j) * (1 - ss(7300, 7450, j)), low = ss(5600, 6100, j); cut[k][j] = lerp(lerp(.75, 2.6, ss(-.25, .35, q)), .45, Math.max(vil, low * .8)); fil[k][j] = lerp(lerp(.5, .95, ss(-.3, .4, noise2(j / 85 + k * 40, 9.7))), .35, vil); } }
  // rivers: carve the 4 m grid
  const k2 = [0, 0], hAt0 = (x, z) => { const fx = clamp((x + EXT) / 4, 0, N - 1.001), fz = clamp((z + EXT) / 4, 0, N - 1.001), i = fx | 0, j = fz | 0, a = fx - i, b = fz - j, q = j * N + i; return (base[q] * (1 - a) + base[q + 1] * a) * (1 - b) + (base[q + N] * (1 - a) + base[q + N + 1] * a) * b; };
  // make stream beds monotone and below the ground
  for (const L of [G2, R2]) { let lo = 1e9; for (const p of L) { if (L === R2 || p[0] < 1250) p[2] = Math.min(p[2], hAt0(p[0], p[1]) - (L === R2 ? 1.6 : p[0] > 900 ? 14 : 2.5)); p[2] = Math.min(p[2], lo); p[2] = Math.max(p[2], WATER_Y - 2); lo = p[2]; } }
  function gorge(x, z, h) { if (x < -200 || x > 2800 || z < -1250 || z > 700) return h; polyDist(G2, x, z, k2); const d = k2[0]; if (d > 110) return h; const bed = at(G2, k2[1], 2), hwid = at(G2, k2[1], 3);
    const w = d + noise2(x / 23, z / 23) * Math.min(9, d * .4) + noise2(x / 7, z / 7) * Math.min(2.2, d * .15), t = w - 3.2 - hwid * .03; if (t <= 0) return Math.min(h, bed + d * .06); const dep = Math.max(h - bed, 0), u = clamp(t / (hwid * lerp(.55, 1, clamp(dep / 52, 0, 1))), 0, 1);
    let v = Math.pow(u, .62); const st = v * 6 + noise2(x / 40, z / 40); v = lerp(v, clamp(v + (ss(.2, .8, st - Math.floor(st)) - (st - Math.floor(st))) / 6, 0, 1), .8); return u >= 1 ? h : Math.min(h, bed + dep * lerp(v, 1, ss(.86, 1, u))); }
  function river(x, z, h) { if (x < -1000 || x > 520 || z < 150 || z > 3520) return h; polyDist(R2, x, z, k2); const w = at(R2, k2[1], 3), bed = at(R2, k2[1], 2), d = k2[0] + noise2(x / 17, z / 17) * 3; if (d > 70) return h; return Math.min(h, bed + Math.max(0, d - w * .5) * .12 + Math.max(0, d - w) * .22 + Math.max(0, d - 30) * .8); }
  for (let j = 700; j < 1920; j++) for (let i = 750; i < 1730; i++) { const x = i * 4 - EXT, z = j * 4 - EXT, q = j * N + i; let h = base[q]; if (x > 550 && x < 1720 && z > -250 && z < 850) { polyDist(RAVINE, x, z, k2); const w = at(RAVINE, k2[1], 3) * (1 + .3 * noise2(x / 90, z / 90)); h -= Math.min(at(RAVINE, k2[1], 2) * Math.exp(-((k2[0] / w) ** 2)), Math.max(0, h - 530) * .6); } h = gorge(x, z, h); base[q] = river(x, z, h); }
  // tiles
  const flag = new Uint8Array(NT * NT); const cr = [];
  for (let j = 0; j < n; j += 2) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const tx = Math.floor((px[j] + EXT) / TILE) + a, tz = Math.floor((pz[j] + EXT) / TILE) + b, x0 = tx * TILE - EXT, z0 = tz * TILE - EXT; const dx = Math.max(x0 - px[j], 0, px[j] - x0 - TILE), dz = Math.max(z0 - pz[j], 0, pz[j] - z0 - TILE); if (dx * dx + dz * dz < (RAD + 5) ** 2) flag[tz * NT + tx] = 1; }
  const tiles = []; const index = new Int16Array(NT * NT).fill(-1); for (let t = 0; t < NT * NT; t++) if (flag[t]) { index[t] = tiles.length; tiles.push(t); }
  const AW = Math.ceil(Math.sqrt(tiles.length)), W = AW * TS, AH = Math.ceil(tiles.length / AW) * TS, atlas = new Float32Array(W * AH * 2); // h, road edge distance (signed, >0 outside asphalt)
  // legs between hairpin apexes
  const cuts = [0]; for (let j = 1; j < n; j++) if (Math.abs(curvature[j]) > .03) { const a = j; while (Math.abs(curvature[j]) > .03) j++; cuts.push((a + j) >> 1); } cuts.push(n - 1);
  const ld = [0, 0, 0, 0], ls = [0, 0, 0, 0]; // per leg cached
  const src = new Float32Array(TS * TS); let last = performance.now();
  for (let t = 0; t < tiles.length; t++) { const tx = tiles[t] % NT, tz = (tiles[t] / NT) | 0, x0 = tx * TILE - EXT, z0 = tz * TILE - EXT, ox = (t % AW) * TS, oz = ((t / AW) | 0) * TS;
    const legs = []; for (let l = 0; l < cuts.length - 1; l++) { let a = -1, b = -1; for (let j = cuts[l]; j <= cuts[l + 1]; j += 3) { const dx = Math.max(x0 - px[j], 0, px[j] - x0 - TILE), dz = Math.max(z0 - pz[j], 0, pz[j] - z0 - TILE); if (dx * dx + dz * dz < 4900) { if (a < 0) a = j; b = j; } } if (a >= 0) legs.push([Math.max(a - 6, cuts[l]), Math.min(b + 6, cuts[l + 1]), 0]); }
    for (let r = 0; r < TS; r++) { const z = z0 + r - AP; for (const L of legs) { let bd = 1e9; for (let j = L[0]; j <= L[1]; j += 6) { const D = (px[j] - x0) ** 2 + (pz[j] - z) ** 2; if (D < bd) { bd = D; L[2] = j; } } }
      for (let c = 0; c < TS; c++) { const x = x0 + c - AP, h0 = hAt0(x, z); let lo = -1e9, hi = 1e9, eMin = 1e9, yMin = 0, wMin = 0, best = 1e9, jm = 0, dm = 0;
        for (const L of legs) { let j = L[2]; for (;;) { const D = (px[j] - x) ** 2 + (pz[j] - z) ** 2; const up = j < L[1] ? (px[j + 1] - x) ** 2 + (pz[j + 1] - z) ** 2 : 1e9, dn = j > L[0] ? (px[j - 1] - x) ** 2 + (pz[j - 1] - z) ** 2 : 1e9; if (up < D && up <= dn) j++; else if (dn < D) j--; else break; } L[2] = j;
          const dx = x - px[j], dz = z - pz[j], tcx = -Math.sin(-heading[j]), tcz = -Math.cos(heading[j]); let along = clamp(dx * tcx + dz * tcz, -.6, .6), d = dx * rx[j] + dz * rz[j]; const D = Math.hypot(dx, dz); if (Math.abs(D - Math.abs(d)) > .8) d = Math.sign(d || 1) * D; // beyond leg ends
          const w = hw[j] + 2.3, e = Math.abs(d) - w, yr = py[j] + along * grade[j] - clamp(d, -w, w) * tb[j] - .08; if (e > RAD) continue; const k = d > 0 ? 1 : 0, bw = brW[j], g = gaW[j];
          if (e < best) { best = e; yMin = yr; wMin = bw; jm = j; dm = d; }
          const ep = Math.max(e, 0), rgh = 1 + .22 * noise2(x / 9, z / 9); let cs = cut[k][j], fs = fil[k][j]; if (g > 0) { cs = lerp(cs, k ? 6 : .6, g); fs = lerp(fs, k ? .5 : 1.5, g); }
          const u = (yr + ep * cs * rgh + ep * ep * .035) + (1 - bw) * 900, v = yr - ep * fs * rgh - ep * ep * .02 - (1 - bw) * 900; if (u < hi) hi = u; if (v > lo) lo = v; }
        let h = h0; if (best < RAD) { const d = Math.abs(dm), g = gaW[jm], ep = Math.max(best, 0);
          if (g > 0) { if (dm > 0) h = Math.max(h, lerp(h, yMin + 38 * ss(.3, 15, ep + 1.6 * noise2(x / 6, z / 6)) + ep * .5 + (ridged2(x / 19, z / 19, 5) - .5) * 11 * ss(1, 9, ep), g * (1 - ss(34, 58, ep)))), h = lerp(h, ledge(h, x, z), g * ss(1.5, 5, ep)); else h = Math.min(h, lerp(h, yMin - 1.25 * ep, g * (1 - ss(30, 58, ep)))); }
          // relief: rounded hummocks on turf, broken rock on steep ground
          const far = ss(.6, 14, ep) * (1 - ss(48, 60, ep)); const sl = Math.abs(hi - lo) < 1e8 ? Math.abs(h - yMin) / (ep + 3) : 0; const rock = ss(.55, 1.15, sl);
          h += far * (fbm2(x / 13, z / 13, 3) * .55 + rock * ((ridged2(x / 11 + h * .05, z / 11, 4) - .45) * 3.2)); if (rock > .02 && g < .01) h = lerp(h, ledge(h, x, z), rock * ss(1.5, 6, ep) * .8);
          // bounds from every nearby leg, softly
          if (lo > hi) { const m = (lo + hi) / 2; lo = hi = m; } const k = Math.min(1.2, ep * .3) + 1e-4; if (h > hi - k) { const q = clamp((h - hi + k) / (2 * k), 0, 1); h = h > hi + k ? hi : hi - k + 2 * k * (q - q * q * .5); } if (h < lo + k) { const q = clamp((lo + k - h) / (2 * k), 0, 1); h = h < lo - k ? lo : lo + k - 2 * k * (q - q * q * .5); }
          if (ep > 0 && wMin > .5 && h > yMin) h -= .38 * ss(.1, 1, ep) * (1 - ss(1.2, 3.6, ep)) * (1 - g); // drainage ditch on the uphill side
          h = lerp(h, yMin, (1 - ss(0, .9, best)) * wMin); if (best < 2 && wMin < 1) h = Math.min(h, lerp(yMin - 3, h, wMin));
          h = lerp(h, h0, ss(RAD - 14, RAD - 2, ep)); }
        if (x > 1250 && x < 1950 && wMin < 1 || best > 20 && x > 1250 && z > -760 && z < -330) h = lerp(h, gorge(x, z, h), best < RAD ? 1 - wMin * (1 - ss(4, 16, best)) : 1);
        const q = ((oz + r) * W + ox + c) * 2; atlas[q] = h; atlas[q + 1] = best > 900 ? 99 : best + 2.3; } }
    if (performance.now() - last > 60) { await yieldFn(); last = performance.now(); } }
  // feed tiles back into the 4 m grid (biased down under the road so coarse meshes never cover the asphalt)
  for (let t = 0; t < tiles.length; t++) { const tx = tiles[t] % NT, tz = (tiles[t] / NT) | 0, ox = (t % AW) * TS + AP, oz = ((t / AW) | 0) * TS + AP; for (let r = 0; r < TILE; r += 4) for (let c = 0; c < TILE; c += 4) { const q = ((oz + r) * W + ox + c) * 2, e = atlas[q + 1]; if (e < RAD + 2) base[(tz * 16 + (r >> 2)) * N + tx * 16 + (c >> 2)] = atlas[q] - .3 * (1 - ss(1.5, 6, e)); } }
  const grid = (A, x, z, S, cell) => { const fx = clamp((x + S) / cell, 0, N - 1.001), fz = clamp((z + S) / cell, 0, N - 1.001), i = fx | 0, j = fz | 0, a = fx - i, b = fz - j, q = j * N + i; return (A[q] * (1 - a) + A[q + 1] * a) * (1 - b) + (A[q + N] * (1 - a) + A[q + N + 1] * a) * b; };
  function heightAt(x, z) { const ax = x < 0 ? -x : x, az = z < 0 ? -z : z, m = ax > az ? ax : az; if (m < 4092) { const fx = x + EXT, fz = z + EXT, tx = fx >> 6, tz = fz >> 6, t = index[tz * NT + tx]; if (t >= 0) { const lx = fx - tx * 64, lz = fz - tz * 64, i = lx | 0, j = lz | 0, a = lx - i, b = lz - j, q = ((((t / AW) | 0) * TS + AP + j) * W + (t % AW) * TS + AP + i) * 2, w2 = W * 2; return (atlas[q] * (1 - a) + atlas[q + 2] * a) * (1 - b) + (atlas[q + w2] * (1 - a) + atlas[q + w2 + 2] * a) * b; }
      return grid(base, x, z, 4096, 4); } return m < 8184 ? grid(H[1], x, z, 8192, 8) : grid(H[2], x, z, 32768, 32); }
  return { heightAt, index, tiles, atlas, AW, W, AH, gallerySide, gorgePath: G2, riverPath: R2 };
}
