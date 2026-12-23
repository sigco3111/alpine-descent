import { store } from './dom.js';
/** User settings, shared as ctx.settings. Changes are announced as bus 'setting' {key,value}. */
export function createSettings(ctx) {
  const s = ctx.settings = Object.assign({ music: .7, sfx: .9, shake: true, invert: false }, store.get('settings', {}));
  const apply = (k, v) => { if (k === 'music' || k === 'sfx') try { ctx.audio?.setVolume?.(k, v); } catch (e) { console.error('[ui] volume', e); } ctx.bus.emit('setting', { key: k, value: v }); };
  return { values: s, set(k, v) { s[k] = v; store.set('settings', s); apply(k, v); }, applyAll() { for (const k of Object.keys(s)) apply(k, s[k]); },
    quality: ctx.quality.name,
    setQuality(q) { try { localStorage.setItem('ad.quality', q); } catch {} const u = new URL(location.href); u.searchParams.delete('q'); u.searchParams.delete('auto'); location.href = u.href; } };
}
