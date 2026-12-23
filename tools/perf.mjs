// frame pacing: node tools/perf.mjs "extra=params" s1,s2,...   (autopilot, retina)
import { chromium } from 'playwright-core';
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--mute-audio'] });
for (const s of (process.argv[3] ?? '300,1300,2500,3800,4900,5900,6700').split(',')) { const p = await b.newPage({ viewport: { width: 1512, height: 945 }, deviceScaleFactor: 2 });
  p.on('console', m => m.type() === 'error' && console.log('ERR', m.text().slice(0, 300))); p.on('pageerror', e => console.log('PE', e.message));
  await p.goto(`http://127.0.0.1:5173/?auto=1&s=${s}&${process.argv[2] ?? ''}`); await p.waitForFunction('window.__ready', null, { timeout: 90000 }); await p.waitForTimeout(6000);
  const r = await p.evaluate(() => new Promise(res => { const g = window.__game, T = {}, F = []; let last = performance.now(), js = 0, n = 0; for (const k in g.systems) { const o = g.systems[k]; if (!o) continue; for (const m of ['update', 'render']) if (o[m]) { const f = o[m].bind(o); o[m] = (...a) => { const t = performance.now(); f(...a); const d = performance.now() - t; T[k + '.' + m] = (T[k + '.' + m] ?? 0) + d; js += d; }; } }
    const st = last, raf = t => { const now = performance.now(); F.push(now - last); last = now; n++; if (now - st < 7000) requestAnimationFrame(raf); else { F.sort((a, b) => a - b); const q = x => +F[F.length * x | 0].toFixed(1); res({ fps: +(1000 * n / (now - st)).toFixed(1), p50: q(.5), p95: q(.95), p99: q(.99), max: q(.9999), js: +(js / n).toFixed(2), top: Object.entries(T).map(([k, v]) => [k, +(v / n).toFixed(2)]).sort((a, b) => b[1] - a[1]).slice(0, 5).join(' '), res: g.post?.resScale, calls: g.renderer.info.render.calls, tri: +(g.renderer.info.render.triangles / 1e6).toFixed(1) }); } }; requestAnimationFrame(raf); }));
  console.log(s, JSON.stringify(r)); await p.close(); }
await b.close();
