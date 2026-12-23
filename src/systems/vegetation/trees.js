// Tree/log geometry builders. Attributes: position, normal, uv, aFol(ao, flex, phase, bark?).
import * as THREE from 'three';
import { rng, clamp, lerp, smoothstep } from '../../core/rng.js';
import { rect } from './atlas.js';

class Geo { constructor() { this.p = []; this.n = []; this.u = []; this.f = []; this.i = []; }
  v(p, n, u, v, ao, fl, ph, k) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.u.push(u, v); this.f.push(ao, fl, ph, k); return this.p.length / 3 - 1; }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); const nn = new Int8Array(this.n.length); for (let i = 0; i < nn.length; i++) nn[i] = clamp(this.n[i], -1, 1) * 127; const n4 = new Int8Array(nn.length / 3 * 4); for (let i = 0; i < nn.length / 3; i++) { n4[i * 4] = nn[i * 3]; n4[i * 4 + 1] = nn[i * 3 + 1]; n4[i * 4 + 2] = nn[i * 3 + 2]; } g.setAttribute('normal', new THREE.BufferAttribute(n4, 4, true));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); const f = new Uint8Array(this.f.length); for (let i = 0; i < f.length; i++) f[i] = clamp(this.f[i], 0, 1) * 255; g.setAttribute('aFol', new THREE.BufferAttribute(f, 4, true)); g.setIndex(this.i); return g; } }
const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);

function tube(g, pts, rads, sides, r, vPer, ao = () => 1, flex = () => 0) { // bark tube, uv rows mirrored so the strip tiles
  const [u0, v0, u1, v1] = rect(r); let acc = 0, base = -1; const t = V(), s = V(), b = V();
  for (let k = 0; k < pts.length; k++) { t.copy(pts[Math.min(k + 1, pts.length - 1)]).sub(pts[Math.max(k - 1, 0)]).normalize(); s.crossVectors(t, Math.abs(t.y) > .95 ? V(1, 0, 0) : UP).normalize(); b.crossVectors(s, t);
    if (k) acc += pts[k].distanceTo(pts[k - 1]) / vPer; const m = acc % 2, vv = lerp(v0, v1, m > 1 ? 2 - m : m), first = g.p.length / 3;
    for (let a = 0; a <= sides; a++) { const an = a / sides * Math.PI * 2, ca = Math.cos(an), sa = Math.sin(an), n = V(s.x * ca + b.x * sa, s.y * ca + b.y * sa, s.z * ca + b.z * sa); g.v(pts[k].clone().addScaledVector(n, rads[k]), n, lerp(u0, u1, 1 - Math.abs(a / sides * 2 - 1)), vv, ao(k), flex(k), 0, 1); }
    if (base >= 0) for (let a = 0; a < sides; a++) { const q = base + a, w = first + a; g.i.push(q, w, q + 1, q + 1, w, w + 1); } base = first; } }

const _o = V();
// card strip following pts; `fold` drops the edges -> inverted V section; shade = crown centre for spherical normals
function strip(g, pts, upv, w0, r, o) { const [u0, v0, u1, v1] = rect(r), n = pts.length - 1, cols = o.fold ? 3 : 2; let base = -1; const t = V(), s = V(), up = V();
  for (let k = 0; k <= n; k++) { const f = k / n; t.copy(pts[Math.min(k + 1, n)]).sub(pts[Math.max(k - 1, 0)]).normalize(); s.crossVectors(t, upv).normalize(); up.crossVectors(s, t).normalize(); const first = g.p.length / 3;
    for (let c = 0; c < cols; c++) { const e = c / (cols - 1) * 2 - 1, p = pts[k].clone(); if (o.hang) p.addScaledVector(s, o.hangSide * .0).add(V(0, e < 0 ? -w0 : 0, 0)); else p.addScaledVector(s, e * w0 * .5).addScaledVector(up, (o.fold ? (1 - Math.abs(e)) : .5) * w0 * (o.fold ?? 0)); // V fold
      _o.copy(p); _o.y = (_o.y - o.cy(p.y)) ; const nn = _o.clone().normalize().multiplyScalar(o.sph).addScaledVector(o.hang ? s : up, 1 - o.sph).addScaledVector(s, e * .25).normalize();
      const uu = lerp(u0, u1, f), vv = o.hang ? (e < 0 ? v0 : v1) : lerp(v0, v1, (e + 1) / 2); const ao = clamp(o.ao(p, f), .08, 1); g.v(p, nn, uu, vv, ao, clamp(o.flex * (.15 + f), 0, 1), o.ph, 0); }
    if (base >= 0) for (let c = 0; c < cols - 1; c++) { const q = base + c, w = first + c; g.i.push(q, q + 1, w, q + 1, w + 1, w); } base = first; } }

/** species parameter sets; all native sizes in metres */
export const SPECIES = {
  spruceTall: { H: 26, base: .2, R: 3.3, gap: .5, per: 5, e0: [-.42, .75], droop: -.35, up: .55, card: ['spruceA', 'spruceB'], hang: .85, wid: .46, shape: h => Math.pow(1 - h, .8) * (1 - .25 * smoothstep(.35, 0, h)), tr: .3, dead: 26, sph: .55 },
  spruceOpen: { H: 19, base: .025, R: 3.9, gap: .46, per: 5, e0: [-.3, .8], droop: -.4, up: .6, card: ['spruceA', 'spruceB'], hang: .8, wid: .46, shape: h => Math.pow(1 - h, .86), tr: .29, dead: 0, sph: .6 },
  spruceYoung: { H: 6.5, base: .02, R: 1.75, gap: .27, per: 5, e0: [.0, .85], droop: -.15, up: .35, card: ['spruceA', 'spruceB'], hang: .3, wid: .5, shape: h => Math.pow(1 - h, .92), tr: .09, dead: 0, sph: .6 },
  larchA: { H: 23, base: .16, R: 3.4, gap: .56, per: 4, e0: [-.12, .6], droop: -.3, up: .5, card: ['larch'], hang: 0, wid: .5, shape: h => Math.pow(1 - h, .72) * (.75 + .25 * Math.sin(h * 21)), tr: .28, dead: 12, sph: .5, trans: 1 },
  larchB: { H: 15, base: .06, R: 3.2, gap: .5, per: 4, e0: [-.05, .7], droop: -.25, up: .45, card: ['larch'], hang: 0, wid: .52, shape: h => Math.pow(1 - h, .78), tr: .22, dead: 3, sph: .5, trans: 1 },
  arollaA: { H: 17, base: .13, R: 2.7, gap: .5, per: 5, e0: [-.12, .9], droop: -.2, up: .95, card: ['arolla'], hang: 0, wid: .62, shape: h => Math.pow(1 - h * h, .7) * (.8 + .2 * Math.sin(h * 17 + 1)), tr: .33, dead: 8, sph: .6, blob: 1 },
  arollaB: { H: 11, base: .05, R: 2.3, gap: .44, per: 5, e0: [0, .9], droop: -.12, up: .85, card: ['arolla'], hang: 0, wid: .64, shape: h => Math.pow(1 - h * h, .8) * (.78 + .22 * Math.sin(h * 14 + 4)), tr: .27, dead: 2, sph: .6, blob: 1 },
  birch: { H: 14, broad: 'birch', bark: 'birchBark', crown: [.62, 3.1, 5.1], n: 430, card: 1.2, tr: .16, limbs: 11, droop: .55, trans: 1 },
  maple: { H: 13, broad: 'maple', bark: 'bark', crown: [.6, 4.7, 4.7], n: 560, card: 1.45, tr: .34, limbs: 9, droop: .15, trans: 1 },
};
export function buildTree(name, seed, lod) { const S = SPECIES[name], g = new Geo(), R = rng(seed), rnd = (a, b) => a + (b - a) * R(); return (S.broad ? broad : conifer)(g, S, R, rnd, lod).build(); }

function conifer(g, S, R, rnd, lod) { const H = S.H, mid = lod > 0; const bend = [rnd(-.25, .25), rnd(-.25, .25)], axis = y => V(Math.sin(y / H * 2.6) * bend[0], y, Math.sin(y / H * 2.1) * bend[1]), rad = h => S.tr * (Math.pow(1 - h, .85) + .012) * (1 + .55 * Math.exp(-h * H * 1.6));
  { const n = mid ? 4 : 13, pts = [], rs = []; for (let k = 0; k <= n; k++) { const h = Math.pow(k / n, 1.35); pts.push(axis(k ? h * H : -.6)); rs.push(rad(h)); } tube(g, pts, rs, mid ? 6 : 10, 'bark', 1.7, k => lerp(.95, .42, smoothstep(S.base * .6, S.base + .15, Math.pow(k / n, 1.35)))); }
  const cy = y => y - (.35 + .12 * (y / H)) * 2.2; // cone-like normals pointing outward & up
  const gap = S.gap * (mid ? 2.05 : 1), y0 = S.base * H; let az = R() * 6.28;
  for (let y = y0; y < H - .25; y += gap * rnd(.8, 1.2) * (1 - .45 * y / H)) { const h = (y - y0) / (H - y0), env = S.R * S.shape(h); az += .7;
    const per = h > .93 ? 3 : S.per; for (let k = 0; k < per; k++) { const a = az + k / per * 6.283 + rnd(-.25, .25), dir = V(Math.cos(a), 0, Math.sin(a)); let L = Math.max(.35, env * rnd(.72, 1.12)); if (S.blob && R() < .15) L *= 1.2; const e0 = lerp(S.e0[0], S.e0[1], Math.pow(h, 1.25)) + rnd(-.1, .1);
      const st = axis(y + rnd(-.12, .12) * S.gap * 2), seg = mid ? 2 : L > 1.6 ? 4 : 3, pts = [st.clone()]; for (let q = 1; q <= seg; q++) { const t = (q - .5) / seg, el = e0 + S.droop * Math.sin(t * 2.6) * (1 - h * .7) + S.up * t * t * t * (1 - h * .5); pts.push(pts[q - 1].clone().addScaledVector(dir, Math.cos(el) * L / seg).add(V(0, Math.sin(el) * L / seg, 0))); }
      const yaw = rnd(-.12, .12); pts.forEach((p, q) => p.add(V(-dir.z, 0, dir.x).multiplyScalar(yaw * L * (q / seg) ** 2)));
      const roll = rnd(-.35, .35), upv = V(-dir.z * roll, 1, dir.x * roll).addScaledVector(dir, .25).normalize(), ph = R(), w = L * S.wid * (mid ? 1.68 : 1.12) * rnd(.9, 1.15);
      const ao = (p, f) => lerp(.3, 1, Math.pow(clamp(f * .95 + h * .35, 0, 1), 1.15)) * lerp(.72, 1, smoothstep(0, .35, h));
      strip(g, pts, upv, Math.max(w, .3), S.card[R() * S.card.length | 0], { fold: mid ? 0 : .22, cy, sph: S.sph, ao, flex: .4 + L * .16, ph });
      if (S.blob && !mid) strip(g, pts.map(p => p.clone().add(V(0, .06, 0))), V(-dir.z, .35, dir.x), w * .8, S.card[0], { cy, sph: S.sph, ao, flex: .4 + L * .16, ph });
      if (S.hang && L > .6 && (!mid || k % 3 === 0)) { const hp = mid ? [pts[0], pts[2]] : [pts[0], pts[seg >> 1], pts[seg]]; strip(g, hp.map(p => p.clone().add(V(0, .04, 0))), UP, S.hang * rnd(.65, 1.15) * Math.min(1, .3 + L * .3) * (mid ? 1.25 : 1), 'hang', { hang: 1, hangSide: 0, cy, sph: .72, ao: (p, f) => ao(p, f) * .8, flex: .7, ph }); }
    } }
  if (!mid) for (let k = 0; k < S.dead; k++) { const y = lerp(H * .05, y0 * 1.25, R()), a = R() * 6.28, L = rnd(.7, 2.3), d = V(Math.cos(a), rnd(-.35, .08), Math.sin(a)); const p0 = axis(y), p1 = p0.clone().addScaledVector(d, L * .55), p2 = p0.clone().addScaledVector(d, L).add(V(0, -.12 * L, 0)); strip(g, [p0, p1, p2], V(rnd(-1, 1), 1, rnd(-1, 1)).normalize(), L * .5, R() < .5 ? 'dead' : 'dead2', { cy, sph: .3, ao: () => .75, flex: .12, ph: R() }); }
  { const top = axis(H - .5), t2 = axis(H + .45); for (const a of [0, 1.57]) strip(g, [top, t2], V(Math.cos(a), 0, Math.sin(a)), .34, S.card[0], { cy, sph: .5, ao: () => 1, flex: .3, ph: 0 }); }
  return g; }

function broad(g, S, R, rnd, lod) { const H = S.H, mid = lod > 0, cc = V(0, H * S.crown[0], 0), [, rx, ry] = S.crown; const top = V(rnd(-.4, .4), H * .82, rnd(-.4, .4));
  { const n = mid ? 3 : 8, pts = [], rs = []; for (let k = 0; k <= n; k++) { const h = k / n; pts.push(V(Math.sin(h * 3) * top.x, h * top.y - (k ? 0 : .6), Math.sin(h * 2.4) * top.z)); rs.push(S.tr * (Math.pow(1 - h, .8) + .06) * (1 + .5 * Math.exp(-h * H * 1.4))); } tube(g, pts, rs, mid ? 6 : 10, S.bark, 2, k => lerp(.95, .45, k / n)); }
  const lobes = []; for (let k = 0; k < 11; k++) { const a = k * 2.4, el = rnd(-.55, 1), q = Math.sqrt(1 - Math.min(1, el * el)); lobes.push(V(Math.cos(a) * q * rx * .58, el * ry * .62, Math.sin(a) * q * rx * .58).add(cc)); }
  if (!mid) for (let k = 0; k < S.limbs; k++) { const e = lobes[k % lobes.length], y = H * lerp(.24, .6, k / S.limbs), p0 = V(Math.sin(y / H * 3) * top.x, y, 0); tube(g, [p0, p0.clone().lerp(e, .5).add(V(0, .35, 0)), e.clone()], [S.tr * .38, S.tr * .22, S.tr * .06], 5, S.bark, 2, () => .5); }
  const n = mid ? S.n * .36 | 0 : S.n; for (let k = 0; k < n; k++) { const lb = lobes[k % lobes.length], a = R() * 6.283, z = rnd(-.8, 1), q = Math.sqrt(1 - z * z), lr = rx * .5, d = V(Math.cos(a) * q, z, Math.sin(a) * q), p = lb.clone().addScaledVector(d, lr * rnd(.35, .75)); const L = S.card * rnd(.75, 1.2) * (mid ? 1.5 : 1), out = d.clone().addScaledVector(p.clone().sub(cc).normalize(), .7).normalize(); out.y -= S.droop * rnd(.4, 1.2); out.normalize();
    const p1 = p.clone().addScaledVector(out, L * .5), p2 = p.clone().addScaledVector(out, L).add(V(0, -S.droop * L * .3, 0)); const upv = V(rnd(-1, 1), rnd(.1, 1), rnd(-1, 1)).normalize(); const far = clamp(p1.clone().sub(cc).divide(V(rx, ry, rx)).length(), 0, 1.1), low = smoothstep(-1, .5, (p1.y - cc.y) / ry);
    strip(g, [p, p2], upv, L * 1.05, S.broad, { fold: mid ? 0 : .22, cy: () => cc.y, sph: .72, ao: (_, f) => lerp(.22, 1, Math.pow(far * (.75 + .25 * f), 1.6)) * lerp(.6, 1, low), flex: .9, ph: R() }); }
  return g; }

export function buildLog(seed) { const g = new Geo(), R = rng(seed), rnd = (a, b) => a + (b - a) * R(); const pts = [], rs = [], L = 7; for (let k = 0; k <= 9; k++) { const t = k / 9; pts.push(V((t - .5) * L, .2 + Math.sin(t * 4) * .03, Math.sin(t * 3) * .12)); rs.push(k === 0 || k === 9 ? .02 : .27 - .1 * t); } tube(g, pts, rs, 10, 'bark', 1.7, () => .85);
  for (let k = 0; k < 7; k++) { const t = rnd(.15, .95), a = rnd(-.2, 3.3), L2 = rnd(.4, 1.3), p0 = V((t - .5) * L, .25, 0), d = V(rnd(.1, .7), Math.sin(a), Math.cos(a)).normalize(); strip(g, [p0, p0.clone().addScaledVector(d, L2)], V(1, .3, rnd(-1, 1)).normalize(), L2 * .5, R() < .5 ? 'dead' : 'dead2', { cy: () => 0, sph: .3, ao: () => .8, flex: 0, ph: 0 }); } return g.build(); }
export function buildStump(seed) { const g = new Geo(), R = rng(seed); tube(g, [V(0, -.3, 0), V(0, .08, 0), V(0, .3, 0), V(.02, .55, 0), V(.02, .56, 0), V(.02, .52, 0)], [.55, .42, .33, .3, .24, .01], 12, 'bark', 1.4, k => k === 0 ? .5 : .9); return g.build(); }
