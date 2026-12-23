import { clamp } from '../../core/rng.js';
import { CFG, H } from './config.js';
import { createInput } from './input.js';
import { createSurface, createStatics } from './surface.js';
import { createScore, findCorners } from './score.js';
import { createSim } from './sim.js';
import { createAutopilot } from './autopilot.js';
/* Owns input, the skater simulation, scoring and the game's state machine. Everything rendered is an interpolation of 120 Hz states. */
export async function create(ctx) {
  const { track, bus, game, player } = ctx, surface = createSurface(ctx), statics = createStatics(ctx), score = createScore(ctx), sim = createSim(ctx, surface, statics, score), S = sim.S;
  S.corners = findCorners(track); const START = clamp(ctx.Q?.has?.('s') ? +ctx.Q.get('s') : track.startS, 2, track.finishS - 20);
  const pilot = createAutopilot(ctx, sim), IDLE = { steer: 0, push: 0, brake: 0, slide: false, jump: false, q: false, e: false };
  let acc = 0, started = false, count = -1, bailRaw = 0, slowmo = 0, refresh = 0, pauseAt = 0, finishT = 0;
  const input = createInput(ctx, { key, blur() { if ((game.state === 'playing' || game.state === 'countdown') && !ctx.autopilot && !ctx.Q?.has?.('noblur')) setPaused(true); } });
  function key(code, e) {
    // menus, pause and results belong to the UI (it calls startGame/restart); direct starts are only a fallback when it is absent
    const noUi = !ctx.systems?.ui; if (code === 'PadA') { if (noUi && game.state === 'menu') startGame(); return; } if (code === 'PadStart') { if (game.state === 'menu') { if (noUi) startGame(); } else if (game.state === 'finished') { if (noUi) restart(); } else if (Date.now() - pauseAt > 80) setPaused(!game.paused); return; }
    if ((code === 'Enter' || code === 'NumpadEnter' || code === 'Space') && game.state === 'menu') { if (!noUi || e?.defaultPrevented || e?.target?.closest?.('button,[role=button],a,input,select')) return; e?.preventDefault?.(); startGame(); return; }
    if ((code === 'KeyP' || code === 'Escape') && (game.state === 'playing' || game.state === 'countdown')) { if (e?.defaultPrevented) return; if (Date.now() - pauseAt > 80) setPaused(!game.paused); return; }
    if (code === 'KeyR' && game.state === 'playing' && !game.paused) respawn(); }
  // ---------------------------------------------------------------- flow
  function startGame() { if (game.state === 'countdown') return; if (game.paused) setPaused(false); prepare(); game.state = 'countdown'; count = 3; bus.emit('start', {}); bus.emit('countdown', { n: 3 }); count = 3 - 1e-6; }
  function prepare() { score.reset(); game.runTime = 0; game.timeScale = 1; game.result = null; S.finished = false; S.controls = false; S.inv = 0; acc = 0; bailRaw = 0; finishT = 0; sim.place(START, 1.75, 0); input.clear(); pilot.reset(); started = true; sim.publish(player, 1); }
  function go() { game.state = 'playing'; count = -1; S.controls = true; bus.emit('go', {}); }
  function restart() { setPaused(false); prepare(); game.state = 'countdown'; bus.emit('restart', {}); bus.emit('countdown', { n: 3 }); count = 3 - 1e-6; }
  function toMenu() { setPaused(false); prepare(); ctx.traffic?.reset?.(); started = false; count = -1; game.state = 'menu'; bus.emit('menu', {}); }
  function setPaused(b) { b = !!b; if (b === game.paused) return; if (b && game.state !== 'playing' && game.state !== 'countdown') return; game.paused = b; pauseAt = Date.now(); input.clear(); bus.emit(b ? 'pause' : 'resume', {}); }
  /** put the rider back on a clear piece of their own lane */
  function respawn(at) { if (game.state !== 'playing' || S.state !== 'bail' && S.inv > CFG.invuln - .6) return; if (S.state !== 'bail') score.lose(); let s = clamp(typeof at === 'number' ? at : S.state === 'bail' || Math.abs(S.d) > track.halfWidth(S.s) ? S.s - 10 : S.s, 6, track.finishS - 30); const L = ctx.traffic?.vehicles ?? [];
    for (let i = 0; i < 12; i++) { const hit = L.some(v => Number.isFinite(v.s) && v.s > s - 14 && v.s < s + 30 && v.d > -.4) || track.ramps.some(r => r.s > s - 4 && r.s < s + 14); if (!hit) break; s = Math.max(6, s - 12); if (s <= 6) break; }
    sim.place(s, 1.75, CFG.respawnV); S.inv = CFG.invuln; S.controls = true; bailRaw = 0; game.timeScale = 1; acc = 0; input.clear(); pilot.reset(); sim.publish(player, 1); bus.emit('respawn', { s }); }
  function finish() { S.finished = true; S.controls = true; game.state = 'finished'; finishT = 0; const time = game.runTime, extra = score.finish(time); game.result = { time, score: game.score, ...score.stats, ...extra }; S.trick = null; bus.emit('finish', { time, score: game.score, ...extra, stats: score.stats }); }
  // ---------------------------------------------------------------- frame
  const coast = { ...IDLE };
  function control(I) { if (S.state === 'bail') return IDLE; if (game.state === 'finished') { const p = pilot.update(H); coast.steer = p.steer; coast.push = 0; const v = Math.hypot(S.vx, S.vz), left = track.length - 30 - S.s, need = v * v / (2 * Math.max(left, .5)); coast.brake = S.state === 'air' || S.state === 'grind' ? 0 : left < 2 ? 1 : clamp(need / CFG.footBrake * 1.05, 0, 1) * (need > .9 || coast.brake > 0 ? 1 : 0); if (S.state === 'grind') coast.steer = clamp(-S.balance * 2 - S.balanceV * .5, -1, 1); return coast; }
    if (game.state !== 'playing') return IDLE; return ctx.autopilot ? pilot.update(H) : I; }
  function update(dt, t, raw = dt) {
    input.poll(); if ((refresh -= raw) < 0) { refresh = 1.5; statics.refresh(); }
    if (game.paused) return;
    if (game.state === 'playing' && !started) { prepare(); S.controls = true; sim.place(START, 1.75, ctx.autopilot ? 9 : 4); } // ?auto=1 and debug entry points
    if (game.state === 'countdown') { const c0 = Math.ceil(count); count -= raw; const c1 = Math.ceil(count); if (count <= 0) go(); else if (c1 !== c0) bus.emit('countdown', { n: c1 }); }
    if (game.state === 'menu' || game.state === 'countdown') { sim.gatherTraffic(); acc = Math.min(acc + dt, .1); while (acc >= H) { acc -= H; sim.save(); hold(); } sim.publish(player, 1); if (game.state === 'countdown') player.crouch = Math.max(player.crouch, .25 * (1 - clamp(count / 3, 0, 1))); return; }
    // slow motion after a slam, on the wall clock
    if (S.state === 'bail') { bailRaw += raw; game.timeScale = bailRaw < .6 ? .35 : clamp(.35 + (bailRaw - .6) / .45 * .65, .35, 1); if (bailRaw > CFG.bailTime + .39) respawn(); } else if (game.timeScale !== 1) game.timeScale = Math.min(1, game.timeScale + raw * 3);
    acc += Math.min(dt, .1); sim.gatherTraffic(); let n = 0; while (acc >= H && n < 14) { acc -= H; n++; sim.step(control(input.raw), n * H, game.state === 'playing'); input.consumed();
      if (S.stuck && game.state === 'playing') { respawn(); break; }
      if (game.state === 'playing' && S.s >= track.finishS && S.state !== 'bail') finish(); if (game.state !== 'playing' && game.state !== 'finished') break; } if (acc > H) acc = 0;
    if (S.finished) finishT += dt;
    sim.publish(player, acc / H); }
  /** standing at the line, breathing */
  function hold() { S.stateTime += H; }
  prepareIdle(); function prepareIdle() { sim.place(START, 1.75, 0); sim.publish(player, 1); }
  return { update, startGame, restart, respawn, setPaused, toMenu, bail: c => sim.bail(c ?? 'manual', 8, S.vx * .2, 3.5, S.vz * .2), corners: S.corners, sim, surface, CFG };
}
