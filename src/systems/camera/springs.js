// Closed-form critically damped springs: exact for any dt, so 60 / 90 / 120 / 144 Hz and uneven frames all give the same motion.
export const makeSpring = (x = 0) => ({ x, v: 0 });
export const snap = (o, x) => { o.x = x; o.v = 0; };
/** Ease towards a (slowly changing) target. */
export function spring(o, target, w, dt) {
  if (dt <= 0) return o.x;
  const e = o.x - target, a = o.v + w * e, k = Math.exp(-w * dt);
  o.x = target + (e + a * dt) * k; o.v = (o.v - w * a * dt) * k; return o.x;
}
/** Follow a moving target with zero steady-state lag: the spring acts on the error in the target's own (constant velocity) frame, so
    straight-line motion is reproduced exactly whatever dt does, and only accelerations (bumps, hits, hops) get filtered. */
export const makeFollow = () => ({ x: 0, v: 0, t: 0 });
export const snapFollow = (o, x, v = 0) => { o.x = o.t = x; o.v = v; };
export function follow(o, target, w, dt) {
  if (dt <= 0) return o.x;
  const vt = (target - o.t) / dt, e = o.x - o.t, ev = o.v - vt, a = ev + w * e, k = Math.exp(-w * dt);
  o.x = target + (e + a * dt) * k; o.v = vt + (ev - w * a * dt) * k; o.t = target; return o.x;
}
export const smoother = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (t * (t * 6 - 15) + 10);
const PI2 = Math.PI * 2;
/** angle equal to `a` (mod 2pi) that lies closest to `ref` */
export const near = (a, ref) => a - PI2 * Math.round((a - ref) / PI2);
export const wrapPi = a => a - PI2 * Math.round(a / PI2);
