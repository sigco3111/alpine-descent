import { createFactory, SPECS } from './visual.js';
import { createTraffic } from './ai.js';
export async function create(ctx) {
  const factory = createFactory(ctx), ai = createTraffic(ctx, factory), show = ctx.Q.get('cars'); let ready = false, line = null;
  const api = ctx.traffic = { vehicles: ai.vehicles, reset: ai.reset, blast: ai.blast };
  ctx.bus.on('respawn', e => ai.clearNear(e?.s ?? ctx.player.s, 90)); ctx.bus.on('restart', () => ready && !show && ai.reset()); ctx.bus.on('go', () => ai.clearNear(ctx.player.s, 60));
  return { ...api,
    async ready() { await factory.done; ai.init(); ready = true; if (show) line = lineup(ctx, ai, show); else ai.populate(); },
    update(dt) { if (!ready) return; if (line) line(dt); else ai.update(dt); } };
}
/** ?cars=1 or cars=coupe,bus [&carss=40&cardir=-1&carspeed=0&carlights=1&carlod=1&carpaint=0]: static showroom on the road */
function lineup(ctx, ai, show) { const n = (k, d) => ctx.Q.has(k) ? +ctx.Q.get(k) : d, names = show === '1' ? Object.keys(SPECS) : show.split(','), s0 = n('carss', 40), sp = n('carspeed', 0); const L = names.map((t, i) => { const v = ai.spawn(t, s0 + i * n('cargap', 13), n('cardir', 1), true); if (!v) return null; v.speed = sp; const p = SPECS[t].paint[n('carpaint', 0) % SPECS[t].paint.length]; v.vis.u.uPaint.value.set(p[0]); v.vis.u.uVeh.value.x = p[1]; if (p[2]) v.vis.u.uPaint2.value.set(p[2]); v.steer = n('carsteer', 0); return v; }).filter(Boolean);
  return dt => { for (const v of L) { v.acc = 0; v.brake = n('carbrake', 0); const st = v.steer; ai.place(v, sp ? dt : 0); if (!sp) { v.steer = st; v.vis.u.uWheel.value.z = st; } ai.dress(v, dt); v.vis.u.uLights.value.x = n('carlights', .28); if (ctx.Q.has('carlod')) v.vis.setLod(n('carlod', 0)); } }; }
