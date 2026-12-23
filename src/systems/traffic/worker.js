import { build } from './models.js';
self.onmessage = e => { const { type, lod } = e.data; const r = build(type, lod), T = []; for (const s of [r.geo, r.trailer]) if (s) for (const k in s) if (s[k]) for (const a in s[k]) T.push(s[k][a].buffer); self.postMessage(r, T); };
