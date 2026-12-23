// Tiny DOM toolkit: templating, change-only writers, formatting, compositor-only animation.
export const h = html => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
export const refs = root => { const o = {}; for (const e of root.querySelectorAll('[data-r]')) o[e.dataset.r] = e; return o; };
export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;

/** Text writer that touches the DOM only when the value changes. */
export const text = el => { let last; return v => { if (v !== last) { last = v; el.textContent = v; } }; };
/** Class toggler with cached state. */
export const toggle = (el, cls = 'on') => { let last = el.classList.contains(cls); return v => { v = !!v; if (v !== last) { last = v; el.classList.toggle(cls, v); } }; };
/** Transform writer, skips sub-visible changes. */
export const mover = (el, fmt, eps = .001) => { let last = NaN; return v => { if (!(Math.abs(v - last) < eps)) { last = v; el.style.transform = fmt(v); } }; };

/** Swiss thousands separator: 12’480 */
export const num = n => { const s = String(Math.abs(Math.round(n))); let o = ''; for (let i = 0; i < s.length; i++) { if (i && (s.length - i) % 3 === 0) o += '’'; o += s[i]; } return n < 0 ? '−' + o : o; };
export const clock = (t, tenths = true) => { t = Math.max(0, t); const m = Math.floor(t / 60), s = Math.floor(t % 60); return `${m}:${s < 10 ? '0' : ''}${s}${tenths ? '.' + Math.floor(t * 10 % 10) : ''}`; };
export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const OUT = 'cubic-bezier(.16,1,.3,1)', INOUT = 'cubic-bezier(.76,0,.24,1)', IN = 'cubic-bezier(.5,0,.9,.4)';
/** WAAPI wrapper; under reduced motion only opacity survives. */
export function anim(el, frames, duration, easing = OUT, extra) {
  if (reduced()) frames = frames.map(({ transform, ...f }) => f);
  return el.animate(frames, { duration, easing, fill: 'both', ...extra });
}

export const store = {
  get(k, d) { try { const v = localStorage.getItem('ad.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('ad.' + k, JSON.stringify(v)); } catch {} },
};

/** Odometer: each digit is a strip that always rolls forward. */
export function odometer(el, max = 7) {
  el.classList.add('odo'); const cols = []; let value = -1, shown = 0;
  for (let i = max - 1; i >= 0; i--) { // i = power of ten
    const c = h(`<span class="odo-c"><span>${Array.from({ length: 20 }, (_, k) => `<i>${k % 10}</i>`).join('')}</span></span>`); cols[i] = { box: c, strip: c.firstChild, d: 0, sep: null }; el.append(c);
    if (i && i % 3 === 0) { const s = h('<span class="odo-s">’</span>'); cols[i].sep = s; el.append(s); }
  }
  const size = n => { if (n === shown) return; shown = n; cols.forEach((c, i) => { c.box.hidden = i >= n; if (c.sep) c.sep.hidden = i >= n; }); };
  return (v, instant) => { v = Math.max(0, Math.round(v)); if (v === value) return; const down = v < value; value = v; let x = v, n = 0;
    for (let i = 0; i < max; i++) { const c = cols[i], d = x % 10; x = (x - d) / 10; if (d || x || i === 0 || v >= 10 ** i) n = i + 1; if (d === c.d) continue;
      const to = d < c.d && !down ? d + 10 : d; c.strip.style.transform = `translateY(${-d * 5}%)`;
      if (!instant && !reduced()) c.strip.animate([{ transform: `translateY(${-c.d * 5}%)` }, { transform: `translateY(${-to * 5}%)` }], { duration: 520 + i * 60, easing: OUT }); c.d = d; }
    size(n); };
}
