// Route facts derived from track.samples: elevation profile and rally-style pacenotes.
import { clamp } from './dom.js';
export const altitude = y => y + 1000;

/** Elevation profile, u = 0..1 along the run, v = 0 (summit) .. 1 (finish). */
export function profile(track, n = 160) {
  const { py, n: N } = track.samples, last = Math.min(N - 1, Math.round(track.finishS)); let lo = Infinity, hi = -Infinity; for (let i = 0; i <= last; i++) { lo = Math.min(lo, py[i]); hi = Math.max(hi, py[i]); }
  const pts = Array.from({ length: n + 1 }, (_, i) => { const u = i / n; return [u, (hi - py[Math.round(u * last)]) / (hi - lo)]; });
  const at = u => { const f = clamp(u, 0, 1) * n, i = Math.min(n - 1, f | 0); return pts[i][1] + (pts[i + 1][1] - pts[i][1]) * (f - i); };
  const path = (w, y0, y1) => 'M' + pts.map(([u, v]) => `${(u * w).toFixed(1)} ${(y0 + v * (y1 - y0)).toFixed(1)}`).join('L');
  const zones = track.zones.map(z => ({ ...z, u: z.s0 / track.finishS, alt: Math.round(altitude(py[Math.round(z.s0)])) }));
  return { pts, at, path, zones, top: Math.round(altitude(hi)), bottom: Math.round(altitude(lo)), length: track.finishS };
}

const SEV = [[60, 'Tight'], [92, 'Sharp'], [125, 'Medium'], [200, 'Easy']];
/** Corners: contiguous same-sign curvature. Glyph is the corner's true plan shape, entry pointing up. */
export function pacenotes(track) {
  const { curvature: k, n } = track.samples, out = []; let i = 0;
  while (i < n) { const sg = Math.sign(k[i]); if (Math.abs(k[i]) < .0032) { i++; continue; } const a = i; let ang = 0, peak = 0;
    while (i < n && Math.sign(k[i]) === sg && Math.abs(k[i]) >= .0032) { ang += k[i]; peak = Math.max(peak, Math.abs(k[i])); i++; }
    const deg = Math.abs(ang) * 180 / Math.PI; if (deg < 18) continue; const R = 1 / peak, hair = deg > 120;
    const dir = sg > 0 ? 1 : -1; out.push({ s0: a, s1: i, dir, deg: Math.round(deg), radius: R, hairpin: hair, label: `${hair ? 'Hairpin' : (SEV.find(q => R < q[0]) ?? [0, 'Fast'])[1]} ${dir > 0 ? 'right' : 'left'}`, hard: hair || R < 92, glyph: glyph(k, a, i) }); }
  return out;
}
function glyph(k, a, b) { let x = 0, y = 0, hd = 0; const p = [[0, 0]], lead = (b - a) * .3; y -= lead; p.push([x, y]);
  for (let j = a; j < b; j++) { hd += k[j]; x += Math.sin(hd); y -= Math.cos(hd); if ((j - a) % 3 === 0 || j === b - 1) p.push([x, y]); }
  x += Math.sin(hd) * lead; y -= Math.cos(hd) * lead; p.push([x, y]);
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const q of p) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
  const s = 27 / Math.max(x1 - x0, y1 - y0), ox = 20 - (x0 + x1) / 2 * s, oy = 20 - (y0 + y1) / 2 * s, P = p.map(q => [q[0] * s + ox, q[1] * s + oy]), e = P.at(-1), c = Math.cos(hd), n = Math.sin(hd);
  const w = (dx, dy) => `${(e[0] + dx * c - dy * n).toFixed(1)} ${(e[1] + dx * n + dy * c).toFixed(1)}`;
  return { line: 'M' + P.map(q => q.map(v => v.toFixed(1)).join(' ')).join('L'), head: `M${w(-6.5, 1)}L${w(0, -7)}L${w(6.5, 1)}Z` };
}
