/** Dynamic resolution controller (pure logic), driven by frames that were really delivered late.
 GPU timer queries are only a relative hint: on tile-based GPUs passes of neighbouring frames overlap and the clock drops as soon as there is slack, so a frame that
 holds 60 fps comfortably still reads 17-22 ms. The reading at which frames actually began to slip is learned (`edge`) and gates the way back up.
 step(dt, gpuMs | undefined) returns a new scale, or 0 when nothing changes. The caller must restart its GPU average after a change. */
export const STEPS = [1, .92, .84, .76, .68, .6];
const LATE = 1 / 60 * 1.35, TARGET = 1 / 60;
export function createDrs({ minScale = .6 } = {}) {
  let i = 0, clock = 0, cool = 2, late = 0, avg = TARGET, good = 0, wait = 3, lastUp = -1e9, lastDown = -1e9, edge = Infinity, before = 0, check = false, cpu = 0;
  const min = STEPS.findLastIndex(x => x >= minScale), cost = (g, n) => g * (.35 + .65 * (STEPS[n] / STEPS[i]) ** 2);
  const go = (n, c) => { i = n; cool = c; late = good = 0; avg = TARGET; return STEPS[n]; };
  return { get scale() { return STEPS[i]; }, step(dt, g) {
    if (dt > .095) return 0; // a stall (tab switch, compile) says nothing about fill rate
    clock += dt; cpu -= dt; const k = 1 - Math.exp(-dt / .7); late += ((dt > LATE ? 1 : 0) - late) * k; avg += (dt - avg) * k; if ((cool -= dt) > 0) { if (cool > .4) { late = 0; avg = TARGET; } return 0; }
    if (check && i === min) { check = false; if (late > .3 && avg > before * .9 && !(g > 15)) { cpu = 60; wait = 3; edge = Infinity; return go(0, 1); } } // even the smallest size did not help: CPU bound, give the pixels back
    // two slipped frames in a row are noise, a tenth of all frames is a trend
    if (late > .1 && i < min && cpu <= 0) { if (g !== undefined) edge = Math.min(edge, g); if (clock - lastUp < 12) wait = Math.min(wait * 2, 60); if (clock - lastDown > 3) before = avg; check = true; lastDown = clock; return go(Math.min(min, i + (avg > .036 ? 2 : 1)), .9); /* vsync rounds 18 ms up to 33: never leap on it */ }
    if (clock - lastUp > 45 && clock - lastDown > 45) wait = Math.max(3, wait / 2), lastDown = clock; if (edge < 1e9) edge *= 1 + .004 * dt; // scenery changes: old lessons fade
    good = i > 0 && late < .02 && (g === undefined || cost(g, i - 1) < edge * .97 || good > 0 && clock - lastDown > 30) ? good + dt : Math.max(0, good - dt * 2);
    if (good > wait) { lastUp = clock; return go(i - 1, .8); }
    return 0; } };
}
