import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../core/rng.js';
import { CFG as C, H, FLIPS, FLIP_MAP, GRABS, GRAB_MAP, GRAB_POSE, GRINDS, TAU } from './config.js';
const PI = Math.PI, ex = l => 1 - Math.exp(-l * H), wrap = a => a - TAU * Math.round(a / TAU), sgn = x => x < 0 ? -1 : 1;
/* The skater, advanced in fixed 1/120 s steps. World-space free motion: position + velocity in 3D, `psi` = direction of travel
   (0 = -Z, + = right). Board yaw, flips and spins are offsets on top, so handling never depends on the show. */
// every scalar that is interpolated for rendering
const LERP = ['x', 'y', 'z', 'ux', 'uy', 'uz', 'psi', 'slide', 'vx', 'vy', 'vz', 's', 'd', 'steer', 'lean', 'crouch', 'tuck', 'braking', 'flip', 'shuv', 'imp', 'spin', 'pitch', 'lift', 'wobble', 'gLat', 'airTime', 'above', 'manual', 'grab', 'tweak', 'balance'];
export function createSim(ctx, surface, statics, score) {
  const { bus, track, game } = ctx, S = {}, Q = {}, sfc = {}; // S live state, Q surface under board
  const prev = new Float64Array(LERP.length); LERP.forEach(k => { S[k] = 0; });
  Object.assign(S, { state: 'idle', stateTime: 0, grounded: true, inv: 0, push: 0, tricks: [], trick: null, bail: null, rampS: -1, kind: 'asphalt', pushKick: false, finished: false, controls: true, balanceV: 0 });
  const idx = Object.fromEntries(LERP.map((k, i) => [k, i]));
  const save = () => { for (let i = 0; i < LERP.length; i++) prev[i] = S[LERP[i]]; };
  const rebase = (k, by) => { S[k] -= by; prev[idx[k]] -= by; }; // remove whole turns without a visual pop
  let pushAge = 9, pushWas = false, outT = 0, jumpT = -1, popBuf = 0, popCharge = 0, jumpWas = false, qWas = false, eWas = false, qT = -1, eT = -1, pend = null, queued = null, coyote = 9, leanV = 0, steerIn = 0, slideV = 0, sliding = 0, slideT = 0, slidePts = 0, slideMax = 0, boost = 0, wobPh = 0, landC = 0, landCV = 0, wallCd = 0, spinV = 0, spinKey = 0, spinArm = 0, spinHold = 0, spinTotal = 0, airTricks = [], airFrom = 'ollie', airPeak = 0, grab = null, man = null, grind = null, regrind = 0, revert = 0, corner = null, cornerI = 0, offT = 0, scrape = 0, rampHit = 0, pitchV = 0, stuckT = 0;
  const spd = () => Math.hypot(S.vx, S.vy, S.vz), hspd = () => Math.hypot(S.vx, S.vz);
  const setState = st => { if (S.state !== st) { S.state = st; S.stateTime = 0; } };
  function place(s, d, v = 0) {
    track.frame(clamp(s, 0, track.length - 1), surface.frame); const f = surface.frame, m = Math.hypot(f.R.x, f.R.z); const x = f.pos.x + f.R.x / m * d, z = f.pos.z + f.R.z / m * d;
    surface.query(Q, x, z, s); Object.assign(S, { x, z, y: Q.y, ux: Q.nx, uy: Q.ny, uz: Q.nz, psi: Q.heading, s: Q.s, d: Q.d, vx: Q.Tx * v, vy: Q.Ty * v, vz: Q.Tz * v, slide: 0, steer: 0, lean: 0, crouch: 0, tuck: 0, braking: 0, flip: 0, shuv: 0, imp: 0, spin: 0, pitch: 0, lift: 0, wobble: 0, gLat: 0, airTime: 0, above: 0, manual: 0, grab: 0, tweak: 0, balance: 0, push: 0, trick: null, bail: null, grounded: true, rampS: -1, kind: Q.kind });
    jumpT = -1; popBuf = 0; pend = queued = grab = man = grind = null; coyote = 9; leanV = steerIn = slideV = sliding = slideT = boost = landC = landCV = spinV = spinTotal = spinKey = revert = offT = pitchV = 0; airTricks = []; corner = null; stuckT = outT = 0; S.latSlip = 0; S.gLat = 0; wobPh = 0; S.sliding = false; S.stuck = false;
    cornerI = 0; while (cornerI < S.corners.length && S.corners[cornerI].s0 < s) cornerI++;
    setState(v > .1 ? 'ride' : 'idle'); save(); }
  // ---------------------------------------------------------------- scoring helpers
  const pts = (id, p) => p * score.decay(id);
  // ---------------------------------------------------------------- bail
  function bail(cause, impact, ix, iy, iz) {
    if (S.state === 'bail' || S.finished) return; if (S.inv > 0 && cause !== 'fall') return;
    endSlide(false); if (grind) grind = null; man = null; S.manual = 0;
    S.bail = { t: 0, cause, impulse: new THREE.Vector3(ix, iy, iz), point: new THREE.Vector3(S.x, S.y + .9, S.z), impact, vel: new THREE.Vector3(S.vx, S.vy, S.vz) };
    if (S.trick) { bus.emit('trick:fail', { id: S.trick.id, name: S.trick.name }); }
    S.trick = null; airTricks = []; grab = null; queued = null; pend = null; S.push = 0; jumpT = -1; popBuf = 0; score.stats.bails++; score.lose(); setState('bail');
    bus.emit('bail', { cause, impact, pos: S.bail.point, vel: S.bail.vel, impulse: S.bail.impulse }); }
  // ---------------------------------------------------------------- tricks
  const dirKey = I => I.steer < -.45 ? 'l' : I.steer > .45 ? 'r' : pushAge < Math.max(.4, S.state === 'air' ? S.airTime : 0) && I.push > .5 ? 'u' : I.brake > .5 ? 'd' : 'n';
  function startFlip(id, ttl) { const f = FLIPS[id]; const dur = clamp(Math.min(f.dur, ttl * .86), .3, f.dur);
    if (Math.abs(spinTotal) < .55) { spinKey = 0; spinArm = -1; } // A/D was the modifier, not a spin
    S.trick = { id, name: f.name, progress: 0, flip: 0, shuv: 0, body: 0, grab: null, grabAmt: 0, tweak: 0, imp: 0, dur, t: 0, kind: 'flip', def: f }; bus.emit('trick:start', { id, name: f.name, dur }); }
  function startGrab(key, dir) { const id = GRAB_MAP[key][dir]; grab = { id, key, t: 0, out: false }; S.trick = { id, name: GRABS[id][0], progress: 0, flip: 0, shuv: 0, body: 0, grab: GRAB_POSE[id] ?? id, grabAmt: 0, tweak: 0, imp: 0, t: 0, kind: 'grab' }; bus.emit('trick:start', { id, name: GRABS[id][0], grab: true }); }
  function endGrab() { if (!grab) return; if (grab.t > .22) airTricks.push({ id: grab.id, name: GRABS[grab.id][0], points: GRABS[grab.id][1] * (.5 + 1.5 * Math.min(grab.t, 1.6)) }); grab = null; }
  const flipping = () => S.trick?.kind === 'flip' && S.trick.progress < 1;
  const flipEase = p => { const a = p < .12 ? p * p / .24 : p - .06; const n = clamp(a / .94, 0, 1); return n + .055 * Math.sin(n * TAU) * (n > .5 ? 1.2 : .4) * (1 - n) * 2; }; // snaps off the foot, floats, caught softly
  function trickStep(I, ttl) {
    const t = S.trick; if (!t) { S.grab += (0 - S.grab) * ex(14); S.tweak += (0 - S.tweak) * ex(9); S.lift += (0 - S.lift) * ex(12); return; }
    if (t.kind === 'flip') { t.t += H; const p = t.progress = Math.min(1, t.t / t.dur), e = flipEase(p), f = t.def; S.flip = t.flip = f.flip * TAU * e; S.shuv = t.shuv = f.shuv * TAU * smoothstep(0, 1, p) * .5 + f.shuv * TAU * e * .5; S.imp = t.imp = (f.imp ?? 0) * TAU * e; S.lift += (Math.sin(p * PI) * (f.imp ? -.13 : -.025) - S.lift) * ex(26);
      if (p >= 1) { rebase('flip', f.flip * TAU); rebase('shuv', f.shuv * TAU); rebase('imp', (f.imp ?? 0) * TAU); S.flip = S.shuv = S.imp = 0; if (!t.done) { t.done = true; airTricks.push({ id: t.id, name: t.name, points: f.pts }); bus.emit('trick:catch', { id: t.id, name: t.name }); }
        if (t.t > t.dur + .07 || queued) { S.trick = null; if (queued && ttl > .3) startFlip(queued, ttl); queued = null; } } }
    else if (grab) { grab.t += H; t.t += H; const out = ttl < .2; S.grab += ((out ? 0 : 1) - S.grab) * ex(out ? 24 : 12); S.tweak += ((out ? 0 : smoothstep(.15, .7, grab.t)) - S.tweak) * ex(out ? 20 : 6); t.progress = Math.min(1, grab.t / .8);
      if (!(grab.key === 'q' ? I.q : I.e) || out) { endGrab(); S.trick = null; } }
    else S.trick = null;
    if (S.trick) { S.trick.grabAmt = S.grab; S.trick.tweak = S.tweak; S.trick.body = S.spin; } }
  /** seconds until the wheels touch again (road falls away underneath) */
  function timeToLand() { const h = Math.max(0, S.y - Q.y), slope = -(S.vx * Q.nx + S.vz * Q.nz) / Math.max(.3, Q.ny), vr = S.vy - slope; return (vr + Math.sqrt(vr * vr + 2 * C.gAir * h)) / C.gAir; }
  function takeOff(from) { endSlide(true); setState('air'); S.grounded = false; S.airTime = 0; airFrom = from; airPeak = 0; airTricks = []; spinTotal = 0; spinV = 0; spinArm = 0; spinHold = 0; spinKey = 0; S.push = 0; man = null; if (from !== 'roll') coyote = 9; }
  function pop(v, kick) { // along the surface normal, mostly up
    const ch = popCharge, wasRamp = S.rampS >= 0 || airFrom === 'ramp' && S.state === 'air'; S.vx += S.ux * v * .25; S.vz += S.uz * v * .25; S.vy += v * (wasRamp ? .38 : 1); popBuf = 0; jumpT = -1; if (S.state !== 'air') takeOff(wasRamp ? 'ramp' : 'ollie'); coyote = 9; pitchV = -5.5 - v * .5; S.y += .004; bus.emit('ollie', { power: kick ? .4 : ch, vy: v }); }
  function land() {
    const vn = S.vx * Q.nx + S.vy * Q.ny + S.vz * Q.nz, impact = Math.max(0, -vn); S.vx -= Q.nx * vn; S.vy -= Q.ny * vn; S.vz -= Q.nz * vn; S.y = Q.y; S.grounded = true; const at = S.airTime; score.stats.airTime += at; score.stats.longestAir = Math.max(score.stats.longestAir, at);
    endGrab(); const t = S.trick; let clean = true, ok = true;
    if (t?.kind === 'flip' && !t.done) { if (t.progress > (Q.ramp ? .35 : .68)) { airTricks.push({ id: t.id, name: t.name, points: t.def.pts * .6, sketchy: true }); clean = false; } else ok = false; }
    // spin: whatever half turn is closest counts; way off means a slam
    const half = Math.round(S.spin / PI), err = Math.abs(S.spin - half * PI); if (err > .95 && at > .4) ok = false; else if (err > .5) clean = false;
    if (impact > (Q.ny < .7 ? 6 : C.impactBail)) ok = false;
    if (S.inv > 0) ok = true;
    if (!ok) { const v = hspd(); bus.emit('land', { impact, clean: false, air: at }); return bail(impact > C.impactBail ? 'slam' : 'trick', Math.max(5, impact), S.vx * .1, 2.4 + v * .06, S.vz * .1); }
    if (t?.kind === 'flip') { for (const [k, n] of [['flip', t.def.flip], ['shuv', t.def.shuv], ['imp', t.def.imp ?? 0]]) if (n) { rebase(k, n * TAU); } S.trick = null; } S.trick = null; queued = null; pend = null;
    const dec = Math.abs(Math.round(spinTotal / PI)); if (dec >= 1 && clean) airTricks.push({ id: 'spin' + dec, name: `${dec * 180}`, points: [0, 120, 300, 600, 1000, 1500, 2200][Math.min(dec, 6)] });
    if (half % 2) revert = .28; else rebase('spin', half * PI); spinV = 0;
    if (at > .95) airTricks.push({ id: 'air', name: `Big Air ${at.toFixed(1)}s`, points: 70 * at ** 1.8, air: true });
    const quality = !clean ? .45 : clamp(1.05 - err * .8 - Math.max(0, impact - 6) * .06, .5, 1), flat = airTricks.length > 1 ? 1.15 : 1;
    for (const a of airTricks) { const p = score.add(a.name, (a.air ? a.points : pts(a.id, a.points)) * flat * (clean ? 1 : .7), 1, a.id); if (!a.air) score.stats.tricks++; bus.emit('trick:land', { id: a.id, name: a.name, points: p, mult: game.combo?.mult ?? 1, quality }); }
    const f = Math.hypot(S.vx, S.vy, S.vz); if (airTricks.length && clean && f > 3) boost = Math.min(1.8, .5 + .35 * airTricks.length); if (!clean) { S.vx *= .86; S.vy *= .86; S.vz *= .86; }
    airTricks = []; landCV += clamp(impact * 1.55, 1.2, 12); setState('ride'); S.airTime = 0; coyote = 9; S.kind = Q.kind; if (Q.kind === 'grass' && S.vx ** 2 + S.vz ** 2 > 300) S.wobble = Math.min(.85, S.wobble + .35);
    bus.emit('land', { impact, clean, air: at, quality }); }
  // ---------------------------------------------------------------- slide / manual / grind
  function endSlide(silent) { if (!sliding) return; const T = slideT, p = slidePts; sliding = 0; S.sliding = false; const good = !silent && T > .45 && slideMax > .8 && Math.abs(wrap(S.psi - Q.heading)) < .3 && hspd() > 6; if (good) { boost = Math.max(boost, 2.2); } const got = p > 35 ? score.add(slideMax > 1.25 ? 'Stand-up Slide' : 'Powerslide', p * (good ? 1.3 : 1), 1, 'slide') : 0; score.stats.drift += T; slideT = slidePts = slideMax = 0; bus.emit('slide:end', { points: got, time: T, perfect: good }); if (S.state === 'slide') setState('ride'); }
  function startManual(by) { if (hspd() < 2.5) return; man = { t: 0, by, pts: 0 }; S.balance = (Math.sin(S.s * 7.7) > 0 ? 1 : -1) * .12; S.balanceV = 0; endSlide(true); pend = null; bus.emit('trick:start', { id: 'manual', name: 'Manual' }); }
  function endManual(how) { if (!man) return; const t = man.t; man = null; if (how === 'fail') { bus.emit('trick:fail', { id: 'manual', name: 'Manual' }); score.lose(); S.vx *= .8; S.vy *= .8; S.vz *= .8; S.wobble = Math.min(.9, S.wobble + .5); landCV += 5; return; } if (t > .35) { const p = score.add('Manual', pts('manual', 60 + 170 * t), 1, 'manual'); bus.emit('trick:land', { id: 'manual', name: 'Manual', points: p, mult: game.combo?.mult ?? 1, quality: 1 - Math.abs(S.balance) * .5 }); } }
  function tryGrind() {
    if (regrind > 0 || flipping() && S.trick.progress < .55) return false;
    for (const b of surface.barriersNear(S.s)) { if (!b.grind || S.s < b.s0 + .5 || S.s > b.s1 - .8) continue; const bd = b.d(S.s), top = Q.y - (Q.d - bd) * Q.Ry + b.height, h = S.y - top, off = S.d - bd, vr = S.vy - Q.Ty * hspd();
      if (Math.abs(off) > 1.15) continue; const vT = S.vx * Q.Tx + S.vz * Q.Tz, vR = S.vx * Q.Rx + S.vz * Q.Rz, ang = Math.atan2(Math.abs(vR), Math.abs(vT)); if (vT < 3.5 || ang > .8) continue;
      if (vr < 2 && h < 1.1 && h > -.3) { const k = -off * 26 - vR * 7; S.vx += Q.Rx * k * H; S.vz += Q.Rz * k * H; } // magnet
      if (vr < .8 && h < .16 && h > -.32 && Math.abs(off) < .55) { // lock on
        const extra = Math.abs(wrap(S.spin)), yaw = Math.max(ang * 1.2, extra > PI / 2 ? PI - extra : extra), I = S.I; const type = yaw > .42 || I.steer * -b.side > .5 && ang > .2 ? 'board' : I.brake > .5 ? 'fiveo' : I.push > .5 && I.slide ? 'nose' : 'fifty';
        const half = Math.round(S.spin / PI); if (airTricks.length || S.trick || Math.abs(half) > 0) { const t = S.trick; endGrab(); if (t?.kind === 'flip') { if (!t.done) airTricks.push({ id: t.id, name: t.name, points: t.def.pts }); for (const [k, n] of [['flip', t.def.flip], ['shuv', t.def.shuv], ['imp', t.def.imp ?? 0]]) if (n) rebase(k, n * TAU); } S.trick = null; const dec = Math.abs(Math.round(spinTotal / PI)); if (dec) airTricks.push({ id: 'spin' + dec, name: `${dec * 180}`, points: 120 * dec }); for (const a of airTricks) { const p = score.add(a.name, pts(a.id, a.points), 1, a.id); score.stats.tricks++; bus.emit('trick:land', { id: a.id, name: a.name, points: p, mult: game.combo?.mult ?? 1, quality: 1 }); } airTricks = []; }
        rebase('spin', half * PI); grind = { b, v: Math.hypot(vT, S.vy * .4), type, t: 0, ox: off, oy: h, sg: sgn(vR || -b.side), ph: S.s, pts: 0 }; S.balance = clamp(off * .25, -.15, .15); S.balanceV = 0; S.grounded = false; setState('grind'); spinV = 0; S.airTime = 0; landCV += 3.5; queued = null; pend = null;
        S.grindType = type; bus.emit('grind:start', { type, name: GRINDS[type][0], barrier: b.type, pos: new THREE.Vector3(S.x, S.y, S.z) }); return true; } }
    return false; }
  function endGrind(why) { const g = grind; if (!g) return; grind = null; regrind = .35; score.stats.grind += g.t; let p = 0; const [name, k] = GRINDS[g.type]; if (why !== 'fail') p = score.add(name, pts('g' + g.type, (90 + 230 * g.t) * k * (g.b.type === 'guardrail' ? 1.1 : 1)), 1, g.type); bus.emit('grind:end', { points: p, type: g.type, name, time: g.t, why }); }
  function stepGrind(I) {
    const g = grind, b = g.b; g.t += H; S.s += g.v * H / Math.max(.4, 1 - b.d(S.s) * Q.kappa); const out = S.s > b.s1 - .15 || S.s < b.s0;
    track.frame(S.s, surface.frame); const f = surface.frame, m = Math.hypot(f.R.x, f.R.z), dd = b.d(S.s), k = Math.exp(-15 * H); g.ox *= k; g.oy *= k; const o = dd + g.ox;
    const x = f.pos.x + f.R.x / m * o, z = f.pos.z + f.R.z / m * o; S.x = x; S.z = z; S.y = f.pos.y + dd * f.R.y / m + b.height + g.oy; S.d = o; surface.query(Q, x, z, S.s);
    g.v += (-f.T.y * C.g * 1.25 - .9) * H; g.v = Math.min(g.v, 34); S.vx = f.T.x * g.v; S.vy = f.T.y * g.v; S.vz = f.T.z * g.v; S.psi += wrap(f.heading - S.psi) * ex(16);
    S.ux += (f.U.x - S.ux) * ex(14); S.uy += (f.U.y - S.uy) * ex(14); S.uz += (f.U.z - S.uz) * ex(14);
    const yawT = g.type === 'board' ? g.sg * 1.4 : 0; slideSpring(yawT, 12); S.pitch += ((g.type === 'fiveo' ? -.3 : g.type === 'nose' ? .3 : 0) - S.pitch) * ex(10);
    // balance: an inverted pendulum, A/D catches it
    const hard = 1.5 + Math.min(g.t, 8) * .3; S.balanceV += (S.balance * hard * 1.5 + I.steer * 5.2 + (Math.sin(g.t * 2.3 + g.ph) + .6 * Math.sin(g.t * 5.1 + g.ph * 2)) * .75) * H; S.balanceV *= Math.exp(-2.9 * H); S.balance += S.balanceV * H; S.lean += (S.balance * .8 - S.lean) * ex(14);
    S.airTime = 0; S.above = b.height; score.hold(1.4); S.crouch += (.42 + landC - S.crouch) * ex(12);
    if (Math.abs(S.balance) > 1) { const roadSide = -b.side; endGrind('fail'); if (sgn(S.balance) === roadSide) { takeOff('drop'); S.vx += Q.Rx * roadSide * 1.6; S.vz += Q.Rz * roadSide * 1.6; S.vy += .6; score.lose(); bus.emit('trick:fail', { id: 'grind', name: 'Grind' }); return; } takeOff('drop'); if (S.inv > 0) { S.vx += Q.Rx * roadSide * 1.6; S.vz += Q.Rz * roadSide * 1.6; return; } return bail('grind', 6, Q.Rx * b.side * 3, 2.2, Q.Rz * b.side * 3); }
    if (popBuf > 0 || out || g.v < 1.5) { const p = popBuf > 0, v = p ? lerp(C.popMin, C.popMax, popCharge) : 1.5; endGrind(out ? 'end' : 'pop'); takeOff(p ? 'ollie' : 'drop'); const side = -b.side * 1.8; S.vx += Q.Rx * side; S.vz += Q.Rz * side; S.vy += v; popBuf = 0; if (p) { pitchV = -6; bus.emit('ollie', { power: popCharge, vy: v }); } } }
  function slideSpring(target, w) { slideV += ((target - S.slide) * w * w - 2 * w * .92 * slideV) * H; S.slide += slideV * H; }
  // ---------------------------------------------------------------- ground
  function stepGround(I) {
    const nx = Q.nx, ny = Q.ny, nz = Q.nz, sn = Math.sin(S.psi), cs = Math.cos(S.psi); let fy = -(sn * nx - cs * nz) / ny, fl = 1 / Math.hypot(1, fy); // forward on the surface
    let fx = sn * fl, fz = -cs * fl; fy *= fl; let v = S.vx * fx + S.vy * fy + S.vz * fz; const ctl = S.controls;
    const herr = wrap(S.psi - Q.heading), onRoad = Q.kind !== 'grass';
    // --- steering -> curvature
    const st = S.steer, kl = C.kappa0 / Math.cbrt(1 + (C.kappa0 * v * v / (C.aSteer * (sliding ? 1.25 : 1) * lerp(1, .84, S.tuck) * (.45 + .55 * Q.mu))) ** 3);
    const kr = Q.kappa / Math.max(.4, 1 - S.d * Q.kappa), ff = onRoad ? C.assistFF * lerp(1, .42, smoothstep(.014, .05, Math.abs(Q.kappa))) * smoothstep(1.2, .5, Math.abs(herr)) * (sliding ? .45 : 1) : .3;
    let k = S.lean * kl + kr * ff; const vv = Math.max(v, 1.3); let yr = k * vv; const hands = 1 - Math.min(1, Math.abs(steerIn) * 1.3);
    yr -= clamp(herr, -.6, .6) * C.assistAlign * (onRoad ? hands : .4 * hands) * smoothstep(1, 6, v); if (Math.abs(herr) > 1.15) yr -= sgn(herr) * (Math.abs(herr) - 1.15) * 4; // never lets you ride back uphill by accident
    if (hands > .5 && onRoad && Math.abs(S.d) > Q.half - .75) yr -= sgn(S.d) * (Math.abs(S.d) - Q.half + .75) * .22 * hands * Math.min(v, 14) / 14; // drifting off by inattention is gently discouraged
    const lim = (sliding ? C.slideLat : C.aGrip) * (.35 + .65 * Q.mu); if (Math.abs(yr * v) > lim) yr = sgn(yr) * lim / v;
    // speed wobble: standing tall, fast, and steering hard
    const wT = smoothstep(C.wobbleV - 2, C.wobbleV + 6, v) * (1 - S.tuck) * (.35 + 1.1 * Math.abs(S.lean)) + (Q.kind === 'grass' ? smoothstep(9, 20, v) * .8 : 0); S.wobble += clamp(wT - S.wobble, -.9 * H, .75 * H); wobPh += H * (34 + 6 * S.wobble); yr += Math.sin(wobPh) * S.wobble * S.wobble * .55; if (S.wobble > .985 && v > 12) { S.wobble = .9; if (S.inv <= 0) return bail('wobble', 7, S.vx * .15, 2.6, S.vz * .15); }
    S.psi += yr * H; S.gLat += (yr * v / C.g - S.gLat) * ex(16);
    // --- longitudinal
    const slopeA = -C.g * ny * ny * (Q.ramp ? .35 : 1) * (fy / Math.max(.2, fl)) * fl * C.slopeGain; let a = slopeA; const roll = C.crr * C.g * C.slopeGain + Q.drag * smoothstep(0, 5, v) * (Q.kind === 'grass' ? 1 + v * .05 : 1);
    a -= lerp(C.dragUp, C.dragTuck, S.tuck) * v * v; const wantTuck = I.push > .3 && ctl && !I.brake && !man;
    a -= .028 * (yr * v) ** 2 / 9; // carving scrubs a little
    let brake = 0; if (I.brake > .1 && !man) brake = I.brake * (sliding ? .4 : 1); S.braking += (brake - S.braking) * ex(brake > S.braking ? 11 : 9); a -= S.braking * C.footBrake * smoothstep(-.2, 1.6, v) * (.5 + .5 * Q.mu);
    // push cycle, then tuck
    if (S.push > 0) { S.push += H / C.pushPeriod; const p = S.push; if (p > .22 && p < .62) a += C.pushImpulse / (.4 * C.pushPeriod) * 1.57 * Math.sin((p - .22) / .4 * PI) * lerp(1, .42, smoothstep(2, C.pushMax, v)); if (!S.pushKick && p > .24) { S.pushKick = true; bus.emit('push', {}); } if (p >= 1) S.push = 0; if (sliding || S.crouch > .75 && jumpT >= 0 || brake) S.push = 0; }
    if (S.push === 0 && wantTuck && !sliding && jumpT < 0 && v < C.pushMax * .94 && Math.abs(S.lean) < .8 && !Q.ramp) { S.push = .001; S.pushKick = false; }
    const tk = wantTuck && S.push === 0 && v > C.pushMax * .8 && !sliding ? 1 : 0; S.tuck += (tk - S.tuck) * ex(tk ? 5.5 : 7); a += S.tuck * C.pumpAcc * (1 - smoothstep(C.pumpMax * .6, C.pumpMax, v)); S.pumping = 0;
    if (boost > 0) { const b = Math.min(boost, 5 * H); boost -= b; v += b; }
    // --- powerslide
    const wantSlide = I.slide && ctl && v > C.slideMin && !man && Q.kind !== 'grass'; if (wantSlide && !sliding) { const sg = Math.abs(steerIn) > .12 ? sgn(steerIn) : slideT > .12 ? sgn(Q.kappa || S.lean || 1) : 0; if (sg) { sliding = sg; slideT = slidePts = slideMax = 0; S.sliding = true; setState('slide'); bus.emit('slide:start', { side: sg }); } else slideT += H; }
    if (sliding && !wantSlide) endSlide(false); if (!sliding && !I.slide) slideT = 0;
    if (sliding) { slideT += H; const into = clamp(steerIn * sliding, -1, 1); slideSpring(sliding * (into >= 0 ? 1.02 + .34 * into : 1.02 + .5 * into), C.slideOmega); const sa = Math.abs(Math.sin(S.slide)); slideMax = Math.max(slideMax, Math.abs(S.slide)); a -= C.slideDecel * sa * sa * (.4 + .6 * Q.mu) * lerp(.8, 1.12, into > 0 ? into : 0); slidePts += sa * v * H * 5.5; S.wobble *= Math.exp(-2.5 * H); score.hold(1.2); }
    else slideSpring(0, 17);
    // --- manual
    if (man) { man.t += H; const hard = 1.6 + Math.min(man.t, 9) * .33, c = I.push - I.brake; S.balanceV += (S.balance * hard * 1.5 - c * 5 + Math.sin(man.t * 3.1 + S.s) * .7) * H; S.balanceV *= Math.exp(-2.9 * H); S.balance += S.balanceV * H; S.manual += ((.62 + .38 * S.balance) - S.manual) * ex(16); score.hold(1.2);
      if (Math.abs(S.balance) > 1) endManual('fail'); else if (man.by === 'qe' && !(I.q && I.e) || v < 1.8) endManual('ok'); }
    else { S.manual = S.manual < .004 ? 0 : S.manual * (1 - ex(13)); S.balance += (0 - S.balance) * ex(8); }
    // --- integrate
    v += (a - (v > 0 ? Math.min(roll, v / H) : 0)) * H; if (v < 0) v = 0; if (v < .12 && slopeA < .6 && !S.push) v = 0;
    let vl = -Math.sin(yr * H) * v; // sideways velocity left over from turning, eaten by grip
    const sn2 = Math.sin(S.psi), cs2 = Math.cos(S.psi); fy = -(sn2 * nx - cs2 * nz) / ny; fl = 1 / Math.hypot(1, fy); fx = sn2 * fl; fz = -cs2 * fl; fy *= fl;
    const rx = fy * nz - fz * ny, ry = fz * nx - fx * nz, rz = fx * ny - fy * nx; S.latSlip = (S.latSlip ?? 0) * Math.exp(-22 * H) + vl; vl = S.latSlip; S.vx = fx * v + rx * vl; S.vy = fy * v + ry * vl; S.vz = fz * v + rz * vl;
    const wasRamp = Q.ramp, oy = S.y, os = S.s, od = S.d; const px = S.x, pz = S.z; S.x += S.vx * H; S.y += S.vy * H; S.z += S.vz * H; surface.query(Q, S.x, S.z, S.s);
    // riding into the side of a kicker: bump off it instead of teleporting on top
    if (Q.ramp && !wasRamp && Q.rampH > .16) { const r = Q.ramp, side = Math.abs(od - r.d) > r.width / 2 - .02 ? sgn(od - r.d) : 0; if (side) { const push = r.d + side * (r.width / 2 + .03) - Q.d; S.x += Q.Rx * push; S.z += Q.Rz * push; S.psi = Q.heading + side * .12; surface.query(Q, S.x, S.z, S.s); if (rampHit <= 0) { rampHit = .5; bus.emit('wallhit', { impact: 1.5, pos: new THREE.Vector3(S.x, S.y, S.z) }); } } }
    // rock cut / steep bank: a wall, not a launch pad
    if (Q.kind === 'grass' && Q.ny < .64) { const l = 1 / Math.hypot(Q.nx, Q.nz), hx = Q.nx * l, hz = Q.nz * l, vn = -(S.vx * hx + S.vz * hz); if (vn > 0) { if (vn > 5.5 && S.inv <= 0) { S.x = px; S.z = pz; S.y = oy; surface.query(Q, px, pz, os); return bail('offroad', vn, hx * vn * .4, 2.6, hz * vn * .4); } S.vx = (S.vx + hx * vn * 1.15) * .96; S.vz = (S.vz + hz * vn * 1.15) * .96; S.x = px + S.vx * H; S.z = pz + S.vz * H; S.psi += wrap(Math.atan2(S.vx, -S.vz) - S.psi); S.latSlip = 0; surface.query(Q, S.x, S.z, os); if (wallCd <= 0 && vn > .5) { wallCd = .25; bus.emit('wallhit', { impact: vn, pos: new THREE.Vector3(S.x - hx * .3, S.y + .4, S.z - hz * .3), type: 'bank' }); } } }
    S.s = Q.s; S.d = Q.d; S.kind = Q.kind; S.rampS = Q.ramp ? Q.ramp.s : -1;
    if (Q.ramp && !wasRamp) { S.rampEntry = v; S.push = 0; } if (Q.ramp) { S.lastRamp = Q.ramp; }
    const gap = S.y - Q.y; // surface dropped away faster than gravity: we are flying
    if (gap > .5 * C.gAir * H * H + (wasRamp && !Q.ramp ? .01 : .02)) { const ramp = wasRamp && !Q.ramp; takeOff(ramp ? 'ramp' : 'roll'); coyote = 0; if (ramp) { const slope = -(S.vx * Q.nx + S.vz * Q.nz) / Q.ny; let vr = S.vy - slope; vr = clamp(vr * 1.02, C.rampVyMin * (.6 + wasRamp.height * .5), C.rampVyMax); if (popBuf > 0 || jumpT >= 0) { popCharge = jumpT >= 0 ? clamp(jumpT / C.chargeT, 0, 1) : popCharge; vr = Math.min(vr + lerp(.7, 1.7, popCharge), C.rampVyMax + 1); popBuf = 0; jumpT = -1; coyote = 9; bus.emit('ollie', { power: popCharge, vy: vr }); } const hv = hspd(), want = Math.max(hv, (S.rampEntry ?? hv) * .985) / Math.max(hv, .1); S.vx *= want; S.vz *= want; S.vy = slope * want + vr; bus.emit('ramp', { height: wasRamp.height, vy: vr, s: wasRamp.s }); } }
    else S.y = Q.y;
    const tl = S.rampS >= 0 ? 30 : Q.kind === 'grass' ? 11 : 22; S.ux += (Q.nx - S.ux) * ex(tl); S.uy += (Q.ny - S.uy) * ex(tl); S.uz += (Q.nz - S.uz) * ex(tl); S.pitch += (0 - S.pitch) * ex(16); S.lift += (0 - S.lift) * ex(20); S.above = 0;
    if (S.state !== 'air') { setState(sliding ? 'slide' : v < .1 && S.push === 0 ? 'idle' : 'ride'); if (popBuf > 0) { if (man) endManual('ok'); pop(lerp(C.popMin, C.popMax, Math.pow(popCharge, .8))); } }
    if (revert > 0) { revert -= H; } else if (Math.abs(S.spin) > .001) { const t = Math.round(S.spin / TAU) * TAU || (Math.abs(S.spin) > PI * .75 ? sgn(S.spin) * TAU : 0); S.spin += (t - S.spin) * ex(9); if (Math.abs(S.spin - t) < .015) { rebase('spin', t); S.spin = 0; } } }
  // ---------------------------------------------------------------- air
  function stepAir(I) {
    S.airTime += H; coyote += H; const hv = hspd(), assist = Q.kappa * hv * .6 * smoothstep(1, .4, Math.abs(wrap(S.psi - Q.heading))) * H, c = Math.cos(assist), n = Math.sin(assist), vx = S.vx; // bend the flight with the road a little
    S.vx = vx * c - S.vz * n; S.vz = vx * n + S.vz * c; const lat = I.steer * (spinKey ? .9 : 2.6) * H, sn = Math.sin(S.psi), cs = Math.cos(S.psi); S.vx += cs * lat; S.vz += sn * lat; S.vy -= C.gAir * H; const drag = 1 - .0006 * hv * H; S.vx *= drag; S.vz *= drag;
    S.x += S.vx * H; S.y += S.vy * H; S.z += S.vz * H; if (hv > .5) S.psi += wrap(Math.atan2(S.vx, -S.vz) - S.psi) * ex(30); surface.query(Q, S.x, S.z, S.s); S.s = Q.s; S.d = Q.d; S.rampS = -1; S.above = S.y - Q.y; airPeak = Math.max(airPeak, S.above);
    const ttl = timeToLand(); S.ttl = ttl;
    if (popBuf > 0 && coyote < C.coyote) pop(lerp(C.popMin, C.popMax, popCharge));
    // body spin with snap to half turns
    const key = Math.abs(I.steer) > .5 ? sgn(I.steer) : 0; if (key !== spinHold) { spinHold = key; if (spinArm !== -1 && S.airTime > .02) spinArm = key ? 1 : 0; else if (!key) spinArm = 0; }
    if (key && spinArm === 0 && S.airTime > .24 && ttl > .5 && airFrom !== 'drop') spinArm = 1; spinKey = spinArm === 1 && !I.slide ? key : 0;
    const toLand = Math.max(.02, ttl - .05); if (spinKey && ttl > .3) { const w = spinKey * C.spinRate * (airFrom === 'ramp' ? 1.06 : 1); spinV += (w - spinV) * ex(11); }
    else { const goal = Math.round((S.spin + spinV * .13) / PI) * PI, w = Math.min(17, Math.max(9, 3.2 / toLand)); spinV += ((goal - S.spin) * w * w - 2 * w * spinV) * H; } const ds = spinV * H; S.spin += ds; spinTotal += ds;
    trickStep(I, ttl); landC += (0 - landC) * ex(8);
    // tilt: nose follows the arc on the way up, matches the ground on the way down
    const k = ex(ttl < .35 ? 13 : 3.2), nx = lerp(Q.nx, 0, .3), nz = lerp(Q.nz, 0, .3); S.ux += (nx - S.ux) * k; S.uy += (1 - S.uy) * k; S.uz += (nz - S.uz) * k; pitchV += (-S.pitch * 95 - pitchV * 15) * H; S.pitch += pitchV * H; slideSpring(0, 15);
    S.tuck += (0 - S.tuck) * ex(6); S.braking += (0 - S.braking) * ex(10); S.gLat += (0 - S.gLat) * ex(8); S.wobble += (0 - S.wobble) * ex(3); S.manual = S.manual < .004 ? 0 : S.manual * (1 - ex(12)); S.balance += (0 - S.balance) * ex(8);
    if (!S.finished && tryGrind()) return; if (S.y <= Q.y) { land(); if (S.state !== 'bail' && popBuf > 0) pop(lerp(C.popMin, C.popMax, popCharge)); else if (S.state !== 'bail' && I.q && I.e) startManual('qe'); } }
  // ---------------------------------------------------------------- walls
  function walls(od, os) {
    if (S.state === 'grind') return; const foot = S.y - Q.y; scrape = 0;
    for (const b of surface.barriersNear(S.s)) { const inside = S.s >= b.s0 && S.s <= b.s1; if (!inside) continue; const bd = b.d(S.s); if (foot > b.height - .22) continue;
      if (regrind > 0 && foot > b.height - .6) continue; const gap = C.r + b.thick, was = od - bd, now = S.d - bd; let side = sgn(was); const entered = os < b.s0 || os > b.s1;
      if (entered && Math.abs(now) < b.thick + .08 && hspd() > 7 && S.state !== 'bail') { if (S.inv <= 0) return bail('wall', hspd(), -S.vx * .3, 3, -S.vz * .3); }
      if (Math.abs(now) >= gap && sgn(now) === side) continue; if (Math.abs(was) < .05) side = -b.side;
      const fix = bd + side * gap - S.d, l = 1 / Math.hypot(Q.Rx, Q.Rz), ox = Q.Rx * l * -side, oz = Q.Rz * l * -side; S.x += Q.Rx * l * fix; S.z += Q.Rz * l * fix; S.d = bd + side * gap; const y0 = S.y - Q.y; surface.query(Q, S.x, S.z, S.s); S.y = Q.y + y0;
      const vn = S.vx * ox + S.vz * oz; if (vn <= 0) continue; const v = hspd();
      if (S.state !== 'bail' && vn > C.wallBail && S.inv <= 0) { S.vx -= ox * vn * 1.15; S.vz -= oz * vn * 1.15; S.vx *= .55; S.vz *= .55; return bail('wall', vn, -ox * vn * .1, 1.6 + vn * .07, -oz * vn * .1); /* slammed against it and thrown back into the road */ }
      const r = 1.12 + .1 * Math.min(1, vn / 3), loss = Math.max(.55, 1 - vn * .055); S.vx = (S.vx - ox * vn * r) * loss; S.vz = (S.vz - oz * vn * r) * loss; if (S.state !== 'bail') { const h = Math.atan2(S.vx, -S.vz); if (v > .5) S.psi += wrap(h - S.psi); S.latSlip = 0; leanV = 0; if (S.lean * -side > 0) S.lean *= .3; }
      if (v > 1) scrape = 1; if (vn > .55 && wallCd <= 0 && S.state !== 'bail') { wallCd = .22; S.wobble = Math.min(.8, S.wobble + vn * .07); bus.emit('wallhit', { impact: vn, pos: new THREE.Vector3(S.x + ox * C.r, S.y + .5, S.z + oz * C.r), type: b.type }); } } S.scrape = scrape; }
  function solids() { // trees, houses, posts
    if (Math.abs(S.d) < Q.half && !ctx.dynamicColliders.length) return; for (const o of statics.near(S.x, S.z)) { const dx = S.x - o.x, dz = S.z - o.z; if (dx * dx + dz * dz > (o.r + C.r) ** 2) continue; if (Number.isFinite(o.y0) && (S.y > o.y0 + o.h || S.y + 1.7 < o.y0 - 1)) continue; let nx, nz, pen;
      if (o.box) { const lx = dx * o.c - dz * o.n, lz = dx * o.n + dz * o.c, qx = o.hx + C.r - Math.abs(lx), qz = o.hz + C.r - Math.abs(lz); if (qx <= 0 || qz <= 0) continue; const ax = qx < qz; pen = ax ? qx : qz; const mx = ax ? sgn(lx) : 0, mz = ax ? 0 : sgn(lz); nx = mx * o.c + mz * o.n; nz = -mx * o.n + mz * o.c; }
      else { const l = Math.hypot(dx, dz) || 1e-3; nx = dx / l; nz = dz / l; pen = o.r + C.r - l; }
      S.x += nx * pen; S.z += nz * pen; const vn = -(S.vx * nx + S.vz * nz); if (vn <= 0) continue; S.vx += nx * vn * 1.1; S.vz += nz * vn * 1.1; if (S.state === 'bail') { S.vx *= .6; S.vz *= .6; continue; }
      if (vn > (o.r < .12 ? 9 : 4.2) && S.inv <= 0) return bail('obstacle', vn, nx * vn * .5, 2.4 + vn * .12, nz * vn * .5); S.psi = hspd() > .3 ? S.psi + wrap(Math.atan2(S.vx, -S.vz) - S.psi) : S.psi; if (vn > .6 && wallCd <= 0) { wallCd = .25; bus.emit('wallhit', { impact: vn, pos: new THREE.Vector3(S.x, S.y + .5, S.z), type: 'obstacle' }); } } }
  // ---------------------------------------------------------------- traffic
  const veh = []; let nv = 0; const mem = new WeakMap(), vR = new THREE.Vector3();
  function gatherTraffic() { nv = 0; const L = ctx.traffic?.vehicles; if (!L) return; for (const v of L) { if (!v?.pos || v.active === false || v.mesh?.visible === false && v.active === undefined && v.mesh?.isObject3D && v.culled === undefined && v.hidden) continue; const P = v.pos, dx = P.x - S.x, dz = P.z - S.z; if (dx * dx + dz * dz > 4900) continue; if (v.parts) { for (let i = 0; i < v.parts.length; i++) gatherBox(v, v.parts[i], i === 0); continue; } gatherBox(v, v, true); } }
  /** v = the vehicle, b = one of its boxes (articulated ones have several); near misses only count once per vehicle */
  function gatherBox(v, b, counts) { const P = v.pos, o = veh[nv] ??= {}; nv++; o.counts = counts; { 
      let cx = P.x, cy = P.y + (b.half?.y ?? .75), cz = P.z; const c = b.center; if (c) { if (Math.abs(c.x - P.x) < 14 && Math.abs(c.z - P.z) < 14 && Math.abs(c.y - P.y) < 8) { cx = c.x; cy = c.y; cz = c.z; } else if (c.x * c.x + c.z * c.z < 150) { vR.copy(c); if (v.quat) vR.applyQuaternion(v.quat); cx = P.x + vR.x; cy = P.y + vR.y; cz = P.z + vR.z; } }
      if (b.quat) vR.set(0, 0, 1).applyQuaternion(b.quat); else vR.copy(v.vel).normalize(); const l = Math.hypot(vR.x, vR.z) || 1; o.fx = vR.x / l; o.fz = vR.z / l; o.x = cx; o.y = cy; o.z = cz; o.vx = v.vel?.x ?? 0; o.vy = v.vel?.y ?? 0; o.vz = v.vel?.z ?? 0; o.hx = b.half?.x ?? .9; o.hy = b.half?.y ?? .75; o.hz = b.half?.z ?? 2.2; o.v = v; let m = mem.get(b); if (!m) mem.set(b, m = { lx: 0, lz: 0, step: -9, min: 9, armed: false, cd: 0, threat: false }); o.m = m; } }
  let stepN = 0;
  function traffic(tau) {
    for (let i = 0; i < nv; i++) { const o = veh[i], m = o.m, dx = S.x - o.x - o.vx * tau, dz = S.z - o.z - o.vz * tau; const lz = dx * o.fx + dz * o.fz, lx = -dx * o.fz + dz * o.fx; // lx: + = vehicle's right... (f x up)
      const fresh = m.step !== stepN - 1, ax = fresh ? lx : m.lx, az = fresh ? lz : m.lz; m.lx = lx; m.lz = lz; m.step = stepN; if (m.cd > 0) m.cd -= H; // on collision course within two seconds? getting out of the way is a dodge
      if (o.counts && S.controls && S.state !== 'bail' && Number.isFinite(o.v.d)) { const cl = Math.abs(lz) < Math.abs(az) ? (Math.abs(az) - Math.abs(lz)) / H : 0, tt = cl > 3 ? (Math.abs(lz) - o.hz) / cl : 99; if (tt < 2 && tt > .3 && Math.abs(S.d - o.v.d) < o.hx + .42) m.threat = true; }
      if (Math.abs(lz) > o.hz + 9 || S.state === 'bail') { if (S.state === 'bail') m.threat = false; if (Math.abs(lz) > o.hz + 9) { m.armed = true; m.min = 9; m.over = false; } if (Math.abs(lz) > o.hz + 9 && Math.abs(lz) > Math.abs(az)) m.threat = false; continue; }
      const top = o.y + o.vy * tau + o.hy, foot = S.y, rvx = S.vx - o.vx, rvz = S.vz - o.vz, rel = Math.hypot(rvx, rvz);
      const gx = Math.max(0, Math.abs(lx) - o.hx - .22), gz = Math.max(0, Math.abs(lz) - o.hz - .22), dist = Math.hypot(gx, gz); if (foot < top) m.min = Math.min(m.min, dist); else if (dist < .05) m.over = true;
      // passed it?
      if (m.armed && !fresh && Math.abs(lz) > Math.abs(az) && Math.abs(lz) > o.hz * .6) { m.armed = false; const dodge = m.threat; m.threat = false; if (m.over && m.cd <= 0 && o.counts) { const p = score.add('Car Hop', 900, 2, 'hop'); bus.emit('trick:land', { id: 'hop', name: 'Car Hop', points: p, mult: game.combo?.mult ?? 1, quality: 1 }); } else if (o.counts && (m.min < C.nearMiss || dodge && m.min < 4) && rel > (o.v.dir > 0 ? 2.5 : 5) && m.cd <= 0 && S.controls) { const c = Math.max(0, 1 - m.min / C.nearMiss), same = o.v.dir > 0, own = S.d < 0 && !same, p0 = (70 + 380 * c * c) * clamp(rel / 26, .5, 1.7) * (own ? 1.4 : 1) + (dodge ? 180 : 0), p = score.add(c > .78 ? 'Insane Close Call' : dodge ? same ? 'Overtake' : 'Dodge' : own ? 'Oncoming Near Miss' : 'Near Miss', p0, dodge ? 2 : 1, 'near'); score.stats.nearMisses++; bus.emit('nearmiss', { dist: m.min, points: p, dodge, same, vehicle: o.v, side: (o.x + o.vx * tau - S.x) * Math.cos(S.psi) + (o.z + o.vz * tau - S.z) * Math.sin(S.psi) > 0 ? 1 : -1, rel }); } }
      if (foot > top + .05 || foot + 1.6 < o.y - o.hy) continue;
      // swept point against the box grown by the rider's radius, in the vehicle's frame
      const X = o.hx + C.r, Z = o.hz + C.r; let t0 = 0, t1 = 1, axis = -1; const ddx = lx - ax, ddz = lz - az; const slab = (p, d, h, id) => { if (Math.abs(d) < 1e-9) return Math.abs(p) < h; let a = (-h - p) / d, b = (h - p) / d; if (a > b) { const t = a; a = b; b = t; } if (a > t0) { t0 = a; axis = id; } if (b < t1) t1 = b; return t0 <= t1; };
      if (!slab(ax, ddx, X, 0) || !slab(az, ddz, Z, 1)) continue; if (axis < 0) axis = X - Math.abs(ax) < Z - Math.abs(az) ? 0 : 1; const clip = axis === 1 && X - Math.abs(ax + ddx * t0) < C.clip; if (clip) axis = 0; // only caught a corner: shoved aside, not flattened
      if (foot > top - .4 && S.state === 'air' && S.vy < 1) { S.y = top + .06; S.vy = 3.6 + Math.max(0, o.vy); m.cd = 1; m.armed = false; const p = score.add('Roof Bonk', 1200, 2, 'roof'); bus.emit('trick:land', { id: 'roof', name: 'Roof Bonk', points: p, mult: game.combo?.mult ?? 1, quality: 1 }); bus.emit('land', { impact: 5, clean: true, roof: true }); landCV += 6; continue; }
      const sg = axis ? sgn(az + ddz * t0) : sgn(ax + ddx * t0), nx = axis ? o.fx * sg : -o.fz * sg, nz = axis ? o.fz * sg : o.fx * sg, vn = -(rvx * nx + rvz * nz); // surface normal, world
      const pen = axis ? Z - sg * lz : X - sg * lx; if (pen > 0) { S.x += nx * (pen + .01); S.z += nz * (pen + .01); if (axis) m.lz = sg * (Z + .01); else m.lx = sg * (X + .01); } m.armed = false;
      const lim = axis ? C.frontBail : C.sideBail; if (vn > lim && S.inv <= 0) { S.vx += nx * vn * .9; S.vz += nz * vn * .9; if (grind) endGrind('fail'); ctx.traffic?.blast?.(o.v); return bail('vehicle', vn, nx * vn * .42, 2.8 + Math.min(4, vn * .13), nz * vn * .42); }
      if (clip) { S.vx *= .86; S.vz *= .86; S.wobble = Math.min(.8, S.wobble + .4); if (wallCd <= 0) { wallCd = .3; m.cd = 1; bus.emit('wallhit', { impact: 4, pos: new THREE.Vector3(S.x - nx * C.r, S.y + .8, S.z - nz * C.r), type: 'vehicle', vehicle: o.v }); } }
      if (vn > 0) { const e = axis ? 1.02 : 1.35, damp = axis ? 1 : .94; S.vx = (S.vx + nx * (vn * e + .35)) * damp; S.vz = (S.vz + nz * (vn * e + .35)) * damp; if (S.state !== 'air') { S.psi += wrap(Math.atan2(S.vx, -S.vz) - S.psi) * .8; S.latSlip = 0; } if (wallCd <= 0 && vn > .3) { wallCd = .3; m.cd = 1; S.wobble = Math.min(.85, S.wobble + .3); bus.emit('wallhit', { impact: vn + 1.5, pos: new THREE.Vector3(S.x - nx * C.r, S.y + .8, S.z - nz * C.r), type: 'vehicle', vehicle: o.v }); } } } }
  // ---------------------------------------------------------------- road scoring
  let fastT = 0;
  function roadScore() {
    const v = spd(); score.stats.topSpeed = Math.max(score.stats.topSpeed, v); if (S.state === 'bail') { corner = null; return; } const cs = S.corners;
    if (corner) { const c = corner; const lat = Math.min(v * v * Math.abs(Q.kappa), 14) / 9.81; c.sum += lat; c.n++; c.max = Math.max(c.max, lat); if (S.sliding) c.slide += H; if (S.s >= c.c.s1 - 2) { const g = c.sum / c.n, p = c.c.angle * 3.2 * Math.pow(g / .4, 1.2) * (c.c.hairpin ? 1.5 : 1); corner = null; if (p > 45) { const pp = score.add(c.c.name, p, c.c.hairpin ? 2 : c.c.angle > 45 ? 1 : 0, 'corner' + c.c.s0); score.stats.corners++; bus.emit('corner', { points: pp, angle: c.c.angle, name: c.c.name, g, maxG: c.max, slide: c.slide }); } } }
    while (cornerI < cs.length && S.s > cs[cornerI].s0) { const c = cs[cornerI++]; if (S.s < c.s0 + 6) corner = { c, sum: 0, n: 0, max: 0, slide: 0 }; }
    if (S.d < -.45 && S.d > -Q.half && v > 7 && S.state !== 'air') { offT += H; if (offT > .7) score.stream('oncoming', 'Oncoming Lane', v * H * 3.2); } else if (offT) { offT = 0; }
    if (v > 25) { fastT += H; if (fastT > 1) score.stream('speed', 'Top Speed', (v - 20) * H * 7, .5); } else fastT = 0; }
  // ---------------------------------------------------------------- master step
  function step(I, tau, live) {
    save(); stepN++; S.I = I; S.stateTime += H; if (S.inv > 0) S.inv -= H; if (wallCd > 0) wallCd -= H; if (regrind > 0) regrind -= H; if (rampHit > 0) rampHit -= H; if (popBuf > 0) popBuf -= H;
    // landing / charge compression spring drives the knees
    landCV += (-landC * 170 - landCV * 19) * H; landC = clamp(landC + landCV * H, -.12, .95);
    // --- shaped steering: quick to load, a touch calmer at speed; then a critically damped lean
    const v = hspd(), want = S.controls ? I.steer : I.steer, fast = smoothstep(10, 30, v), rate = Math.abs(want) > Math.abs(steerIn) || want * steerIn < 0 ? C.steerAttack * lerp(1.05, .8, fast) : C.steerRelease * lerp(1.1, .85, fast); steerIn += (want - steerIn) * ex(rate); S.steer = steerIn;
    if (S.state !== 'grind') { const w = C.leanOmega * lerp(1.08, .85, fast), t = S.state === 'air' ? steerIn * .35 : steerIn; leanV += ((t - S.lean) * w * w - 2 * w * leanV) * H; S.lean += leanV * H; }
    const J = I.jump && S.controls; if (J && jumpT < 0 && !jumpWas) jumpT = 0; if (jumpT >= 0 && J && (S.state !== 'air')) jumpT += H; if (!J && jumpWas && jumpT >= 0) { popCharge = clamp(jumpT / C.chargeT, 0, 1); popBuf = C.buffer; jumpT = -1; } jumpWas = J;
    if (S.state !== 'grind' && S.state !== 'bail') { const c = Math.max(jumpT >= 0 ? clamp(.25 + jumpT / C.chargeT * .75, 0, 1) * .9 : 0, pend ? .5 : 0, sliding ? .34 : 0, S.state === 'air' ? clamp(.75 - S.airTime * 1.1, .12, .6) : 0); S.crouch += (clamp(c + landC, 0, 1) - S.crouch) * ex(20); }
    // --- Q / E / S+W   (W is held most of the time, so it only counts as a trick modifier when freshly pressed)
    pushAge = I.push > .5 && !pushWas ? 0 : pushAge + H; pushWas = I.push > .5;
    const qd = I.q && !qWas, ed = I.e && !eWas; qT = I.q ? qd ? 0 : qT < 0 ? -1 : qT + H : -1; eT = I.e ? ed ? 0 : eT < 0 ? -1 : eT + H : -1; const qu = !I.q && qWas, eu = !I.e && eWas; qWas = I.q; eWas = I.e;
    const ground = S.state === 'ride' || S.state === 'slide' || S.state === 'idle';
    if (S.controls && ground) {
      if ((qd || ed) && !pend && !man) pend = { key: qd ? 'q' : 'e', dir: dirKey(I), t: 0 };
      if (pend) { pend.t += H; if (I.q && I.e) { pend = null; startManual('qe'); } else if (pend.t > .055) { const p = pend; pend = null; popCharge = .4; pop(jumpT > 0 ? Math.max(C.quickPop, lerp(C.popMin, C.popMax, clamp(jumpT / C.chargeT, 0, 1))) : C.quickPop, true); startFlip(FLIP_MAP[p.key][p.dir], timeToLand()); } }
    }
    else if (S.controls && S.state === 'air') { const ttl = S.ttl ?? timeToLand();
      if (qd && I.e || ed && I.q) { pend = null; } // both held = manual on touchdown
      else if (qd || ed) { const key = qd ? 'q' : 'e'; if (flipping()) queued = FLIP_MAP[key][dirKey(I)]; else if (!grab) { if (ttl > 1.05) pend = { key, dir: dirKey(I), t: 0 }; else if (ttl > .34) startFlip(FLIP_MAP[key][dirKey(I)], ttl); } }
      if (pend) { pend.t += H; const held = pend.key === 'q' ? I.q : I.e; if (!held) { startFlip(FLIP_MAP[pend.key][pend.dir], ttl); pend = null; } else if (pend.t > .15) { startGrab(pend.key, dirKey(I) === 'n' ? pend.dir : dirKey(I)); pend = null; } }
      if (!grab && !pend && !S.trick && ttl > .34 && (I.q !== I.e) && Math.max(qT, eT) > .25) startGrab(I.q ? 'q' : 'e', dirKey(I)); }
    // --- motion
    const os = S.s, od = S.d;
    if (S.state === 'grind') stepGrind(I); else if (S.state === 'air') stepAir(I); else if (S.state === 'bail') stepBail(); else stepGround(I);
    if (S.state !== 'bail') { traffic(tau); if (S.state !== 'bail') walls(od, os); if (S.state !== 'bail' && S.state !== 'grind') solids(); } else walls(od, os);
    if (live) roadScore();
    if (S.state !== 'bail' && !S.finished) { if (Math.abs(S.d) > Q.half + 9.5 || S.above < -4) bail('offroad', 5, 0, 1.5, 0); else if (S.state === 'air' && Q.y - surface.frame.pos.y < -9 && S.y < surface.frame.pos.y - 5) bail('fall', 9, 0, 0, 0); }
    stuckT = S.state !== 'bail' && Math.abs(S.d) > Q.half + .9 && hspd() < 2.5 ? stuckT + H : 0; const wallIn = Math.abs(S.d) > Q.half + 1 && S.state !== 'air' && surface.barriersNear(S.s).some(b => b.side === sgn(S.d) && S.s > b.s0 && S.s < b.s1); outT = wallIn ? outT + H : 0; S.stuck = stuckT > 2.2 || outT > 2.6;
    score.update(H, S.state === 'air' || S.state === 'grind' || !!man || !!sliding);
    if (!Number.isFinite(S.x + S.y + S.z + S.vx + S.psi)) { console.warn('[physics] state reset', JSON.stringify({ x: S.x, y: S.y, z: S.z, vx: S.vx, vy: S.vy, psi: S.psi, s: S.s, st: S.state, w: S.wobble, l: S.lean, sl: S.slide, ls: S.latSlip, lc: landC, q: [Q.nx, Q.ny, Q.kappa, Q.y, Q.kind] })); S.latSlip = 0; place(S.s || 20, 1.75, 6); } }
  function stepBail() { const b = S.bail; b.t += H; const g = S.y - Q.y; S.vy -= C.g * H; const v = hspd(), onG = g < .03; if (onG) { const k = Math.max(0, 1 - 7.5 * H / Math.max(v, .01)); S.vx *= k; S.vz *= k; }
    S.x += S.vx * H; S.y += S.vy * H; S.z += S.vz * H; surface.query(Q, S.x, S.z, S.s); S.s = Q.s; S.d = Q.d; if (S.y < Q.y) { S.y = Q.y; if (S.vy < 0) S.vy *= -.2; const nv = -(S.vx * Q.nx + S.vz * Q.nz) / Q.ny; if (S.vy < nv) S.vy = nv; } S.above = S.y - Q.y;
    for (const [k, l] of [['ux', Q.nx], ['uy', Q.ny], ['uz', Q.nz]]) S[k] += (l - S[k]) * ex(8); for (const k of ['lean', 'tuck', 'braking', 'pitch', 'wobble', 'manual', 'gLat', 'crouch', 'grab', 'tweak', 'lift', 'balance']) S[k] += (0 - S[k]) * ex(6); slideSpring(0, 8); }
  // ---------------------------------------------------------------- publish (render interpolation)
  const o = {}, vU = new THREE.Vector3(), vF = new THREE.Vector3(), vX = new THREE.Vector3(), m4 = new THREE.Matrix4(), q1 = new THREE.Quaternion(), AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);
  function publish(p, al) {
    for (let i = 0; i < LERP.length; i++) o[LERP[i]] = prev[i] + (S[LERP[i]] - prev[i]) * al;
    p.pos.set(o.x, o.y, o.z); p.vel.set(o.vx, o.vy, o.vz); vU.set(o.ux, o.uy, o.uz).normalize(); p.up.copy(vU); const y = o.psi;
    vF.set(Math.sin(y), 0, -Math.cos(y)); vF.addScaledVector(vU, -vF.dot(vU)).normalize(); p.forward.copy(vF);
    const b = o.psi + o.slide; vF.set(Math.sin(b), 0, -Math.cos(b)); vF.addScaledVector(vU, -vF.dot(vU)).normalize(); vX.crossVectors(vU, vF); m4.makeBasis(vX, vU, vF); p.quat.setFromRotationMatrix(m4);
    // board-only motion, about the deck centre (offset compensates so consumers just apply boardLocal then boardOffset)
    const man = -Math.max(0, o.manual) * .42; p.boardLocal.setFromAxisAngle(AY, -o.spin - o.shuv).multiply(q1.setFromAxisAngle(AX, o.pitch + man + o.imp)).multiply(q1.setFromAxisAngle(AZ, o.flip));
    vX.set(0, C.board, 0).applyQuaternion(p.boardLocal); p.boardOffset.set(-vX.x, C.board - vX.y + o.lift, -vX.z); if (man < -.001) { p.boardOffset.y += -Math.sin(man) * .36; }
    p.bodyYaw = -o.spin; p.speed = Math.hypot(o.vx, o.vy, o.vz); p.s = o.s; p.d = o.d; p.heading = o.psi; p.state = S.finished && S.state !== 'air' && S.state !== 'grind' ? 'finish' : S.state; p.grounded = S.grounded; p.airTime = o.airTime; p.heightAbove = o.above; p.steer = o.steer; p.lean = o.lean + Math.sin(wobPh) * o.wobble * o.wobble * .3; p.crouch = o.crouch; p.tuck = o.tuck; p.braking = o.braking; p.pushing = S.push; p.slideAngle = o.slide; p.manual = o.manual; p.balance = o.balance; p.stateTime = S.stateTime; p.gLat = o.gLat; p.wobble = o.wobble;
    p.trick = S.trick; p.bail = S.bail; p.rampS = S.rampS; p.surface = S.kind; p.scraping = S.scrape ? 1 : 0; p.invulnerable = Math.max(0, S.inv); p.grindType = grind?.type ?? null; p.grindBarrier = grind?.b.type ?? null; p.ttl = S.state === 'air' ? S.ttl ?? 0 : 0; p.charge = jumpT >= 0 ? clamp(jumpT / C.chargeT, 0, 1) : 0; }
  return { S, Q, step, place, publish, save, bail, gatherTraffic, get sliding() { return sliding; }, get grind() { return grind; }, get manual() { return man; }, endSlide, endGrind, endManual };
}
