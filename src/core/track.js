import * as THREE from 'three';
import { clamp, lerp, smoothstep } from './rng.js';
/* The pass road. s = metres from summit, d = lateral metres (+ = RIGHT of travel). Frame: T forward, R right, U up (banked), R = T x U.
   Swiss traffic drives on the right: player's own lane is d in (0, 3.5), oncoming is d in (-3.5, 0). */
export const LANE = 3.5, HALF = 3.5, SHOULDER = 0.9;
// [length m, turn deg (+right), grade (neg = down)]
const SEG = [
  [220, 0, -.045], [150, 28, -.06], [130, -46, -.07], [170, 0, -.08], [110, 52, -.08], [140, -38, -.075], [160, 6, -.085],          // summit, snow patches
  [62, 168, -.05], [250, -7, -.09], [62, -166, -.05], [230, 8, -.09], [60, 167, -.05], [260, -10, -.09], [62, -165, -.05], [200, 0, -.085], // Hairpin staircase
  [180, -40, -.08], [220, 0, -.07], [160, 55, -.075], [260, -30, -.06], [200, 36, -.07],                                             // gallery cliff
  [190, 0, -.03], [170, -62, -.065], [150, 44, -.075], [120, -58, -.08], [130, 66, -.08], [150, -40, -.075], [210, 12, -.085],       // bridge, forest esses
  [66, -160, -.05], [240, 8, -.09], [66, 158, -.05], [220, -6, -.09], [66, -156, -.05], [210, 24, -.085],                             // forest hairpins
  [190, 62, -.075], [240, 0, -.09], [200, -48, -.07], [220, 30, -.06], [170, 44, -.065], [230, -36, -.06],                             // meadows, fast
  [260, 0, -.035], [130, -32, -.035], [190, 24, -.035], [220, 0, -.03], [170, 40, -.045], [210, -52, -.05], [260, 14, -.035], [300, 0, -.02], // village, lake shore, finish
];
export function createTrack() {
  const DS = 1; let N = Math.round(SEG.reduce((a, s) => a + s[0], 0) / DS) + 1;
  const k = new Float32Array(N), g = new Float32Array(N); let i = 0, acc = 0;
  for (const [len, deg, gr] of SEG) { const e = Math.min(.32, 22 / len) , tot = deg * Math.PI / 180; // eased trapezoid (clothoid-like)
    for (; i * DS < acc + len - 1e-6 && i < N; i++) { const u = (i * DS - acc) / len; k[i] = tot / (len * (1 - e)) * smoothstep(0, e, u) * smoothstep(0, e, 1 - u); g[i] = gr; } acc += len; }
  g[N - 1] = g[N - 2];
  const gs = new Float32Array(N); for (let j = 0; j < N; j++) { let a = 0, n = 0; for (let q = -28; q <= 28; q++) { const w = 1 - Math.abs(q) / 29; a += g[clamp(j + q, 0, N - 1)] * w; n += w; } gs[j] = a / n + .008 * Math.sin(j * .021) * Math.sin(j * .0073 + 1); }
  const ks = new Float32Array(N); for (let j = 0; j < N; j++) { let a = 0; for (let q = -5; q <= 5; q++) a += k[clamp(j + q, 0, N - 1)]; ks[j] = a / 11; }
  const px = new Float64Array(N), py = new Float64Array(N), pz = new Float64Array(N), hd = new Float64Array(N), bank = new Float32Array(N);
  let x = 0, y = 0, z = 0, h = 0; // heading 0 = -Z, positive = turning right (+X)
  for (let j = 0; j < N; j++) { px[j] = x; py[j] = y; pz[j] = z; hd[j] = h; const c = Math.cos(Math.atan(gs[j])); const hm = h + ks[j] * DS / 2; x += Math.sin(hm) * c * DS; z -= Math.cos(hm) * c * DS; y += gs[j] * c * DS; h += ks[j] * DS; }
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (let j = 0; j < N; j++) { x0 = Math.min(x0, px[j]); x1 = Math.max(x1, px[j]); z0 = Math.min(z0, pz[j]); z1 = Math.max(z1, pz[j]); }
  const END_Y = 440, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, oy = END_Y - py[N - 1]; // lake shore ~437 m, summit ~ 1000 m
  for (let j = 0; j < N; j++) { px[j] -= cx; pz[j] -= cz; py[j] += oy; bank[j] = clamp(Math.sign(ks[j]) * Math.min(Math.abs(ks[j]) * 2.4, .115), -.115, .115); }
  const bs = bank.slice(); for (let j = 0; j < N; j++) { let a = 0; for (let q = -10; q <= 10; q++) a += bs[clamp(j + q, 0, N - 1)]; bank[j] = a / 21; } // + = right edge lower
  const length = (N - 1) * DS;
  const bounds = { minX: x0 - cx, maxX: x1 - cx, minZ: z0 - cz, maxZ: z1 - cz };
  const T = new THREE.Vector3(), R = new THREE.Vector3(), U = new THREE.Vector3();
  const L = (a, s) => { const f = clamp(s / DS, 0, N - 1.0001), q = f | 0; return lerp(a[q], a[q + 1], f - q); };
  const mk = () => ({ s: 0, pos: new THREE.Vector3(), T: new THREE.Vector3(), R: new THREE.Vector3(), U: new THREE.Vector3(), curvature: 0, grade: 0, bank: 0, heading: 0, half: HALF });
  /** Full frame at s. Pass `out` (from track.makeFrame()) to avoid allocation. curvature + = turning right, rad/m */
  function frame(s, out = mk()) { s = clamp(s, 0, length); const H = L(hd, s), gr = L(gs, s), b = L(bank, s), c = Math.cos(Math.atan(gr));
    out.s = s; out.pos.set(L(px, s), L(py, s), L(pz, s)); out.T.set(Math.sin(H) * c, gr * c, -Math.cos(H) * c).normalize();
    out.R.set(Math.cos(H), 0, Math.sin(H)); out.U.crossVectors(out.R, out.T).normalize(); const cb = Math.cos(b), sb = Math.sin(b); const rx = out.R.x, ry = out.R.y, rz = out.R.z;
    out.R.multiplyScalar(cb).addScaledVector(out.U, -sb).normalize(); out.U.multiplyScalar(cb).add(U.set(rx, ry, rz).multiplyScalar(sb)).normalize();
    out.curvature = L(ks, s); out.grade = gr; out.bank = b; out.heading = H; out.half = halfWidth(s); return out; }
  /** Half width of asphalt: wider in hairpins */
  function halfWidth(s) { return HALF + 1.1 * smoothstep(.022, .05, Math.abs(L(ks, s))); }
  /** World point at (s,d,h) */
  const _f = mk(); function point(s, d, h = 0, out = new THREE.Vector3()) { frame(s, _f); return out.copy(_f.pos).addScaledVector(_f.R, d).addScaledVector(_f.U, h); }
  // --- nearest-point acceleration grid
  const C = 24, grid = new Map(), key = (a, b) => a * 100003 + b;
  for (let j = 0; j < N; j++) { const kk = key(Math.floor(px[j] / C), Math.floor(pz[j] / C)); (grid.get(kk) ?? grid.set(kk, []).get(kk)).push(j); }
  function refine(x, z, j) { let best = null; for (const q of [j - 1, j]) { if (q < 0 || q >= N - 1) continue; const ex = px[q + 1] - px[q], ez = pz[q + 1] - pz[q]; const t = clamp(((x - px[q]) * ex + (z - pz[q]) * ez) / (ex * ex + ez * ez), 0, 1); const dx = x - px[q] - ex * t, dz = z - pz[q] - ez * t, D = dx * dx + dz * dz; if (!best || D < best.D) best = { D, s: (q + t) * DS }; } const H = L(hd, best.s); const dx = x - L(px, best.s), dz = z - L(pz, best.s); const side = dx * Math.cos(H) + dz * Math.sin(H); return { s: best.s, d: Math.sign(side || 1) * Math.sqrt(best.D), y: L(py, best.s) }; }
  /** Nearest road point {s, d, y}; `hint` s => cheap local search (use in physics; robust near hairpins). Without hint: global within maxDist (null if farther). */
  function nearest(x, z, hint, maxDist = 400) { let bj = -1, bD = Infinity;
    if (hint !== undefined) { const j0 = clamp(Math.round(hint / DS) - 30, 0, N - 1), j1 = clamp(j0 + 60, 0, N - 1); for (let j = j0; j <= j1; j++) { const D = (px[j] - x) ** 2 + (pz[j] - z) ** 2; if (D < bD) { bD = D; bj = j; } } return refine(x, z, bj); }
    const gx = Math.floor(x / C), gz = Math.floor(z / C), rm = Math.ceil(maxDist / C); for (let r = 0; r <= rm; r++) { if (bj >= 0 && (r - 1) * C > Math.sqrt(bD)) break; for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue; const l = grid.get(key(gx + a, gz + b)); if (l) for (const j of l) { const D = (px[j] - x) ** 2 + (pz[j] - z) ** 2; if (D < bD) { bD = D; bj = j; } } } }
    if (bj < 0 || bD > maxDist * maxDist) return null; return refine(x, z, bj); }
  // --- named stretches
  const cum = []; { let a = 0; for (const s of SEG) { cum.push(a); a += s[0]; } cum.push(a); }
  const zones = [ { id: 'summit', name: 'Furkenjoch', s0: 0, s1: cum[7] }, { id: 'hairpins', name: 'Teufelstreppe', s0: cum[7], s1: cum[15] }, { id: 'cliff', name: 'Galerie Rotwand', s0: cum[15], s1: cum[20] },
    { id: 'forest', name: 'Arvenwald', s0: cum[20], s1: cum[33] }, { id: 'meadow', name: 'Blumenalp', s0: cum[33], s1: cum[39] }, { id: 'village', name: 'Seedorf', s0: cum[39], s1: cum[43] }, { id: 'lake', name: 'Türkissee', s0: cum[43], s1: length } ];
  const sections = [ { type: 'gallery', s0: cum[16] + 15, s1: cum[17] - 15, open: 1 }, { type: 'bridge', s0: cum[20] + 25, s1: cum[21] - 15 }, { type: 'village', s0: cum[39] + 10, s1: cum[43] - 20 }, { type: 'finish', s0: length - 140, s1: length - 100 } ];
  const FINISH = length - 120;
  const sectionAt = (s, type) => sections.find(q => q.type === type && s >= q.s0 && s <= q.s1), zoneAt = s => zones.find(q => s < q.s1) ?? zones.at(-1);
  // --- barriers: solid from the side, grindable from the air. d is signed lateral, constant offset from road edge
  const barriers = []; { const add = (type, side, s0, s1) => barriers.push({ type, side, s0, s1, height: type === 'stonewall' ? .62 : type === 'guardrail' ? .72 : .95, off: SHOULDER, d: s => side * (halfWidth(s) + SHOULDER) });
    SEG.forEach(([len, deg], n) => { const s0 = cum[n], s1 = cum[n + 1]; if (sections.some(q => (q.type === 'bridge' || q.type === 'gallery' || q.type === 'village') && s1 > q.s0 - 10 && s0 < q.s1 + 10)) return;
      if (Math.abs(deg) > 100) add(n < 20 ? 'stonewall' : 'guardrail', -Math.sign(deg), s0 - 14, s1 + 14); else if (Math.abs(deg) >= 36) add(n % 3 === 0 ? 'stonewall' : 'guardrail', -Math.sign(deg), s0 + 8, s1 - 6); else if (Math.abs(deg) < 8 && len > 150 && n % 2 === 0) add('woodfence', n % 4 ? 1 : -1, s0 + 30, s1 - 30); });
    for (const q of sections) if (q.type === 'bridge') { add('stonewall', 1, q.s0 - 6, q.s1 + 6); add('stonewall', -1, q.s0 - 6, q.s1 + 6); } }
  // --- stunt kickers on the road (in player's lane / shoulder). Profile: h(u)=height*u^1.8 over length, then a drop.
  const ramps = []; [[330, 2.2], [760, 1.9], [1010, 2.4], [1390, 2], [1960, 1.8], [2440, 2.3], [2760, 2], [3310, 2.2], [3790, 1.9], [4060, 2.2], [4440, 2], [4800, 2], [5020, 2.4], [5480, 1.8], [6010, 2.2], [6420, 2], [6900, 2.2], [7180, 2]].forEach(([s, d], n) => { while (s < length - 200 && (Math.abs(L(ks, s + 20)) > .006 || Math.abs(L(ks, s)) > .006 || sections.some(q => q.type !== 'village' && s > q.s0 - 30 && s < q.s1 + 10))) s += 5; if (s < length - 200 && !ramps.some(r => Math.abs(r.s - s) < 60)) ramps.push({ s, d, length: 3.4, width: 1.9, height: n % 3 === 2 ? 1.0 : .7, style: n % 2 ? 'wood' : 'steel' }); });
  return { length, bounds, startS: 12, finishS: FINISH, frame, makeFrame: mk, point, nearest, halfWidth, zones, sections, sectionAt, zoneAt, barriers, ramps, LANE, HALF, SHOULDER, samples: { ds: DS, n: N, px, py, pz, heading: hd, curvature: ks, bank, grade: gs } };
}
