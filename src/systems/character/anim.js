// Procedural animator: pose blending -> critically damped springs -> inertial layers -> IK solve.
import * as THREE from 'three';
import { clamp, lerp, smoothstep as ss } from '../../core/rng.js';
import { NAMES, B, J, LEN, limbQuat, hingeQuat } from './rig.js';
import { POSES, GRABS, I, NP, OMEGA } from './poses.js';
import { deckTop, deckHalf } from './board.js';
const D = Math.PI / 180, V = () => new THREE.Vector3(), Qn = () => new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), XA = new THREE.Vector3(1, 0, 0), ZA = new THREE.Vector3(0, 0, 1);
const sat = x => clamp(x, 0, 1);
const STANCE = { L: .262, R: -.262 };
export function createAnimator(ctx, rig, board) {
  const { player: P } = ctx, T = new Float32Array(NP), X = Float32Array.from(POSES.idle), Vl = new Float32Array(NP), tmp = new Float32Array(NP);
  const S = { t: 0, push: 0, brake: 0, slide: 0, air: 0, menu: 1, cele: 0, grab: 0, grabId: null, manual: 0, grind: 0, tuck: 0, crouch: 0, carve: 0, heave: 0, heaveV: 0, lean: 0, leanV: 0, a: 0, gL: 0, gR: 0, wob: 0, byLast: 0, byRate: 0, yawRate: 0, lastHead: 0, landT: 9, handL: 0, handR: 0, slideSide: 1, ax: 0, az: 0, breathe: 0 };
  const hd = V(), pole = V(), hinge = V(), lastVel = V(), acc = V(), v1 = V(), v2 = V(), v3 = V(), v4 = V(), q1 = Qn(), q2 = Qn(), q3 = Qn(), qi = Qn(), first = { v: true };
  const QP = Qn(), QB = Qn(), QBd = Qn(), Qpel = Qn(), Qch = Qn(), Qh = Qn(), Qtor = Qn(), pBoard = V();
  const mixP = (p, w) => { if (w <= .0005) return; for (let i = 0; i < NP; i++) T[i] += (p[i] - T[i]) * w; };
  const dampS = (k, to, l, dt) => S[k] = lerp(S[k], to, 1 - Math.exp(-l * dt));
  const contact = { L: true, R: true, posL: V(), posR: V(), scrapeR: false, handL: false, handR: false, handPosL: V(), handPosR: V() };
  ctx.bus.on('land', e => { S.landT = 0; S.heaveV -= clamp((e.impact ?? 3) * .30, .4, 3.0); });
  ctx.bus.on('ollie', e => { S.heaveV += 1.0 + (e.power ?? .5); }); ctx.bus.on('wallhit', e => { S.wob = Math.min(1, S.wob + .6); });

  function targets(dt) { const v = P.speed, st = P.state, menu = ctx.game.state === 'menu' || (v < .35 && st === 'idle') ? 1 : 0, air = st === 'air', t = S.t; const trick = P.trick, tr = trick ? sat(trick.progress ?? 0) : 0;
    dampS('menu', menu, 4, dt); dampS('push', P.pushing > 0 && !air ? 1 : 0, 11, dt); dampS('brake', !air && st !== 'slide' && P.braking > .05 && v > .4 ? sat(P.braking * 1.5) : 0, 9, dt); dampS('air', air ? 1 : 0, 16, dt);
    dampS('manual', P.manual, 9, dt); dampS('grind', st === 'grind' ? 1 : 0, 12, dt); dampS('tuck', air ? 0 : P.tuck, 5, dt); dampS('crouch', P.crouch, 14, dt); dampS('cele', st === 'finish' || ctx.game.state === 'finished' ? 1 : 0, 4, dt);
    // travel direction in the board frame
    let a = 0; if (v > 1 && !air) { v1.copy(P.vel).applyQuaternion(qi.copy(P.quat).invert()); a = Math.atan2(v1.x, v1.z); if (Math.abs(a) > 1.9) a = Math.sign(a) * 1.9; } S.a = lerp(S.a, a, 1 - Math.exp(-14 * dt));
    const sl = st === 'slide' ? Math.max(.35, sat((Math.abs(S.a) - .12) / .75)) : sat((Math.abs(S.a) - .5) / .6) * (air ? 0 : 1); dampS('slide', sl, 9, dt); if (Math.abs(S.a) > .12) S.slideSide = S.a < 0 ? 1 : -1; // 1: heelside (rider faces downhill)
    T.set(POSES.cruise); mixP(POSES.idle, S.menu);
    const leanT = clamp(P.lean, -1, 1), k = ss(3, 13, v); S.carve = lerp(S.carve, leanT, 1 - Math.exp(-9 * dt)); const c = S.carve; const cw = Math.pow(Math.abs(c), .8) * k * (1 - S.menu);
    mixP(c > 0 ? POSES.toe : POSES.heel, cw * (1 - .75 * S.tuck));
    mixP(POSES.tuck, S.tuck * (1 - .35 * Math.abs(c))); mixP(POSES.crouch, S.crouch * (1 - .25 * S.tuck));
    // subtle life: weight shifts, breathing, looking around
    const n1 = Math.sin(t * .83) + .6 * Math.sin(t * 1.37 + 1), n2 = Math.sin(t * .61 + 2) + .5 * Math.sin(t * 1.93), calm = 1 - .7 * Math.max(S.tuck, S.crouch), rid = 1 - S.menu;
    T[I.h] += .010 * n1 * calm; T[I.h + 1] += (.010 * n2 * rid + .004 * Math.sin(t * 1.9)) * calm; T[I.h + 2] += .012 * n2 * calm; T[I.c] += 2.5 * n1 * calm; T[I.c + 1] += (1.6 * n2 + 1.1 * Math.sin(t * 1.9)) * calm; for (const [q, s] of [[I.L, 1], [I.R, -1]]) { T[q + 1] += (.022 * n1 * s + .008 * Math.sin(t * 1.9)) * calm * (rid * .8 + .2); T[q + 2] += .02 * n2 * calm * rid; T[q] += .015 * n1 * calm * rid; }
    if (S.menu > .01) { const lk = Math.sin(t * .31) + Math.sin(t * .19 + 1); T[I.k] += S.menu * 26 * Math.tanh(lk * 2.2) * Math.abs(lk) * .7; T[I.k + 1] += S.menu * 5 * Math.sin(t * .27 + 2); T[I.p] += S.menu * 3 * Math.sin(t * .37); T[I.h] += S.menu * .018 * Math.sin(t * .37); }
    // push cycle
    if (S.push > .005) { mixP(POSES.push, S.push); const ph = P.pushing > 0 ? P.pushing % 1 : 0; pushFoot(ph); const b = I.r; for (let i = 0; i < 5; i++) T[b + i] = lerp(T[b + i], PF[i], S.push); T[I.K + 1] = Math.max(T[I.K + 1], S.push); const stroke = ss(.16, .30, ph) * (1 - ss(.55, .72, ph)), sw = Math.sin((ph - .12) * Math.PI * 2);
      T[I.h + 1] -= .085 * stroke * S.push; T[I.h + 2] += (.03 - .06 * ph) * S.push; T[I.c + 1] += 9 * stroke * S.push; T[I.p] += 10 * sw * S.push; T[I.c] -= 8 * sw * S.push; T[I.L + 2] -= .26 * sw * S.push; T[I.L + 1] += .08 * Math.abs(sw) * S.push; T[I.R + 2] += .26 * sw * S.push; T[I.R + 1] += .08 * Math.abs(sw) * S.push; }
    contact.scrapeR = S.brake > .5 && S.push < .3; if (S.brake > .005) { mixP(POSES.brake, S.brake * (1 - S.push) * (1 - S.slide)); T[I.r + 1] += Math.sin(t * 61) * .002 * S.brake; }
    if (S.slide > .005) mixP(S.slideSide > 0 ? POSES.slideHeel : POSES.slideToe, S.slide);
    const bl = P.balance ?? 0; const m = S.manual * (1 - S.slide); if (Math.abs(m) > .01) { mixP(m > 0 ? POSES.manual : POSES.nosemanual, sat(Math.abs(m) * 1.6)); balance(.7, 3.2); T[I.h + 2] += .05 * bl * S.manual; T[I.c + 2] -= 10 * bl * S.manual; T[I.L + 1] += .12 * Math.abs(bl); T[I.R + 1] += .12 * Math.abs(bl); }
    if (S.grind > .01) { mixP(POSES.grind, S.grind); balance(S.grind, 4.1); }
    if (S.air > .005) { const h = P.heightAbove ?? 0, up = 1 - ss(.05, .17, P.airTime), dn = P.vel.y < 0 ? 1 - ss(.35, 1.1, h) : 0; tmp.set(T); T.set(POSES.air); mixP(POSES.pop, up); mixP(POSES.land, dn * (1 - up)); T[I.c + 2] += Math.sin(t * 3.1) * 3; T[I.L + 1] += .05 * Math.sin(t * 5.2); T[I.R + 1] += .05 * Math.sin(t * 5.2 + 2);
      const g = trick && (trick.kind === 'grab' || trick.grab ? GRABS[trick.id] ?? GRABS[trick.grab] ?? GRABS.indy : null); if (g) S.grabId = g; const turning = trick && !g && (Math.abs(trick.flip ?? 0) > .01 || Math.abs(trick.shuv ?? 0) > .01 || /flip|shuv|impossible|hard|laser|heel/i.test(trick.id + trick.name)); if (turning) { const w = ss(.0, .16, tr) * (1 - ss(.80, .97, tr)); mixP(POSES.flip, w); T[I.K] = T[I.K + 1] = w > .02 ? Math.max(w, .6) : 0; }
      if (S.grab > .01 && S.grabId) mixP(POSES[S.grabId[0]], sat(S.grab * 1.2)); for (let i = 0; i < NP; i++) T[i] = lerp(tmp[i], T[i], S.air); }
    const grabbing = air && trick && !!(trick.kind === 'grab' || trick.grab ? GRABS[trick.id] ?? GRABS[trick.grab] ?? GRABS.indy : null) && tr < .97; dampS('grab', grabbing ? 1 : 0, grabbing ? 9 : 11, dt);
    const wb = Math.max(S.wob, P.wobble ?? 0); if (wb > .01) { T[I.h] += Math.sin(t * 17) * .030 * wb; T[I.c + 1] += Math.sin(t * 15 + 1) * 9 * wb; T[I.c + 2] += Math.sin(t * 13) * 10 * wb; T[I.L + 1] += (.16 + .18 * Math.sin(t * 14)) * wb; T[I.R + 1] += (.18 + .18 * Math.sin(t * 13 + 2)) * wb; T[I.L] += .12 * Math.sin(t * 12) * wb; T[I.R] += .12 * Math.sin(t * 11) * wb; T[I.h + 1] -= .06 * wb; } S.wob *= Math.exp(-dt * 1.6);
    if (S.cele > .01) { mixP(POSES.celebrate, S.cele * sat(1.2 - v * .1)); const u = Math.abs(Math.sin(t * 4.4)); T[I.L + 1] += (.10 * u - .05) * S.cele; T[I.R + 1] += (.10 * (1 - u) - .05) * S.cele; T[I.h + 1] -= .03 * u * S.cele; T[I.c] += 8 * Math.sin(t * 2.2) * S.cele; }
    return air; }
  function balance(w, f) { const t = S.t, a = Math.sin(t * f) + .5 * Math.sin(t * f * 1.73 + 1), b = Math.sin(t * f * .9 + 1.2) + .5 * Math.sin(t * f * 1.91); T[I.L + 1] += .14 * a * w; T[I.R + 1] -= .14 * a * w; T[I.L] += .10 * b * w; T[I.R] += .10 * Math.cos(t * f) * w; T[I.c + 2] += 7 * a * w; T[I.h + 2] -= .022 * a * w; T[I.h] += .015 * b * w; }
  // rear-foot path of a push, in the body frame: [x, y, z, yaw, heel] offsets from the rear stance spot
  const PF = [0, 0, 0, 0, 0], PK = [[0, 0, 0, 0, -80, 0], [.10, -.12, .09, .16, -30, 4], [.20, -.250, .015, .60, -4, -14], [.27, -.255, -.080, .52, -4, 0], [.42, -.255, -.080, .16, -4, 4], [.54, -.255, -.075, -.18, -6, 34], [.63, -.245, .03, -.36, -8, 58], [.76, -.20, .19, -.20, -22, 34], [.89, -.09, .13, -.02, -58, 8], [1, 0, 0, 0, -80, 0]];
  function pushFoot(p) { let i = 0; while (i < PK.length - 2 && p > PK[i + 1][0]) i++; const a = PK[Math.max(i - 1, 0)], b = PK[i], c = PK[i + 1], d = PK[Math.min(i + 2, PK.length - 1)], h = c[0] - b[0], t = sat((p - b[0]) / h), t2 = t * t, t3 = t2 * t; for (let q = 0; q < 5; q++) { const m0 = i ? (c[q + 1] - a[q + 1]) / (c[0] - a[0]) * h : 0, m1 = i < PK.length - 2 ? (d[q + 1] - b[q + 1]) / (d[0] - b[0]) * h : 0; PF[q] = (2 * t3 - 3 * t2 + 1) * b[q + 1] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * c[q + 1] + (t3 - t2) * m1; } PF[1] = Math.max(PF[1], p > .22 && p < .60 ? -.0805 : -.075); contact.pushDown = p > .24 && p < .58; }

  const eul = (o, y, p, r) => o.setFromAxisAngle(UP, y).multiply(q3.setFromAxisAngle(XA, p)).multiply(q3.setFromAxisAngle(ZA, r));
  const { pos, quat } = rig, foot = { L: { a: V(), q: Qn() }, R: { a: V(), q: Qn() } };
  const spineQ = [Qn(), Qn()];
  function ik(root, target, l1, l2, pole, mid) { v1.subVectors(target, root); let d = v1.length(); const mx = (l1 + l2) * .9985; if (d > mx) { target.copy(root).addScaledVector(v1, mx / d); d = mx; } const mn = Math.abs(l1 - l2) + .06; if (d < mn) { v1.setLength(mn); target.copy(root).add(v1); d = mn; } v1.subVectors(target, root).divideScalar(d); v2.copy(pole).addScaledVector(v1, -pole.dot(v1)).normalize(); const c = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), s = Math.sqrt(Math.max(0, 1 - c * c)); mid.copy(root).addScaledVector(v1, c * l1).addScaledVector(v2, s * l1); hinge.crossVectors(v2, v1); }
  const ikT = { L: { p: V(), q: Qn(), w: 0 }, R: { p: V(), q: Qn(), w: 0 } };
  function handBasis(side, dir, palm, out) { v3.crossVectors(palm, v4.copy(dir).negate()); if (side === 'L') v3.negate(); return limbQuat(dir, v3, out); }

  function solve(dt) { // everything relative to player.pos
    const x = X, by = P.bodyYaw || 0; QP.copy(P.quat);
    const roll = S.lean; q1.setFromAxisAngle(ZA, roll); QB.copy(QP).multiply(q1); Qtor.copy(QP).multiply(q1.setFromAxisAngle(ZA, roll * .55)); if (by) { q1.setFromAxisAngle(UP, by); QB.multiply(q1); Qtor.multiply(q1); }
    // board frame at the deck
    board.deckNode.updateMatrix(); QBd.copy(board.root.quaternion).multiply(board.deckNode.quaternion); pBoard.copy(board.deckNode.position).applyQuaternion(board.root.quaternion).add(board.root.position);
    // feet
    for (const s of ['L', 'R']) { const b = s === 'L' ? I.f : I.r, K = sat(x[I.K + (s === 'L' ? 0 : 1)]), fx = x[b], fz = STANCE[s] + x[b + 2], yaw = x[b + 3] * D, heel = x[b + 4] * D, F = foot[s]; const cx = Math.sin(yaw), cz = Math.cos(yaw);
      const bx = fx - cx * .056 + (s === 'L' ? .004 : .004), bz = fz - cz * .056, dy = deckTop(clamp(fx, -.09, .09) * (1 - K), clamp(fz, -.33, .33)) + x[b + 1] + (1 - K) * .001; 
      eul(q1, yaw, 0, x[b + 5] * D); quat[B['toe' + s]].copy(q1); q2.copy(q1).multiply(q3.setFromAxisAngle(XA, heel)); // ankle after pivoting about the ball (heel up) or heel (toes up)
      const py = heel >= 0 ? -.088 : -.088, pz = heel >= 0 ? LEN.ball : -.05; v1.set(0, py, pz); v2.copy(v1).applyQuaternion(q2); v3.copy(v1).applyQuaternion(q1).sub(v2).add(v4.set(bx, dy + .088, bz));
      // blend board frame <-> body frame
      v1.copy(v3).applyQuaternion(QBd).add(pBoard); v4.copy(v3).applyQuaternion(QB); F.a.lerpVectors(v1, v4, K); q3.copy(QBd).slerp(QB, K); F.q.copy(q3).multiply(q2); quat[B['toe' + s]].premultiply(q3); if (heel < 0) quat[B['toe' + s]].copy(F.q); }
    // pelvis: drop or shift until both legs reach
    eul(Qpel, x[I.p] * D, x[I.p + 1] * D, x[I.p + 2] * D).premultiply(q1.copy(QB).slerp(Qtor, .35)); const hip = pos[B.hips].set(x[I.h], x[I.h + 1] + S.heave, x[I.h + 2]).applyQuaternion(QB); if (S.air > .01) hip.addScaledVector(v1.copy(pBoard).sub(v2.set(0, 0, 0)), 0);
    const maxL = (LEN.thigh + LEN.shin) * .992; for (let it = 0; it < 3; it++) for (const s of ['L', 'R']) { v1.copy(J['thigh' + s]).sub(J.hips).applyQuaternion(Qpel).add(hip); v2.subVectors(foot[s].a, v1); const d = v2.length(); if (d > maxL) hip.addScaledVector(v2, (d - maxL) / d); }
    // torso
    const lead = clamp(S.byRate * .05, -.5, .5); const slideTwist = S.a * (.10 + .15 * S.slide) * (S.slideSide < 0 ? 1.6 : 1); eul(Qch, x[I.c] * D + lead + slideTwist, x[I.c + 1] * D, x[I.c + 2] * D).premultiply(Qtor);
    quat[B.hips].copy(Qpel); spineQ[0].copy(Qpel).slerp(Qch, .30); spineQ[1].copy(Qpel).slerp(Qch, .68); quat[B.spine1].copy(spineQ[0]); quat[B.spine2].copy(spineQ[1]); quat[B.chest].copy(Qch);
    const chain = (c, p) => pos[B[c]].copy(J[c]).sub(J[p]).applyQuaternion(quat[B[p]]).add(pos[B[p]]); chain('spine1', 'hips'); chain('spine2', 'spine1'); chain('chest', 'spine2'); chain('neck', 'chest');
    // head: look down the road and into the corner; never wring the neck
    let ly = x[I.k] * D + S.a * .9 + lead * 1.7 + clamp(-S.yawRate * .22, -.5, .5) * 0; const cyaw = x[I.c] * D + lead + slideTwist; ly = cyaw + clamp(ly - cyaw, -1.38, 1.38); eul(Qh, ly, x[I.k + 1] * D, -roll * .15).premultiply(q1.copy(QP)); if (by) Qh.copy(QP).multiply(q1.setFromAxisAngle(UP, by)).multiply(eul(q2, ly, x[I.k + 1] * D, 0));
    quat[B.neck].copy(Qch).slerp(Qh, .42); chain('head', 'neck'); quat[B.head].copy(Qh); quat[B.hood].copy(Qch).slerp(quat[B.neck], .25); chain('hood', 'chest'); quat[B.pack].copy(Qch).slerp(spineQ[1], .35); chain('pack', 'chest'); { const j = sat(P.speed / 25) * .004; pos[B.pack].addScaledVector(UP, Math.sin(S.t * 31) * j); }
    // hands: targets on board / asphalt
    ikT.L.w = ikT.R.w = 0; contact.handL = contact.handR = false;
    if (S.grab > .01 && S.grabId) for (let i = 1; i < S.grabId.length; i++) { const s = S.grabId[i][0], ex = S.grabId[i][1], ez = S.grabId[i][2], H = ikT[s], w = deckHalf(ez); if (Math.abs(ex) === 1) { v1.set(ex * (w + .012), deckTop(w, ez) + .040, ez); v2.set(-ex, 0, 0); } else { v1.set(.01 + ex * .09, deckTop(0, ez) + .038, Math.sign(ez) * (.512 - Math.abs(ex) * .03)); v2.set(0, 0, -Math.sign(ez)); } hd.set(0, -1, 0).applyQuaternion(QBd); H.p.copy(v1).applyQuaternion(QBd).add(pBoard); handBasis(s, hd, v2.applyQuaternion(QBd), H.q); H.w = ss(0, 1, S.grab); }
    if (S.slide > .2 && P.grounded !== false) { const hs = S.slideSide > 0, w = ss(.45, 1, S.slide) * ss(6, 9, P.speed + 3 * S.slide); const H = ikT.R; const u = hs ? 1 : -1; H.p.set(hs ? .46 : -.50, .034 + .0015 * Math.sin(S.t * 70), hs ? -.25 : -.14).applyQuaternion(QP); v2.copy(P.up ?? UP); H.p.addScaledVector(v2, .05 + .0015 * Math.sin(S.t * 70) - H.p.dot(v2)); v2.negate(); /* on the road, not on the leaning deck's plane */ v4.set(u * .55, -.04, hs ? -.75 : .45).normalize().applyQuaternion(QP); handBasis('R', hd.copy(v4), v2, H.q); H.w = w; contact.handR = w > .7; }
    // arms
    for (const s of ['L', 'R']) { const e = s === 'L' ? 0 : 1, sg = e ? -1 : 1, b = e ? I.R : I.L, H = ikT[s], up = pos[B['upper' + s]], el = pos[B['fore' + s]], wr = pos[B['hand' + s]]; chain('clav' + s, 'chest'); wr.set(x[b], x[b + 1], x[b + 2]); if (lead) wr.applyQuaternion(q1.setFromAxisAngle(UP, lead)); wr.applyQuaternion(Qtor).add(pos[B.chest]); if (H.w > 0) wr.lerp(H.p, H.w);
      // clavicle follows the reach a little
      v3.copy(J['upper' + s]).sub(J['clav' + s]); v1.copy(v3).applyQuaternion(Qch); v2.subVectors(wr, pos[B['clav' + s]]); const reach = v2.length(); v2.normalize(); q1.setFromUnitVectors(v1.normalize(), v2); q2.identity().slerp(q1, .10 + .16 * ss(.35, .62, reach)); quat[B['clav' + s]].copy(q2).multiply(Qch); up.copy(v3).applyQuaternion(quat[B['clav' + s]]).add(pos[B['clav' + s]]);
      const er = x[I.e + e]; v4.set(sg * (.55 + er * .5), -.75 + er * .85, -.62).applyQuaternion(Qch); pole.copy(v4).normalize(); ik(up, wr, LEN.upper, LEN.fore, pole, el); hinge.negate();
      hingeQuat(v1.subVectors(el, up), hinge, quat[B['upper' + s]]); hingeQuat(v2.subVectors(wr, el), hinge, q1); const tw = x[I.w + e] * D * sg; q1.multiply(q2.setFromAxisAngle(UP, tw * .55)); quat[B['fore' + s]].copy(q1); q1.multiply(q2.setFromAxisAngle(UP, tw * .55)).multiply(q2.setFromAxisAngle(ZA, sg * x[I.b + e] * D * -1)); if (H.w > 0) { q1.slerp(H.q, H.w); } quat[B['hand' + s]].copy(q1);
      pos[B['fingers' + s]].set(0, -LEN.knuckle, 0).applyQuaternion(q1).add(wr); quat[B['fingers' + s]].copy(q1).multiply(q2.setFromAxisAngle(ZA, -sg * x[I.g + e] * 1.25)); }
    // where the glove really is (the reach can fall short of the ground target): sparks belong under it, and only while it touches
    if (contact.handR) { v1.set(0, -.055, 0).applyQuaternion(quat[B.handR]).add(pos[B.fingersR]); v2.copy(P.up ?? UP); const hgt = v1.dot(v2); contact.handGap = hgt; contact.handR = hgt < .11; contact.handPosR.copy(v1).addScaledVector(v2, .01 - hgt).add(P.pos); }
    // legs
    for (const s of ['L', 'R']) { const F = foot[s], sg = s === 'L' ? 1 : -1, th = pos[B['thigh' + s]], kn = pos[B['shin' + s]], an = pos[B['foot' + s]]; th.copy(J['thigh' + s]).sub(J.hips).applyQuaternion(Qpel).add(hip); an.copy(F.a); v4.set(sg * .22, 0, 1).applyQuaternion(Qpel).multiplyScalar(.8); v3.set(0, .15, 1).applyQuaternion(F.q); v4.add(v3); const tk = S.tuck * (1 - S.air) * (1 - S.push); if (tk > .01 && s === 'R') v4.addScaledVector(v3.set(.35, -.2, .9).applyQuaternion(QB), tk * 1.2); pole.copy(v4).normalize(); ik(th, an, LEN.thigh, LEN.shin, pole, kn); hingeQuat(v1.subVectors(kn, th), hinge, quat[B['thigh' + s]]); hingeQuat(v1.subVectors(an, kn), hinge, quat[B['shin' + s]]); quat[B['foot' + s]].copy(F.q); pos[B['toe' + s]].set(0, -.06, LEN.ball).applyQuaternion(F.q).add(an); contact['pos' + s].copy(an).addScaledVector(UP, -.088).add(P.pos); }
    contact.L = S.air < .3; contact.R = S.push > .4 ? !!contact.pushDown : S.air < .3; rig.commit(); }

  function step(dt) { S.t += dt; const air = targets(dt), fast = 1 + .9 * S.air + .7 * S.slide + .35 * S.push;
    // measured acceleration in the player frame drives inertia
    if (dt > 1e-5) { v1.subVectors(P.vel, lastVel).divideScalar(dt).applyQuaternion(qi.copy(P.quat).invert()); v1.clampLength(0, 40); acc.lerp(v1, 1 - Math.exp(-12 * dt)); lastVel.copy(P.vel); let d = (P.bodyYaw || 0) - S.byLast; if (Math.abs(d) > 1) d = 0; S.byRate = lerp(S.byRate, d / dt, 1 - Math.exp(-14 * dt)); S.byLast = P.bodyYaw || 0; }
    for (let i = 0; i < NP; i++) { const w = OMEGA[i] * (i >= I.f && i < I.g ? 1 + .4 * S.air : fast), y = X[i] - T[i], m = (Vl[i] + w * y) * dt, e = Math.exp(-w * dt); X[i] = T[i] + (y + m) * e; Vl[i] = (Vl[i] - w * m) * e; }
    const k = dt * .42; for (const q of [I.L, I.R]) { Vl[q] -= acc.x * k * .5; Vl[q + 1] -= clamp(acc.y, -12, 12) * k; Vl[q + 2] -= acc.z * k * .5; }
    // heave: under-damped leg suspension + road buzz
    const w0 = 13, z = .52; S.heaveV += (-w0 * w0 * S.heave - 2 * z * w0 * S.heaveV - clamp(acc.y, -15, 15) * .9 * (air ? .2 : 1)) * dt; S.heave = clamp(S.heave + S.heaveV * dt, -.34, .10); S.landT += dt;
    const g = P.gLat ? clamp(Math.atan(P.gLat / 9.81) / .62, -1, 1) : clamp(P.lean, -1, 1) * ss(2, 14, P.speed); const lt = clamp(lerp(clamp(P.lean, -1, 1) * ss(1, 12, P.speed), g, .5), -1, 1) * .56 * (1 - S.slide) * (air ? .3 : 1); const lw = 10, y = S.lean - lt, m = (S.leanV + lw * y) * dt, e = Math.exp(-lw * dt); S.lean = lt + (y + m) * e; S.leanV = (S.leanV - lw * m) * e;
    const bz = sat(P.speed / 26) * (P.grounded !== false ? 1 : 0); const h0 = S.heave; S.heave += bz * (.0022 * Math.sin(S.t * 71) + .0018 * Math.sin(S.t * 47.3)); solve(dt); S.heave = h0; }
  function reset() { Vl.fill(0); S.heave = 0; S.heaveV = -1.2; S.lean = S.leanV = 0; for (const k of ['push', 'brake', 'slide', 'air', 'grab', 'manual', 'grind', 'tuck', 'crouch', 'carve', 'wob', 'a', 'cele', 'byRate']) S[k] = 0; X.set(POSES[ctx.game.state === 'menu' ? 'idle' : 'cruise']); acc.set(0, 0, 0); lastVel.copy(P.vel); S.byLast = P.bodyYaw || 0; }
  return { step, reset, S, X, contact, foot };
}
