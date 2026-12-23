// In-run HUD. All motion is transform/opacity; text is written only on change.
import { h, refs, text, toggle, mover, num, clock, anim, odometer, clamp, store, OUT, IN, esc, reduced } from './dom.js';
import { altitude } from './route.js';
const key = t => `<kbd class="key" style="font-family:inherit">${t}</kbd>`;
const VMAX = 120;

export function createHud(ctx, { route, notes }) {
  const { player: P, game: G, track, bus } = ctx, svg = c => `<svg class="${c}" viewBox="0 0 1000 100" preserveAspectRatio="none"><path d="${route.path(1000, 0, 100)}"/></svg>`;
  const el = h(`<div class="hud" aria-hidden="true">
    <div class="score"><div class="lab"><span>Score</span><span data-r="time"></span></div><span data-r="score"></span><div class="add" data-r="add"></div></div>
    <div class="wrong" data-r="wrong">Wrong side</div>
    <div class="elev"><div class="gx" data-r="gx">${svg('')}<div class="w" data-r="ew"><div data-r="ei">${svg('dn')}</div></div>${route.zones.slice(1).map(z => `<div class="tick" style="left:${z.u * 100}%;top:calc(${route.at(z.u) * 100}% + .35rem)"></div>`).join('')}<div class="mk" data-r="mk"></div></div><div class="nums"><span><b data-r="alt"></b></span><span><b data-r="km"></b></span></div></div>
    <div class="spd"><div class="n" data-r="spd">0</div><div class="k">km/h</div><div class="bar"><i data-r="sb"></i><i class="hot" data-r="sh"></i></div></div>
    <div class="combo" data-r="combo"><ul data-r="list"></ul><div class="pot"><b data-r="pot"></b><em data-r="mult"></em></div><div class="strike" data-r="strike"></div><div class="bar"><i data-r="tb"></i></div></div>
    <div class="sign" data-r="sign"><div data-r="plate"><svg viewBox="0 0 40 40"><path data-r="gl"/><path data-r="gh"/></svg><b data-r="cn"></b><span data-r="cd"></span></div></div>
    <div class="cscore" data-r="cs"></div><div class="call" data-r="call"><span class="t" data-r="ct"></span><span class="s" data-r="cq"></span></div>
    <div class="nm L" data-r="nl"></div><div class="nm R" data-r="nr"></div>
    <div class="bal" data-r="bal"><svg viewBox="0 0 320 96"><path stroke-width="5" stroke-opacity=".9" d="M22 70A308 308 0 0 1 298 70"/><path stroke="#e1251b" stroke-width="9" d="M22 70A308 308 0 0 1 58 52M262 52A308 308 0 0 1 298 70"/><path stroke-width="3" d="M160 22v16"/></svg><div class="nd" data-r="nd"></div><b class="bl" data-r="ba"></b><b class="bl rr" data-r="bb"></b></div>
    <div class="pop" data-r="pop"><i data-r="pi"></i></div><div class="hint" data-r="hint"></div>
    <div class="zone" data-r="zone"><div class="nw"><span data-r="zn"></span></div><div class="al" data-r="za"></div></div>
    <div class="warn" data-r="warn"><div data-r="wt"></div></div></div>`);
  const over = h('<div aria-live="polite" style="position:absolute;inset:0"><div class="cd" data-r="cdn"></div><div class="flash" data-r="flash"></div></div>');
  ctx.uiRoot.append(el, over); const r = { ...refs(el), ...refs(over) }, on = toggle(el);
  const T = { spd: text(r.spd), time: text(r.time), alt: text(r.alt), km: text(r.km), cd: text(r.cd), ba: text(r.ba), bb: text(r.bb), pot: text(r.pot), warn: text(r.wt) };
  const px = (v, s = 1) => `translateX(${(v * s * 100).toFixed(2)}%)`, X = v => `scaleX(${v.toFixed(3)})`;
  const M = { sb: mover(r.sb, X, .002), sh: mover(r.sh, X, .002), ew: mover(r.ew, v => px(v - 1), .0004), ei: mover(r.ei, v => px(1 - v), .0004), tb: mover(r.tb, X, .002), pi: mover(r.pi, X, .005), nd: mover(r.nd, v => `rotate(${(v * 24).toFixed(2)}deg)`, .003) };
  const V = { combo: toggle(r.combo), sh: toggle(r.sh, 'on'), bal: toggle(r.bal), bad: toggle(r.bal, 'bad'), pop: toggle(r.pop), full: toggle(r.pop, 'full'), wrong: toggle(r.wrong), warn: toggle(r.warn) };
  const score = odometer(r.score); score(0, true);
  let gw = 0, gh = 0; const measure = () => { gw = r.gx.offsetWidth; gh = r.gx.offsetHeight; lastU = -1; }; let lastU = -1;

  // ---- run statistics; combo points only count once banked
  let tally, open; const CATS = { trick: 'Tricks', grind: 'Grinds', slide: 'Slides', corner: 'Corners', near: 'Near misses', risk: 'Wrong side, speed' };
  const reset = () => { tally = { cats: { trick: 0, grind: 0, slide: 0, corner: 0, near: 0, risk: 0 }, top: 0, near: 0, best: null, bails: 0, combo: 0 }; open = {}; };
  reset(); const add = (c, p) => { if (p > 0) (G.combo || comboOn ? open : tally.cats)[c] = ((G.combo || comboOn ? open : tally.cats)[c] ?? 0) + p; };
  const flush = () => { for (const c in open) tally.cats[c] += open[c]; open = {}; };

  // ---- combo stack
  let comboOn = false, rows = new Map(), lastMult = 0, tLocal = 1;
  const label = x => typeof x === 'string' ? x : x?.name ?? x?.label ?? x?.id ?? 'Trick', pts = x => typeof x === 'object' ? x.points ?? x.pts ?? 0 : 0;
  function setMult(m) { if (m === lastMult) return; lastMult = m; r.mult.innerHTML = `<small>×</small>${Number.isInteger(m) ? m : m.toFixed(1)}`; anim(r.mult, [{ transform: 'scale(1.45)' }, { transform: 'none' }], 380); }
  function combo({ mult = 1, pot = 0, items = [] }) { if (!comboOn) { comboOn = true; rows.clear(); lastMult = 0; r.list.replaceChildren(); r.combo.getAnimations().forEach(a => a.cancel()); r.list.style.opacity = ''; anim(r.combo, [{ opacity: 0, transform: 'translateX(-2rem)' }, { opacity: 1, transform: 'none' }], 320, OUT, { fill: 'none' }); V.combo(true); anim(r.strike, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(0)' }], 1); anim(r.pot, [{ opacity: 1 }, { opacity: 1 }], 1); }
    T.pot(num(pot)); setMult(mult); tLocal = 1;
    // physics grows items in place and drops old ones, so rows are keyed by item identity
    const vis = items.slice(-6); for (const [x, li] of rows) if (!vis.includes(x)) { li.remove(); rows.delete(x); }
    for (const x of vis) { let li = rows.get(x); if (!li) { li = h(`<li><b>${esc(label(x))}</b><span></span></li>`); rows.set(x, li); r.list.append(li); anim(li, [{ opacity: 0, transform: 'translateX(-1.6rem)' }, { opacity: 1, transform: 'none' }], 340); } const v = pts(x) ? num(pts(x)) : ''; if (li._v !== v) li.lastChild.textContent = li._v = v; } }
  function endCombo(kind, total = 0) { if (!comboOn) return; comboOn = false; const o = { fill: 'none' };
    if (kind === 'bank') { flush(); tally.combo = Math.max(tally.combo, total); T.pot(num(total)); setMult(lastMult); const a = anim(r.combo, [{ opacity: 1, transform: 'none' }, { opacity: 1, transform: 'translateY(-1.2rem)', offset: .45 }, { opacity: 0, transform: 'translateY(-11rem)' }], 640, IN, o); a.onfinish = () => { if (!comboOn) V.combo(false); };
      r.add.textContent = '+' + num(total); anim(r.add, [{ opacity: 0, transform: 'translateY(1.4rem)' }, { opacity: 1, transform: 'none', offset: .16 }, { opacity: 1, transform: 'none', offset: .8 }, { opacity: 0, transform: 'translateY(-.6rem)' }], 1900, 'ease', { delay: 420 }); }
    else { open = {}; anim(r.strike, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], 200); const a = anim(r.combo, [{ opacity: 1, transform: 'none' }, { opacity: 1, transform: 'none', offset: .55 }, { opacity: 0, transform: 'translateY(3rem)' }], 1050, IN, o); a.onfinish = () => { if (!comboOn) V.combo(false); }; } }

  // ---- callouts
  function callout(name, q, sub) { r.ct.classList.toggle('long', name.length > 20); r.ct.innerHTML = [...name].map(c => `<i>${esc(c)}</i>`).join(''); const ql = typeof q === 'number' ? q > .93 ? 'perfect' : q >= .5 ? 'clean' : 'sketchy' : String(q ?? '').toLowerCase();
    r.cq.innerHTML = `${ql ? `<span class="q ${esc(ql)}">${esc(ql[0].toUpperCase() + ql.slice(1))}</span>` : ''}${sub ? `<span>${sub}</span>` : ''}`;
    const big = ql === 'perfect'; r.call.getAnimations().forEach(a => a.cancel()); anim(r.call, [{ opacity: 0, transform: `scale(${big ? 1.5 : 1.25})` }, { opacity: 1, transform: 'none', offset: .13, easing: 'linear' }, { opacity: 1, transform: 'scale(.985)', offset: .84, easing: 'ease-in' }, { opacity: 0, transform: 'scale(.97) translateY(-.8rem)' }], big ? 1850 : 1500);
    if (!reduced()) { const c = r.ct.children, m = (c.length - 1) / 2; for (let i = 0; i < c.length; i++) anim(c[i], [{ transform: `translateX(${((i - m) * .16).toFixed(3)}em)` }, { transform: 'none' }], 620); }
    anim(r.cq, [{ opacity: 0, transform: 'translateY(.8rem)' }, { opacity: 1, transform: 'none' }], 320, OUT, { delay: 130 }); }
  function near({ dist, points, vehicle, side, dodge, same }) { let R = side === 'right' || side === 'R' || side > 0; if (side === undefined || side === null) { const p = vehicle?.pos; if (p) { const f = P.forward; R = (p.x - P.pos.x) * -f.z + (p.z - P.pos.z) * f.x > 0; } }
    const e = R ? r.nr : r.nl, d = dist === undefined ? '' : `${Math.max(0, dist).toFixed(1)} m`; e.innerHTML = `<b>${dist < .4 ? 'Razor close' : dodge ? same ? 'Overtake' : 'Dodged' : 'Near miss'}</b><span>${d}${points ? `${d ? '  ' : ''}+${num(points)}` : ''}</span>`; const x = R ? 1 : -1;
    anim(e, [{ opacity: 0, transform: `translateX(${x * -5}rem) scale(1.12)` }, { opacity: 1, transform: 'none', offset: .16, easing: 'linear' }, { opacity: 1, transform: `translateX(${x * .5}rem)`, offset: .75 }, { opacity: 0, transform: `translateX(${x * 5}rem)` }], 1250); }
  function corner({ points, angle, name }) { const a = Math.abs(angle ?? 0), deg = a && a < 7 ? a * 57.296 : a; r.cs.innerHTML = `${esc(name ?? 'Corner')}${deg && !/°/.test(name ?? '') ? ` ${Math.round(deg)}°` : ''}<em>+${num(points ?? 0)}</em>`; anim(r.cs, [{ opacity: 0, transform: 'translateY(-1rem)' }, { opacity: 1, transform: 'none', offset: .14 }, { opacity: 1, transform: 'none', offset: .82 }, { opacity: 0, transform: 'translateY(-.5rem)' }], 2000); }
  let zoneId = null; function zone(id) { const z = route.zones.find(q => q.id === id); if (!z || zoneId === id) return; zoneId = id; r.zn.textContent = z.name; r.za.textContent = `${num(z.alt)} m`;
    anim(r.zone, [{ opacity: 1 }, { opacity: 1, offset: .86 }, { opacity: 0 }], 3600, 'linear'); anim(r.zn, [{ transform: 'translateY(112%)' }, { transform: 'none' }], 800); anim(r.za, [{ opacity: 0, transform: 'translateX(-2.4rem)' }, { opacity: 1, transform: 'none' }], 560, OUT, { delay: 380 }); }
  let losAt = 0; function count(n) { const go = !(n > 0); if (go) { if (performance.now() - losAt < 1500) return; losAt = performance.now(); } r.cdn.textContent = go ? 'LOS!' : n; r.cdn.classList.toggle('go', go); r.cdn.getAnimations().forEach(a => a.cancel()); anim(r.cdn, go ? [{ opacity: 0, transform: 'scale(.72)' }, { opacity: 1, transform: 'none', offset: .3 }, { opacity: 1, transform: 'scale(1.03)', offset: .62 }, { opacity: 0, transform: 'scale(1.5)' }] : [{ opacity: 0, transform: 'scale(1.35)' }, { opacity: 1, transform: 'none', offset: .3 }, { opacity: 1, transform: 'scale(.97)', offset: .75 }, { opacity: 0, transform: 'scale(.9)' }], go ? 1000 : 950); }

  // ---- contextual hints: one at a time, retired for good once performed
  let learned = store.get('learned', {}), hint = null, hintT = 0, hintGap = 0, nextNote = null; const learn = id => { if (ctx.autopilot) return; if (!learned[id]) { learned[id] = 1; store.set('learned', learned); } if (hint?.id === id) hideHint(); };
  const HINTS = [{ id: 'push', k: ['W'], t: 'Push', when: () => P.speed < 9 && G.runTime < 40 }, { id: 'carve', k: ['A', 'D'], t: 'Carve', when: () => P.speed > 5 && G.runTime < 60 }, { id: 'flip', k: ['Q', 'E'], t: 'Tap for a kickflip or heelflip', when: () => P.speed > 5 && G.runTime < 60 },
    { id: 'kicker', k: ['Q', 'E'], t: 'Kicker ahead. Hold one in the air to grab', when: () => kickerIn() < 75 && kickerIn() > 12 }, { id: 'ollie', k: ['Space'], t: 'Hold, then release to ollie higher', when: () => P.speed > 6 && G.runTime < 90 && kickerIn() > 60 },
    { id: 'spin', k: ['A', 'D'], t: 'Hold in the air to spin', when: () => learned.ollie && G.runTime < 120 && kickerIn() > 60 }, { id: 'near', k: [], t: 'Skim past oncoming cars for points', when: () => G.runTime > 25 && P.speed > 9 && oncoming() },
    { id: 'grind', k: ['Space'], t: 'Ollie onto the barrier to grind it', when: () => learned.ollie && learned.flip && P.speed > 7 && railSoon() }, { id: 'slide', k: ['Shift'], t: 'Powerslide into the hairpin', when: () => nextNote?.hairpin && nextNote.s0 - P.s < 110 && nextNote.s0 - P.s > 10 }];
  function kickerIn() { for (const r of track.ramps) if (r.s > P.s) return r.s - P.s; return 1e9; }
  function oncoming() { const l = ctx.traffic?.vehicles; if (l) for (let i = 0; i < l.length; i++) { const ds = l[i].s - P.s; if (l[i].dir < 0 && ds > 60 && ds < 160) return true; } return false; }
  function railSoon() { for (const b of track.barriers) if (P.s > b.s0 - 45 && P.s < b.s1 - 40 && Math.abs(track.samples.curvature[P.s | 0]) < .02) return true; return false; }
  const hideHint = () => { if (!hint) return; hint = null; hintGap = 1.6; anim(r.hint, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(.5rem)' }], 220); };
  function showHint(q) { hint = q; hintT = 0; r.hint.innerHTML = `${q.k.length ? `<span>${q.k.map(key).join('')}</span>` : ''}${q.t}`; anim(r.hint, [{ opacity: 0, transform: 'translateY(.9rem)' }, { opacity: 1, transform: 'none' }], 380); }

  // ---- bus
  bus.on('combo', combo); bus.on('combo:bank', d => { if (Array.isArray(d.items)) for (const x of d.items) if (x.id === 'oncoming' || x.id === 'speed') open.risk = (open.risk ?? 0) + x.points; endCombo('bank', d.total); }); bus.on('combo:lost', () => endCombo('lost'));
  bus.on('trick:land', d => { add('trick', d.points); if (!tally.best || d.points > tally.best.points) tally.best = d; if (/^spin/.test(d.id)) learn('spin'); landed.push(d); if (landed.length === 1) queueMicrotask(showLanded); });
  // spin + flip + grab arrive as separate events within one landing: call them as a single trick
  const landed = []; function showLanded() { const l = landed.splice(0), sum = l.reduce((a, d) => a + (d.points ?? 0), 0), q = l.at(-1), m = Math.max(...l.map(d => d.mult ?? 1)); const names = (l.length > 1 ? l.filter(d => d.id !== 'air') : l).slice(0, 3).map(d => d.name ?? 'Trick').sort((a, b) => /^\d+$/.test(b) - /^\d+$/.test(a)); callout(names.join(' '), q.quality, `+${num(sum)}${m > 1 ? ` ×${m}` : ''}`); }
  bus.on('trick:start', d => { if (d.dur) learn('flip'); if (d.grab) learn('kicker'); }); bus.on('grind:start', () => learn('grind')); bus.on('ollie', () => learn('ollie')); bus.on('push', () => learn('push')); bus.on('slide:start', () => learn('slide'));
  bus.on('slide:end', d => { add('slide', d.points); if (d.points >= 60) { r.cs.innerHTML = `${d.perfect ? 'Clean powerslide' : 'Powerslide'}<em>+${num(d.points)}</em>`; anim(r.cs, [{ opacity: 0, transform: 'translateY(-1rem)' }, { opacity: 1, transform: 'none', offset: .14 }, { opacity: 1, transform: 'none', offset: .82 }, { opacity: 0, transform: 'translateY(-.5rem)' }], 1500); } }); bus.on('grind:end', d => { add('grind', d.points); if (d.points > 0) callout(d.name ?? 'Grind', '', `+${num(d.points)}`); });
  bus.on('nearmiss', d => { tally.near++; learn('near'); add('near', d.points); near(d); }); bus.on('corner', d => { add('corner', d.points); if (d.points > 0) corner(d); });
  bus.on('countdown', d => count(d.n)); bus.on('go', () => count(0)); bus.on('zone', d => zone(d.id)); bus.on('bail', () => { tally.bails++; hint = null; showHint({ id: 'bail', k: ['R'], t: 'Get back on' }); });
  bus.on('respawn', () => { hideHint(); anim(r.flash, [{ opacity: 1 }, { opacity: 0 }], 480, 'ease-out'); });

  // ---- corner sign
  let ni = 0, shownNote = null, signOn = false; const setSign = v => { if (v === signOn) return; signOn = v; const x = shownNote?.dir ?? 1; anim(r.sign, v ? [{ opacity: 0, transform: `translateX(${-x * 2.6}rem)` }, { opacity: 1, transform: 'none' }] : [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${x * 2.6}rem)` }], v ? 420 : 240, v ? OUT : IN); };
  function sign(s, v) { if (ni >= notes.length || s < (notes[ni - 1]?.s1 ?? -1) - 5) ni = 0; while (ni < notes.length && notes[ni].s1 < s) ni++; const n = notes[ni]; nextNote = n ?? null; const near = n && n.s0 - s < Math.max(120, v * 7);
    if (n && near && n !== shownNote) { if (signOn && shownNote) signOn = false; shownNote = n; r.plate.className = `pl ${n.dir > 0 ? 'r' : 'l'}${n.hard ? ' hard' : ''}`; r.gl.setAttribute('d', n.glyph.line); r.gh.setAttribute('d', n.glyph.head); r.cn.textContent = n.label; }
    setSign(!!near); if (near) { const d = n.s0 - s; T.cd(d > 4 ? `${Math.max(5, Math.round(d / 5) * 5)} m, ${n.deg}°` : `${n.deg}°`); } }

  // ---- oncoming traffic: marker pinned above the vehicle on collision course
  const pv = new ctx.THREE.Vector3(); let warnT = 0;
  function warn(raw) { let hit = null, best = 2.5; const l = ctx.traffic?.vehicles; if (l && P.speed > 3 && P.state !== 'bail') for (let i = 0; i < l.length; i++) { const v = l[i], ds = v.s - P.s; if (ds < 2 || ds > 140 || v.dir > 0) continue; if (Math.abs(v.d - P.d) > (v.half?.x ?? 1) + .7) continue; const ttc = (ds - (v.half?.z ?? 2)) / Math.max(1, P.speed + Math.abs(v.speed ?? 0)); if (ttc < best) { best = ttc; hit = v; } }
    if (hit) { pv.copy(hit.center ?? hit.pos); pv.y += (hit.half?.y ?? 1) + .5; pv.project(ctx.camera); if (pv.z < 1) { warnT = .25; const x = clamp((pv.x + 1) / 2 * innerWidth, 90, innerWidth - 90), y = clamp((1 - pv.y) / 2 * innerHeight, innerHeight * .2, innerHeight * .8); r.warn.style.transform = `translate(${x | 0}px,${y | 0}px)`; T.warn(best < 1.2 ? 'Move over' : `Oncoming ${best.toFixed(1)} s`); } } else warnT -= raw; V.warn(warnT > 0); }

  function update(dt, raw, active) { on(active); if (!active) return; if (!gw) measure(); const s = P.s, v = P.speed, kmh = v * 3.6; tally.top = Math.max(tally.top, kmh);
    T.spd(Math.round(kmh)); const f = clamp(kmh / VMAX, 0, 1); M.sb(f); M.sh(f); V.sh(kmh > 90); score(G.score ?? 0); T.time(clock(G.runTime ?? 0));
    const u = clamp(s / route.length, 0, 1); if (Math.abs(u - lastU) > 2e-4) { lastU = u; M.ew(u); M.ei(u); r.mk.style.transform = `translate(${(u * gw).toFixed(1)}px,${(route.at(u) * gh).toFixed(1)}px)`; }
    T.alt(num(altitude(P.pos.y)) + ' m'); T.km(Math.max(0, (route.length - s) / 1000).toFixed(1) + ' km');
    const c = G.combo; if (comboOn) { tLocal -= dt / 3; const t = c?.timer ?? c?.t ?? c?.time, m = c?.max ?? c?.timerMax ?? c?.duration ?? c?.window; M.tb(clamp(t === undefined ? tLocal : t / (m || 1), 0, 1)); if (c?.pot !== undefined) T.pot(num(c.pot)); if (c?.mult !== undefined) setMult(c.mult); }
    const mg = P.balance ?? P.manual ?? 0, bal = P.state === 'grind' || Math.abs(P.manual ?? 0) > .001; V.bal(bal); if (bal) { const g = P.state === 'grind'; T.ba(g ? 'A' : 'W'); T.bb(g ? 'D' : 'S'); M.nd(clamp(mg, -1, 1)); V.bad(Math.abs(mg) > .68); }
    const ch = ctx.input.jump && P.grounded && !bal ? clamp(P.crouch ?? 0, 0, 1) : 0; V.pop(ch > .06); if (ch > .06) { M.pi(ch); V.full(ch > .96); }
    V.wrong(P.d < -.25 && v > 5 && (P.grounded || P.state === 'air') && P.state !== 'bail' && P.state !== 'finish');
    sign(s, v); warn(raw);
    if (Math.abs(P.steer) > .4 && v > 5) { if (!learned.carve && (hint?.id === 'carve')) learn('carve'); }
    if (hint) { hintT += dt; if (G.state === 'finished' || hintT > (hint.id === 'bail' ? 4 : 5.5) || hint.when && !hint.when() && hintT > 1.5) { if (hint.id !== 'bail') learned = { ...learned, [hint.id]: 1 }; hideHint(); } } else if ((hintGap -= dt) < 0 && G.state === 'playing' && P.state !== 'bail' && !G.auto && !ctx.autopilot) { const q = HINTS.find(q => !learned[q.id] && q.when()); if (q) showHint(q); } }

  function restart() { reset(); comboOn = false; r.combo.getAnimations().forEach(a => a.cancel()); V.combo(false); zoneId = null; score(0, true); hint = null; hintGap = 1; anim(r.hint, [{ opacity: 0 }, { opacity: 0 }], 1); ni = 0; V.warn(false); warnT = 0; learned = store.get('learned', {}); }
  function summary(d = {}) { flush(); const sc = Math.round(d.score ?? G.score ?? 0), t = d.time ?? G.runTime, sum = Object.values(tally.cats).reduce((a, b) => a + b, 0), cats = Object.entries(CATS).map(([k, n]) => [n, Math.round(tally.cats[k] * Math.min(1, sum ? sc / sum : 0))]); cats.push(['Combo bonus', Math.max(0, sc - sum), true]);
    const rec = store.get('best', {}) ?? {}, newBest = d.newBest ?? sc > (rec.score ?? 0); // physics persists 'ad.best' itself; this covers its absence
    if (!ctx.systems.physics?.startGame) store.set('best', { score: Math.max(sc, rec.score ?? 0), time: Math.min(t || 1e9, rec.time || 1e9) });
    return { score: sc, newBest, cats, facts: [['Time', clock(t)], ['Top speed', Math.round(tally.top) + ' km/h'], ['Best trick', tally.best?.name ?? 'None'], ['Biggest combo', num(tally.combo)], ['Near misses', tally.near], ['Falls', tally.bails]] }; }
  return { update, resize: measure, restart, summary, zone, el, count, get tally() { return tally; } };
}
