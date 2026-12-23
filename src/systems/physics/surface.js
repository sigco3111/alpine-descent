import { clamp, lerp, smoothstep } from '../../core/rng.js';
/** The rideable world: road plane + kicker ramps + shoulder + terrain, queried in world xz with a road hint. */
export function createSurface(ctx) {
  const { track } = ctx, F = track.makeFrame(), N = track.samples.n;
  // ramps + barriers bucketed every 16 m of road
  const B = 16, rampAt = [], barAt = [], bars = track.barriers.map(b => ({ ...b, d: b.d, thick: b.type === 'stonewall' ? .2 : .08, grind: true }));
  for (const q of track.sections) if (q.type === 'gallery') for (const side of [-1, 1]) bars.push({ type: 'gallery', side, s0: q.s0 - 1, s1: q.s1 + 1, height: 5, off: track.SHOULDER, thick: .15, grind: false, d: s => side * (track.halfWidth(s) + track.SHOULDER) });
  const nb = Math.ceil(track.length / B) + 1; for (let i = 0; i < nb; i++) { const a = i * B - 4, b = a + B + 8; rampAt.push(track.ramps.filter(r => r.s + r.length > a && r.s < b)); barAt.push(bars.filter(r => r.s1 > a && r.s0 < b)); }
  const bucket = s => clamp(s / B | 0, 0, nb - 1);
  /** exact, continuous road coordinates by Newton iteration on the smoothed frame (nearest() alone has 1 m facets) */
  function project(o, x, z, hint) {
    let s = hint;
    for (let i = 0; i < 5; i++) { track.frame(s, F); const c = Math.cos(F.heading), n = Math.sin(F.heading), dx = x - F.pos.x, dz = z - F.pos.z, a = dx * n - dz * c, d = dx * c + dz * n; o.d = d; o.a = a;
      if (Math.abs(a) < 2e-4) break; const ns = clamp(s + clamp(a / (Math.max(.3, 1 - d * F.curvature) * Math.cos(Math.atan(F.grade))), -4, 4), 0, track.length); if (ns === s) break; s = ns; }
    o.s = s; return o; }
  const p = { s: 0, d: 0, a: 0 };
  const roadY = (d, a) => F.pos.y + d * F.R.y / Math.hypot(F.R.x, F.R.z) + a * F.grade;
  function heightOnly(x, z, hint) { project(p, x, z, hint); const y = roadY(p.d, p.a), e = F.half + track.SHOULDER, w = smoothstep(e, e + .6, Math.abs(p.d)); return w > 0 ? lerp(y, ctx.terrain?.heightAt?.(x, z) ?? y, w) : y; }
  /** fills o: s,d,y,nx,ny,nz,T*,R*,kappa,heading,half,kind('asphalt'|'gravel'|'grass'|'ramp'|'snow'),mu,drag,ramp,rampH */
  function query(o, x, z, hint) {
    project(o, x, z, hint); const ad = Math.abs(o.d), e = F.half + track.SHOULDER; o.y = roadY(o.d, o.a); o.half = F.half; o.kappa = F.curvature; o.heading = F.heading; o.grade = F.grade;
    o.Tx = F.T.x; o.Ty = F.T.y; o.Tz = F.T.z; o.Rx = F.R.x; o.Ry = F.R.y; o.Rz = F.R.z; o.nx = F.U.x; o.ny = F.U.y; o.nz = F.U.z; o.ramp = null; o.rampH = 0; o.kind = 'asphalt'; o.mu = 1; o.drag = 0;
    if (ad > F.half + .05) { const w = smoothstep(F.half + .05, F.half + .35, ad); o.kind = 'gravel'; o.mu = lerp(1, .62, w); o.drag = 1.7 * w; }
    if (ad > e) { const w = smoothstep(e, e + .6, ad), wd = smoothstep(e, e + 2.4, ad), yT = ctx.terrain?.heightAt?.(x, z) ?? o.y, hx = o.s; o.kind = ad > e + .5 ? 'grass' : 'gravel'; o.mu = .5; o.drag = lerp(1.7, 4.2, wd); o.y = lerp(o.y, yT, w);
      const E = .5, a = heightOnly(x + E, z, hx) - heightOnly(x - E, z, hx), b = heightOnly(x, z + E, hx) - heightOnly(x, z - E, hx), l = 1 / Math.hypot(a, 2 * E, b); o.nx = -a * l; o.ny = 2 * E * l; o.nz = -b * l; }
    else for (const r of rampAt[bucket(o.s)]) { const u = (o.s - r.s) / r.length; if (u < 0 || u > 1 || Math.abs(o.d - r.d) > r.width / 2) continue; const h = r.height * Math.pow(u, 1.8), sl = 1.8 * r.height / r.length * Math.pow(Math.max(u, 1e-4), .8);
      o.ramp = r; o.rampH = h; o.y += h; o.nx -= o.Tx * sl; o.ny -= o.Ty * sl; o.nz -= o.Tz * sl; const l = 1 / Math.hypot(o.nx, o.ny, o.nz); o.nx *= l; o.ny *= l; o.nz *= l; o.kind = 'ramp'; }
    return o; }
  return { query, project, barriersNear: s => barAt[bucket(s)], bars, frame: F, n: N };
}
/** Static obstacles beside the road (trees, houses, cows...). Accepts circles {x,z,r} or boxes {x,z,hx,hz,rot}, optional y/h. Hash grid, built lazily, rebuilt if the source arrays grow. */
export function createStatics(ctx) {
  const C = 12, map = new Map(); let count = -1; const key = (a, b) => a * 73856093 ^ b * 19349663, empty = [];
  const src = () => [ctx.vegetation?.colliders ?? ctx.systems.vegetation?.colliders, ctx.props?.colliders ?? ctx.systems.props?.colliders, ctx.systems.road?.colliders, ctx.dynamicColliders];
  function build(L) { map.clear(); for (const l of L) for (const c of l) { const P = c.pos ?? c.position ?? c.center ?? c, x = P.x, z = P.z ?? P.y; if (!Number.isFinite(x + z)) continue; const hx = c.hx ?? c.half?.x ?? (c.w ? c.w / 2 : undefined), hz = c.hz ?? c.half?.z ?? ((c.l ?? c.depth) ? (c.l ?? c.depth) / 2 : undefined), box = hx !== undefined && hz !== undefined;
      const rot = c.rot ?? c.rotY ?? c.yaw ?? c.angle ?? c.ry ?? 0, r = box ? Math.hypot(hx, hz) : c.r ?? c.radius ?? .4, o = { x, z, r, box, hx, hz, c: Math.cos(rot), n: Math.sin(rot), y0: Number.isFinite(c.y0) ? c.y0 : P === c || c.y !== undefined ? c.y : P.y, h: c.h ?? c.height ?? 6, src: c };
      const R = r + .5; for (let a = Math.floor((x - R) / C); a <= Math.floor((x + R) / C); a++) for (let b = Math.floor((z - R) / C); b <= Math.floor((z + R) / C); b++) { const k = key(a, b); (map.get(k) ?? map.set(k, []).get(k)).push(o); } } }
  return { refresh() { let n = 0; for (const l of src()) n += l?.length ?? 0; if (n !== count) { count = n; build(src().filter(l => l?.length).map(l => Array.from(l))); } }, near: (x, z) => map.get(key(Math.floor(x / C), Math.floor(z / C))) ?? empty, get count() { return count; } };
}
