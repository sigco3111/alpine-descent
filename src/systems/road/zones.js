import { clamp, smoothstep, noise2, rng } from '../../core/rng.js';
/* Longitudinal road state (per metre): markings, wetness, wear. Shared by the mesh attributes and surfaceAt(). */
export function createZones(track) {
  const N = Math.floor(track.length) + 1, A = () => new Float32Array(N), k = track.samples.curvature;
  const pass = A(), wet = A(), skid = A(), vill = A(), age = A(), cover = A(), hp = A();
  const gal = track.sections.find(q => q.type === 'gallery'), vil = track.sections.find(q => q.type === 'village'), bri = track.sections.find(q => q.type === 'bridge');
  const hairpins = []; { let on = -1; for (let s = 0; s < N; s++) { const c = Math.abs(k[s]) > .03; if (c && on < 0) on = s; if (!c && on >= 0) { const mid = (on + s) >> 1; hairpins.push({ s0: on, s1: s, mid, dir: Math.sign(k[mid]) }); on = -1; } } }
  const curve = A(); for (let s = 0; s < N; s++) curve[s] = Math.abs(k[s]) > .0058 ? 1 : 0;
  const solid = A(); for (let s = 0; s < N; s++) if (curve[s] || gal && s > gal.s0 - 40 && s < gal.s1 + 10 || bri && s > bri.s0 - 20 && s < bri.s1 + 10) for (let q = Math.max(0, s - 24); q < Math.min(N, s + 14); q++) solid[q] = 1;
  let lead = 0; for (let s = N - 1; s >= 0; s--) { if (solid[s]) { pass[s] = 1; lead = 72; } else { pass[s] = lead > 0 ? .5 : 0; lead--; } }
  for (const h of hairpins) for (let s = Math.max(0, h.s0 - 45); s < Math.min(N, h.s1 + 22); s++) skid[s] = Math.max(skid[s], smoothstep(h.s0 - 45, h.s0 + 4, s) * (1 - smoothstep(h.s1 - 6, h.s1 + 22, s)));
  const r = rng(5150), fresh = []; for (let s = 260; s < N - 200;) { const L = 90 + r() * 260; fresh.push([s | 0, (s + L) | 0, r() * .22]); s += L + 260 + r() * 700; }
  for (let s = 0; s < N; s++) {
    const n = noise2(s * .013, 3.3) * .5 + .5, m = noise2(s * .045, 9.1) * .5 + .5;
    let w = .62 * (1 - smoothstep(700, 1080, s)) * smoothstep(.42, .72, n) + .10 * (1 - smoothstep(900, 1300, s));
    w = Math.max(w, .6 * smoothstep(3500, 3620, s) * (1 - smoothstep(5120, 5260, s)) * smoothstep(.48, .8, m * .5 + n * .5));
    if (gal) w = Math.max(w, .74 * smoothstep(gal.s0 - 4, gal.s0 + 16, s) * (1 - smoothstep(gal.s1 - 12, gal.s1 + 10, s)) * (.72 + .28 * m)); wet[s] = clamp(w, 0, 1);
    vill[s] = vil && s > vil.s0 && s < vil.s1 ? 1 : 0; age[s] = .5 + .5 * smoothstep(.2, .8, noise2(s * .006, 21.7) * .5 + .5); if (gal) cover[s] = smoothstep(gal.s0 - 3, gal.s0 + 7, s) * (1 - smoothstep(gal.s1 - 7, gal.s1 + 3, s)); }
  for (const f of fresh) for (let s = f[0]; s < f[1]; s++) age[s] = f[2];
  if (gal) for (let s = gal.s0 | 0; s < gal.s1; s++) age[s] = .45;
  const at = (a, s) => { s = clamp(s, 0, N - 1.001); const i = s | 0; return a[i] + (a[i + 1] - a[i]) * (s - i); };
  return { N, pass, wet, skid, vill, age, cover, hairpins, at, gal, vil, bri };
}
