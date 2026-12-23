// Loading poster. Self-contained: call createLoader(ctx) as soon as ctx exists. The route profile is the progress bar;
// when the world is ready the poster splits along that line and opens onto the landscape.
import { injectStyle } from './style.js';
import { h, refs, anim, store, INOUT, IN } from './dom.js';
import { profile } from './route.js';
import { brand, routeLayer } from './brand.js';

const NOTE = { lighting: '해를 띄우는 중', terrain: '알프스 산맥을 만드는 중', road: '8.1km 산길을 포장하는 중', props: '제도르프 마을을 짓는 중', vegetation: '초원에 풀을 심는 중', traffic: '차량 시동을 거는 중', physics: '보드의 트럭을 조이는 중',
  character: '신발 끈을 묶는 중', camera: '카메라를 켜는 중', vfx: '먼지를 털어내는 중', audio: '소 방울 소리를 맞추는 중', ui: '표지판을 칠하는 중', post: '빛을 기다리는 중' };
const WEIGHT = { lighting: 900, terrain: 2500, road: 900, props: 1200, vegetation: 1600, traffic: 700, physics: 60, character: 400, camera: 30, vfx: 200, audio: 300, ui: 60, post: 400 };

export function createLoader(ctx) {
  if (window.__loader) return window.__loader; injectStyle();
  const p = profile(ctx.track), el = h(`<div class="ld" role="progressbar" aria-label="알파인 디센트 불러오는 중" aria-valuemin="0" aria-valuemax="100"><div class="ld-a"></div><div class="ld-b"></div><div class="ld-t">${brand()}${routeLayer(p, true)}<div class="ld-s"><b data-r="pct">0</b><span data-r="note">정상으로 향하는 중</span></div></div></div>`);
  const r = refs(el), cut = (y0, y1) => p.pts.filter((_, i) => i % 2 === 0).map(([u, v]) => `${(u * 100).toFixed(2)}% ${(y0 + v * (y1 - y0)).toFixed(2)}%`).join(',');
  el.querySelector('.ld-a').style.clipPath = `polygon(0 0,${cut(50.1, 86.1)},100% 0)`; el.querySelector('.ld-b').style.clipPath = `polygon(0 100%,${cut(50, 86)},100% 100%)`;
  ctx.uiRoot.append(el);
  const times = store.get('loadTimes', {}), w = n => Math.max(40, times[n] ?? WEIGHT[n] ?? 100), names = Object.keys(WEIGHT), total = names.reduce((a, n) => a + w(n), 0) * 1.12; // the rest: first frames, shader compile
  let shown = 0, raf = 0, done = false; const wipe = el.querySelector('.rt-w'), inner = wipe.firstElementChild;
  const to = (f, ms) => { for (const [e, sg] of [[wipe, -1], [inner, 1]]) { e.style.transition = `transform ${ms}ms cubic-bezier(.3,.5,.4,1)`; e.style.transform = `translateX(${sg * (1 - f) * 100}%)`; } el.setAttribute('aria-valuenow', Math.round(f * 100)); shown = f; };
  to(0, 0); let disp = 0; const count = () => { disp += (shown * 100 - disp) * .16; r.pct.textContent = Math.round(disp); if (!done || disp < 99.4) raf = requestAnimationFrame(count); else r.pct.textContent = 100; }; count();
  const off = [ctx.bus.on('load', ({ name, i }) => { const before = names.slice(0, i + 1).reduce((a, n) => a + w(n), 0); r.note.textContent = NOTE[name] ?? '배낭을 꾸리는 중'; to(Math.min(.97, before / total), Math.max(250, w(name))); }),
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
