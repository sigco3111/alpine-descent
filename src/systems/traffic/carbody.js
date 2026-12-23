// Road-car body: smooth lower body + greenhouse field, plus the standard panel/lamp/glass definitions.
import { Shell, curve, smax, smin, clamp, mix, sstep, poly } from './sdf.js';
import { uvIn } from './layout.js';
const T = (g, f) => { g.thin = f.thin; return g; };
export const front = (f, zmin) => T((x, y, z) => Math.max(f(x, y), zmin - z), f), rear = (f, zmax) => T((x, y, z) => Math.max(f(x, y), z - zmax), f), side = (f, xmin = .35) => T((x, y, z) => Math.max(f(z, y), xmin - x), f), top = (f, ymin) => T((x, y, z) => Math.max(f(x, z), ymin - y), f);
export function field(c) {
  const T = curve(c.top, c.topBlur ?? .06), Pl = curve(c.plan, .08), S = curve(c.sect, .025), Nz = curve(c.nose, c.noseBlur ?? .025), Tz = curve(c.tail, .025), B = c.bot, { crown = .07, hoodK = .12, noseK = .3, noseK4 = 0, tailK = .15, k = {} } = c, kS = k.shoulder ?? .09, kN = k.nose ?? .12, kT = k.tail ?? .08, kB = k.bot ?? .06, G = c.gh, sideAdd = c.sideAdd, topAdd = c.topAdd;
  let gP, gR, gW, gB; if (G) { gP = curve(G.plan, .08); gR = curve(G.roof, G.roofBlur ?? .06); gW = curve(G.ws, .03); gB = G.rw && curve(G.rw, .03); }
  const F = (x, y, z) => { x = Math.abs(x); const x2 = x * x; let w = Pl(z) - S(y); if (sideAdd) w += sideAdd(y, z); const zz = z + hoodK * x2; let t = T(zz) - crown * x2; if (topAdd) t += topAdd(x, z); const st = T.d(zz), sn = Nz.d(y);
    let d = smax(x - w, (y - t) / Math.sqrt(1 + st * st), kS); d = smax(d, (z - Nz(y) + noseK * x2 + noseK4 * x2 * x2) / Math.sqrt(1 + sn * sn), kN); d = smax(d, Tz(y) + tailK * x2 - z, kT); d = smax(d, B - y, kB);
    if (G) { const h = y - G.y0, sr = gR.d(z), sw = gW.d(y); let g = smax(x - gP(z) + G.tumble * h + G.barrel * h * h, (y - gR(z + (G.roofK ?? .05) * x2) + (G.crown ?? .06) * x2) / Math.sqrt(1 + sr * sr), G.kSide ?? .09); g = smax(g, (z - gW(y) + G.wsK * x2) / Math.sqrt(1 + sw * sw), G.kWs ?? .06); if (gB) { const sb = gB.d(y); g = smax(g, (gB(y) + (G.rwK ?? .15) * x2 - z) / Math.sqrt(1 + sb * sb), G.kRw ?? .08); } g = smax(g, G.y0 - .16 - y, .03); g = smax(g, Tz(y) + tailK * x2 - z + .012, .05); d = smin(d, g, G.kBelt ?? .035); }
    return d; };
  F.ws = (x, y, z) => gW ? (z - gW(y) + G.wsK * x * x) / Math.sqrt(1 + gW.d(y) ** 2) + mix(.075, 0, sstep(G.y0 - .02, G.y0 + .16, y)) * -1 : 0; F.rw = (x, y, z) => gB ? (gB(y) + (G.rwK ?? .15) * x * x - z) / Math.sqrt(1 + gB.d(y) ** 2) : 0;
  return F; }
const march = (f, a, b) => { let fa = f(a); const n = 60; for (let i = 1; i <= n; i++) { const t = mix(a, b, i / n), v = f(t); if (v < 0) { let lo = mix(a, b, (i - 1) / n), hi = t; for (let q = 0; q < 14; q++) { const m = (lo + hi) / 2; f(m) < 0 ? hi = m : lo = m; } return hi; } fa = v; } return b; };
/** surface probes for attaching parts */
export const probes = (F, c) => ({ sx: (y, z) => march(x => F(x, y, z), 1.6, 0), fz: (x, y) => march(z => F(x, y, z), c.z1 + .3, 0), rz: (x, y) => march(z => F(x, y, z), c.z0 - .3, 0), ty: (x, z) => march(y => F(x, y, z), 3.6, 0) });

export function defs(lod, o = {}) { const near = !lod; return { paint: { mat: 'paint' }, paint2: { mat: 'paint2' }, under: { mat: 'under' }, arch: { skip: true, lip: .05 }, drop: { skip: true },
  glass: near ? { mat: 'glass', group: 'glass', off: -.004, wall: 'rubber' } : { mat: 'glassO' }, glassP: near ? { mat: 'glassP', group: 'glass', off: -.003, wall: 'rubber' } : { mat: 'glassO' }, frit: { mat: 'gloss', off: near ? -.0035 : 0, wall: 'rubber' }, black: { mat: 'gloss', off: near ? -.001 : 0, wall: 'gap' }, blackout: { mat: 'plastic', off: near ? .003 : 0, wall: 'plastic' }, trim: { mat: 'plastic', off: near ? .005 : 0 }, chrome: { mat: 'chrome', off: near ? .007 : 0 },
  gap: { mat: 'gap', off: -.012, wall: 'gap', ao: .3 }, crease: { mat: 'gap', off: -.006, wall: 'gap' }, lamp: near ? { mat: 'lampDark', off: -(o.lampDepth ?? .075), wall: 'lampBowl', cover: { mat: 'glassL', off: -.001, group: 'glass' } } : { mat: 'lampFar' }, tail: { mat: 'tail', off: near ? -.003 : 0, wall: 'gap' }, brake: { mat: 'brake', off: near ? -.003 : 0, wall: 'gap' }, indL: { mat: 'indL', off: near ? -.003 : 0, wall: 'gap' }, reverse: { mat: 'white', off: near ? -.003 : 0, wall: 'gap' }, drl: { mat: 'drl', off: near ? -.004 : 0, wall: 'gap' }, refl: { mat: 'redrefl', off: near ? -.002 : 0, wall: 'gap' },
  grille: { mat: 'gap', off: near ? -.055 : 0, wall: 'plastic' }, honey: { mat: 'plasticL', off: near ? -.028 : 0, wall: 'gloss', uv: (x, y) => { const u = x * 4.2, v = y * 8.4; return uvIn('honey', .04 + (u - Math.floor(u)) * 0 + clamp(x + .5, 0, 1) * .92, .04 + clamp((y - .15) / .5, 0, 1) * .92); } }, slat: { mat: 'plastic', off: near ? -.01 : 0, wall: 'plastic' }, slatC: { mat: 'chrome', off: near ? -.004 : 0, wall: 'chrome' }, plateRecess: { mat: 'plastic', off: near ? -.02 : 0, wall: 'paint' }, ...o.defs }; }
export const aoGround = (x, y, z, n) => (n[1] < -.3 ? .35 : 1) * mix(.5, 1, sstep(-.05, .55, y + n[1] * .25));

/** mesh + cut + emit. wheels:[{z,y,R}] */
export function buildShell(out, c, lod, cuts) { const F = c.F ?? (c.F = field(c)), h = (c.h ?? [.034, .08, .15])[lod] * (lod ? 1 : 1.45) /* normals are analytic: silhouettes hold at this pitch */, s = new Shell(F, [0, c.bot - .06, c.z0 - .06, c.hw + .08, c.H + .06, c.z1 + .06], h); s.fineCuts = !lod;
  for (const w of c.arches ?? []) s.cut((x, y, z) => Math.max(Math.hypot(z - w.z, y - w.y) - w.R, (w.x ?? .5) - x), 'arch');
  s.cut((x, y, z) => y - (c.bot + .035), 'under', ['paint']);
  cuts(s); s.emit(out, defs(lod, c), { aoFn: aoGround }); return s; }
