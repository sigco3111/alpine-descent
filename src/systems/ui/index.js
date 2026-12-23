import { injectStyle } from './style.js';
import { createLoader, clean } from './loader.js';
import { profile, pacenotes } from './route.js';
import { createSettings } from './settings.js';
import { createScreens } from './screens.js';
import { createHud } from './hud.js';
import { uitest } from './uitest.js';
import { h, store, text } from './dom.js';

export async function create(ctx) {
  injectStyle(); const { bus, game: G, Q } = ctx, fixed = clean(Q), loader = window.__loader ?? createLoader(ctx);
  const route = profile(ctx.track), notes = pacenotes(ctx.track), settings = createSettings(ctx), phys = () => ctx.systems.physics ?? {};
  G.best = Math.max(G.best ?? 0, store.get('best', {})?.score ?? 0);

  // Physics owns transitions; the fallbacks keep the UI usable when it is absent (?skip=physics).
  const call = (names, fb) => { for (const n of names) if (typeof phys()[n] === 'function') return phys()[n](); fb?.(); };
  const setPaused = b => { if (typeof phys().setPaused === 'function') phys().setPaused(b); else if (G.paused !== b) { G.paused = b; bus.emit(b ? 'pause' : 'resume'); } };
  const fakeStart = () => { G.score = 0; G.runTime = 0; G.paused = false; G.state = 'countdown'; bus.emit('start'); for (let i = 0; i < 4; i++) setTimeout(() => { if (G.state !== 'countdown') return; if (i < 3) bus.emit('countdown', { n: 3 - i }); else { G.state = 'playing'; bus.emit('go'); } }, 500 + i * 1000); };
  const actions = {
    start() { if (G.state === 'menu') { hud.restart(); call(['startGame'], fakeStart); } },
    resume() { setPaused(false); },
    restart() { finishAt = Infinity; setPaused(false); hud.restart(); call(['restart', 'startGame'], () => { ctx.player.s = ctx.track.startS; fakeStart(); bus.emit('restart'); }); },
    quit() { finishAt = Infinity; setPaused(false); hud.restart(); call(['toMenu', 'quitToMenu', 'quit'], () => { G.state = 'menu'; bus.emit('quit'); }); },
  };
  const hud = createHud(ctx, { route, notes }), screens = createScreens(ctx, { route, settings, actions });
  let finishAt = Infinity, fin = null, mode = null, runKey = 0; bus.on('finish', d => { fin = d; finishAt = performance.now() + (Q.has('uitest') ? 300 : 2600); }); bus.on('restart', () => { finishAt = Infinity; hud.restart(); });

  addEventListener('keydown', e => {
    if (loader.active && !Q.has('auto')) { return; }
    if (screens.current) { if (screens.key(e)) e.stopImmediatePropagation(); return; }
    if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat && G.state === 'playing') { const was = G.paused; setTimeout(() => { if (G.paused === was) setPaused(!was); }); } // only if physics did not already
  }, true);
  addEventListener('blur', () => { if (G.state === 'playing' && !G.paused && !ctx.autopilot && !Q.has('uitest') && !fixed) setPaused(true); });

  const fpsEl = Q.has('fps') ? h('<div class="fps"></div>') : null, fpsT = fpsEl && text(fpsEl); if (fpsEl) ctx.uiRoot.append(fpsEl); let fpsAt = 0;
  function update(dt, t, raw) {
    const now = performance.now(); if (fpsEl && now > fpsAt) { fpsAt = now + 400; setTimeout(() => fpsT(`${Math.round(ctx.fps)} fps  ${ctx.renderer.info.render.calls} calls  ${(ctx.renderer.info.render.triangles / 1e6).toFixed(1)}M tris`)); } // after the frame, when renderer.info is complete
    if (fixed) return hud.update(dt, raw, false);
    let m = G.state; if (G.paused && m !== 'menu' && m !== 'finished') m = 'pause'; else if (m === 'finished' && now > finishAt) m = 'results';
    if (m !== mode) { const prev = mode; mode = m; if (m === 'menu') screens.show('menu'); else if (m === 'pause') screens.show('pause'); else if (m === 'results') screens.showResults(hud.summary(fin ?? {})); else { screens.show(null); if (m === 'finished' && finishAt === Infinity) finishAt = now + 2600; if (m === 'playing' && prev !== 'pause') setTimeout(() => { if (G.state === 'playing') hud.zone(ctx.track.zoneAt(ctx.player.s).id); }, 1300); } }
    screens.gamepad(now / 1000); hud.update(dt, raw, m === 'playing' || m === 'countdown' || m === 'finished');
  }
  return { update, ready() { settings.applyAll(); if (Q.has('uitest')) uitest(ctx, Q.get('uitest'), { screens, hud }); }, resize() { hud.resize(); }, screens, hud, settings, route, notes };
}
