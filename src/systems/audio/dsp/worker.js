import { DEFS } from './bank.js';
self.onmessage = e => { const only = e.data?.names; for (const n of only ?? Object.keys(DEFS)) { try { const b = DEFS[n](); self.postMessage({ n, b }, b.ch.map(c => c.buffer)); } catch (err) { self.postMessage({ n, err: String(err) }); } } self.postMessage({ done: true }); };
