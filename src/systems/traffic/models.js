import { coupe, hatch, suv, roadster } from './cars.js';
import { camper, van, bus, truck, tractor, moto } from './heavies.js';
import { newOut } from './parts.js';
import { decimate } from './decimate.js';
export const BUILD = { coupe, hatch, suv, roadster, camper, van, bus, truck, tractor, moto };
export function build(type, lod) { const o = newOut(), info = BUILD[type](o, lod), r = { type, lod, info: { ...info, trailer: undefined } }; const merge = (a, b) => { const n = a.count; for (const k of ['p', 'n', 'uv', 'c', 's']) for (const v of b[k]) a[k].push(v); for (const i of b.i) a.i.push(i + n); a.count += b.count; };
  const pk = q => { if (lod === 2) { q.wheels.whl = []; q.body.whl = []; merge(q.body, q.wheels); return { body: q.body.pack() }; } if (lod === 0) decimate(q.body); const e = { body: q.body.pack(), wheels: q.wheels.count ? q.wheels.pack() : null }; if (q.glass.count) e.glass = q.glass.pack(); return e; }; r.geo = pk(o); if (info.trailer) r.trailer = pk(info.trailer); return r; }
