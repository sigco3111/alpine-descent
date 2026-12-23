// The rider, sculpted as signed-distance garments and polygonised once. Everything here is in bind space unless noted.
import * as THREE from 'three';
import { smin, smax, sat, ss, mix, cone, ell, box, profile, noise3, fold, polygonise, autoSkin, rigid, mirrored } from './sdf.js';
import { J, QB, B, toBind } from './rig.js';
const abs = Math.abs, hyp = Math.hypot, TAU = Math.PI * 2;
const pause = () => new Promise(r => setTimeout(r));
const jp = n => [J[n].x, J[n].y, J[n].z];
const SH = jp('upperL'), EL = jp('foreL'), WR = jp('handL'), HP = jp('thighL'), KN = jp('shinL'), AN = jp('footL');
/** param along segment + radial vector in the limb basis. out=[t, c(front), s(outer), r] */
function limbCoord(q, x, y, z, a, b, out) { const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l2 = dx * dx + dy * dy + dz * dz; const t = ((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / l2; const px = x - a[0] - dx * t, py = y - a[1] - dy * t, pz = z - a[2] - dz * t; out[0] = t; out[1] = px * q[6] + py * q[7] + pz * q[8]; out[2] = px * q[0] + py * q[1] + pz * q[2]; out[3] = Math.sqrt(px * px + py * py + pz * pz); return out; }
const basisOf = n => { const m = new THREE.Matrix4().makeRotationFromQuaternion(QB[n]).elements; return [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]]; };
const QU = basisOf('upperL'), QF = basisOf('foreL'), QT = basisOf('thighL'), QS = basisOf('shinL'); const LC = [0, 0, 0, 0];

// ───────────── jacket
const TOR = profile([[.82, .180, .142, .000], [.84, .190, .152, -.001], [.872, .189, .151, -.001], [.895, .181, .144, -.001], [.94, .190, .150, -.003], [1.0, .186, .146, -.004], [1.08, .176, .137, -.004], [1.18, .181, .140, -.004], [1.28, .192, .143, -.008], [1.35, .186, .130, -.014], [1.40, .150, .105, -.020], [1.44, .098, .083, -.018], [1.47, .072, .070, -.014]]);
const SLV = profile([[-.3, .062], [0, .0655], [.3, .0645], [.7, .0605], [1, .0585], [1.35, .057], [1.68, .0535], [1.83, .0465], [1.88, .0455], [1.95, .047], [2.05, .046]]);
export function jacket(x, y, z) { const ax = abs(x);
  // torso
  let d; { const a = TOR(y, 0), b = TOR(y, 1), zz = z - TOR(y, 2), u = ax / a, w = abs(zz) / b, l = Math.sqrt(ax * ax + zz * zz), q = Math.pow(Math.pow(u, 2.35) + Math.pow(w, 2.35), 1 / 2.35); d = l < .01 ? -b : (l - l / q) * .96; d = smax(d, .832 + .036 * ss(.0, .11, z) - y, .012); d = Math.max(d, y - 1.468); d = smax(d, -ell(ax, y, z, 0, .80, 0, .160, .066, .124), .010); }
  const tor = d;
  d = smin(d, cone(ax, y, z, .045, 1.415, -.035, .165, 1.390, -.02, .054, .057), .035);
  // sleeve
  let s, side; { const sx = x < 0 ? -1 : 1; limbCoord(QU, ax, y, z, SH, EL, LC); const t0 = sat(LC[0]), r0 = LC[0] > 1 || LC[0] < 0 ? hyp(ax - mix(SH[0], EL[0], t0), y - mix(SH[1], EL[1], t0), z - mix(SH[2], EL[2], t0)) : LC[3], d0 = r0 - SLV(t0, 0), c0 = LC[1], s0 = LC[2];
    limbCoord(QF, ax, y, z, EL, WR, LC); const t1 = LC[0] < 0 ? 0 : LC[0], tc = Math.min(t1, 1.06), r1 = LC[0] < 0 || LC[0] > 1.06 ? hyp(ax - mix(EL[0], WR[0], tc), y - mix(EL[1], WR[1], tc), z - mix(EL[2], WR[2], tc)) : LC[3], d1 = r1 - SLV(1 + tc, 0);
    s = smin(d0, d1, .02); s = smax(s, (LC[0] - .985) * .25, .006);
    if (s < .03 && s > -.03) { const up = d0 < d1, t = up ? t0 : 1 + t1, r = up ? r0 : r1, c = (up ? c0 : LC[1]) / (r + 1e-4), si = (up ? s0 : LC[2]) / (r + 1e-4), n = noise3(x * 11, y * 11, z * 11 + 5), n2 = noise3(x * 26 + 9, y * 26, z * 26);
      const elb = Math.exp(-((t - 1.02) ** 2) / .055), w = .35 + .65 * sat(c * .9 + .35), cuff = ss(1.45, 1.75, t) * (1 - ss(1.80, 1.86, t)), top = ss(.05, .3, t) * (1 - ss(.55, .8, t));
      s -= (fold(t * 19 + si * 1.1 * sx + n * 2.2) - .55) * .0115 * elb * w + (fold(t * 21 + c * 1.3 * sx + n * 2.6 + 1) - .5) * .0085 * cuff + (fold(t * 9 + si * 2.2 * sx + c + n * 2) - .5) * .005 * top + n2 * .0007;
      s -= .0022 * ss(1.865, 1.88, t); } }
  d = smin(d, s, .042);
  if (d < .03 && d > -.03 && s > -.002) { const n = noise3(x * 7 + 3, y * 7, z * 7), n2 = noise3(x * 20, y * 20 + 7, z * 20), th = Math.atan2(x, z), blo = ss(.89, .915, y) * (1 - ss(.96, 1.06, y));
    const gather = fold(th * 13 + n * 2.6) - .5, pin = Math.exp(-(((y - .895) / .020) ** 2));
    const drag = (fold((y * 1.0 + ax * .62) * 34 + n * 3.4 + (z > 0 ? .7 : 0)) - .5) * ss(1.02, 1.14, y) * (1 - ss(1.30, 1.38, y)) * ss(.04, .12, ax);
    const sag = (fold(y * 46 + Math.sin(th * 2 + 1) * 1.6 + n * 3) - .5) * ss(.89, .94, y) * (1 - ss(1.05, 1.16, y));
    d -= gather * (.0055 * pin + .0035 * blo) + drag * .0085 + sag * .0095 + n2 * .0008 + n * .003;
    d -= .0018 * (1 - ss(.880, .885, y)); // ribbed hem band sits proud
    if (z > 0) { const zz = Math.max(0, .0075 - abs(x + .002)); d -= Math.min(zz, .003) * ss(.84, .85, y); } }
  // collar (hollow, leaning) and dropped hood
  { const cz = z + .012 - (y - 1.45) * .16, l = Math.sqrt(x * x * .94 + cz * cz), th = Math.atan2(ax, cz), R = .0705 + (y - 1.45) * .10, top = 1.497 + .012 * (1 - Math.cos(th)) * .5 - .012 * Math.exp(-((x / .022) ** 2)) * (z > 0 ? 1 : 0); let c = abs(l - R) - .0085; c = smax(c, y - top, .010); c = Math.max(c, 1.40 - y); if (z > 0) c = smax(c, .0035 - abs(x), .004); d = smin(d, c, .016); d = Math.max(d, -Math.max(l - R + .006, 1.455 - y)); }
  { const zz = z + .045, th = Math.atan2(ax, zz), bk = sat((th - .75) / 1.9), n = noise3(x * 14 + 1, y * 14, z * 14), yc = 1.437 + .018 * Math.sin(sat(bk * 1.4) * 2.2) - .004 * bk; const l = Math.sqrt(x * x + zz * zz), R = mix(.098, .092, bk), r = .012 + .021 * Math.sqrt(bk); let hd = hyp((l - R) * .92, (y - yc) * .85) - r; hd = Math.max(hd, (.62 - th) * .1);
    let bag = ell(x, y, z, 0, 1.392, -.142, .118, .088, .046); bag = smax(bag, -ell(x, y, z, 0, 1.475, -.092, .070, .058, .040), .014); hd = smin(hd, bag, .03);
    if (abs(hd) < .02) hd -= (fold(l * 0 + th * 3.2 * (x < 0 ? -1 : 1) + y * 52 + n * 2.6) - .5) * .0085 * bk + n * .003; d = smin(d, hd, .010); }
  return d; }

// ───────────── pants
const LEG = profile([[0, .0865], [.25, .0845], [.6, .0745], [.9, .0655], [1.05, .0645], [1.3, .0635], [1.6, .0585], [1.85, .0585], [1.95, .0625], [2.1, .064]]);
export function pants(x, y, z) { const ax = abs(x), sx = x < 0 ? -1 : 1;
  let d = ell(ax, y, z, 0, .895, -.004, .143, .135, .104); d = smin(d, ell(ax, y, z, .062, .848, -.050, .080, .092, .068), .035); d = smin(d, ell(ax, y, z, 0, .833, -.022, .150, .080, .118), .055); d = smax(d, y - .965, .01); d += .024 * ss(.815, .87, y);
  limbCoord(QT, ax, y, z, HP, KN, LC); const t0 = sat(LC[0]), r0 = hyp(ax - mix(HP[0], KN[0], t0), y - mix(HP[1], KN[1], t0), z - mix(HP[2], KN[2], t0)), c0 = LC[1], s0 = LC[2], d0 = r0 - LEG(t0, 0);
  limbCoord(QS, ax, y, z, KN, AN, LC); const t1 = Math.min(Math.max(LC[0], 0), 1.02), r1 = hyp(ax - mix(KN[0], AN[0], t1), y - mix(KN[1], AN[1], t1), z - mix(KN[2], AN[2], t1)), c1 = LC[1], s1 = LC[2], up = d0 < r1 - LEG(1 + t1, 0);
  // hem flares forward over the tongue and drops at the heel
  let e = r1 - LEG(1 + t1, 0) - .008 * ss(.8, 1, t1) * sat(c1 * 14); let l = smin(d0, e, .022); l = smax(l, (LC[0] - .965 + c1 * .9) * .41, .008);
  if (abs(l) < .035) { const t = up ? t0 : 1 + t1, r = up ? r0 : r1, c = (up ? c0 : c1) / (r + 1e-4), s = (up ? s0 : s1) / (r + 1e-4), n = noise3(x * 8.5, y * 8.5 + 3, z * 8.5), n2 = noise3(x * 22, y * 22, z * 22 + 4);
    const kn = Math.exp(-((t - 1.04) ** 2) / .05), stack = ss(1.55, 1.78, t), th = ss(.1, .3, t) * (1 - ss(.75, .95, t)), sh = ss(1.15, 1.3, t) * (1 - ss(1.55, 1.75, t));
    l -= (fold(t * 20 + s * 1.2 * sx + n * 2.2) - .5) * .0125 * kn * (.25 + .75 * sat(.35 - c)) + (fold(t * 24 + c * 1.4 + s * sx + n * 2.4) - .45) * .0135 * stack + (fold(t * 8.5 + s * 2.4 * sx + n * 2.6) - .5) * .0065 * th + (fold(t * 10 - c * 2 * sx + n * 2.4) - .5) * .0065 * sh + n2 * .0007;
    if (t < 1) { const p = Math.min(ss(.40, .43, t), 1 - ss(.80, .83, t)) * ss(.45, .56, s) * (1 - ss(.985, 1.02, s)); l -= p * (.0095 + .003 * (1 - ss(.50, .515, t))); } }
  d = smin(d, l, .036); if (abs(d) < .03 && l > .0) d -= (fold((y * 1.2 - ax * .9) * 40 + noise3(x * 11, y * 11, z * 11) * 2.4) - .5) * .006;
  return smax(d, .004 - ax - Math.max(0, y - .77) * .5, .005); }

// ───────────── shoe (local to the ankle, sole down, toes +Z, left foot: outer side +X)
const TOP = profile([[-.09, .012], [-.05, .030], [-.01, .026], [.03, .016], [.06, -.006], [.09, -.024], [.13, -.034], [.17, -.040], [.21, -.050]]);
const sole2 = (x, z) => smin(cone(x, 0, z, 0, 0, -.045, .004, 0, .095, .0385, .0515), cone(x, 0, z, .004, 0, .095, -.004, 0, .152, .0515, .0465), .02);
export function shoe(x, y, z) { const o = sole2(x, z); let s = smax(o - .001 + .0015 * ss(-.075, -.060, y), abs(y + .0715) - .0165, .005); s += .0011 * Math.exp(-(((y + .066) / .0018) ** 2));
  const tp = TOP(z, 0), lean = .10 + .20 * ss(.0, .06, z); let u = o + .0045 + Math.max(0, y + .056) * lean; u = smax(u, y - tp, mix(.014, .040, ss(.03, .12, z))); u = Math.max(u, -.075 - y);
  { const cr = Math.exp(-(((y - tp + .010) / .010) ** 2)) * (1 - ss(.02, .05, z)); u -= .0045 * cr; } // padded collar
  u -= .0022 * (1 - ss(.0, .003, y + .040 + abs(z - .155) * .0 - .02 * ss(.13, .19, z))) * ss(.128, .131, z + abs(x) * .25); // toe cap
  const tg = box(x, (y - .020) * .94 + (z - .036) * .34, (z - .036) * .94 - (y - .020) * .34, 0, 0, 0, .027, .040, .0085, .008); u = smin(u, tg, .006);
  return Math.min(smin(s, u, .003), u); }

// ───────────── hand (local to the wrist, fingers -Y, thumb +Z, palm -X)
export const FING = [[.030, .070, .0100], [.0105, .078, .0104], [-.0095, .073, .0100], [-.0285, .057, .0090]];
export function hand(x, y, z) { let d = box(x, y, z, 0, -.052, .001, .0165, .046, .041, .015); d = smin(d, cone(x, y, z, 0, .012, 0, 0, -.02, 0, .0285, .027), .02); d = smin(d, ell(x, y, z, -.010, -.038, .026, .016, .032, .020), .012);
  let f = 1; for (let i = 0; i < 4; i++) { const [fz, L, r] = FING[i], k = -.094 + (i === 3 ? .009 : i === 0 ? .002 : 0), a = L * .46, b = L * .30, c = L * .26, sp = fz * .10; // three phalanges curling to the palm
    const x1 = -a * .26, y1 = k - a * .96, x2 = x1 - b * .62, y2 = y1 - b * .78, x3 = x2 - c * .88, y3 = y2 - c * .47; let q = cone(x, y, z, 0, k + .006, fz, x1, y1, fz + sp, r * 1.12, r); q = smin(q, cone(x, y, z, x1, y1, fz + sp, x2, y2, fz + sp, r, r * .94), .003); q = smin(q, cone(x, y, z, x2, y2, fz + sp, x3, y3, fz + sp, r * .94, r * .86), .003); f = Math.min(f, q); }
  d = smin(d, f, .007); let t = cone(x, y, z, -.006, -.022, .030, -.018, -.056, .056, .0165, .0125); t = smin(t, cone(x, y, z, -.018, -.056, .056, -.030, -.086, .060, .0122, .0098), .004); d = smin(d, t, .010);
  { const q = Math.exp(-(((y + .092) / .010) ** 2)) * ss(.004, .012, x) * (Math.cos(z * 320 - .2) * .5 + .5); d -= .0035 * q; }
  d = smin(d, smax(hyp(x * .92, z) - .0315, abs(y + .003) - .017, .008), .004); // wrist strap
  const pk = smax(hyp(y + .052, z - .001) - .0325, abs(x + .0215) - .0075, .005); return Math.min(d, pk); }

// ───────────── head (local to the head joint)
export const RIM = profile([[-.14, .030], [-.10, .034], [-.06, .046], [-.02, .066], [.03, .092], [.07, .116], [.12, .128]]);
export function face(x, y, z) { const ax = abs(x); let d = ell(x, y, z, 0, .105, -.006, .0755, .092, .093); d = smin(d, ell(ax, y, z, 0, .030, .036, .0555, .062, .056), .03); d = smin(d, ell(ax, y, z, .030, .004, .022, .024, .024, .040), .022); d = smin(d, ell(ax, y, z, 0, -.018, .070, .021, .017, .018), .020); d = smin(d, ell(ax, y, z, .041, .056, .055, .022, .018, .024), .020);
  d = smin(d, ell(ax, y, z, 0, .016, .079, .026, .020, .017), .014); // muzzle
  let n = cone(x, y, z, 0, .082, .088, 0, .046, .1105, .0085, .0105); n = smin(n, ell(ax, y, z, .0115, .0415, .098, .0078, .0072, .011), .006); n = smax(n, -ell(ax, y, z, .0062, .0335, .1035, .0036, .004, .006), .003); d = smin(d, n, .009);
  { const lip = .0245 - ax; const cur = .0148 + ax * ax * 3.2; let up = ell(ax, y, z, 0, cur + .0052, .0935 - ax * ax * 26, .0235, .0050, .0075), lo = ell(ax, y, z, 0, cur - .0066, .0918 - ax * ax * 28, .0195, .0062, .0080); d = smin(d, up, .007); d = smin(d, lo, .007); d += .0016 * Math.exp(-(((y - cur) / .0022) ** 2)) * ss(0, .004, lip) * (z > .07 ? 1 : 0); }
  d = smax(d, -ell(ax, y, z, .034, .081, .101, .021, .013, .016), .012); // sockets (behind goggles)
  let e = ell(ax, y, z, .0785, .056, -.010, .010, .030, .019); e = smax(e, -ell(ax, y, z, .0885, .058, -.006, .0065, .019, .011), .004); d = smin(d, e, .006);
  d = smin(d, cone(x, y, z, 0, -.10, -.030, 0, .035, -.014, .0565, .0545), .022); d = smin(d, cone(ax, y, z, .052, .03, -.03, .012, -.095, .022, .011, .010), .012);
  return d; }
export function helmet(x, y, z) { let d = ell(x, y, z, 0, .108, -.010, .1025, .1125, .1275); const zc = z + .01, th = Math.atan2(abs(x), zc), rim = RIM(z, 0);
  // vents: three crown channels and rear exhausts
  if (d > -.03 && d < .02) { for (const [cx, w] of [[.030, .0085], [.060, .0075]]) for (const [za, zb] of [[.045, .078], [-.030, .018], [-.092, -.052]]) { const q = (abs(x) - cx * (1 - abs(zc) * abs(zc) * 22)) / w, r = Math.max(za - z, z - zb, 0) / w; d += .009 * (1 - ss(.55, 1.25, Math.sqrt(q * q + r * r))) * (y > .1 ? 1 : 0); }
    d -= .0035 * ss(.0, .004, .0115 - abs(y - (.094 + .006 * Math.cos(th)))) * ss(.93, .97, th); // goggle strap
    d -= .0022 * (1 - ss(.0075, .0095, y - rim)); } // rim trim
  d = smin(d, smax(ell(x, y, z, 0, .108, -.008, .1035, .1140, .1290), abs(y - .150 + z * .10) - .010, .006) + .0012, .004);
  d = smax(d, (rim - y) * .82, .006); return d; }
export function goggles(x, y, z, out) { const zz = z + .004, l = Math.sqrt(x * x / (.79 * .79) + zz * zz), th = Math.atan2(abs(x) / .79, zz), h = .0315 - .006 * ss(.75, 1.25, th), yc = .0835 + .001 * th, lo = .013 * Math.exp(-((x / .016) ** 2)), v = (y - yc) / (y > yc ? h : h - lo); if (out) { out[0] = th * (x < 0 ? -1 : 1); out[1] = v; return 0; }
  let r = l - .1085 - .0065 * sat(1 - v * v) * sat(1.35 - th); let d = Math.max(r, .088 - l); d = smax(d, (abs(v) - 1) * h, .008); return smax(d, (th - 1.28) * .09, .008); }
const LOCKS = []; for (let i = 0; i < 31; i++) { const u = i / 30 * 2 - 1, th = Math.PI + u * 1.72, n = noise3(i * 3.7, 1, 2), m = noise3(1, i * 2.3, 5), sx = Math.sin(th), cz = Math.cos(th), back = .5 - .5 * cz, L = mix(.040, .088, back * back) * (1 + .42 * n), z0 = -.012 + cz * .104, y0 = RIM(z0, 0) + .012;
  const x0 = sx * .083, fl = .010 + .026 * back + .020 * m; LOCKS.push([x0, y0, z0, x0 + sx * .006 + n * .006, y0 - L * .55, z0 + cz * .004, x0 * .94 + sx * fl * .6 + n * .012, y0 - L, z0 + cz * fl + m * .004, .0135 + .003 * m, .0115, .0016]); }
export function hair(x, y, z) { let d = smax(ell(x, y, z, 0, .085, -.014, .083, .092, .094), Math.max(y - .115, z - .02), .01); d = smax(d, .012 - y, .01); for (const l of LOCKS) { const a = smin(cone(x, y, z, l[0], l[1], l[2], l[3], l[4], l[5], l[9], l[10]), cone(x, y, z, l[3], l[4], l[5], l[6], l[7], l[8], l[10], l[11]), .004); d = smin(d, a, .0045); } return smax(d, y - .115, .004); }

// ───────────── backpack
export function pack(x, y, z) { const t = sat((y - 1.0) / .32), zc = -.196 - .012 * Math.sin(t * 3), n = noise3(x * 12, y * 12, z * 12); let d = box(x, y, z, 0, 1.155, zc, mix(.128, .108, t), .162, .054, .042); d = smin(d, box(x, y, z, 0, 1.085, zc - .050, .096, .082, .024, .020), .010); d += .0035 * Math.exp(-(((y - 1.235) / .004) ** 2)) * (z < -.18 ? 1 : 0) - n * .0035;
  const cs = Math.exp(-(((abs(x) - .088) / .011) ** 2)); d -= .0035 * cs; d += .006 * Math.exp(-(((y - 1.205) / .02) ** 2)) * cs; return d; }

// ───────────── helpers for thin parametric parts
export function tube(pts, rx, ry, { n = 8, up = null, m = 0, closed = false } = {}) { const P = [], N = [], I = [], S = pts.length, T = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(); let last = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < S; i++) { const p = pts[i]; T.subVectors(pts[closed ? (i + 1) % S : Math.min(i + 1, S - 1)], pts[closed ? (i - 1 + S) % S : Math.max(i - 1, 0)]).normalize(); Y.copy(up ? up[i] : last).addScaledVector(T, -T.dot(up ? up[i] : last)); if (Y.lengthSq() < 1e-6) Y.set(T.y, -T.x, .01); Y.normalize(); last = Y.clone(); X.crossVectors(Y, T);
    const e = !closed && (i === 0 || i === S - 1) ? .55 : 1; for (let k = 0; k < n; k++) { const a = k / n * TAU, c = Math.cos(a), s = Math.sin(a); const sc = Math.sign(c) * Math.pow(abs(c), .6), sn = Math.sign(s) * Math.pow(abs(s), .6); P.push(p.x + (X.x * sc * rx + Y.x * sn * ry) * e, p.y + (X.y * sc * rx + Y.y * sn * ry) * e, p.z + (X.z * sc * rx + Y.z * sn * ry) * e); const nx = c / rx, ny = s / ry, l = hyp(nx, ny); N.push((X.x * nx + Y.x * ny) / l, (X.y * nx + Y.y * ny) / l, (X.z * nx + Y.z * ny) / l); } }
  const R = closed ? S : S - 1; for (let i = 0; i < R; i++) for (let k = 0; k < n; k++) { const a = i * n + k, b = i * n + (k + 1) % n, c = (i + 1) % S * n + k, d = (i + 1) % S * n + (k + 1) % n; I.push(a, b, c, b, d, c); }
  if (!closed) for (const [o, f] of [[0, 1], [(S - 1) * n, 0]]) for (let k = 1; k < n - 1; k++) f ? I.push(o, o + k + 1, o + k) : I.push(o, o + k, o + k + 1);
  return { position: new Float32Array(P), normal: new Float32Array(N), ao: new Float32Array(P.length / 3).fill(.92), index: new Uint32Array(I), m }; }
const spline = (pts, n) => new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))).getPoints(n);
export function setData(m, fn) { const N = m.position.length / 3; m.data = new Float32Array(N * 4); for (let i = 0; i < N; i++) { const r = fn(m.position[i * 3], m.position[i * 3 + 1], m.position[i * 3 + 2]); m.data[i * 4] = r[0]; m.data[i * 4 + 1] = r[1]; m.data[i * 4 + 2] = r[2]; m.data[i * 4 + 3] = r[3] ?? 0; } return m; }
export function merge(list) { let n = 0, q = 0; for (const m of list) { n += m.position.length / 3; q += m.index.length; } const P = new Float32Array(n * 3), N = new Float32Array(n * 3), D = new Float32Array(n * 4), M = new Float32Array(n * 2), SI = new Uint8Array(n * 4), SW = new Float32Array(n * 4), I = new Uint32Array(q); let v = 0, i = 0;
  for (const m of list) { const c = m.position.length / 3; P.set(m.position, v * 3); N.set(m.normal, v * 3); if (m.data) D.set(m.data, v * 4); for (let k = 0; k < c; k++) { M[(v + k) * 2] = m.ao[k]; M[(v + k) * 2 + 1] = m.m ?? 0; } SI.set(m.skinIndex, v * 4); SW.set(m.skinWeight, v * 4); for (let k = 0; k < m.index.length; k++) I[i + k] = m.index[k] + v; v += c; i += m.index.length; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('aData', new THREE.BufferAttribute(D, 4)); g.setAttribute('aM', new THREE.BufferAttribute(M, 2)); g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(SI, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(SW, 4)); g.setIndex(new THREE.BufferAttribute(I, 1)); return g; }
/** copy weights from the nearest vertex of `src` */
function borrow(m, src) { const N = m.position.length / 3, S = src.position.length / 3; m.skinIndex = new Uint8Array(N * 4); m.skinWeight = new Float32Array(N * 4); for (let i = 0; i < N; i++) { let b = 0, bd = 1e9; const x = m.position[i * 3], y = m.position[i * 3 + 1], z = m.position[i * 3 + 2]; for (let j = 0; j < S; j++) { const d = (src.position[j * 3] - x) ** 2 + (src.position[j * 3 + 1] - y) ** 2 + (src.position[j * 3 + 2] - z) ** 2; if (d < bd) { bd = d; b = j; } } for (let k = 0; k < 4; k++) { m.skinIndex[i * 4 + k] = src.skinIndex[b * 4 + k]; m.skinWeight[i * 4 + k] = src.skinWeight[b * 4 + k]; } } return m; }
const grad = (f, x, y, z, e, o) => o.set(f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)).normalize();
const at = (f, bone) => { const j = J[bone]; return (x, y, z) => f(x - j.x, y - j.y, z - j.z); };

export async function buildBody(q = 1) { const parts = {}, H = at(helmet, 'head'), F = at(face, 'head');
  const seg = (a, b, r1, r2) => [...a, ...b, r1, r2], mir = a => [-a[0], a[1], a[2]];
  // jacket
  const jk = polygonise(jacket, [-.56, .775, -.24, .56, 1.54, .20], .0112 / q, { ao: (x, y, z) => Math.min(jacket(x, y, z), pack(x, y, z), cone(x, y, z, 0, 1.45, -.02, 0, 1.6, 0, .058, .08)) }); await pause();
  const torsoBones = [{ i: B.hips, segs: [seg([-.06, .87, 0], [.06, .87, 0], .115, .115), seg([-.06, .78, 0], [.06, .78, 0], .118, .118)] }, { i: B.spine1, segs: [seg([-.06, 1.02, 0], [.06, 1.02, 0], .125, .125)] }, { i: B.spine2, segs: [seg([-.06, 1.15, 0], [.06, 1.15, 0], .125, .125)] }, { i: B.chest, segs: [seg([-.07, 1.29, -.01], [.07, 1.29, -.01], .122, .122), seg([-.04, 1.40, -.02], [.04, 1.40, -.02], .085, .085), seg([0, 1.44, -.02], [0, 1.47, -.02], .085, .085)] }];
  const armBones = S => { const f = S === 'L' ? a => a : mir; return [{ i: B['clav' + S], segs: [seg(f([.07, 1.41, -.02]), f([.15, 1.40, -.02]), .062, .062)] }, { i: B['upper' + S], segs: [seg(f(SH), f(EL), .070, .056)] }, { i: B['fore' + S], segs: [seg(f(EL), f(WR), .056, .046)] }]; };
  autoSkin(jk, [...torsoBones, ...armBones('L'), ...armBones('R'), { i: B.hood, segs: [seg([-.05, 1.39, -.155], [.05, 1.39, -.155], .05, .05)] }, ...['L', 'R'].map(S => ({ i: B['thigh' + S], segs: [seg(S === 'L' ? HP : mir(HP), S === 'L' ? KN : mir(KN), .106, .085)] }))], .020, 8, (i, x, y, z) => i === B.thighL || i === B.thighR ? .02 + .98 * ss(-.03, .07, z) : 1);
  setData(jk, (x, y, z) => { const ax = abs(x), up = limbCoord(QU, ax, y, z, SH, EL, LC), t0 = up[0], c0 = up[1], s0 = up[2], r0 = up[3]; limbCoord(QF, ax, y, z, EL, WR, LC); const arm = ax > .135; const e = ss(.9, 1.1, t0 > .9 ? t0 + Math.max(LC[0], 0) : t0); return [arm ? mix(Math.min(t0, 1.1), 1 + LC[0], e) : -1 + sat(t0 + .3) * .3, mix(c0, LC[1], e) / .06, mix(s0, LC[2], e) / .06, .35 * (1 - ss(.86, 1.02, y)) * (ax < .22 ? 1 : 0) + .6 * ss(1.36, 1.44, y) * ss(-.05, -.13, z) + (arm ? .22 : .10)]; });
  // zipper pull, drawcords, chest tab and backpack harness ride on the jacket surface
  const extras = [], n = new THREE.Vector3(), onSurf = (p, off) => { for (let i = 0; i < 5; i++) { const d = jacket(p.x, p.y, p.z) - off; grad(jacket, p.x, p.y, p.z, .012, n); p.addScaledVector(n, -d * .9); } return n.clone(); };
  for (const s of [1, -1]) { const pts = spline([[.050 * s, 1.335, -.150], [.072 * s, 1.405, -.115], [.104 * s, 1.462, -.045], [.108 * s, 1.445, .040], [.102 * s, 1.36, .105], [.104 * s, 1.24, .135], [.125 * s, 1.13, .128], [.165 * s, 1.07, .07], [.178 * s, 1.045, -.02], [.150 * s, 1.03, -.11], [.105 * s, 1.03, -.150]], 46), ups = pts.map(p => onSurf(p, .0090)); for (let k = 0; k < 2; k++) for (let i = 1; i < pts.length - 1; i++) pts[i].lerp(pts[i - 1].clone().add(pts[i + 1]).multiplyScalar(.5), .5);
    const lower = tube(pts, .0225, .0050, { up: ups, n: 10, m: 1 }); for (let i = 0; i <= 46; i++) { const k = i > 31 ? .48 : 1; if (k < 1) for (let j = 0; j < 10; j++) { const o = (i * 10 + j) * 3; lower.position[o] = mix(pts[i].x, lower.position[o], k); lower.position[o + 1] = mix(pts[i].y, lower.position[o + 1], k); lower.position[o + 2] = mix(pts[i].z, lower.position[o + 2], k); } } extras.push(lower);
    const cord = spline([[.020 * s, 1.468, .072], [.024 * s, 1.44, .098], [.027 * s, 1.40, .118], [.028 * s, 1.345, .134]], 10); cord.forEach(p => onSurf(p, .004)); extras.push(tube(cord, .0024, .0024, { n: 6, m: 2 })); const tip = cord.at(-1); extras.push(tube([tip.clone(), tip.clone().add(new THREE.Vector3(0, -.018, .003))], .0036, .0036, { n: 7, m: 3 })); }
  { const st = spline([[-.10, 1.265, .13], [-.05, 1.262, .15], [0, 1.262, .15], [.05, 1.262, .15], [.10, 1.265, .13]], 14), ups = st.map(p => onSurf(p, .0085)); extras.push(tube(st, .0095, .0028, { up: ups, n: 8, m: 1 })); const bk = [new THREE.Vector3(-.018, 1.262, 0), new THREE.Vector3(.018, 1.262, 0)]; bk.forEach(p => { p.z = st[7].z + .004; }); extras.push(tube(bk, .0125, .0055, { up: [new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, 1)], n: 8, m: 3 })); }
  { const p = new THREE.Vector3(-.002, 1.425, .12); onSurf(p, .006); extras.push(tube([p.clone(), p.clone().add(new THREE.Vector3(0, -.026, .005))], .0042, .0018, { n: 6, m: 3, up: [new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, 1)] })); }
  for (const e of extras) { borrow(e, jk); setData(e, (x, y) => [0, 0, 0, e.m === 2 || (e.m === 3 && y < 1.36 && y > 1.30) ? 1.2 : .05]); }
  parts.jacket = merge([jk, ...extras]); await pause();
  // pants
  const pt = polygonise(pants, [-.27, .055, -.17, .27, .975, .26], .0110 / q, { ao: (x, y, z) => Math.min(pants(x, y, z), jacket(x, y, z)) }); await pause();
  const legB = S => { const f = S === 'L' ? a => a : mir; return [{ i: B['thigh' + S], segs: [seg(f([.095, .84, .01]), f(KN), .088, .062)] }, { i: B['shin' + S], segs: [seg(f(KN), f(AN), .062, .056)] }]; };
  autoSkin(pt, [{ i: B.hips, segs: [seg([-.07, .92, -.01], [.07, .92, -.01], .105, .105), seg([-.07, .825, -.055], [.07, .825, -.055], .098, .098)] }, ...legB('L'), ...legB('R')], .015, 6);
  { const I = pt.skinIndex, W = pt.skinWeight; for (let v = 0; v < I.length / 4; v++) { const x = pt.position[v * 3], y = pt.position[v * 3 + 1]; if (y > .8) continue; let t = 0; for (let k = 0; k < 4; k++) { const wrong = x > 0 ? (I[v * 4 + k] === B.thighR || I[v * 4 + k] === B.shinR) : (I[v * 4 + k] === B.thighL || I[v * 4 + k] === B.shinL); if (wrong) W[v * 4 + k] *= ss(.6, .8, y) * .5; t += W[v * 4 + k]; } if (t < 1e-4) { I[v * 4] = x > 0 ? B.thighL : B.thighR; W[v * 4] = t = 1; } for (let k = 0; k < 4; k++) W[v * 4 + k] /= t; } } // no weight bleed between legs
  setData(pt, (x, y, z) => { const ax = abs(x), u = limbCoord(QT, ax, y, z, HP, KN, LC), t0 = u[0], c0 = u[1], s0 = u[2]; limbCoord(QS, ax, y, z, KN, AN, LC); const e = ss(.88, 1.12, t0 > .88 ? t0 + Math.max(0, LC[0]) : t0); return [mix(Math.min(t0, 1.1), 1 + LC[0], e), mix(c0, LC[1], e) / .07, mix(s0, LC[2], e) / .07, .22 * ss(1.1, 1.5, 1 + LC[0]) + .06]; });
  parts.pants = merge([pt]); await pause();
  // shoes
  const mkShoe = () => { const s = setData(polygonise(shoe, [-.068, -.096, -.098, .072, .070, .215], .0058 / q), (x, y, z) => [x, y, z, 0]); s.m = 0; const xs = [s]; for (let i = 0; i < 6; i++) { const z = .046 + i * .0145, w = .021 + i * .0012, hh = u => { let y = .06; for (let k = 0; k < 30; k++) y -= Math.max(.0004, shoe(u, y, z) * .8); return y; }; for (const c of [1, -1]) { const p = []; for (let k = 0; k <= 8; k++) { const u = (k / 8 * 2 - 1) * w; p.push(new THREE.Vector3(u, hh(u) + .0028 + (c > 0 ? .0016 * (1 - (u / w) ** 2) : 0), z + c * (k / 8 - .5) * .013 + (abs(k - 4) === 4 ? 0 : 0))); } xs.push(tube(p, .0032, .0019, { n: 6, m: 1 })); } }
    for (const c of [1, -1]) { const lp = spline([[0, .036, .054], [.018 * c, .046, .066], [.034 * c, .034, .066], [.026 * c, .022, .062], [.004 * c, .030, .058]], 14); xs.push(tube(lp, .0024, .0017, { n: 5, m: 1 })); const tl = spline([[0, .034, .055], [.012 * c, .030, .070], [.022 * c, .012, .080]], 8); xs.push(tube(tl, .0022, .0016, { n: 5, m: 1 })); }
    for (const e of xs) if (!e.data) setData(e, (x, y, z) => [x, y, z, 0]); return xs; };
  { const L = mkShoe(), R = L.map(mirrored), all = []; for (const [S, l] of [['L', L], ['R', R]]) for (const m of l) { const loc = m.position.slice(); toBind(m, 'foot' + S); const N = loc.length / 3; m.skinIndex = new Uint8Array(N * 4); m.skinWeight = new Float32Array(N * 4); for (let i = 0; i < N; i++) { const w = ss(.085, .150, loc[i * 3 + 2]); m.skinIndex[i * 4] = B['foot' + S]; m.skinIndex[i * 4 + 1] = B['toe' + S]; m.skinWeight[i * 4] = 1 - w; m.skinWeight[i * 4 + 1] = w; } all.push(m); } parts.shoes = merge(all); } await pause();
  // gloves
  { const L = setData(polygonise(hand, [-.075, -.20, -.055, .035, .030, .085], .0048 / q), (x, y, z) => [x, y, z, 0]), R = mirrored(L), all = []; for (const [S, m] of [['L', L], ['R', R]]) { const loc = m.position.slice(), N = loc.length / 3; toBind(m, 'hand' + S); m.skinIndex = new Uint8Array(N * 4); m.skinWeight = new Float32Array(N * 4); for (let i = 0; i < N; i++) { const z = loc[i * 3 + 2], w = ss(-.080, -.112, loc[i * 3 + 1]) * (1 - ss(.044, .050, z)); m.skinIndex[i * 4] = B['hand' + S]; m.skinIndex[i * 4 + 1] = B['fingers' + S]; m.skinWeight[i * 4] = 1 - w; m.skinWeight[i * 4 + 1] = w; } all.push(m); } parts.gloves = merge(all); } await pause();
  // head
  { const cut = (x, y, z) => smax(face(x, y, z), y - RIM(z, 0) - .022, .004), hd = polygonise(cut, [-.10, -.10, -.11, .10, .16, .135], .0049 / q, { ao: (x, y, z) => Math.min(face(x, y, z), helmet(x, y, z), z > .02 ? goggles(x, y, z) : 1, jacket(x, y + J.head.y, z + J.head.z)), aoScale: .5 }); setData(hd, (x, y, z) => [x, y, z, 0]); toBind(hd, 'head');
    autoSkin(hd, [{ i: B.head, segs: [seg([0, 1.60, .01], [0, 1.66, .01], .085, .09), seg([0, 1.525, .05], [0, 1.53, .08], .04, .04)] }, { i: B.neck, segs: [seg([0, 1.45, -.02], [0, 1.52, -.01], .055, .055)] }], .012, 6); parts.head = merge([hd]); await pause();
    const hr = polygonise(hair, [-.13, -.06, -.16, .13, .13, .05], .0056 / q, { aoScale: .5 }); setData(hr, (x, y, z) => [x, y, z, ss(.05, -.03, y) * 1.0]); toBind(hr, 'head'); rigid(hr, B.head); parts.hair = merge([hr]); await pause();
    const hl = polygonise(helmet, [-.115, .02, -.15, .115, .235, .15], .0058 / q, { ao: helmet, aoScale: .35 }); setData(hl, (x, y, z) => [x, y, z, 0]); const list = [hl], g = polygonise(goggles, [-.10, .035, .0, .10, .13, .13], .0040 / q, { aoScale: .3 }), o = [0, 0]; g.m = 1; setData(g, (x, y, z) => { goggles(x, y, z, o); return [o[0], o[1], z, 0]; }); list.push(g);
    for (const s of [1, -1]) for (const z0 of [.030, -.040]) { const st = spline([[.092 * s, RIM(z0, 0) + .02, z0], [.088 * s, .050, z0 * .6 + .005], [.080 * s, .022, .010], [.060 * s, -.012, .030], [.030 * s, -.036, .048], [0, -.041, .054]], 18), ups = st.map(p => { grad(face, p.x, p.y, p.z, .01, n); for (let k = 0; k < 4; k++) { const d = face(p.x, p.y, p.z) - .003; if (p.y < .055) p.addScaledVector(n, -d); } return n.clone(); }); const t = tube(st, .0075, .0014, { up: ups, n: 8, m: 2 }); setData(t, (x, y, z) => [x, y, z, 0]); list.push(t); }
    for (const m of list) { toBind(m, 'head'); rigid(m, B.head); } parts.helmet = merge(list); } await pause();
  // backpack
  { const bp = polygonise(pack, [-.15, .98, -.30, .15, 1.34, -.12], .0094 / q, { ao: (x, y, z) => Math.min(pack(x, y, z), jacket(x, y, z)) }); setData(bp, (x, y, z) => [x, y, z, 0]); rigid(bp, B.pack); const list = [bp];
    for (const [p, a] of [[[-.09, 1.247, -.262], 1], [[.075, 1.158, -.283], 1]]) { const t = tube([new THREE.Vector3(...p), new THREE.Vector3(p[0] + .004, p[1] - .034, p[2] - .004)], .0035, .0022, { n: 6, m: 3 }); setData(t, () => [0, 0, 0, .8]); rigid(t, B.pack); list.push(t); }
    { const t = tube(spline([[-.03, 1.312, -.16], [-.024, 1.338, -.165], [0, 1.345, -.167], [.024, 1.338, -.165], [.03, 1.312, -.16]], 12), .0085, .0035, { n: 8, m: 1 }); setData(t, () => [0, 0, 0, 0]); rigid(t, B.pack); list.push(t); }
    parts.pack = merge(list); }
  return parts; }
