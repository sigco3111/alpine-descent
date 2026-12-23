import { rng } from '../../core/rng.js';
import { L } from './textures.js';
import { V } from './geo.js';
/* Kickers: running surface is exactly h(u) = height * u^1.8 */
export function buildRamps(ctx, B, D) {
  ctx.track.ramps.forEach((R, n) => { const r = rng(2000 + n), G = B.g(R.s), N = 18, hw = R.width / 2, wood = R.style === 'wood', H = u => R.height * Math.pow(Math.max(0, u), 1.8), Pt = (u, x, y) => B.P(R.s + u * R.length, R.d + x, y), th = wood ? .024 : .008;
    const f = B.fr(R.s); const surf = (x0, x1, off, dn, uv0) => { const st = G.n; for (let i = 0; i <= N; i++) { const u = i / N, y = H(u) + off, sl = R.height * 1.8 * Math.pow(Math.max(u, 1e-3), .8) / R.length; for (const x of dn ? [x1, x0] : [x0, x1]) { const p = Pt(u, x, y), k = dn ? -1 : 1; G.v(p.x, p.y, p.z, (f.U.x - f.T.x * sl) * k, (f.U.y - f.T.y * sl) * k, (f.U.z - f.T.z * sl) * k, uv0 + u * R.length, x + hw); } if (i) { const a = st + i * 2 - 2; G.q4(a, a + 1, a + 3, a + 2); } } };
    const side = (x, s, y0f, y1f) => { for (let i = 0; i < N; i++) { const u0 = i / N, u1 = (i + 1) / N; const a = Pt(u0, x, y0f(u0)), b = Pt(u1, x, y0f(u1)), c = Pt(u1, x, y1f(u1)), d = Pt(u0, x, y1f(u0)); if (s < 0) G.quad(b, a, d, c, u0 * R.length, 0); else G.quad(a, b, c, d, u0 * R.length, 0); } };
    if (wood) { G.mat(L.PLY, 1.05); surf(-hw, hw, .002, false, r() * 3); G.mat(L.PLY, .55, { ao: .5 }); surf(-hw, hw, -th, true, 1); G.mat(L.PLY, .85); for (const s of [-1, 1]) side(s * hw, s, u => H(u) - th, u => H(u) + .002); const e0 = Pt(1, -hw, H(1) - th), e1 = Pt(1, hw, H(1) - th); G.quad(e1, e0, Pt(1, -hw, H(1) + .002), Pt(1, hw, H(1) + .002));
      // 2x4 frame: stringers, studs, cross braces
      const y2 = x => .0; void y2; for (const x of [-hw + .03, 0, hw - .03]) { for (let i = 2; i < N; i++) { G.mat(L.TIMBER, [1.75, 1.45, 1.0].map(q => q * (.85 + r() * .2))); const u0 = i / N, u1 = (i + 1) / N; G.beam(Pt(u0, x, H(u0) - th - .045), Pt(u1, x, H(u1) - th - .045), .045, .09); } G.mat(L.TIMBER, [1.6, 1.32, .92]); G.beam(Pt(.18, x, .022), Pt(1, x, .022), .09, .044, undefined, .004); for (const u of [.4, .58, .76, .985]) { G.mat(L.TIMBER, [1.7, 1.42, .98].map(q => q * (.8 + r() * .3))); const p = Pt(u, x, .03), q = Pt(u, x, H(u) - th - .05); if (H(u) > .12) G.beam(p, q, .045, .09, f.T, .003); } }
      for (const u of [.42, .60, .78, .985]) { G.mat(L.TIMBER, [1.7, 1.4, .96].map(q => q * (.8 + r() * .3))); G.beam(Pt(u, -hw, H(u) - th - .045), Pt(u, hw, H(u) - th - .045), .045, .09, undefined, .003); } G.beam(Pt(.985, -hw + .06, .06), Pt(.985, hw - .06, H(.985) - .12), .09, .03, f.T, .003); G.beam(Pt(.985, hw - .06, .09), Pt(.985, -hw + .06, H(.985) - .12), .09, .03, f.T, .003);
      // screws + steel transition lip
      G.mat(L.STEEL, .9, { metal: .9 }); { const a = Pt(-.055, -hw, .003), b = Pt(-.055, hw, .003), c = Pt(.03, hw, H(.03) + .006), d = Pt(.03, -hw, H(.03) + .006); G.quad(a, b, c, d); }
      // sandbags weighing the frame down
      for (let i = 0; i < 3; i++) { G.mat(L.TURF, [1.9, 1.5, 1.6], {}); G.mat(L.CONCRETE, [1.15, .95, .68]); const q = B.on(R.s + R.length * (.80 + i * .06), R.d - hw + .4 + i * .5, .09); q.z.addScaledVector(q.x, (r() - .5) * .8).normalize(); q.x.crossVectors(q.y, q.z); G.box(q, 0, 0, 0, .13, .075, .24, .06); } }
    else { G.mat(L.PLATE, 1.0, { metal: .85 }); surf(-hw, hw, .002, false, 0); G.mat(L.STEEL, .35, { metal: .8, ao: .5 }); surf(-hw, hw, -th, true, 0); 
      for (const s of [-1, 1]) { G.mat(L.PLAIN, [.95, .50, .03], { rough: 1.1 }); side(s * (hw + .02), s, u => Math.max(.0, H(u) - .16), u => H(u) + .02); side(s * (hw - .012), -s, u => Math.max(.0, H(u) - .16), u => H(u) + .02); for (let i = 0; i < N; i++) { const u0 = i / N, u1 = (i + 1) / N; G.beam(Pt(u0, s * (hw + .004), H(u0) + .021), Pt(u1, s * (hw + .004), H(u1) + .021), .034, .006); }
        const x = s * (hw - .03); G.mat(L.PLAIN, .12, { rough: 1.2, metal: .3 }); G.beam(Pt(.05, x, .025), Pt(1, x, .025), .05, .05); for (const u of [.45, .72, .985]) G.beam(Pt(u, x, 0), Pt(u, x, H(u) - .01), .05, .05, f.T); G.beam(Pt(.45, x, .05), Pt(.72, x, H(.72) - .05), .035, .035); G.beam(Pt(.72, x, .05), Pt(.985, x, H(.985) - .07), .035, .035); }
      G.mat(L.PLAIN, .12, { rough: 1.2, metal: .3 }); for (const u of [.45, .72, .985]) { G.beam(Pt(u, -hw, H(u) - .035), Pt(u, hw, H(u) - .035), .05, .05); G.beam(Pt(u, -hw, .025), Pt(u, hw, .025), .05, .05); } G.beam(Pt(.985, -hw, .06), Pt(.985, hw, H(1) - .1), .035, .035, f.T);
      G.mat(L.STEEL, 1, { metal: .9 }); for (const s of [-1, 1]) for (let i = 1; i < 6; i++) { const u = i / 6, a = Pt(u, s * (hw - .07), H(u)), b = Pt(u, s * (hw - .07), H(u) + .007); G.cyl(a, b, .014, .011, 6); } }
    // painted arrows + hazard edge, conforming to the surface
    D.surface(wood ? 'rampArrowsW' : 'rampArrows', 10, 1, (u, v) => Pt(.10 + u * .88, (v - .5) * (R.width - .28), H(.10 + u * .88) + .006)); 
    void V; });
}
