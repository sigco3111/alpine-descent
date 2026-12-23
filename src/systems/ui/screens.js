// Menu, controls, settings, pause, results + keyboard/mouse/gamepad navigation.
import { h, refs, num, clock, anim, store, OUT, esc } from './dom.js';
import { brand, routeLayer } from './brand.js';

const k = (t, c = '') => `<kbd class="key ${c}" style="font-family:inherit">${t}</kbd>`;
const it = (act, label) => `<button class="it" data-nav data-act="${act}"><span>${label}</span></button>`;
const kr = (keys, a, b = '') => `<div class="kr"><span class="ks">${keys.map(x => k(x)).join('')}</span><span>${a}${b ? `<small>${b}</small>` : ''}</span></div>`;
export const MEDALS = [['Gold', 150000, '#e8b923', '#c4960c'], ['Silver', 75000, '#d5dade', '#a9b1b7'], ['Bronze', 30000, '#cf8a55', '#a8663a']];
const QN = [['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']];

export function createScreens(ctx, { route, settings, actions }) {
  const S = settings.values, menu = h(`<section class="scr menu" aria-label="Main menu">${routeLayer(route)}${brand()}<div class="best" data-r="best"></div>
    <nav class="list">${it('start', 'Drop in')}${it('controls', 'Controls')}${it('settings', 'Settings')}</nav>
    <div class="foot"><span>${k('↑')}${k('↓')} Choose</span><span>${k('Enter')} Select</span></div></section>`);
  const controls = h(`<section class="scr sheet" aria-label="Controls"><h2>Controls</h2>
    <div class="grp" style="grid-column:1/span 4"><h3>On the road</h3>${kr(['W'], 'Push, then tuck', 'Hold it down to hold a tuck')}${kr(['A', 'D'], 'Carve', 'Lean early, look through the corner')}${kr(['S'], 'Footbrake')}${kr(['Shift'], 'Powerslide', 'Scrubs speed and scores in hairpins')}${kr(['C'], 'Change camera')}</div>
    <div class="grp" style="grid-column:5/span 4"><h3>In the air</h3>${kr(['Space'], 'Ollie', 'Hold to load, release to pop')}${kr(['Q'], 'Kickflip', 'With A shuvit, D varial, W hardflip, S 360 shuvit')}${kr(['E'], 'Heelflip', 'With A varial, D 360 flip, W inward, S impossible')}${kr(['Q', 'E'], 'Hold one for a grab', 'Hold both for a manual, balance with W and S')}${kr(['A', 'D'], 'Spin', 'Also balances a grind')}</div>
    <div class="grp" style="grid-column:9/span 4"><h3>What scores</h3><div class="kr" style="display:block">Hairpins at speed<small>The steeper the turn, the more it pays</small></div><div class="kr" style="display:block">Near misses<small>Pass traffic within 1.7 m. Dodge a car heading at you for more</small></div><div class="kr" style="display:block">Tricks, slides and grinds<small>Chain them to raise the multiplier. A fall loses the pot</small></div>${kr(['R'], 'Respawn')}${kr(['P', 'M'], 'Pause, mute')}</div>
    <div class="ft"><button class="btn gh" data-nav data-act="back">Back</button></div></section>`);
  const seg = (key, opts, val) => `<div class="seg" role="radiogroup" aria-label="${key}" data-seg="${key}">${opts.map(([v, l]) => `<button role="radio" data-v="${v}" aria-checked="${v === val}" tabindex="${v === val ? 0 : -1}"${v === val ? ' data-nav' : ''}>${l}</button>`).join('')}</div>`;
  const rng = (key, l) => `<div class="row"><label class="lb" for="ui-${key}">${l}</label><div class="rng"><input id="ui-${key}" data-nav data-rng="${key}" type="range" min="0" max="100" step="5" value="${S[key] * 100}" style="--v:${S[key]}"><output>${Math.round(S[key] * 100)}</output></div></div>`;
  const sett = h(`<section class="scr sheet" aria-label="Settings"><h2>Settings</h2><div class="set"><div class="row"><span class="lb">Graphics</span>${seg('quality', QN, settings.quality)}</div>${rng('music', 'Music')}${rng('sfx', 'Effects')}
    <div class="row"><span class="lb">Camera shake</span>${seg('shake', [['1', 'On'], ['0', 'Off']], S.shake ? '1' : '0')}</div><div class="row"><span class="lb">Invert look</span>${seg('invert', [['1', 'On'], ['0', 'Off']], S.invert ? '1' : '0')}</div></div>
    <div class="note" data-r="note"></div><div class="ft"><button class="btn gh" data-nav data-act="back">Back</button></div></section>`);
  const pause = h(`<section class="scr sheet pause" aria-label="Paused"><h2>Paused</h2><nav class="list">${it('resume', 'Resume')}${it('restart', 'Restart run')}${it('controls', 'Controls')}${it('settings', 'Settings')}${it('quit', 'Quit to menu')}</nav><div class="now"><dl class="tb" data-r="now"></dl></div></section>`);
  const results = h(`<section class="scr sheet res" aria-label="Results"><div class="tot"><p><span data-r="head"></span><span class="newb" data-r="newb" hidden>New best</span></p><div class="big" data-r="big">0</div></div><div class="medal" data-r="medal"></div>
    <div class="cats" data-r="cats"></div><div class="facts"><dl class="tb" data-r="facts"></dl></div><div class="ft"><button class="btn" data-nav data-act="restart">Ride again</button><button class="btn gh" data-nav data-act="quit">Main menu</button></div></section>`);
  const all = { menu, controls, settings: sett, pause, results }, R = {}; for (const n in all) { R[n] = refs(all[n]); all[n].inert = true; ctx.uiRoot.append(all[n]); }
  let cur = null, stack = [], lastFocus = {};

  const items = () => cur ? [...all[cur].querySelectorAll('[data-nav]')].filter(e => e.offsetParent !== null) : [];
  function show(n, keep) { if (n === cur) return; if (cur) { lastFocus[cur] = document.activeElement; all[cur].classList.remove('on'); all[cur].inert = true; } if (!keep) stack = []; cur = n; if (!n) { document.activeElement?.blur?.(); return; }
    const el = all[n]; el.inert = false; el.classList.add('on'); if (n === 'menu') best(); if (n === 'pause') now();
    const f = keep === 'back' && lastFocus[n]?.isConnected ? lastFocus[n] : items()[0]; f?.focus({ preventScroll: true });
    const l = el.querySelectorAll('h2,.list .it,.grp,.row'); if (n !== 'results') l.forEach((e, i) => anim(e, [{ opacity: 0, transform: 'translateX(-1.4rem)' }, { opacity: 1, transform: 'none' }], 420, OUT, { delay: Math.min(i * 28, 260), fill: 'backwards' })); }
  const open = n => { stack.push(cur); show(n, true); }, back = () => { if (stack.length) show(stack.pop(), 'back'); else if (cur === 'pause') actions.resume(); };
  const act = a => a === 'controls' || a === 'settings' ? open(a) : a === 'back' ? back() : actions[a]?.();

  function best() { const b = store.get('best', null); R.menu.best.innerHTML = b?.score ? `<span>Best score<b>${num(b.score)}</b></span>${b.time ? `<span>Best time<b>${clock(b.time)}</b></span>` : ''}` : `<span>Summit<b>${num(route.top)} m</b></span><span>To the lake<b>${(route.length / 1000).toFixed(1)} km</b></span>`; }
  function now() { const g = ctx.game, z = ctx.track.zoneAt(ctx.player.s); R.pause.now.innerHTML = rows([['Score', num(g.score)], ['Time', clock(g.runTime)], ['Zone', z.name], ['To the lake', Math.max(0, (route.length - ctx.player.s) / 1000).toFixed(1) + ' km']]); }
  const rows = l => l.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('');

  function setSeg(box, v) { for (const b of box.children) { const on = b.dataset.v === v; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; b.toggleAttribute('data-nav', on); if (on) b.focus({ preventScroll: true }); }
    const key = box.dataset.seg; if (key !== 'quality') return settings.set(key, v === '1'); const n = R.settings.note; n.replaceChildren(); if (v === settings.quality) return;
    n.append(h(`<button class="btn" data-nav>Apply and reload</button>`), h(`<span>${ctx.game.state === 'menu' ? 'The game reloads to rebuild the world at this quality.' : 'The game reloads to rebuild the world. This run will be lost.'}</span>`)); n.firstChild.onclick = () => settings.setQuality(v); }
  ctx.uiRoot.addEventListener('click', e => { const s = e.target.closest('[data-seg] button'); if (s) return setSeg(s.parentNode, s.dataset.v); const b = e.target.closest('[data-act]'); if (b && cur && all[cur].contains(b)) act(b.dataset.act); });
  ctx.uiRoot.addEventListener('input', e => { const i = e.target; if (!i.dataset.rng) return; i.style.setProperty('--v', i.value / 100); i.nextElementSibling.textContent = i.value; settings.set(i.dataset.rng, i.value / 100); });
  ctx.uiRoot.addEventListener('pointerover', e => { const b = e.target.closest('.it'); if (b && b !== document.activeElement) b.focus({ preventScroll: true }); });

  function move(d) { const l = items(), i = l.indexOf(document.activeElement); l[i < 0 ? 0 : (i + d + l.length) % l.length]?.focus({ preventScroll: true }); }
  function side(d) { const a = document.activeElement, s = a?.closest?.('[data-seg]'); if (s) { const c = [...s.children], i = c.findIndex(b => b.getAttribute('aria-checked') === 'true'); setSeg(s, c[Math.min(c.length - 1, Math.max(0, i + d))].dataset.v); } else if (a?.dataset?.rng) { a.value = +a.value + d * 5; a.dispatchEvent(new Event('input', { bubbles: true })); } else move(d); }
  /** Returns true if the key was consumed. */
  function key(e) { if (!cur || e.metaKey || e.ctrlKey || e.altKey) return false; const c = e.code;
    if (c === 'ArrowDown' || c === 'KeyS') move(1); else if (c === 'ArrowUp' || c === 'KeyW') move(-1); else if (c === 'ArrowRight' || c === 'KeyD') side(1); else if (c === 'ArrowLeft' || c === 'KeyA') side(-1);
    else if (c === 'Enter' || c === 'NumpadEnter' || c === 'Space') { if (!e.repeat) { const a = document.activeElement; if (items().includes(a)) { if (!a.dataset.rng) a.click(); } else move(0); } }
    else if (c === 'Escape' || c === 'Backspace') back(); else if (c === 'KeyP' && cur === 'pause') actions.resume(); else if (c === 'KeyR' && cur === 'results') actions.restart(); else if (c === 'Tab') move(e.shiftKey ? -1 : 1); else return !/^(KeyM|F\d+)$/.test(c);
    e.preventDefault(); return true; }
  let pad = {}, padT = 0; function gamepad(t) { if (!cur || !navigator.getGamepads) return; const g = navigator.getGamepads(); let p = null; for (let i = 0; i < g.length; i++) if (g[i]) { p = g[i]; break; } if (!p) return; const b = i => p.buttons[i]?.pressed, ax = p.axes[0] ?? 0, ay = p.axes[1] ?? 0;
    const st = { u: b(12) || ay < -.6, d: b(13) || ay > .6, l: b(14) || ax < -.6, r: b(15) || ax > .6, a: b(0), b: b(1) }, hit = n => st[n] && (!pad[n] || n !== 'a' && n !== 'b' && t > padT); let any = false;
    if (hit('u')) { move(-1); any = 1; } else if (hit('d')) { move(1); any = 1; } else if (hit('l')) { side(-1); any = 1; } else if (hit('r')) { side(1); any = 1; } else if (hit('a')) document.activeElement?.click?.(); else if (hit('b')) back(); if (any) padT = t + .22; pad = st; }

  function showResults(d) { const r = R.results, m = MEDALS.findIndex(q => d.score >= q[1]), md = MEDALS[m], next = MEDALS[m < 0 ? 2 : m - 1];
    r.head.textContent = `${route.zones[0].name} to ${route.zones.at(-1).name}`; r.newb.hidden = !d.newBest;
    r.medal.innerHTML = `<div>${md ? `<b>${md[0]}</b>` : '<b>No medal</b>'}${next && m !== 0 ? `${next[0]} at ${num(next[1])}` : 'Top of the podium'}</div><svg class="disc" viewBox="0 0 100 100" aria-hidden="true">${md ? `<circle cx="50" cy="50" r="50" fill="${md[2]}"/><circle cx="50" cy="50" r="41" fill="none" stroke="${md[3]}" stroke-width="2.5"/><path fill="${md[3]}" d="M42 24h16v18h18v16H58v18H42V58H24V42h18z"/>` : '<circle cx="50" cy="50" r="48" fill="none" stroke="#fff" stroke-width="2.5" stroke-opacity=".5"/><path fill="#fff" fill-opacity=".28" d="M42 24h16v18h18v16H58v18H42V58H24V42h18z"/>'}</svg>`;
    const max = Math.max(1, ...d.cats.map(c => c[1])); r.cats.innerHTML = d.cats.map(([n, v, bonus]) => `<div class="cat${bonus ? ' bonus' : ''}"><span>${n}</span><i style="transform:scaleX(${(v / max).toFixed(4)})"></i><b>${num(v)}</b></div>`).join('');
    r.facts.innerHTML = rows(d.facts); show('results'); lastFocus.results = null;
    const t0 = performance.now(), D = 1500, roll = () => { const u = Math.min(1, (performance.now() - t0) / D); r.big.textContent = num(d.score * (1 - (1 - u) ** 4)); if (u < 1 && cur === 'results') requestAnimationFrame(roll); else r.big.textContent = num(d.score); }; roll();
    r.cats.querySelectorAll('i').forEach((e, i) => { const f = e.style.transform; anim(e, [{ transform: 'scaleX(0)' }, { transform: f }], 900, OUT, { delay: 250 + i * 90 }); });
    anim(r.medal.querySelector('.disc'), [{ opacity: 0, transform: 'scale(1.7) rotate(-18deg)' }, { opacity: 1, transform: 'none' }], 620, OUT, { delay: 1250 }); if (d.newBest) anim(r.newb, [{ opacity: 0, transform: 'translateX(-1rem)' }, { opacity: 1, transform: 'none' }], 400, OUT, { delay: 1500 }); }
  return { show, key, gamepad, showResults, back, get current() { return cur; } };
}
