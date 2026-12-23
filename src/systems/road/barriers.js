import { rng, noise2, smoothstep, lerp } from '../../core/rng.js';
import { L } from './textures.js';
import { V, basis } from './geo.js';
/* Crash barriers from track.barriers; the grind line is always exactly (d(s), height). */
export async function buildBarriers(ctx, B, Z, yieldNow) {
  let i = 0; for (const b of ctx.track.barriers) { const D = s => Math.abs(b.d(s)); const br = Z.bri && b.s0 > Z.bri.s0 - 12 && b.s1 < Z.bri.s1 + 12; if (b.type === 'guardrail') guardrail(B, b, D, i); else if (b.type === 'stonewall') stonewall(B, b, D, i, br); else fence(B, b, D, i); if (++i % 3 === 0) await yieldNow(); }
}
const W = [[0, .155], [-.012, .150], [-.055, .125], [-.079, .100], [-.079, .062], [-.052, .036], [-.004, .014], [-.004, -.014], [-.052, -.036], [-.079, -.062], [-.079, -.100], [-.055, -.125], [-.012, -.150], [0, -.155]]; // W-beam, metres
function guardrail(B, b, D, seed) {
  const r = rng(300 + seed), sd = b.side, yc = b.height - .155, T = 4.2, a0 = b.s0 - T, a1 = b.s1 + T; const k = s => s < b.s0 ? smoothstep(0, 1, (s - a0) / T) : s > b.s1 ? smoothstep(0, 1, (a1 - s) / T) : 1;
  const Dd = s => D(Math.max(0, s)) + .03 + (1 - k(s)) * .35, hy = s => lerp(-.16, yc, k(s)); const setM = (G, c = .92) => G.mat(L.STEEL, c, { rough: 1.05, metal: .92 }).tint(1);
  // front and back skins of the beam
  const back = W.map(q => [q[0] + .005, q[1]]); const cr = s => { for (let q = Math.floor(s / 192); q <= Math.floor(a1 / 192); q++) setM(B.g(Math.max(0, q * 192 + 1))); }; cr(a0);
  const front = [...W].reverse(); // bottom -> top, faces the road
  const shift = s => 0; void shift;
  sweepH(B, front, a0, a1, 1, sd, Dd, hy); sweepH(B, back, a0, a1, 1, sd, Dd, hy);
  let n = 0; for (let s = b.s0 - 2; s <= b.s1 + 2.01; s += 2, n++) { const G = B.g(Math.max(0, s)), f = B.on(s, sd * (Dd(s) + .10)); const kk = k(s), top = hy(s) + .13; const dep = -1.15; const lean = (r() - .5) * .012; f.y.addScaledVector(f.x, lean).normalize();
    setM(G, .80 + r() * .1); const s2 = sd; // x axis of f points LEFT, outward = -sd*x
    // C-post: web + two flanges
    G.box(f, 0, (top + dep) / 2, 0, .003, (top - dep) / 2, .055); G.box(f, .022, (top + dep) / 2, .054, .022, (top - dep) / 2, .0025); G.box(f, .022, (top + dep) / 2, -.054, .022, (top - dep) / 2, .0025);
    if (kk > .6) { G.box(f, s2 * .052, hy(s), 0, .05, .075, .035, .008); // spacer
      setM(G, 1.05); const x0 = s2 * .098; const c = B.L(f, x0, hy(s), 0), e = B.L(f, x0 + s2 * .012, hy(s), 0); G.cyl(c, e, .017, .013, 6);
      if (n % 2 === 0) { const f2 = B.on(s + .28, sd * Dd(s + .28)); for (const y of [-.108, .108, -.05, .05]) for (const z of [-.05, .05]) { const xx = s2 * (Math.abs(y) > .08 ? .068 : .070); G.cyl(B.L(f2, xx, hy(s) + y * .92, z), B.L(f2, xx + s2 * .013, hy(s) + y * .92, z), .013, .010, 6); } }
      if (n % 6 === 3) { G.mat(L.PLAIN, .06); G.box(f, x0 + s2 * .012, hy(s), 0, .012, .045, .055, .004); G.mat(L.PLAIN, [1.6, .55, .04], { rough: .35 }); G.box(f, x0 + s2 * .012, hy(s), -.003, .009, .036, .055); G.mat(L.PLAIN, 1.4, { rough: .3 }); G.box(f, x0 + s2 * .012, hy(s), .004, .009, .036, .055); } } }
  // fish-tail end plates
  for (const s of [a0, a1]) { const G = B.g(Math.max(0, s)); setM(G); const f = B.on(s, sd * Dd(s)); G.box(f, 0, hy(s), 0, .05, .16, .01, .003); }
}
/** sweep whose height offset varies along s */
function sweepH(B, prof, s0, s1, st, side, D, h) { const p = prof.map(q => [q[0], q[1]]); // split into short spans so h(s) can vary (only the end tapers need it)
  const spans = []; for (let s = s0; s < s1 - 1e-6;) { const e = Math.min(s1, s + st); spans.push([s, e]); s = e; }
  let run = null; const flush = () => { if (run) B.sweep(p.map(q => [q[0], q[1] + run.h]), run.a, run.b, st, side, D); run = null; };
  for (const [a, b] of spans) { const ha = h(a), hb = h(b); if (Math.abs(ha - hb) < 1e-4) { if (run && Math.abs(run.h - ha) < 1e-4) run.b = b; else { flush(); run = { a, b, h: ha }; } } else { flush(); taper(B, p, a, b, ha, hb, side, D); } } flush(); }
function taper(B, prof, a, b, ha, hb, side, D) { const n = 3; let pts = side > 0 ? prof : prof.map(q => [-q[0], q[1]]).reverse(); const G = B.g(Math.max(0, a)); let prev = -1; const arc = [0]; for (let i = 1; i < pts.length; i++) arc.push(arc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); for (let j = 0; j <= n; j++) { const s = lerp(a, b, j / n), h = lerp(ha, hb, j / n), f = B.fr(s), st = G.n; for (let i = 0; i < pts.length; i++) { const A = pts[Math.max(0, i - 1)], C = pts[Math.min(pts.length - 1, i + 1)], dx = C[0] - A[0], dy = C[1] - A[1], p = B.P(s, side * D(s) + pts[i][0], h + pts[i][1]); B.fr(s); G.v(p.x, p.y, p.z, f.U.x * dx - f.R.x * dy, f.U.y * dx - f.R.y * dy, f.U.z * dx - f.R.z * dy, s, arc[i]); } if (prev >= 0) for (let i = 0; i < pts.length - 1; i++) G.q4(prev + i, prev + i + 1, st + i + 1, st + i); prev = st; } }

/* Mortared granite parapet: every stone is modelled (4x4 domed face), cap stones are chamfered slabs. */
function stonewall(B, b, D, seed, bridge) {
  const r = rng(700 + seed), sd = b.side, H = b.height, cap = .115, o0 = -.13, o1 = .31, h0 = -.12, hT = H - cap; const wall = c => ({ c });
  void wall;
  for (let q = Math.floor(b.s0 / 192); q <= Math.floor(b.s1 / 192); q++) B.g(Math.max(1, q * 192 + 1)).mat(L.CONCRETE, [.62, .59, .52], { ao: .62 }).tint(1);
  const bot = bridge ? -.2 : -1.3; B.sweep([[o0 + .03, h0 - .4], [o0 + .03, hT + .01]], b.s0, b.s1, 1, sd, D, { flat: true }); B.sweep([[o1 - .03, hT + .01], [o1 - .03, bot]], b.s0, b.s1, 1, sd, D, { flat: true });
  const bedAt = (s, c) => c === 0 ? h0 : c === 2 ? hT : lerp(h0, hT, .52) + noise2(s * .55, seed * 3.7 + 1) * .055;
  const face = (G, s0, s1, c0, c1, inner) => { const o = inner ? o0 : o1, m = .009 + r() * .006, bul = .018 + r() * .03, tA = (r() - .5) * .02, tB = (r() - .5) * .02, N = inner ? 4 : 3, id = r() * 50; G.mat(L.GRANITE, tone(r), { ao: 1 }); const i0 = G.n; const cj = [r(), r(), r(), r()].map(v => .012 + v * .022);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const u = i / (N - 1), v = j / (N - 1); const edge = i === 0 || j === 0 || i === N - 1 || j === N - 1, corner = (i === 0 || i === N - 1) && (j === 0 || j === N - 1); const ci = (i ? 1 : 0) + (j ? 2 : 0); let ss = lerp(s0 + m, s1 - m, u), y0 = bedAt(ss, c0) + m, y1 = bedAt(ss, c1) - m, y = lerp(y0, y1, v); if (corner) { ss += (i ? -1 : 1) * cj[ci]; y += (j ? -1 : 1) * cj[ci]; } if (!edge) { ss = lerp((s0 + s1) / 2, ss, 1.45); y = lerp((y0 + y1) / 2, y, 1.4); ss += (r() - .5) * .02; y += (r() - .5) * .02; }
      const dep = edge ? .026 : -bul + tA * (u - .5) * 2 + tB * (v - .5) * 2 + (r() - .5) * .012; const p = B.P(ss, sd * (D(ss) + o + (inner ? dep : -dep)), y); const f = B.fr(ss); const k = inner ? -1 : 1, nx = edge ? (u - .5) * 1.5 : (u - .5) * .35, ny = edge ? (v - .5) * 1.5 : (v - .5) * .35; G.v(p.x, p.y, p.z, f.R.x * sd * k + f.T.x * nx + f.U.x * ny, f.R.y * sd * k + f.T.y * nx + f.U.y * ny, f.R.z * sd * k + f.T.z * nx + f.U.z * ny, ss + id, y + id * .7, edge ? .72 : 1); }
    const fl = (sd > 0) === inner; for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) { const a = i0 + j * N + i; if (fl) G.q4(a, a + N, a + N + 1, a + 1); else G.q4(a, a + 1, a + N + 1, a + N); } };
  for (const inner of [true, false]) { const cur = [b.s0, b.s0]; while (Math.min(...cur) < b.s1 - .05) { const c = cur[0] <= cur[1] ? 0 : 1, s = cur[c]; let len = .24 + r() * .46; if (s + len > b.s1 - .18) len = b.s1 - s; const G = B.g(s); if (Math.abs(cur[0] - cur[1]) < .05 && r() < .16) { len = Math.min(len + .1, .55); if (s + len > b.s1 - .18) len = b.s1 - s; face(G, s, s + len, 0, 2, inner); cur[0] = cur[1] = s + len; } else { face(G, s, s + len, c, c + 1, inner); cur[c] = s + len; if (Math.abs(cur[0] - cur[1]) < .09) cur[c] = cur[1 - c]; } } }
  for (let s = b.s0 - .04; s < b.s1;) { let len = .62 + r() * .5; if (s + len > b.s1 - .3) len = b.s1 + .04 - s; const m = s + len / 2, G = B.g(Math.max(b.s0, m)); const f = B.on(m, sd * (D(m) + (o0 + o1) / 2), H - cap / 2 - r() * .008); f.y.addScaledVector(f.x, (r() - .5) * .02).addScaledVector(f.z, (r() - .5) * .012).normalize(); G.mat(L.GRANITE, tone(r, 1.1)); G.box(f, (r() - .5) * .014, 0, 0, (o1 - o0) / 2 + .045, cap / 2, len / 2 - .006, .018 + r() * .008, m * 1.3, r() * 9); s += len; }
  for (const s of [b.s0 + .16, b.s1 - .16]) { const G = B.g(s), f = B.on(s, sd * (D(s) + (o0 + o1) / 2)); G.mat(L.GRANITE, 1.05); G.box(f, 0, (hT + h0) / 2 - .3, 0, .25, (hT - h0) / 2 + .3, .19, .03, s, 1); }
}
const tone = (r, k = 1) => { const v = (.72 + r() * .62) * k, w = r(); return w < .16 ? [v * 1.06, v * .98, v * .87] : w < .3 ? [v * .88, v * .97, v * 1.04] : [v, v * .985, v * .95]; };

function fence(B, b, D, seed) { const r = rng(1100 + seed), sd = b.side, H = b.height, SP = 2.6, posts = []; const n = Math.round((b.s1 - b.s0) / SP);
  for (let i = 0; i <= n; i++) { const s = b.s0 + (b.s1 - b.s0) * i / n, G = B.g(s), f = B.on(s, sd * (D(s) + .09)); f.y.lerp(V(0, 1, 0), .8).addScaledVector(f.x, (r() - .5) * .07).addScaledVector(f.z, (r() - .5) * .07).normalize(); f.x.crossVectors(f.y, f.z).normalize(); G.mat(L.TIMBER, .8 + r() * .5); const R0 = .058 + r() * .014; const a = B.L(f, 0, -.9, 0), c = B.L(f, 0, H + .07 + r() * .06, 0), t = B.L(f, 0, H + .10 + r() * .06, 0); G.cyl(a, c, R0 * 1.05, R0 * .94, 8, false); G.cyl(c, t, R0 * .94, R0 * .5, 8); posts.push(s); }
  for (let i = 0; i < n; i++) for (const [h, w] of [[H - .055, .11], [H - .36, .10], [H - .66, .10]]) { const a = posts[i] - .16, c = posts[i + 1] + .16, G = B.g(posts[i]); G.mat(L.TIMBER, .85 + r() * .5); const j = () => (r() - .5) * (h > H - .1 ? .012 : .05), P = B.P(a, sd * (D(a) + (i % 2 ? .012 : -.012)), h + j()), Q = B.P(c, sd * (D(c) + (i % 2 ? .012 : -.012)), h + j()); G.beam(P, Q, .042 + r() * .012, w, undefined, .009); for (const [s, p] of [[posts[i], P], [posts[i + 1], Q]]) { void p; G.mat(L.STEEL, .35, { metal: .7 }); const e = B.P(s, sd * (D(s) - .035), h), g = B.P(s, sd * (D(s) - .044), h); G.cyl(e, g, .011, .009, 5); } }
  void basis; }
