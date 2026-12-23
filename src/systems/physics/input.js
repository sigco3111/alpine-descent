/** Keyboard (physical codes) + gamepad. `raw` is what the simulation reads; short taps are latched until a sim step consumed them. */
export function createInput(ctx, act) {
  const raw = { steer: 0, push: 0, brake: 0, slide: false, jump: false, q: false, e: false, analog: false };
  const down = new Set(), latch = new Set();
  const MAP = { KeyW: 'w', ArrowUp: 'w', KeyS: 's', ArrowDown: 's', KeyA: 'a', ArrowLeft: 'a', KeyD: 'd', ArrowRight: 'd', Space: 'jump', ShiftLeft: 'slide', ShiftRight: 'slide', KeyQ: 'q', KeyE: 'e', KeyF: 'f' };
  let lastSteer = 0, padPrev = [], padLock = false, lx = 0, ly = 0, usingPad = false;
  const typing = e => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName ?? '');
  const has = k => down.has(k) || latch.has(k);
  function key(e) {
    if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
    const k = MAP[e.code], g = ctx.game;
    if (k) { // never let the page scroll / activate focused buttons while riding
      if (g.state !== 'menu' && g.state !== 'finished' && !g.paused) e.preventDefault();
      if (k !== 'jump' || !e.repeat) down.add(k); if (!e.repeat) { latch.add(k); if (k === 'a') lastSteer = -1; if (k === 'd') lastSteer = 1; usingPad = false; }
    }
    if (!e.repeat) act.key?.(e.code, e);
  }
  const up = e => { const k = MAP[e.code]; if (k) down.delete(k); };
  const clear = () => { down.clear(); latch.clear(); padLock = true; };
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('keydown', key); window.addEventListener('keyup', up);
    window.addEventListener('blur', () => { clear(); act.blur?.(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { clear(); act.blur?.(); } });
  }
  const dz = (v, z = .12) => Math.abs(v) < z ? 0 : Math.sign(v) * (Math.abs(v) - z) / (1 - z);
  const curve = v => Math.sign(v) * (.35 * Math.abs(v) + .65 * Math.abs(v) ** 2.2);
  function poll() {
    const a = has('a'), d = has('d');
    raw.steer = a && d ? lastSteer : d ? 1 : a ? -1 : 0; // last pressed wins: instant flick from edge to edge
    raw.push = has('w') ? 1 : 0; raw.brake = has('s') ? 1 : 0; raw.slide = has('slide'); raw.jump = has('jump'); raw.q = has('q'); raw.e = has('e'); raw.analog = false;
    let look = false;
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : null;
    if (pads) for (const p of pads) { if (!p || !p.connected || p.axes.length < 2) continue;
      const b = i => p.buttons[i]?.value ?? 0, B = i => (p.buttons[i]?.pressed ? 1 : 0), sx = curve(dz(p.axes[0])), hit = i => B(i) && !padPrev[i];
      if (sx || p.buttons.some(q => q.pressed)) usingPad = true;
      if (sx || B(14) || B(15)) { raw.steer = B(14) ? -1 : B(15) ? 1 : sx; raw.analog = !B(14) && !B(15); }
      raw.push = Math.max(raw.push, b(7), B(12)); raw.brake = Math.max(raw.brake, b(6), B(13)); raw.slide ||= !!(B(5) || B(4)); if (!B(0)) padLock = false; raw.jump ||= !padLock && !!B(0); raw.q ||= !!B(2); raw.e ||= !!(B(3));
      const rx = dz(p.axes[2] ?? 0), ry = dz(p.axes[3] ?? 0); if (rx || ry) { lx = rx; ly = ry; look = true; }
      if (hit(9)) act.key?.('PadStart'); if (hit(8)) ctx.systems.camera?.cycle?.(); if (hit(1)) act.key?.('KeyR'); if (hit(0)) act.key?.('PadA');
      padPrev = p.buttons.map(q => q.pressed); break; }
    if (!look) { lx = ly = 0; }
    const I = ctx.input; I.steer = raw.steer; I.push = raw.push; I.brake = raw.brake; I.jump = raw.jump; I.slide = raw.slide; I.q = raw.q; I.e = raw.e; I.f = has('f'); I.look.x = lx; I.look.y = ly; I.pad = usingPad;
  }
  return { raw, poll, clear, consumed: () => latch.clear() };
}
