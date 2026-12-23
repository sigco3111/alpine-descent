import * as THREE from 'three';
import { clamp, smoothstep } from '../../core/rng.js';
/* Keeps a camera position out of the ground, gallery (wall, roof), bridge parapets, village houses and vehicles. Every push-out is a
   continuous function of position that starts before contact, so the camera glides around things instead of popping. */
const ROOF = 3.9, VEH_MARGIN = .55;
export function createCollider(ctx) {
  const { track } = ctx, f = track.makeFrame(), v = new THREE.Vector3(), q = new THREE.Quaternion(), rel = new THREE.Vector3();
  const zones = track.sections.filter(s => s.type === 'gallery' || s.type === 'bridge' || s.type === 'village');
  const out = { s: 0, d: 0, ground: 0, lift: 0 };
  /** (s,d) of a world point near hint s, allocation free; leaves the frame in f */
  function project(p, hint) { let s = hint; for (let i = 0; i < 4; i++) { track.frame(s, f); const c = clamp(((p.x - f.pos.x) * f.T.x + (p.z - f.pos.z) * f.T.z) / Math.max(.3, 1 - f.curvature * ((p.x - f.pos.x) * f.R.x + (p.z - f.pos.z) * f.R.z)), -25, 25); s = clamp(s + c, 0, track.length); if (Math.abs(c) < .005) break; }
    track.frame(s, f); out.s = s; out.d = (p.x - f.pos.x) * f.R.x + (p.y - f.pos.y) * f.R.y * 0 + (p.z - f.pos.z) * f.R.z; return out; }
  const roadY = d => f.pos.y + f.R.y * d;
  /** smooth one-sided limit: identity below L-k, asymptotically L */
  const soft = (x, L, k) => { const a = L - k; return x <= a ? x : a + k * (1 - Math.exp(-(x - a) / k)); };
  function groundAt(x, z, y) { // terrain, except inside the road corridor where the road surface rules (the hill sits above the gallery, the bridge above a void)
    v.set(x, y, z); const h = out.s; project(v, h); const e = f.half + track.SHOULDER, onRoad = Math.abs(out.d) < e + .5;
    if (onRoad) return roadY(out.d); const g = ctx.terrain?.heightAt?.(x, z); return Number.isFinite(g) ? g : roadY(out.d); }
  function resolve(P, hintS, focus, clearance) {
    project(P, hintS); let { s, d } = out; const e = f.half + track.SHOULDER; let ceil = Infinity;
    for (let i = 0; i < zones.length; i++) { const z = zones[i], w = smoothstep(z.s0 - 22, z.s0 - 3, s) * (1 - smoothstep(z.s1 + 3, z.s1 + 14, s)); if (w <= 0) continue;
      const lim = z.type === 'village' ? e + 1.0 : e - .45, L = lim + (1 - w) * 14, nd = Math.sign(d) * soft(Math.abs(d), L, .7);
      if (nd !== d) { P.x += f.R.x * (nd - d); P.z += f.R.z * (nd - d); d = nd; }
      if (z.type === 'gallery') ceil = Math.min(ceil, roadY(d) + ROOF + (1 - w) * 25); }
    // vehicles: slide sideways (towards the skater's side of the car), ramping in over the last metres of approach
    const list = ctx.traffic?.vehicles; if (list) for (let i = 0; i < list.length; i++) { const c = list[i], o = c.center ?? c.pos; if (!o) continue; const dx = P.x - o.x, dz = P.z - o.z; if (dx * dx + dz * dz > 260) continue;
      q.copy(c.quat).conjugate(); rel.set(dx, P.y - o.y, dz).applyQuaternion(q); const hx = c.half.x + VEH_MARGIN, hy = c.half.y + VEH_MARGIN, hz = c.half.z + .5, az = Math.abs(rel.z);
      const w = (1 - smoothstep(hz, hz + 4.5, az)) * (1 - smoothstep(hy, hy + 1, rel.y)); if (w <= 0) continue;
      v.set(focus.x - o.x, 0, focus.z - o.z).applyQuaternion(q); const side = Math.sign(v.x || rel.x || 1), pen = hx - rel.x * side; if (pen <= 0) continue;
      const b = smoothstep(.35, 1.1, Math.abs(v.x)); P.y += (1 - b) * w * Math.max(0, hy - rel.y); // straight behind us: go over it, not round it
      v.set(Math.min(pen, 3.2) * w * side * b, 0, 0).applyQuaternion(c.quat); P.x += v.x; P.z += v.z; }
    // ground: look at a small footprint so that a rising bank lifts the camera before it arrives
    let g = groundAt(P.x, P.z, P.y); const tx = (focus.x - P.x) * .3, tz = (focus.z - P.z) * .3;
    g = Math.max(g, groundAt(P.x + tx, P.z + tz, P.y) - .15, groundAt(P.x - tz * .5, P.z + tx * .5, P.y) - .25, groundAt(P.x + tz * .5, P.z - tx * .5, P.y) - .25);
    out.ground = g; const need = g + clearance, k = .35, over = need - P.y; // smooth max
    if (over > -k) P.y += over > k ? over : (over + k) * (over + k) / (4 * k);
    if (P.y > ceil) P.y = ceil; else if (P.y > ceil - .6) P.y = soft(P.y, ceil, .6);
    return out; }
  /** lift a tripod until it sees its subject over the terrain */
  function clearSight(P, A, minAbove = 3) { const H = ctx.terrain?.heightAt; if (!H) return P; P.y = Math.max(P.y, H(P.x, P.z) + minAbove);
    for (let n = 0; n < 40; n++) { let ok = true; for (let i = 1; i < 30; i++) { const t = i / 30 * .96; if (H(P.x + (A.x - P.x) * t, P.z + (A.z - P.z) * t) > P.y + (A.y - P.y) * t + 1) { ok = false; break; } } if (ok) break; P.y += 5; } return P; }
  return { resolve, project, clearSight, frame: f };
}
