/* Audio system: everything is synthesised (see dsp/). Samples render in a worker while the game loads; the AudioContext is born on the first gesture. */
import { Engine } from './engine.js'; import { createDirector } from './director.js'; import { DEFS } from './dsp/bank.js';
const KEY = 'ad.audio', clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export async function create(ctx) {
  const S = { master: 1, music: .7, sfx: .9, ambience: 1, vehicles: 1, ui: 1, muted: false }; try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) ?? '{}')); } catch {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
  let ac = null, E = null, dir = null, booting = false, dead = false, sleepT = 0; const bank = new Map();
  // --- render the sample bank off the main thread
  const add = (n, b) => { if (E) E.addBuffer(n, b); else bank.set(n, b); };
  let done; const rendered = new Promise(r => { done = r; });
  const viaMain = async () => { for (const n in DEFS) { if (bank.has(n) || E?.buf.has(n)) continue; add(n, DEFS[n]()); await new Promise(r => setTimeout(r)); } done(); };
  try { const w = new Worker(new URL('./dsp/worker.js', import.meta.url), { type: 'module' }); w.onmessage = e => { const { n, b, err } = e.data; if (e.data.done) { done(); w.terminate(); } else if (b) add(n, b); else console.error('[audio] render', n, err); }; w.onerror = e => { e.preventDefault?.(); w.terminate(); viaMain(); }; w.postMessage({}); } catch { viaMain(); }
  // --- volumes. UI "sfx" drives every non-music bus
  const curve = (v, ref) => Math.pow(clamp(v, 0, 1.2) / ref, 1.7);
  function applyVol() { if (!E) return; const fx = curve(S.sfx, .9); E.to(E.vol.music.gain, curve(S.music, .7), .03); for (const [n, k] of [['board', 1], ['sfx', 1], ['wind', S.ambience ** 1.7], ['ambience', S.ambience ** 1.7], ['vehicles', S.vehicles ** 1.7], ['ui', S.ui ** 1.7]]) E.to(E.vol[n].gain, fx * k, .03); E.to(E.master.gain, S.muted ? 0 : curve(S.master, 1), .025); }
  const ALIAS = { volume: 'master', effects: 'sfx', fx: 'sfx', amb: 'ambience', traffic: 'vehicles', cars: 'vehicles' };
  const api = ctx.audio = { setVolume(bus, v) { bus = ALIAS[bus] ?? bus; if (!(bus in S) || bus === 'muted' || !Number.isFinite(+v)) return; S[bus] = clamp(+v, 0, 1); save(); applyVol(); }, getVolume: b => S[ALIAS[b] ?? b], get muted() { return S.muted; }, set muted(v) { if (!!v !== S.muted) api.toggleMute(); },
    toggleMute() { S.muted = !S.muted; save(); applyVol(); ctx.bus.emit('mute', { muted: S.muted }); return S.muted; },
    uiSound(n) { if (!dir) { return; } if (ac.state !== 'running') wake(); if (halted()) sleepT = ac.currentTime + 1.2; dir.uiSound(n); }, get running() { return ac?.state === 'running'; }, get context() { return ac; }, get engine() { return E; }, get director() { return dir; } };
  // --- lifecycle
  const halted = () => ctx.game.paused || document.hidden, wake = () => { if (ac && ac.state !== 'running' && ac.state !== 'closed') ac.resume().catch(() => {}); };
  async function boot() { if (booting) { if (!document.hidden) { if (!ctx.game.paused) wake(); } return; } booting = true; try { const AC = window.AudioContext ?? window.webkitAudioContext; if (!AC) { dead = true; return; } ac = new AC({ latencyHint: 'interactive', sampleRate: 48000 }); wake(); const e = new Engine(ac); await e.init(); for (const [n, b] of bank) e.addBuffer(n, b); bank.clear(); E = e; E.master.gain.value = 0; dir = createDirector(E, ctx); applyVol(); (async () => { while (!E.buf.has('hack90') || !E.buf.has('irHall')) await new Promise(r => setTimeout(r, 60)); dir.start(); })(); } catch (err) { dead = true; console.error('[audio] init failed', err); } }
  const gest = ['pointerdown', 'keydown', 'touchend', 'mousedown']; for (const g of gest) addEventListener(g, boot, { capture: true, passive: true });
  if (ctx.Q.has('audio') || navigator.userActivation?.hasBeenActive) boot();
  addEventListener('keydown', e => { if (e.code === 'KeyM' && !e.repeat && !e.ctrlKey && !e.metaKey && !/TEXTAREA/.test(e.target?.tagName)) api.toggleMute(); }, true);
  // menu feedback straight from DOM events, so every present and future button has a voice
  const HIT = 'button,a,[role=button],input,select,label', root = ctx.uiRoot; let hov = null; root?.addEventListener('pointerover', e => { const b = e.target.closest?.(HIT); if (b && b !== hov) api.uiSound('hover'); hov = b; }); root?.addEventListener('click', e => { if (e.target.closest?.(HIT)) api.uiSound('click'); }, true); root?.addEventListener('input', () => api.uiSound('slider'), true);
  addEventListener('keydown', e => { if (ctx.game.state !== 'menu' && ctx.game.state !== 'finished' && !ctx.game.paused) return; if (/^Arrow|^Tab$/.test(e.code)) api.uiSound('hover'); else if (/Enter|Space/.test(e.code) && !e.repeat) api.uiSound('click'); }, true);
  document.addEventListener('visibilitychange', () => { if (!ac) return; if (document.hidden) { E?.world.gain.setTargetAtTime(0, ac.currentTime, .01); setTimeout(() => { if (document.hidden) ac.suspend(); }, 60); } else if (!ctx.game.paused) wake(); });
  ctx.bus.on('setting', ({ key, value }) => { const k = String(key ?? '').replace(/^(audio|volume|vol)[._-]?/i, '').replace(/volume$/i, '').toLowerCase(); if (k === 'mute' || k === 'muted') api.muted = value; else if ((ALIAS[k] ?? k) in S && typeof value === 'number') api.setVolume(k, value); });
  let gate = 1; // 1 world audible, 0 paused
  return Object.assign(api, { rendered, update(dt, t, raw) { if (!dir || dead) return; const h = halted(); if (h) { if (gate) { gate = 0; sleepT = ac.currentTime + .25; E.world.gain.cancelScheduledValues(ac.currentTime); E.world.gain.setTargetAtTime(0, ac.currentTime, .035); } else if (ac.state === 'running' && ac.currentTime > sleepT) ac.suspend(); return; }
      if (!gate) { gate = 1; wake(); E.world.gain.cancelScheduledValues(ac.currentTime); E.world.gain.setTargetAtTime(1, ac.currentTime + .02, .08); } else if (ac.state === 'suspended') { wake(); return; } dir.update(dt, raw); } });
}
