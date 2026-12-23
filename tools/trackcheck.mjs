import { createTrack } from '../src/core/track.js'; import fs from 'fs';
const t = createTrack(), { px, py, pz, n } = t.samples; let w = [];
for (let i = 0; i < n; i += 4) for (let j = i + 90; j < n; j += 4) { const d = Math.hypot(px[i] - px[j], pz[i] - pz[j]); if (d < 45) w.push([+d.toFixed(1), i, j, (py[i] - py[j]) | 0, +((py[i] - py[j]) / d).toFixed(2)]); }
w.sort((a, b) => b[4] - a[4]); console.log('len', t.length, 'y', py[0], py[n - 1], JSON.stringify(t.bounds)); console.log('steepest', JSON.stringify(w.slice(0, 8))); w.sort((a, b) => a[0] - b[0]); console.log('closest', JSON.stringify(w.slice(0, 6))); console.log('maxK', Math.max(...t.samples.curvature.map(Math.abs)));
console.log(t.ramps.map(r => r.s).join(), 'barriers', t.barriers.length, JSON.stringify(t.sections), t.zones.map(z => z.id + ':' + z.s0).join(' '));
const f = t.frame(1500); console.log('R check', f.T.clone().cross(f.U).sub(f.R).length(), t.nearest(f.pos.x + 2, f.pos.z));
const b = t.bounds, S = 0.25, pts = []; for (let i = 0; i < n; i += 5) pts.push(`${((px[i] - b.minX + 100) * S).toFixed(1)},${((pz[i] - b.minZ + 100) * S).toFixed(1)}`);
let lab = ''; for (let i = 0; i < n; i += 500) lab += `<text font-size="14" fill="red" x="${(px[i] - b.minX + 100) * S}" y="${(pz[i] - b.minZ + 100) * S}">${i}:${py[i] | 0}</text>`;
fs.writeFileSync('shots/track.html', `<body style="margin:0;background:#fff"><svg width="1400" height="1300"><polyline fill="none" stroke="#000" stroke-width="2" points="${pts.join(' ')}"/>${lab}</svg>`);
