// Loading poster. Self-contained: call createLoader(ctx) as soon as ctx exists. The route profile is the progress bar;
// when the world is ready the poster splits along that line and opens onto the landscape.
import { injectStyle } from './style.js';
import { h, refs, anim, store, INOUT, IN } from './dom.js';
import { profile } from './route.js';
import { brand, routeLayer } from './brand.js';

const NOTE = { lighting: 'Raising the sun', terrain: 'Folding the Alps', road: 'Paving 8.1 km of pass road', props: 'Building Seedorf', vegetation: 'Growing the meadows', traffic: 'Starting engines', physics: 'Tightening the trucks',
  character: 'Lacing up', camera: 'Rolling cameras', vfx: 'Shaking out the dust', audio: 'Tuning the cowbells', ui: 'Painting the signs', post: 'Waiting for the light' };
const WEIGHT = { lighting: 900, terrain: 2500, road: 900, props: 1200, vegetation: 1600, traffic: 700, physics: 60, character: 400, camera: 30, vfx: 200, audio: 300, ui: 60, post: 400 };

export function createLoader(ctx) {
  if (window.__loader) return window.__loader; injectStyle();
  const p = profile(ctx.track), el = h(`<div class="ld" role="progressbar" aria-label="Loading Alpine Descent" aria-valuemin="0" aria-valuemax="100"><div class="ld-a"></div><div class="ld-b"></div><div class="ld-t">${brand()}${routeLayer(p, true)}<div class="ld-s"><b data-r="pct">0</b><span data-r="note">Heading for the summit</span></div></div></div>`);
  const r = refs(el), cut = (y0, y1) => p.pts.filter((_, i) => i % 2 === 0).map(([u, v]) => `${(u * 100).toFixed(2)}% ${(y0 + v * (y1 - y0)).toFixed(2)}%`).join(',');
  el.querySelector('.ld-a').style.clipPath = `polygon(0 0,${cut(50.1, 86.1)},100% 0)`; el.querySelector('.ld-b').style.clipPath = `polygon(0 100%,${cut(50, 86)},100% 100%)`;
  ctx.uiRoot.append(el);
  const times = store.get('loadTimes', {}), w = n => Math.max(40, times[n] ?? WEIGHT[n] ?? 100), names = Object.keys(WEIGHT), total = names.reduce((a, n) => a + w(n), 0) * 1.12; // the rest: first frames, shader compile
  let shown = 0, raf = 0, done = false; const wipe = el.querySelector('.rt-w'), inner = wipe.firstElementChild;
  const to = (f, ms) => { for (const [e, sg] of [[wipe, -1], [inner, 1]]) { e.style.transition = `transform ${ms}ms cubic-bezier(.3,.5,.4,1)`; e.style.transform = `translateX(${sg * (1 - f) * 100}%)`; } el.setAttribute('aria-valuenow', Math.round(f * 100)); shown = f; };
  to(0, 0); let disp = 0; const count = () => { disp += (shown * 100 - disp) * .16; r.pct.textContent = Math.round(disp); if (!done || disp < 99.4) raf = requestAnimationFrame(count); else r.pct.textContent = 100; }; count();
  const off = [ctx.bus.on('load', ({ name, i }) => { const before = names.slice(0, i + 1).reduce((a, n) => a + w(n), 0); r.note.textContent = NOTE[name] ?? 'Packing the rucksack'; to(Math.min(.97, before / total), Math.max(250, w(name))); }),
    ctx.bus.on('ready', () => { off.forEach(f => f()); if (ctx.loadTimes) store.set('loadTimes', ctx.loadTimes); done = true; to(1, 260); setTimeout(open, 380); })];
  const api = window.__loader = { el, active: true, onOpen: null };
  function open() { api.active = false; try { api.onOpen?.(); } catch (e) { console.error(e); }
    anim(el.querySelector('.ld-a'), [{ transform: 'none', opacity: 1 }, { opacity: 1, offset: .7 }, { transform: 'translateY(-101%)', opacity: 0 }], 1150, INOUT);
    const last = anim(el.querySelector('.ld-b'), [{ transform: 'none', opacity: 1 }, { opacity: 1, offset: .7 }, { transform: 'translateY(101%)', opacity: 0 }], 1150, INOUT);
    anim(el.querySelector('.ld-s'), [{ opacity: 1 }, { opacity: 0 }], 180); if (ctx.game.state !== 'menu' || clean(ctx.Q)) anim(el.querySelector('.ld-t'), [{ opacity: 1 }, { opacity: 0 }], 350, IN);
    last.onfinish = () => { cancelAnimationFrame(raf); el.remove(); }; }
  return api;
}
/** Fixed-camera / clean-plate URLs never show menus. */
export const clean = Q => !Q.has('uitest') && ['view', 'roadview', 'noui'].some(k => Q.has(k));
