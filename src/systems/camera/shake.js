import { noise2 } from '../../core/rng.js';
/* Two layers: a continuous road buzz (tiny, high frequency, rises with speed and roughness) and trauma (squared, decays) for impacts. */
export function createShake(ctx) {
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; const base = reduce ? .25 : 1; let gain = base, trauma = 0, t = 0, buzz = 0, kick = 0, kickV = 0;
  // ctx.settings.shake is true/false today, a 0..1 number also works. Read live: the UI creates it after the camera.
  const level = () => { const v = ctx.settings?.shake; return v === undefined || v === true ? 1 : v === false ? 0 : Math.max(0, Math.min(1, +v || 0)); };
  const n = (f, seed) => noise2(t * f + seed * 17.3, seed * 7.77);
  const o = { px: 0, py: 0, yaw: 0, pitch: 0, roll: 0, get trauma() { return trauma; },
    add(a) { trauma = Math.min(1, trauma + Math.max(0, a)); },
    /** vertical impulse: a landing compresses the camera like a suspension, no noise involved */
    punch(v) { kickV -= v; }, clear() { trauma = kick = kickV = buzz = 0; },
    update(dt, speed, rough, grounded) { t += dt; gain = base * level(); trauma = Math.max(0, trauma - dt * 1.35);
      const want = grounded ? Math.min(1, speed / 32) ** 2 * (.35 + rough) + rough * .5 * Math.min(1, speed / 7) : 0; buzz += (want - buzz) * (1 - Math.exp(-7 * dt));
      const w = 13, a = kickV + w * kick, k = Math.exp(-w * dt); kick = (kick + a * dt) * k; kickV = (kickV - w * a * dt) * k;
      const T = trauma * trauma * gain, B = Math.min(buzz, 1.5) * gain;
      o.px = n(9, 1) * .10 * T + n(15, 2) * .0035 * B; o.py = n(10, 3) * .13 * T + n(19, 4) * .006 * B + kick * gain;
      o.yaw = n(8.5, 5) * .034 * T + n(14, 6) * .0009 * B; o.pitch = n(9.5, 7) * .04 * T + n(17, 8) * .0015 * B; o.roll = n(7.5, 9) * .06 * T + n(12, 10) * .0018 * B; } };
  return o;
}
