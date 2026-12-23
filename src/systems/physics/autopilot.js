import { clamp, rng, smoothstep } from '../../core/rng.js';
import { CFG as C } from './config.js';
/** Drives through the same virtual controller a human uses. */
export function createAutopilot(ctx, sim) {
  const { track } = ctx, R = rng(77), F = track.makeFrame(), I = { steer: 0, push: 0, brake: 0, slide: false, jump: false, q: false, e: false, analog: true }, k = track.samples.curvature, h = track.samples.heading;
  let lane = 1.75, laneT = 1.75, trickT = 5, act = null, actT = 0, slideHold = 0, dodge = 0, near = 0;
  // speed the corner allows at s, precomputed with braking distance baked in (backwards pass)
  const N = track.samples.n, vmax = new Float32Array(N); for (let i = 0; i < N; i++) { let a = 0; for (let q = -3; q <= 3; q++) a = Math.max(a, Math.abs(k[clamp(i + q, 0, N - 1)])); vmax[i] = Math.min(34, Math.sqrt(6.9 / Math.max(a, 1e-4))); } for (let i = N - 2; i >= 0; i--) vmax[i] = Math.min(vmax[i], Math.sqrt(vmax[i + 1] ** 2 + 2 * 4.1));
  const turnIn = (s, d) => Math.abs(h[clamp(s + d | 0, 0, N - 1)] - h[clamp(s | 0, 0, N - 1)]);
  function update(dt) {
    const S = sim.S, v = Math.hypot(S.vx, S.vz); I.q = I.e = I.jump = false; I.push = I.brake = 0; I.slide = false;
    // --- traffic: pick a line that stays clear
    let base = 1.75, block = Infinity, vb = 0, clear = true; const L = ctx.traffic?.vehicles ?? [], opts = [1.75, 2.75, .75, 3.36, -1.75]; let best = 1.75, bc = 1e9;
    for (const d of opts) { let c = Math.abs(d - 1.75) * 1.2 + Math.abs(d - lane) * .6 + (d < 0 ? 9 : d > 3 ? 3 : 0); for (const q of L) { if (!Number.isFinite(q.s) || !q.vel) continue; const ds = q.s - S.s; if (ds < -8 || ds > 230) continue; track.frame(q.s, F); const vs = q.vel.x * F.T.x + q.vel.z * F.T.z, rel = Math.max(v, Math.min(19, vmax[clamp(S.s + 10 | 0, 0, N - 1)] + 2)) - vs, hw = (q.half?.x ?? 1) + (d > 3 ? .6 : .75); if (rel <= .5 && ds > 3) continue; const t = Math.max(0, ds - (q.half?.z ?? 2) - 1.5) / Math.max(rel, .5); const hz = d < 0 ? 7 : 3.4; if (Math.abs(q.d - d) < hw && t < hz) c += 60 * (1 - t / hz) + 8 + (d < 0 && lane > 0 ? 30 : 0); if (ds < 70) clear = false; }
      if (d < 0 && (turnIn(S.s, 90) > .35)) c += 40; if (c < bc) { bc = c; best = d; } }
    for (const q of L) { if (!Number.isFinite(q.s) || !q.vel) continue; const ds = q.s - S.s - (q.half?.z ?? 2); if (ds < -2 || ds > 90 || Math.abs(q.d - lane) > (q.half?.x ?? 1) + .42) continue; track.frame(q.s, F); const vs = q.vel.x * F.T.x + q.vel.z * F.T.z; if (ds < block) { block = ds; vb = vs; } }
    // --- racing line inside the lane: hug the inside of the bend, dodge kickers that land in a corner
    const ka = k[clamp(S.s + v * .6 | 0, 0, N - 1)]; base = best; if (best > 0 && best < 3 && Math.abs(ka) > .006) base = clamp(best + clamp(ka * 34, -1, 1), .75, 3.1);
    let ramp = null; for (const r of track.ramps) { const ds = r.s - S.s; if (ds > -4 && ds < 60) ramp = r; } let useRamp = false; if (ramp && S.state !== 'air') { const fly = v * 2.1 + 14; useRamp = v > 9 && turnIn(ramp.s + 4, fly + 25) < .2 && clear; if (useRamp) base = ramp.d; else if (Math.abs(base - ramp.d) < ramp.width / 2 + .45) base = ramp.d > 1.9 ? ramp.d - ramp.width / 2 - .55 : ramp.d + ramp.width / 2 + .55; }
    laneT = base; lane += clamp(laneT - lane, -2.6 * dt, 2.6 * dt);
    // --- pure pursuit
    const Ld = 3.5 + v * .42; track.frame(S.s + Ld, F); const m = Math.hypot(F.R.x, F.R.z), tx = F.pos.x + F.R.x / m * lane - S.x, tz = F.pos.z + F.R.z / m * lane - S.z; let al = Math.atan2(tx, -tz) - S.psi; al -= Math.PI * 2 * Math.round(al / (Math.PI * 2)); const want = 2 * Math.sin(al) / Math.max(2, Math.hypot(tx, tz));
    const kl = C.kappa0 / Math.cbrt(1 + (C.kappa0 * v * v / (C.aSteer * (sim.sliding ? 1.25 : 1))) ** 3), kr = sim.Q.kappa / Math.max(.4, 1 - S.d * sim.Q.kappa), ff = C.assistFF * (1 - .58 * smoothstep(.014, .05, Math.abs(kr))) * (sim.sliding ? .45 : 1); I.steer = clamp((want - kr * ff) / kl, -1, 1);
    // --- speed
    let vt = vmax[clamp(S.s + v * .18 | 0, 0, N - 1)]; if (block < 60) vt = Math.min(vt, block < 9 ? Math.max(0, vb + (block - 7) * .5) : Math.sqrt(Math.max(0, vb * Math.abs(vb) + 2 * 3.4 * (block - 7)))); if (ctx.game.state === 'finished') vt = Math.sqrt(Math.max(0, 2 * 2.4 * (track.length - 26 - S.s)));
    if (v < vt - .6) I.push = 1; else if (v > vt + .5) { I.brake = clamp((v - vt) / 2.2, .3, 1); }
    // slide into hairpins
    if (slideHold > 0) { slideHold -= dt; if (v > Math.max(7, vt - 2.2) && Math.abs(kr) > .008) { I.slide = true; I.brake *= .4; } else slideHold = 0; } else if (Math.abs(ka) > .035 && v > 11.2 && S.state === 'ride' && Math.abs(I.steer) > .25 && Math.sign(I.steer) === Math.sign(ka) && v > vt + .3) slideHold = 1.6;
    // --- showtime
    trickT -= dt; if (act) { actT += dt; if (act.run(actT, I, S)) act = null; } else if (S.state === 'grind') { I.steer = clamp(-S.balance * 2.2 - S.balanceV * .55, -1, 1); const g = sim.grind; if (g && g.t > 2.2) I.jump = g.t < 2.5; } // show off, then pop out
    else if (S.state === 'ride' && !I.slide && v > 8 && v < 30 && trickT < 0 && clear && S.s > 40) { const air = v * 1.3 + 10; if (turnIn(S.s, air + 30) < .16 && !(ramp && ramp.s > S.s - 5)) { const e = R() > .5, dir = [0, -1, 1, 0][R() * 4 | 0], big = R() > .35; trickT = 5 + R() * 6; actT = 0; act = { run: (t, i) => { const T = big ? .42 : 0; i.brake = 0; if (t < T) { i.jump = true; return false; } if (big) { if (t < T + .06) return false; if (t < T + .13) { i[e ? 'e' : 'q'] = true; i.steer = dir; return false; } return true; } i[e ? 'e' : 'q'] = t < .05; if (t < .1) i.steer = dir || i.steer; return t > .12; } }; } else trickT = .5; }
    if (!act && S.state === 'air' && S.airTime > .12 && S.airTime < .3 && (S.ttl ?? 0) > 1.25) { const r = R(), key = R() > .5 ? 'q' : 'e', spin = R() > .5 ? 1 : -1; actT = 0; if (r < .4) act = { run: (t, i, s) => { i[key] = (s.ttl ?? 0) > .3; return s.state !== 'air' || s.ttl < .3; } }; else if (r < .75) act = { run: (t, i, s) => { i.steer = t < .75 ? spin : 0; return s.state !== 'air'; } }; else act = { run: (t, i, s) => { i[key] = t < .06 || t > .5 && t < .56; if (t < .1) i.steer = spin; else i.steer = 0; return s.state !== 'air' || t > .7; } }; }
    if (!act && S.state === 'air') I.steer = 0;
    return I; }
  return { update, I, reset() { act = null; trickT = 4; slideHold = 0; lane = sim.S.d > 0 ? sim.S.d : 1.75; } };
}
