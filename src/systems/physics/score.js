import { clamp } from '../../core/rng.js';
/** Combo pot: items add base points and +1 multiplier; the pot banks after 2.2 s of calm, or is lost on a bail. */
export function createScore(ctx) {
  const { bus, game } = ctx, KEY = 'ad.best', LINGER = 2.4;
  let hist = [], acc = 0, dirty = false, saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch {}
  game.best = saved.score ?? 0; game.bestTime = saved.time ?? 0; game.combo = null; game.score = 0;
  const S = {
    stats: null,
    reset() { game.score = 0; game.combo = null; hist = []; S.stats = { tricks: 0, nearMisses: 0, bestCombo: 0, topSpeed: 0, bails: 0, airTime: 0, longestAir: 0, drift: 0, grind: 0, corners: 0 }; game.stats = S.stats; bus.emit('score', { total: 0 }); },
    /** repeated tricks are worth less until you mix it up */
    decay(id) { const n = hist.reduce((a, x) => a + (x === id), 0); hist.push(id); if (hist.length > 9) hist.shift(); return Math.max(.2, .72 ** n); },
    /** one-shot item. mult: how much the multiplier grows */
    add(name, points, mult = 1, id = name) { points = Math.round(points * .37 / 5) * 5; if (points <= 0) return 0;
      const c = game.combo ??= { mult: 0, pot: 0, items: [], timer: 0, max: LINGER };
      c.mult = clamp(c.mult + mult, 1, 10); c.pot += points; c.timer = LINGER; c.items.push({ id, name, points }); if (c.items.length > 24) c.items.shift();
      bus.emit('combo', { mult: c.mult, pot: c.pot, items: c.items }); return points; },
    /** continuous item (oncoming lane, top speed): grows in place */
    stream(id, name, points, keep = 0) { let c = game.combo;
      if (!c) c = game.combo = { mult: 1, pot: 0, items: [], timer: 0, max: LINGER };
      let it = c.items.at(-1)?.id === id ? c.items.at(-1) : c.items.findLast(x => x.id === id && x.open); if (!it) { it = { id, name, points: 0, open: true }; c.items.push(it); }
      points *= .37; it.points += points; c.pot += points; c.timer = Math.max(c.timer, keep || .9); dirty = true; },
    closeStreams() { game.combo?.items.forEach(i => { i.open = false; }); },
    hold(min = 1.2) { if (game.combo) game.combo.timer = Math.max(game.combo.timer, min); },
    update(dt, frozen) { const c = game.combo; if (!c) return; acc += dt;
      if (dirty && acc > .2) { acc = 0; dirty = false; bus.emit('combo', { mult: c.mult, pot: Math.round(c.pot), items: c.items }); }
      if (!frozen) { c.timer -= dt; if (c.timer <= 0) S.bank(); } },
    bank() { const c = game.combo; if (!c) return; const total = Math.round(c.pot * c.mult / 5) * 5; game.combo = null; dirty = false; if (total <= 0) return; game.score += total; S.stats.bestCombo = Math.max(S.stats.bestCombo, total);
      bus.emit('combo:bank', { total, mult: c.mult, pot: Math.round(c.pot), items: c.items }); bus.emit('score', { total: game.score }); },
    lose() { const c = game.combo; game.combo = null; if (c) bus.emit('combo:lost', { pot: Math.round(c.pot), mult: c.mult }); },
    finish(time) { S.bank(); const r = { newBest: game.score > (saved.score ?? 0), newBestTime: !saved.time || time < saved.time, prevBest: saved.score ?? 0, prevTime: saved.time ?? 0 };
      if (!ctx.autopilot) { if (r.newBest) saved.score = game.score; if (r.newBestTime) saved.time = time; game.best = saved.score ?? 0; game.bestTime = saved.time ?? 0; try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch {} }
      else r.newBest = r.newBestTime = false;
      return r; } };
  S.reset(); return S;
}
/** Splits the road into named corners, for scoring and for the autopilot */
export function findCorners(track) {
  const k = track.samples.curvature, out = []; let on = -1, sum = 0, max = 0, sg = 0, hair = 0;
  const close = s => { const deg = Math.abs(sum) * 180 / Math.PI; if (deg > 14) { const hp = deg > 120; if (hp) hair++; out.push({ s0: on, s1: s, angle: deg, dir: sg, k: max, hairpin: hp, name: hp ? `Kehre ${hair}` : deg > 45 ? (sg > 0 ? 'Steep Right' : 'Steep Left') : (sg > 0 ? 'Fast Right' : 'Fast Left') }); } on = -1; sum = max = 0; };
  for (let s = 0; s < track.samples.n; s++) { const a = Math.abs(k[s]), g = Math.sign(k[s]); if (on >= 0 && (a < .0022 || g !== sg)) close(s); if (on < 0 && a >= .0022) { on = s; sg = g; } if (on >= 0) { sum += k[s]; max = Math.max(max, a); } }
  return out;
}
