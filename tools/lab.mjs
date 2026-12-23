/* GPU lab: takes over requestAnimationFrame after load, drives the game with a fixed 1/60 step and times batches of frames with a GPU sync (min of n = robust against a noisy GPU).
 node tools/lab.mjs s1,s2 [--q extra] [--warm frames] [--ab file.js] [--shot prefix] [--size 1512x945] [--dpr 2] [--view roadview...]
 --ab: file exporting nothing, evaluated in page, must define window.AB = { name: [on(), off()] } ; each variant is timed interleaved with the base. */
import { chromium } from 'playwright-core'; import fs from 'fs';
const A = {}; let k = null; for (const x of process.argv.slice(3)) { if (x.startsWith('--')) { k = x.slice(2); A[k] = '1'; } else A[k] = x; }
const [w, h] = (A.size ?? '1512x945').split('x').map(Number);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
const kill = setTimeout(() => { console.log('HARD TIMEOUT'); b.close().finally(() => process.exit(2)); }, +(A.timeout ?? 580000));
for (const s of process.argv[2].split(',')) { const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: +(A.dpr ?? 2) });
  p.on('console', m => ['error', 'warning'].includes(m.type()) && console.log(m.type(), m.text().slice(0, 600))); p.on('pageerror', e => console.log('PE', e.message));
  await p.addInitScript(() => { const raf = window.requestAnimationFrame.bind(window); window.__man = false; window.__cb = []; let seed = 1; Math.random = () => { seed = Math.imul(seed ^ seed >>> 15, seed | 1); seed ^= seed + Math.imul(seed ^ seed >>> 7, seed | 61); return ((seed ^ seed >>> 14) >>> 0) / 4294967296; };
    window.requestAnimationFrame = f => { if (window.__man) { window.__cb.push(f); return 1; } return raf(t => window.__man ? window.__cb.push(f) : f(t)); };
    window.__now = 0; window.STEP = (n = 1, dt = 1000 / 60) => { for (let i = 0; i < n; i++) { window.__now += dt; const c = window.__cb.splice(0); for (const f of c) f(window.__now); } };
    window.SYNC = () => { const g = window.__game.renderer.getContext(); window.__game.renderer.setRenderTarget(null); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(4)); };
    window.BENCH = (n = 6) => { STEP(1); SYNC(); const t = performance.now(); STEP(n); SYNC(); return (performance.now() - t) / n; };
    window.MANUAL = () => new Promise(r => { window.__man = true; window.__now = performance.now(); setTimeout(r, 100); }); });
  await p.goto(`http://127.0.0.1:5173/?auto=1&s=${s}&nodrs&uncapped&noloader&${A.q ?? ''}`); await p.waitForFunction('window.__ready', null, { timeout: 90000 });
  const r = await p.evaluate(async ({ warm, ab }) => { await MANUAL(); const g = __game, tick = () => new Promise(r => setTimeout(r)); for (let i = 0; i < warm; i += 10) { STEP(10); SYNC(); await tick(); }
    g.game.paused = true; STEP(4); const info = g.renderer.info.render, o = { s: +g.player.s.toFixed(1), calls: info.calls, tris: +(info.triangles / 1e6).toFixed(2) };
    if (ab) { (0, eval)(ab); const N = Object.keys(window.AB ?? {}), R = { base: 1e9 }; for (const n of N) R[n] = 1e9; const D = {}; for (const n of N) D[n] = []; const B0 = []; for (let rep = 0; rep < 9; rep++) for (const n of N) { const x = BENCH(4); B0.push(x); AB[n][0](); STEP(2); const y = BENCH(4); AB[n][1](); STEP(1); const z = BENCH(3); D[n].push(1 - y / Math.min(x, z)); await tick(); }
      B0.sort((x, y) => x - y); o.base = +(B0[B0.length >> 2] ?? 0).toFixed(2); o.savesMs = Object.fromEntries(N.map(n => [n, +(D[n].sort((x, y) => x - y)[4] * o.base).toFixed(2)])); if (window.EXTRA) o.extra = window.EXTRA(); }
    else if (location.search.includes('gputime')) { for (let i = 0; i < 100; i++) { STEP(4); SYNC(); await new Promise(r => setTimeout(r, 4)); } o.gpu = Object.fromEntries(Object.entries(g.post.debug.gpuBest).map(([k, v]) => [k, +v.toFixed(2)])); }
    else { let m = 1e9; for (let i = 0; i < 12; i++) { m = Math.min(m, BENCH()); await tick(); } o.ms = +m.toFixed(2); } return o; }, { warm: +(A.warm ?? 240), ab: A.ab ? fs.readFileSync(A.ab, 'utf8') : null });
  console.log(JSON.stringify(r));
  if (A.shot) { const d = await p.evaluate(() => { STEP(24); return __game.canvas.toDataURL('image/png'); }); fs.writeFileSync(`${A.shot}_${s}.png`, Buffer.from(d.split(',')[1], 'base64')); }
  await p.close(); }
clearTimeout(kill); await b.close();
