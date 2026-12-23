import * as THREE from 'three';
import { TILE } from './textures.js';
/* Fast merged-geometry builder: every structure of the pass goes through one uber material.
   Vertex: position, normal, uv (already divided by the layer tile), color rgb+AO, aMat (layer, roughness mult*128, metal, wet | >250 = emissive) */
export class Geo {
  constructor(cap = 4096) { this.n = 0; this.ni = 0; this.cap = cap; this.icap = cap * 2; this.p = new Float32Array(cap * 3); this.nr = new Int8Array(cap * 4); this.uv = new Float32Array(cap * 2); this.c = new Uint8Array(cap * 4); this.m = new Uint8Array(cap * 4); this.ix = new Uint32Array(this.icap); this.mat(4); }
  grow() { this.cap *= 2; const g = (a, k) => { const b = new a.constructor(this.cap * k); b.set(a); return b; }; this.p = g(this.p, 3); this.nr = g(this.nr, 4); this.uv = g(this.uv, 2); this.c = g(this.c, 4); this.m = g(this.m, 4); }
  /** set current material state. c = tint (1 = texture as is, up to 2) */
  mat(layer, c = 1, { ao = 1, rough = 1, metal = 0, w = 0 } = {}) { const [r, g, b] = typeof c === 'number' ? [c, c, c] : c, q = x => Math.min(255, Math.max(0, x * 127.5)); this.sc = [q(r), q(g), q(b), ao * 255]; this.sm = [layer, Math.min(255, rough * 128), metal * 255, w]; this.t = 1 / TILE[layer]; return this; }
  tint(k) { this.k = k; return this; }
  v(x, y, z, nx, ny, nz, u, v, ao = 1) { if (this.n >= this.cap) this.grow(); const n = this.n++, a = n * 3, b = n * 4, s = this.sc, m = this.sm, k = this.k ?? 1; this.p[a] = x; this.p[a + 1] = y; this.p[a + 2] = z; const l = 127 / (Math.hypot(nx, ny, nz) || 1); this.nr[b] = nx * l; this.nr[b + 1] = ny * l; this.nr[b + 2] = nz * l; this.uv[n * 2] = u * this.t; this.uv[n * 2 + 1] = v * this.t; this.c[b] = Math.min(255, s[0] * k); this.c[b + 1] = Math.min(255, s[1] * k); this.c[b + 2] = Math.min(255, s[2] * k); this.c[b + 3] = s[3] * ao; this.m[b] = m[0]; this.m[b + 1] = m[1]; this.m[b + 2] = m[2]; this.m[b + 3] = m[3]; return n; }
  tri(a, b, c) { if (this.ni + 3 > this.icap) { this.icap *= 2; const q = new Uint32Array(this.icap); q.set(this.ix); this.ix = q; } this.ix[this.ni++] = a; this.ix[this.ni++] = b; this.ix[this.ni++] = c; }
  q4(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  /** flat quad from 4 points (CCW), uv in metres along ab / ad */
  quad(a, b, c, d, u0 = 0, v0 = 0, ao) { const ex = b.x - a.x, ey = b.y - a.y, ez = b.z - a.z, fx = d.x - a.x, fy = d.y - a.y, fz = d.z - a.z; const nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx, lu = Math.hypot(ex, ey, ez), lv = Math.hypot(fx, fy, fz);
    const i = this.v(a.x, a.y, a.z, nx, ny, nz, u0, v0, ao); this.v(b.x, b.y, b.z, nx, ny, nz, u0 + lu, v0, ao); this.v(c.x, c.y, c.z, nx, ny, nz, u0 + lu, v0 + lv, ao); this.v(d.x, d.y, d.z, nx, ny, nz, u0, v0 + lv, ao); this.q4(i, i + 1, i + 2, i + 3); }
  /** oriented box. f = basis {o,x,y,z}; centre (cx,cy,cz) and half sizes in that basis, b = chamfer. uv u runs along the longest axis */
  box(f, cx, cy, cz, hx, hy, hz, b = 0, uo = 0, vo = 0) {
    const { o, x: X, y: Y, z: Z } = f, H = [hx, hy, hz], A = [X, Y, Z]; const ox = o.x + X.x * cx + Y.x * cy + Z.x * cz, oy = o.y + X.y * cx + Y.y * cy + Z.y * cz, oz = o.z + X.z * cx + Y.z * cy + Z.z * cz; b = Math.min(b, hx * .9, hy * .9, hz * .9);
    const F = []; for (let a = 0; a < 3; a++) { const i = (a + 1) % 3, j = (a + 2) % 3; const swap = H[j] > H[i]; for (const s of [1, -1]) { const base = []; for (const [p, q] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const l = [0, 0, 0]; l[a] = s * H[a]; l[i] = p * (H[i] - b); l[j] = q * (H[j] - b); const px = ox + X.x * l[0] + Y.x * l[1] + Z.x * l[2], py = oy + X.y * l[0] + Y.y * l[1] + Z.y * l[2], pz = oz + X.z * l[0] + Y.z * l[1] + Z.z * l[2]; base.push(this.v(px, py, pz, A[a].x * s, A[a].y * s, A[a].z * s, uo + (swap ? l[j] : l[i]), vo + (swap ? l[i] : l[j]))); }
      if (s > 0) this.q4(base[0], base[1], base[2], base[3]); else this.q4(base[0], base[3], base[2], base[1]); F.push(base); } }
    if (b > 0) { // chamfer strips share face vertices => soft shaded bevels
      // face order: +x,-x,+y,-y,+z,-z ; corner order (i,j): (-,-),(+,-),(+,+),(-,+) with i=a+1,j=a+2
      const at = (a, s, l) => { const i = (a + 1) % 3, j = (a + 2) % 3, p = l[i], q = l[j]; return F[a * 2 + (s > 0 ? 0 : 1)][p < 0 ? (q < 0 ? 0 : 3) : (q < 0 ? 1 : 2)]; };
      for (let e = 0; e < 3; e++) { const i = (e + 1) % 3, j = (e + 2) % 3; for (const si of [-1, 1]) for (const sj of [-1, 1]) { const l0 = [0, 0, 0], l1 = [0, 0, 0]; l0[e] = -1; l1[e] = 1; l0[i] = l1[i] = si; l0[j] = l1[j] = sj; const a = at(i, si, l0), c = at(i, si, l1), d = at(j, sj, l1), g = at(j, sj, l0); if (si * sj > 0) this.q4(a, g, d, c); else this.q4(a, c, d, g); } }
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) { const l = [sx, sy, sz], a = at(0, sx, l), c = at(1, sy, l), d = at(2, sz, l); if (sx * sy * sz > 0) this.tri(a, c, d); else this.tri(a, d, c); } } }
  /** beam of rectangular section between two points */
  beam(a, b, w, h, up = UP, bev = 0) { const f = basis(a, b, up); const L = a.distanceTo(b); this.box(f, 0, 0, L / 2, w / 2, h / 2, L / 2, bev, a.x * .37 + a.z * .21, a.y * .7 + a.x * .13); }
  cyl(a, b, r0, r1, seg = 8, cap = true) { const f = basis(a, b, UP), L = a.distanceTo(b), i0 = this.n; for (let i = 0; i <= seg; i++) { const t = i / seg * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), nx = f.x.x * c + f.y.x * s, ny = f.x.y * c + f.y.y * s, nz = f.x.z * c + f.y.z * s; this.v(a.x + nx * r0, a.y + ny * r0, a.z + nz * r0, nx, ny, nz, 0, t * r0); this.v(b.x + nx * r1, b.y + ny * r1, b.z + nz * r1, nx, ny, nz, L, t * r0); }
    for (let i = 0; i < seg; i++) { const q = i0 + i * 2; this.q4(q, q + 2, q + 3, q + 1); }
    if (cap) for (const [p, r, s] of [[b, r1, 1], [a, r0, -1]]) { const c0 = this.v(p.x, p.y, p.z, f.z.x * s, f.z.y * s, f.z.z * s, 0, 0); for (let i = 0; i <= seg; i++) { const t = i / seg * Math.PI * 2 * s, c = Math.cos(t), q = Math.sin(t); this.v(p.x + (f.x.x * c + f.y.x * q) * r, p.y + (f.x.y * c + f.y.y * q) * r, p.z + (f.x.z * c + f.y.z * q) * r, f.z.x * s, f.z.y * s, f.z.z * s, c * r, q * r); if (i) this.tri(c0, c0 + i, c0 + i + 1); } } }
  build() { const g = new THREE.BufferGeometry(), n = this.n; g.setAttribute('position', new THREE.BufferAttribute(this.p.slice(0, n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.nr.slice(0, n * 4), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(this.uv.slice(0, n * 2), 2)); g.setAttribute('aTint', new THREE.BufferAttribute(this.c.slice(0, n * 4), 4, true)); g.setAttribute('aMat', new THREE.BufferAttribute(this.m.slice(0, n * 4), 4)); g.setIndex(new THREE.BufferAttribute(n < 65536 ? new Uint16Array(this.ix.subarray(0, this.ni)) : this.ix.slice(0, this.ni), 1)); g.computeBoundingSphere(); return g; }
}
export const UP = new THREE.Vector3(0, 1, 0);
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
/** right-handed basis with z along a->b */
export function basis(a, b, up = UP) { const z = b.clone().sub(a).normalize(); let x = V().crossVectors(up, z); if (x.lengthSq() < 1e-6) x = V().crossVectors(Math.abs(z.x) < .9 ? V(1, 0, 0) : V(0, 0, 1), z); x.normalize(); return { o: a.clone(), x, y: V().crossVectors(z, x), z }; }

/** Per-chunk collection + road-space helpers */
export function createBuilder(ctx) {
  const { track } = ctx, CH = 192, chunks = new Map(), f = track.makeFrame(); let fs = -1;
  const fr = s => { if (s !== fs) { track.frame(s, f); fs = s; } return f; };
  const B = { track, CH, chunks,
    g(s) { const i = Math.max(0, Math.floor(s / CH)); let g = chunks.get(i); if (!g) chunks.set(i, g = new Geo()); return g; },
    /** world point (extrapolates straight past the ends of the track) */
    P(s, d, h = 0, out = V()) { const q = fr(s), ex = s < 0 ? s : s > track.length ? s - track.length : 0; return out.copy(q.pos).addScaledVector(q.R, d).addScaledVector(q.U, h).addScaledVector(q.T, ex); },
    fr, half: s => track.halfWidth(s),
    ground(x, z, fallback) { const y = ctx.terrain?.heightAt?.(x, z); return Number.isFinite(y) ? y : fallback; },
    /** upright local frame at (s,d): z = travel direction (horizontal), x = LEFT, y up; yaw + turns it to the left. o.y = ground */
    at(s, d, { yaw = 0, ground = true, lift = 0 } = {}) { const p = B.P(s, d, 0), q = fr(s), z = V(q.T.x, 0, q.T.z).normalize().applyAxisAngle(UP, yaw); const plane = p.y; if (ground) p.y = Math.min(plane + 3, B.ground(p.x, p.z, plane - .08)); p.y += lift; return { o: p, x: V().crossVectors(UP, z), y: UP, z, plane }; },
    /** tilted frame following the road plane */
    on(s, d, h = 0) { const p = B.P(s, d, h), q = fr(s); return { o: p, x: q.R.clone().negate(), y: q.U.clone(), z: q.T.clone() }; },
    L(b, x, y, z) { return b.o.clone().addScaledVector(b.x, x).addScaledVector(b.y, y).addScaledVector(b.z, z); },
    /** sweep a profile [[o,h],...] along s. side=+1/-1 mirrors, D(s) = base offset (positive). Front side = profile walked up-then-outward. smooth normals unless flat */
    sweep(prof, s0, s1, step, side, D, { flat = false, uv = 0, scale } = {}) { let pts = side > 0 ? prof : prof.map(q => [-q[0], q[1]]).reverse(); const m = pts.length, N = Math.max(1, Math.ceil((s1 - s0) / step - 1e-6)); let from = s0, i0 = 0; const segN = []; for (let i = 0; i < m - 1; i++) { const a = pts[i + 1][0] - pts[i][0], b = pts[i + 1][1] - pts[i][1], l = Math.hypot(a, b) || 1; segN.push([-b / l, a / l, l]); }
      let prev = -1, chunk = null; const t = V(), arc = [0]; for (const q of segN) arc.push(arc.at(-1) + q[2]);
      for (let j = 0; j <= N; j++) { const s = s0 + (s1 - s0) * j / N; const G = B.g(Math.min(s, s1 - 1e-3)); const emit = GG => { const q = fr(s), base = side * D(s), k = scale ? scale(s) : 1; const st = GG.n; for (let i = 0; i < (flat ? m - 1 : m); i++) for (let e = 0; e < (flat ? 2 : 1); e++) { const ii = i + e; let nx, ny; if (flat) [nx, ny] = segN[i]; else { const a = segN[Math.max(0, i - 1)], b = segN[Math.min(m - 2, i)]; nx = a[0] + b[0]; ny = a[1] + b[1]; } B.P(s, base + pts[ii][0], pts[ii][1] * k, t); GG.v(t.x, t.y, t.z, q.R.x * nx + q.U.x * ny, q.R.y * nx + q.U.y * ny, q.R.z * nx + q.U.z * ny, s + uv, arc[ii]); } return st; };
        if (chunk && chunk !== G) { G.sc = chunk.sc; G.sm = chunk.sm; G.t = chunk.t; G.k = chunk.k; } 
        const cur = emit(chunk ?? G); if (prev >= 0) { const GG = chunk ?? G; const c = flat ? 2 : 1; for (let i = 0; i < m - 1; i++) GG.q4(prev + i * c, prev + i * c + 1, cur + i * c + 1, cur + i * c); }
        if (chunk && chunk !== G) prev = emit(G); else prev = cur; chunk = G; } },
  };
  return B;
}
/** set the material state on whichever chunk is used at s */
