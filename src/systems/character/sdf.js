// Signed-distance modelling kit: primitives, folds noise, surface-nets polygoniser, automatic skinning.
export const smin = (a, b, k) => { const h = k - Math.abs(a - b); return h > 0 ? Math.min(a, b) - h * h / (4 * k) : Math.min(a, b); };
export const smax = (a, b, k) => -smin(-a, -b, k);
export const sat = x => x < 0 ? 0 : x > 1 ? 1 : x;
export const ss = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mix = (a, b, t) => a + (b - a) * t;
/** tapered capsule (cheap: radius lerped along the axis) */
export const cone = (x, y, z, ax, ay, az, bx, by, bz, r1, r2) => { const dx = bx - ax, dy = by - ay, dz = bz - az, px = x - ax, py = y - ay, pz = z - az;
  let t = (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz); t = t < 0 ? 0 : t > 1 ? 1 : t; const qx = px - dx * t, qy = py - dy * t, qz = pz - dz * t; return Math.sqrt(qx * qx + qy * qy + qz * qz) - (r1 + (r2 - r1) * t); };
export const ell = (x, y, z, cx, cy, cz, a, b, c) => { x = (x - cx) / a; y = (y - cy) / b; z = (z - cz) / c; const k0 = Math.sqrt(x * x + y * y + z * z); x /= a; y /= b; z /= c; const k1 = Math.sqrt(x * x + y * y + z * z); return k1 < 1e-9 ? -Math.min(a, b, c) : k0 * (k0 - 1) / k1; };
export const box = (x, y, z, cx, cy, cz, a, b, c, r) => { x = Math.abs(x - cx) - a + r; y = Math.abs(y - cy) - b + r; z = Math.abs(z - cz) - c + r; const mx = Math.max(x, 0), my = Math.max(y, 0), mz = Math.max(z, 0); return Math.sqrt(mx * mx + my * my + mz * mz) + Math.min(Math.max(x, y, z), 0) - r; };
/** monotone-ish cubic lookup through [x, v0, v1, ...] rows, baked in a table */
export function profile(rows, n = 256) { const x0 = rows[0][0], x1 = rows.at(-1)[0], k = rows[0].length - 1, T = new Float32Array((n + 1) * k);
  for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n; let j = 0; while (j < rows.length - 2 && x > rows[j + 1][0]) j++; const a = rows[Math.max(j - 1, 0)], b = rows[j], c = rows[j + 1], d = rows[Math.min(j + 2, rows.length - 1)], h = c[0] - b[0], t = (x - b[0]) / h;
    for (let q = 0; q < k; q++) { const m0 = c === a ? 0 : (c[q + 1] - a[q + 1]) / (c[0] - a[0]) * h, m1 = (d[q + 1] - b[q + 1]) / (d[0] - b[0]) * h, t2 = t * t, t3 = t2 * t; T[i * k + q] = (2 * t3 - 3 * t2 + 1) * b[q + 1] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * c[q + 1] + (t3 - t2) * m1; } }
  return (x, q) => { let f = (x - x0) / (x1 - x0) * n; f = f < 0 ? 0 : f > n - .001 ? n - .001 : f; const i = f | 0; f -= i; return T[i * k + q] + (T[(i + 1) * k + q] - T[i * k + q]) * f; }; }
const P = new Float32Array(4096); { let a = 9177; for (let i = 0; i < 4096; i++) { a = (Math.imul(a, 1103515245) + 12345) >>> 0; P[i] = (a >>> 8) / 8388608 - 1; } }
const H = (x, y, z) => P[(Math.imul(x, 73) + Math.imul(y, 1031) + Math.imul(z, 2609) ^ Math.imul(x + y * 7, 379)) & 4095];
export function noise3(x, y, z) { const a = Math.floor(x), b = Math.floor(y), c = Math.floor(z); x -= a; y -= b; z -= c; const u = x * x * (3 - 2 * x), v = y * y * (3 - 2 * y), w = z * z * (3 - 2 * z);
  const l = (s, t, k) => s + (t - s) * k; return l(l(l(H(a, b, c), H(a + 1, b, c), u), l(H(a, b + 1, c), H(a + 1, b + 1, c), u), v), l(l(H(a, b, c + 1), H(a + 1, b, c + 1), u), l(H(a, b + 1, c + 1), H(a + 1, b + 1, c + 1), u), v), w); }
/** cloth fold wave: broad rounded ridges with pinched valleys, 0..1 */
export const fold = ph => { const s = Math.abs(Math.sin(ph)); return Math.sqrt(s * s + .02) - .14; };

/** Surface nets + projection onto the iso-surface; normals from the gradient; AO sampled from `ao` field. */
export function polygonise(sdf, bb, h, { ao = sdf, aoScale = 1 } = {}) {
  const [x0, y0, z0, x1, y1, z1] = bb, nx = Math.ceil((x1 - x0) / h), ny = Math.ceil((y1 - y0) / h), nz = Math.ceil((z1 - z0) / h), sx = nx + 1, sxy = sx * (ny + 1);
  const G = new Float32Array(sxy * (nz + 1)).fill(NaN), B = 6, act = [], R = B * h * .87 * 1.5;
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) { const d = sdf(x0 + (i + B / 2) * h, y0 + (j + B / 2) * h, z0 + (k + B / 2) * h); if (Math.abs(d) > R) continue; act.push(i, j, k);
    for (let c = k; c <= Math.min(k + B, nz); c++) for (let b = j; b <= Math.min(j + B, ny); b++) for (let a = i, q = c * sxy + b * sx + i; a <= Math.min(i + B, nx); a++, q++) if (G[q] !== G[q]) G[q] = sdf(x0 + a * h, y0 + b * h, z0 + c * h); }
  const id = new Map(), pos = [], idx = [], g = new Float32Array(8);
  const cellV = (i, j, k) => { const q = k * sxy + j * sx + i, e = id.get(q); if (e !== undefined) return e; let mask = 0; for (let n = 0; n < 8; n++) { const v = g[n] = G[q + (n & 1) + (n >> 1 & 1) * sx + (n >> 2) * sxy]; if (v !== v) return -1; if (v < 0) mask |= 1 << n; } if (!mask || mask === 255) return -1;
    let x = 0, y = 0, z = 0, c = 0; for (let n = 0; n < 8; n++) for (let ax = 0; ax < 3; ax++) { const m = n | 1 << ax; if (m === n) continue; if ((g[n] < 0) === (g[m] < 0)) continue; const t = g[n] / (g[n] - g[m]); x += (n & 1) + (ax === 0 ? t : 0); y += (n >> 1 & 1) + (ax === 1 ? t : 0); z += (n >> 2) + (ax === 2 ? t : 0); c++; }
    const r = pos.length / 3; pos.push(x0 + (i + x / c) * h, y0 + (j + y / c) * h, z0 + (k + z / c) * h); id.set(q, r); return r; };
  const quad = (a, b, c, d, f) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (f) idx.push(a, b, c, a, c, d); else idx.push(a, c, b, a, d, c); };
  for (let n = 0; n < act.length; n += 3) for (let k = act[n + 2]; k < Math.min(act[n + 2] + B, nz); k++) for (let j = act[n + 1]; j < Math.min(act[n + 1] + B, ny); j++) for (let i = act[n]; i < Math.min(act[n] + B, nx); i++) { const q = k * sxy + j * sx + i, s = G[q] < 0;
    if (s !== G[q + 1] < 0 && j && k) quad(cellV(i, j - 1, k - 1), cellV(i, j, k - 1), cellV(i, j, k), cellV(i, j - 1, k), s);
    if (s !== G[q + sx] < 0 && i && k) quad(cellV(i - 1, j, k - 1), cellV(i - 1, j, k), cellV(i, j, k), cellV(i, j, k - 1), s);
    if (s !== G[q + sxy] < 0 && i && j) quad(cellV(i - 1, j - 1, k), cellV(i, j - 1, k), cellV(i, j, k), cellV(i - 1, j, k), s); }
  const N = pos.length / 3, position = new Float32Array(pos), normal = new Float32Array(N * 3), occ = new Float32Array(N), e = h * .45;
  for (let v = 0; v < N; v++) { let x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2], a = 0, b = 1, c = 0, l = 1;
    for (let it = 0; it < 3; it++) { a = sdf(x + e, y, z) - sdf(x - e, y, z); b = sdf(x, y + e, z) - sdf(x, y - e, z); c = sdf(x, y, z + e) - sdf(x, y, z - e); l = Math.hypot(a, b, c) || 1; if (it === 2) break; const gr = l / (2 * e); let st = sdf(x, y, z) / Math.max(gr, .4); st = Math.max(-h * .6, Math.min(h * .6, st)); x -= a / l * st; y -= b / l * st; z -= c / l * st; }
    a /= l; b /= l; c /= l; position[v * 3] = x; position[v * 3 + 1] = y; position[v * 3 + 2] = z; normal[v * 3] = a; normal[v * 3 + 1] = b; normal[v * 3 + 2] = c;
    let o = 0, w = 1; for (const t of [.012, .03, .06, .11]) { const s = t * aoScale; o += w * Math.max(0, s - ao(x + a * s, y + b * s, z + c * s)) / s; w *= .8; } occ[v] = Math.max(.12, 1 - o * .42); }
  return { position, normal, ao: occ, index: new Uint32Array(idx) };
}
/** Skin weights. bones: [{i, segs:[ax,ay,az,bx,by,bz,ra,rb][], }]; softmin of capsule distances, then Laplacian-smoothed over the mesh. */
export function autoSkin(m, bones, sigma = .013, iters = 5, bias = null) { const N = m.position.length / 3, K = bones.length; let W = new Float32Array(N * K), T = new Float32Array(N * K); const d = new Float32Array(K);
  for (let v = 0; v < N; v++) { const x = m.position[v * 3], y = m.position[v * 3 + 1], z = m.position[v * 3 + 2]; let mn = 1e9; for (let k = 0; k < K; k++) { let q = 1e9; for (const s of bones[k].segs) q = Math.min(q, cone(x, y, z, ...s)); d[k] = q; mn = Math.min(mn, q); } let t = 0; for (let k = 0; k < K; k++) t += W[v * K + k] = Math.exp(-(d[k] - mn) / sigma) * (bias ? bias(bones[k].i, x, y, z) : 1); for (let k = 0; k < K; k++) W[v * K + k] /= t || 1; }
  const deg = new Float32Array(N); for (let it = 0; it < iters; it++) { T.set(W); deg.fill(1); const I = m.index; for (let q = 0; q < I.length; q += 3) for (let e = 0; e < 3; e++) { const a = I[q + e], b = I[q + (e + 1) % 3]; deg[a]++; for (let k = 0; k < K; k++) T[a * K + k] += W[b * K + k]; } for (let v = 0; v < N; v++) for (let k = 0; k < K; k++) T[v * K + k] /= deg[v]; [W, T] = [T, W]; }
  m.skinIndex = new Uint8Array(N * 4); m.skinWeight = new Float32Array(N * 4);
  for (let v = 0; v < N; v++) { let t = 0; const best = []; for (let k = 0; k < K; k++) best.push(k); best.sort((a, b) => W[v * K + b] - W[v * K + a]); for (let q = 0; q < 4; q++) if (q < K) t += W[v * K + best[q]]; for (let q = 0; q < 4; q++) { m.skinIndex[v * 4 + q] = q < K ? bones[best[q]].i : 0; m.skinWeight[v * 4 + q] = q < K ? W[v * K + best[q]] / t : 0; } }
  return m; }
export function rigid(m, i) { const N = m.position.length / 3; m.skinIndex = new Uint8Array(N * 4); m.skinWeight = new Float32Array(N * 4); for (let v = 0; v < N; v++) { m.skinIndex[v * 4] = i; m.skinWeight[v * 4] = 1; } return m; }
/** copy of a mesh mirrored across x=0 */
export function mirrored(m) { const o = { ...m, position: m.position.slice(), normal: m.normal.slice(), index: m.index.slice() }; for (let i = 0; i < o.position.length; i += 3) { o.position[i] *= -1; o.normal[i] *= -1; } for (let i = 0; i < o.index.length; i += 3) { const t = o.index[i]; o.index[i] = o.index[i + 1]; o.index[i + 1] = t; } if (m.data) { o.data = m.data.slice(); } return o; }
