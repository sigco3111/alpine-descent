import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../core/rng.js';
import { makeSpring, snap, spring, smoother } from './springs.js';
/* Directed shots: menu (hero orbit intercut with tripod vistas), bail, finish. */
// camera (s, d, height) looks at (s, d, height); drift = metres of dolly over the shot; fov = lens
const VISTAS = [ // tilt = metres added to the aim point after the sight line is cleared, to bring the horizon into frame
  { c: [1490, -15, 7], a: [1660, 6, 0], tilt: 9, drift: [8, 0, 1], fov: 48, dur: 8 },        // down the hairpin staircase towards the big wall
  { c: [2380, 26, 7], a: [2520, -2, 3], tilt: 6, drift: [-7, 2, 1], fov: 40, dur: 7 },       // gallery cliff
  { c: [3405, -52, 9], a: [3370, 0, -6], tilt: 7, drift: [10, 0, 0], fov: 52, dur: 7 },      // the viaduct from the sunny side
  { c: [5590, 11, 2.6], a: [5790, -4, 3], tilt: 8, drift: [6, 0, .3], fov: 40, dur: 7 },     // flower meadow, long lens
  { c: [7560, -26, 13], a: [7980, 60, -4], tilt: 85, drift: [12, 0, 2], fov: 46, dur: 8 },   // lake
];
export function createShots(ctx, col, focus) {
  const { track, player } = ctx, m = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0), A = new THREE.Vector3(), B = new THREE.Vector3(), fr = track.makeFrame();
  let yaw = 0, seq = 0, el = 0; const sd = makeSpring(), sh = makeSpring(), sw = makeSpring(), sf = makeSpring(); const ax = makeSpring(), ay = makeSpring(), az = makeSpring();
  /** the ragdoll's pelvis: player.pos drifts metres away from the body during a bail */
  const body = o => { const c = ctx.systems.character; if (c?.pelvisWorld) c.pelvisWorld(o); else { o.copy(player.pos); o.y += .5; } return o; };
  const look = (pose, target) => { m.lookAt(pose.pos, target, up); pose.quat.setFromRotationMatrix(m); };
  let vista = -1; for (const v of VISTAS) v.P = v.A = null;
  function prepareVista(v) { if (v.P) return; v.P = track.point(...v.c); v.A = track.point(...v.a); col.clearSight(v.P, v.A, Math.min(v.c[2], 3)); v.A.y += v.tilt; track.frame(v.c[0], fr); v.D = fr.T.clone().multiplyScalar(v.drift[0]).addScaledVector(fr.R, v.drift[1]); v.D.y += v.drift[2]; }
  function orbit(pose, r, h, ang, aimH, fov, shift) { // ang: 0 = behind the skater
    const s = Math.sin(ang), c = Math.cos(ang); pose.pos.set(focus.x - s * r, focus.y + h, focus.z + c * r); col.resolve(pose.pos, player.s, focus, .3);
    A.set(focus.x + c * shift, focus.y + aimH, focus.z + s * shift); look(pose, A); pose.fov = fov; }
  const api = { name: '', t: 0, cutNow: false,
    prepare() { for (const v of VISTAS) prepareVista(v); },
    isVista: () => vista >= 0,
    begin(n, from) { api.name = n; api.t = 0; el = 0; vista = -1; seq = 0; const h = Math.atan2(player.forward.x, -player.forward.z);
      if (n === 'menu') { yaw = h + 2.45; if (ctx.Q.has('vista')) vista = +ctx.Q.get('vista'); } else { yaw = from ? Math.atan2(focus.x - from.pos.x, from.pos.z - focus.z) : h; const r = from ? Math.hypot(focus.x - from.pos.x, focus.z - from.pos.z) : 4; snap(sd, clamp(r, 2.5, 9)); snap(sh, from ? clamp(from.pos.y - focus.y, .3, 4) : 1.6); snap(sw, 0); snap(sf, from?.fov ?? 62); snap(ax, focus.x); snap(ay, focus.y + .9); snap(az, focus.z); } },
    /** force the orbit framing (used when the run starts during a vista) */
    hero(pose) { vista = -1; el = 0; orbit(pose, 4.3, 1.25, yaw, 1.0, 40, 0); },
    focusDist: p => vista >= 0 ? 400 : api.name === 'bail' ? Math.hypot(p.x - ax.x, p.y - ay.x, p.z - az.x) : p.distanceTo(focus),
    update(dt, pose, ox, oy) { api.t += dt; el += dt;
      if (api.name === 'menu') { const dur = vista >= 0 ? VISTAS[vista].dur : 17; if (el > dur && ctx.terrain?.bounds !== undefined && Math.abs(ox) < .05) { el = 0; vista = vista >= 0 ? -1 : seq++ % VISTAS.length; if (vista < 0) yaw += 1.3; api.cutNow = true; }
        if (vista >= 0) { const v = VISTAS[vista]; prepareVista(v); const u = el / v.dur - .5; pose.pos.copy(v.P).addScaledVector(v.D, u); look(pose, v.A); pose.fov = v.fov; return; }
        yaw += dt * .075; const r = 4.4 + .7 * Math.sin(api.t * .11), h = .95 + .55 * Math.sin(api.t * .083 + .6); const wide = (ctx.camera.aspect || 1.8) > 1.2; orbit(pose, r, h + oy * 2, yaw + ox, 1.02, 40, wide ? -.95 : 0); return; }
      if (api.name === 'bail') { body(B);
        spring(ax, B.x, 6, dt); spring(ay, B.y + .1, 6, dt); spring(az, B.z, 6, dt); spring(sw, .42, 1.6, dt); yaw += sw.x * dt; spring(sd, 3.9, 1.9, dt); const nb = track.nearest(B.x, B.z, player.s); spring(sh, nb && Math.abs(nb.d) > track.halfWidth(nb.s) + .7 ? 2.3 : 1.2, 1.7, dt); spring(sf, 50, 2.2, dt);
        const s = Math.sin(yaw + ox), k = Math.cos(yaw + ox); pose.pos.set(ax.x - s * sd.x, ay.x + sh.x + oy * 2, az.x + k * sd.x); B.set(ax.x, ay.x, az.x); col.resolve(pose.pos, player.s, B, .35); look(pose, B); pose.fov = sf.x; return; }
      // finish: rise round to the front, then keep circling
      const h = Math.atan2(player.forward.x, -player.forward.z), wide = (ctx.camera.aspect || 1.8) > 1.2; spring(sw, .34 - .22 * smoothstep(5, 9, api.t), 1.2, dt); yaw += sw.x * dt; spring(sd, 4.9 + 1.2 * Math.sin(api.t * .16), 1.3, dt); spring(sh, .85 + .5 * smoothstep(3, 12, api.t), 1.2, dt); spring(sf, 44, 1.3, dt);
      orbit(pose, sd.x, sh.x + oy * 2, yaw + ox, 1.0, sf.x, wide ? -.8 * smoothstep(1, 4, api.t) : 0); } };
  return api;
}
