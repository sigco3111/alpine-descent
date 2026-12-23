import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../core/rng.js';
import { makeSpring, snap, spring, makeFollow, snapFollow, follow, smoother, near, wrapPi } from './springs.js';
import { createCollider } from './collide.js';
import { createShake } from './shake.js';
import { createShots } from './shots.js';

/* One parametric rig drives chase / far / low, so switching between them is just springs moving to new numbers. First person and the
   directed shots (menu, bail, finish) are separate poses that are cross-blended with the rig.
   Angles: heading h => direction (sin h, 0, -cos h), positive = clockwise from above (right turn). */
export const MODES = ['chase', 'far', 'low', 'fp'];
const DEG = Math.PI / 180;
//        dist (slow, fast)  height (slow, fast)  side  fov  tilt(rad)  look-ahead  yaw response
const P = { chase: { d0: 4.3, d1: 3.5, h0: 1.95, h1: 1.55, side: 0, fov: 0, tilt: -.1, lead: 1, w: 5.6, clear: .42 },
  far: { d0: 7.8, d1: 7.0, h0: 3.3, h1: 2.9, side: 0, fov: -3, tilt: -.17, lead: .85, w: 4.4, clear: .7 },
  low: { d0: 2.75, d1: 2.35, h0: .46, h1: .36, side: .85, fov: 11, tilt: .075, lead: .8, w: 6.5, clear: .2 } };

export async function create(ctx) {
  const { camera, player, track, game, bus, Q } = ctx, fixed = Q.has('view') || Q.has('roadview');
  const col = createCollider(ctx), shake = createShake(ctx), f = track.makeFrame(), fa = track.makeFrame(), fb = track.makeFrame();
  let dofOn = false, fpNew = true, mode = MODES.includes(Q.get('cam')) ? Q.get('cam') : 'chase', first = true;
  try { const m = localStorage.getItem('ad.cam'); if (!Q.has('cam') && MODES.includes(m)) mode = m; } catch {}

  // --- state
  const F = { x: makeFollow(), y: makeFollow(), z: makeFollow() }, S = {}; // S: every scalar that eases
  for (const k of ['yaw', 'lead', 'grade', 'roll', 'dist', 'h', 'side', 'fov', 'tilt', 'air', 'slide', 'slideYaw', 'ox', 'oy', 'clear', 'aspect', 'fpYaw', 'fpRoll', 'ex', 'ey', 'ez', 'w']) S[k] = makeSpring();
  const _q = new THREE.Quaternion(), _h = new THREE.Vector3(), focus = new THREE.Vector3(), prevP = new THREE.Vector3(1e9, 0, 0), e = new THREE.Euler(0, 0, 0, 'YXZ');
  const mkPose = () => ({ pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: 62 });
  const rig = mkPose(), fp = mkPose(), shot = mkPose(), out = mkPose(), held = mkPose(); let blend = 1, blendDur = 1, active = 'rig';
  const intro = { t: 1, dur: 1, yaw: 0, dist: 0, h: 0, fov: 0 };
  const info = ctx.cameraRig = { mode, shot: 'rig', cut: 0, focus, focusDist: 4, firstPerson: false, trauma: 0 }; // for post (DOF, TAA history), character (hide head)
  const shots = createShots(ctx, col, focus);
  function cut() { info.cut++; ctx.systems.post?.requestReset?.(); bus.emit('camera:cut', {}); }

  // --- orbit input: drag anywhere on the canvas, or right stick
  const inv = () => ctx.settings?.invert ? -1 : 1; let ox = 0, oy = 0, idle = 9, drag = -1, lx = 0, ly = 0;
  if (typeof addEventListener === 'function') {
    addEventListener('pointerdown', ev => { if (ev.target !== ctx.canvas) return; drag = ev.pointerId; lx = ev.clientX; ly = ev.clientY; });
    addEventListener('pointermove', ev => { if (ev.pointerId !== drag) return; ox += (ev.clientX - lx) * .0052; oy = clamp(oy + (ev.clientY - ly) * .0036 * inv(), -.35, 1.1); lx = ev.clientX; ly = ev.clientY; idle = 0; });
    const up = ev => { if (ev.pointerId === drag) drag = -1; }; addEventListener('pointerup', up); addEventListener('pointercancel', up); addEventListener('blur', () => drag = -1);
    addEventListener('keydown', ev => { if (ev.code === 'KeyC' && !ev.repeat && !ev.metaKey && !ev.ctrlKey && game.state !== 'menu') setMode(MODES[(MODES.indexOf(mode) + 1) % MODES.length]); });
  }
  function setMode(m) { if (!MODES.includes(m) || m === mode) return; const wasFp = mode === 'fp'; mode = info.mode = m; try { localStorage.setItem('ad.cam', m); } catch {} if ((m === 'fp' || wasFp) && active !== 'shot') go(m === 'fp' ? 'fp' : 'rig', .75); bus.emit('camera:mode', { mode: m }); }
  /** cross-blend from whatever is on screen now to another source */
  function go(next, dur) { held.pos.copy(out.pos).sub(focus); held.quat.copy(out.quat); held.fov = out.fov; active = next; blend = 0; blendDur = dur; if (!dur) { blend = 1; cut(); } }
  const playSource = () => mode === 'fp' ? 'fp' : 'rig';

  // --- events
  ctx.cameraShake = a => shake.add(a);
  bus.on('land', ({ impact = 0, clean }) => { const i = Math.abs(impact); shake.punch(clamp(i * .32, 0, 2.6)); shake.add(clamp((i - 2.5) * .07, 0, .5) + (clean === false ? .15 : 0)); });
  bus.on('wallhit', ({ impact = 4 }) => shake.add(clamp(.22 + impact * .045, 0, .85)));
  bus.on('nearmiss', ({ dist = 1 }) => shake.add(clamp(.42 - dist * .16, .14, .42)));
  bus.on('bail', ({ impact = 6 }) => { shake.add(clamp(.45 + impact * .03, 0, .95)); shots.begin('bail', out); go('shot', .55); });
  bus.on('grind:start', () => shake.add(.16));
  bus.on('countdown', ({ n }) => { if (active === 'shot' && shots.name === 'menu') swoop(); });
  bus.on('start', () => { if (ctx.autopilot) { toRig(0); } });
  bus.on('go', () => { if (active === 'shot' && shots.name !== 'bail') swoop(); });
  bus.on('respawn', () => { first = true; toRig(0); intro.t = 0; intro.dur = .9; intro.yaw = 0; intro.dist = 1.6; intro.h = .7; intro.fov = -4; });
  bus.on('restart', () => { first = true; toRig(0); });
  bus.on('finish', () => { shots.begin('finish', out); go('shot', 1.6); });
  function toRig(dur) { shots.name = ''; go(playSource(), dur); shake.clear(); }
  /** menu orbit -> chase: fly round the skater in polar coordinates (a straight lerp would go through them) */
  function swoop() { if (shots.isVista()) { shots.hero(out); cut(); } const dx = out.pos.x - focus.x, dz = out.pos.z - focus.z, r = Math.hypot(dx, dz), back = Math.atan2(-dx, dz);
    prime(); intro.t = 0; intro.dur = 2.5; intro.yaw = wrapPi(back - S.yaw.x); intro.dist = r - S.dist.x; intro.h = out.pos.y - focus.y - S.h.x; intro.fov = out.fov - S.fov.x; shots.name = ''; go(playSource(), 1.1); }

  function targets(o) { // everything the rig wants right now
    const m = P[mode] ?? P.chase, v = player.speed, fast = smoothstep(5, 30, v), st = player.state;
    track.frame(player.s, f); track.frame(player.s + 5 + v * .9, fa); track.frame(player.s + 3 + v * .45, fb);
    const hv = Math.hypot(player.vel.x, player.vel.z), w = smoothstep(1.2, 4.5, hv); // travel direction, board direction when nearly still
    let fx = lerp(player.forward.x, player.vel.x / Math.max(hv, .01), w), fz = lerp(player.forward.z, player.vel.z / Math.max(hv, .01), w); if (fx * fx + fz * fz < .01) { fx = f.T.x; fz = f.T.z; }
    const head = Math.atan2(fx, -fz), along = Math.max(0, Math.cos(head - f.heading));
    const lead = (clamp(fa.heading - f.heading, -1.1, 1.1) * .55 + clamp(fb.heading - f.heading, -.8, .8) * .45) * along * smoothstep(1, 7, v);
    o.head = head; o.lead = lead * m.lead; o.grade = lerp(f.grade, (fb.grade + fa.grade) / 2, .6) * Math.cos(head - f.heading);
    const air = st === 'air' ? smoothstep(.06, .4, player.airTime) : 0, sl = st === 'slide' ? smoothstep(.12, .7, Math.abs(player.slideAngle)) : 0;
    o.air = air; o.slide = sl; o.slideYaw = -Math.sign(player.slideAngle || 1) * sl * .34;
    o.dist = lerp(m.d0, m.d1, fast) * (1 + .2 * air - .17 * sl); o.h = lerp(m.h0, m.h1, fast) * (1 - .22 * air - .16 * sl); o.side = m.side;
    o.fov = lerp(60, 80, smoothstep(4, 32, v)) + m.fov + (player.tuck ?? 0) * 1.5 * fast; o.tilt = m.tilt + air * .05; o.clear = m.clear;
    o.roll = clamp(player.lean, -1.2, 1.2) * .062 * smoothstep(3, 14, v) * (mode === 'low' ? 1.35 : 1); o.w = m.w; return o; }
  const tg = {};
  function prime() { targets(tg); for (const k of ['grade', 'roll', 'dist', 'h', 'side', 'fov', 'tilt', 'air', 'slide', 'slideYaw', 'clear', 'lead', 'w']) snap(S[k], tg[k]); snap(S.yaw, tg.head + tg.lead * .3); snap(S.fpYaw, tg.head); fpNew = true; snap(S.fpRoll, 0); }
  function aspectFit(fov) { // hold a usable horizontal field in portrait, avoid fisheye on ultrawide
    const a = camera.aspect || 1.78, t = Math.tan(fov * DEG / 2); let v = t; if (a < 1.25) v = Math.max(t, Math.min(t * 1.25 / a, Math.tan(47 * DEG))); else if (a > 2) v = t * Math.pow(2 / a, .75); return Math.atan(v) * 2 / DEG; }

  function updateRig(dt) {
    const o = targets(tg), a = camera.aspect || 1.78;
    spring(S.w, o.w, 3, dt); spring(S.air, o.air, 6, dt);
    spring(S.yaw, near(o.head, S.yaw.x) + o.lead * .3, S.w.x * lerp(.75, 1, smoothstep(2, 12, player.speed)), dt); spring(S.lead, o.lead, 3.6, dt);
    spring(S.grade, o.grade, 3.2, dt); spring(S.roll, o.roll, 4.2, dt); spring(S.dist, o.dist, 3.4, dt); spring(S.h, o.h, 3.6, dt); spring(S.side, o.side, 3.4, dt);
    spring(S.fov, o.fov, 2.6, dt); spring(S.tilt, o.tilt, 3.4, dt); spring(S.slideYaw, o.slideYaw, 3.6, dt); spring(S.clear, o.clear, 4, dt);
    const orb = smoothstep(.05, .5, Math.abs(S.ox.x)), k = intro.t < intro.dur ? 1 - smoother(intro.t / intro.dur) : 0;
    const yaw = S.yaw.x + S.slideYaw.x + S.ox.x + intro.yaw * k, dist = S.dist.x * (a < 1 ? 1 + (1 - a) * .7 : 1) + intro.dist * k, h = S.h.x * (a < 1 ? 1.12 : 1) + intro.h * k;
    const piv = .95, r = Math.hypot(dist, h - piv), el = Math.atan2(h - piv, dist) + S.oy.x, ce = Math.cos(el), sn = Math.sin(yaw), cs = Math.cos(yaw), grade = S.grade.x * Math.cos(S.ox.x + intro.yaw * k), side = S.side.x * (1 - k);
    rig.pos.set(focus.x - sn * r * ce + cs * side, focus.y + piv + r * Math.sin(el) - grade * r * ce, focus.z + cs * r * ce + sn * side);
    const wantY = rig.pos.y; col.resolve(rig.pos, player.s, focus, S.clear.x);
    const lifted = Math.max(0, rig.pos.y - wantY) / r; // keep the skater framed if the ground pushed us up
    const lead = Math.tanh(S.lead.x * .62 / .34) * .34 * (1 - orb) * (1 - k); // look into the bend
    e.set(Math.atan(grade) * .92 + S.tilt.x - S.oy.x * .96 - Math.atan(lifted) * .9 - k * Math.atan2(intro.h, 4) * .5, -(yaw + lead - S.slideYaw.x * .25), -S.roll.x * (1 - orb)); rig.quat.setFromEuler(e); rig.fov = S.fov.x + intro.fov * k; }
  function updateFp(dt) {
    // eye = the animated head, eased relative to the ride so head bob reads but never rattles; analytic stance if there is no character
    const c = ctx.systems.character; spring(S.fpYaw, near(tg.head, S.fpYaw.x), 11, dt); spring(S.fpRoll, player.lean * .15 * smoothstep(2, 12, player.speed), 6, dt); const y = S.fpYaw.x, sn = Math.sin(y), cs = Math.cos(y);
    if (c?.headWorld) { c.headWorld(_h).sub(player.pos); _h.x += sn * .13; _h.z -= cs * .13; } else { const ln = S.fpRoll.x * 1.6; _h.set(sn * .16 + cs * ln, 1.66 - .42 * (player.crouch ?? 0) - .38 * (player.tuck ?? 0), -cs * .16 + sn * ln); }
    if (fpNew) { snap(S.ex, _h.x); snap(S.ey, _h.y); snap(S.ez, _h.z); fpNew = false; } fp.pos.set(focus.x + spring(S.ex, _h.x, 13, dt), focus.y + spring(S.ey, _h.y, 13, dt), focus.z + spring(S.ez, _h.z, 13, dt));
    e.set(Math.atan(S.grade.x) * .95 - .06 - S.oy.x, -(y + Math.tanh(S.lead.x * .7 / .45) * .45 + S.ox.x), -S.fpRoll.x); fp.quat.setFromEuler(e); fp.fov = S.fov.x + 12; }

  function update(dt, t, raw) {
    if (game.paused || (dt === 0 && game.state !== 'menu')) { if (!first) return; raw = 0; } if (fixed) { focus.copy(player.pos); if (camera.fov !== 62) { camera.fov = 62; camera.updateProjectionMatrix(); } return; }
    const st = game.state;
    // teleport (respawn without event, restart, ?s=) => snap instead of streaking across the map
    const jump = prevP.distanceTo(player.pos); if (jump > 6 + player.speed * raw * 4) { if (!first) cut(); first = true; } prevP.copy(player.pos);
    if (first) { snapFollow(F.x, player.pos.x, player.vel.x); snapFollow(F.y, player.pos.y, player.vel.y); snapFollow(F.z, player.pos.z, player.vel.z); focus.copy(player.pos); prime();
      if (st === 'menu' && !ctx.autopilot) { shots.begin('menu'); active = 'shot'; blend = 1; } else if (active !== 'shot' || shots.name === 'menu') active = playSource(); }
    if (st === 'menu' && !ctx.autopilot && active !== 'shot') { shots.begin('menu'); go('shot', 0); }
    if ((st === 'playing' || st === 'countdown') && active === 'shot' && shots.name === 'menu') swoop();
    if (active === 'shot' && shots.name === 'bail' && player.state !== 'bail' && shots.t > .5) toRig(.6);
    if (active === 'shot' && shots.name === 'finish' && st === 'playing') toRig(0);
    const wy = mode === 'fp' ? 16 : lerp(10, 5.5, S.air.x), wh = 10.5; // softer in the air: the skater rises out of frame a touch and hangs there
    focus.set(follow(F.x, player.pos.x, wh, raw), follow(F.y, player.pos.y, wy, raw), follow(F.z, player.pos.z, wh, raw));
    // orbit
    const lk = ctx.input.look; if (lk && (Math.abs(lk.x) > .08 || Math.abs(lk.y) > .08)) { ox += lk.x * raw * 2.6; oy = clamp(oy + lk.y * raw * 1.6 * inv(), -.35, 1.1); idle = 0; } else if (drag < 0) idle += raw;
    if (idle > (player.speed > 5 ? .9 : 3)) { ox = wrapPi(ox); if (Math.abs(S.ox.x - ox) > 4) S.ox.x = wrapPi(S.ox.x); const k = Math.exp(-2.2 * raw); ox *= k; oy *= k; } spring(S.ox, ox, 14, raw); spring(S.oy, oy, 14, raw);
    intro.t += raw; updateRig(raw); if (mode === 'fp') updateFp(raw);
    if (active === 'shot') { shots.update(raw, shot, S.ox.x, S.oy.x); if (shots.cutNow) { shots.cutNow = false; cut(); } }
    const src = active === 'shot' ? shot : active === 'fp' ? fp : rig;
    if (blend < 1) { blend = Math.min(1, blend + raw / blendDur); const w = smoother(blend); out.pos.copy(held.pos).add(focus).lerp(src.pos, w); out.quat.copy(held.quat).slerp(src.quat, w); out.fov = lerp(held.fov, src.fov, w); if (active !== 'fp') col.resolve(out.pos, player.s, focus, .25); }
    else { out.pos.copy(src.pos); out.quat.copy(src.quat); out.fov = src.fov; }
    // shake lives only on the final camera so it never feeds back into the springs
    const surf = player.s >= 0 && ctx.road?.surfaceAt ? ctx.road.surfaceAt(player.s, player.d) : null, off = Math.abs(player.d) > f.half + .05, rough = off ? 1.1 : surf?.rough ?? (typeof surf === 'string' && /cobble|gravel/.test(surf) ? .6 : .12);
    const quiet = active === 'shot' && shots.name !== 'bail' ? 0 : 1; shake.update(raw, st === 'playing' ? player.speed * quiet : 0, rough, player.grounded);
    const D = ctx.systems.post; if (D?.setDof) { const cine = active === 'shot' && shots.name !== 'bail'; if (cine && shots.name === 'menu' && !shots.isVista()) { D.setDof(out.pos.distanceTo(focus), .3); dofOn = true; } else if (cine && shots.name === 'finish') { D.setDof(out.pos.distanceTo(focus), .22); dofOn = true; } else if (dofOn) { D.setDof(null); dofOn = false; } }
    camera.position.copy(out.pos); camera.quaternion.copy(out.quat); camera.translateX(shake.px * (mode === 'fp' ? .5 : 1)); camera.translateY(shake.py); e.set(shake.pitch, shake.yaw, shake.roll); camera.quaternion.multiply(_q.setFromEuler(e));
    const fov = aspectFit(out.fov); if (Math.abs(fov - camera.fov) > .001) { camera.fov = fov; camera.updateProjectionMatrix(); }
    info.shot = active === 'shot' ? shots.name : active; info.focusDist = active === 'shot' ? shots.focusDist(out.pos) : out.pos.distanceTo(focus); info.firstPerson = active === 'fp' && blend > .6 || active === 'rig' && blend < .25 && mode === 'fp'; info.trauma = shake.trauma; const hd = ctx.systems.character?.head; if (hd) hd.visible = !info.firstPerson; // looking out of the helmet, not at the inside of it
    first = false; }
  return { update, setMode, cycle: () => setMode(MODES[(MODES.indexOf(mode) + 1) % MODES.length]), shake: ctx.cameraShake, info, ready() { shots.prepare(); }, _S: S };
}
