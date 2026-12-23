/* Screenshot/drive harness (system Chrome, headless, real GPU).
 node tools/shot.mjs --q "s=1200&auto=1" --out shots/foo.png [--wait 3000] [--size 1600x900] [--keys "w:0-4000,d:1500-2200,space:3000-3100"] [--shots 1000,2000,3000] [--eval "JSON.stringify(...)"] [--url http://...]
 Waits for window.__ready, then runs keys (ms after ready), takes screenshots at --shots times (or once after --wait), prints console errors + eval result (window.__game is ctx). */
import { chromium } from 'playwright-core';
const a = Object.fromEntries(process.argv.slice(2).join('\u0001').split('\u0001--').map((x, i) => { const p = (i ? x : x.replace(/^--/, '')).split('\u0001'); return [p[0], p.slice(1).join(' ') || '1']; }));
const [w, h] = (a.size ?? '1600x900').split('x').map(Number);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
const hard = setTimeout(() => { console.log('HARD TIMEOUT'); b.close().finally(() => process.exit(2)); }, +(a.timeout ?? 110000));
try {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: +(a.dpr ?? 1) }); const seen = {};
  const log = t => { seen[t] = (seen[t] ?? 0) + 1; if (seen[t] === 1) console.log(t.slice(0, 1800)); };
  p.on('console', m => { if (['error', 'warning'].includes(m.type()) || a.verbose) log(`[${m.type()}] ${m.text()}`); }); p.on('pageerror', e => log('[pageerror] ' + e.stack));
  await p.goto((a.url ?? 'http://127.0.0.1:5173/') + '?' + (a.q ?? '')); const t0 = Date.now(); await p.waitForFunction('window.__ready', null, { timeout: 90000, polling: 200 }); console.log('ready in', Date.now() - t0, 'ms');
  const K = { space: ' ', shift: 'Shift', enter: 'Enter', esc: 'Escape', up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }; const ev = [];
  for (const k of (a.keys ?? '').split(',').filter(Boolean)) { const [n, r] = k.split(':'), [s, e] = r.split('-').map(Number); ev.push([s, () => p.keyboard.down(K[n] ?? n)], [e, () => p.keyboard.up(K[n] ?? n)]); }
  const out = a.out ?? 'shots/shot.png', ts = a.shots ? a.shots.split(',').map(Number) : [+(a.wait ?? 2500)];
  ts.forEach((t, i) => ev.push([t, async () => { const f = ts.length > 1 ? out.replace(/(\.\w+)$/, `_${i}$1`) : out; await p.screenshot({ path: f }); console.log('shot', f); }]));
  ev.sort((x, y) => x[0] - y[0]); const s0 = Date.now(); for (const [t, f] of ev) { const d = t - (Date.now() - s0); if (d > 0) await p.waitForTimeout(d); await f(); }
  if (a.eval) console.log('eval:', await p.evaluate(a.eval)); console.log('fps', await p.evaluate('window.__fps?.toFixed?.(1)'));
} catch (e) { console.log('FAIL', e.message); } finally { clearTimeout(hard); await b.close(); }
