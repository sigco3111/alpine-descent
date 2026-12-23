// Deterministic RNG + noise (CPU side). Never use Math.random() for world generation.
export function rng(seed = 1) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
const hash = (x, y) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** value noise in [-1,1], C2 continuous */
export function noise2(x, y) { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi; const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10); return lerp(lerp(hash(xi, yi), hash(xi + 1, yi), u), lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v) * 2 - 1; }
export function fbm2(x, y, oct = 5, lac = 2.03, gain = 0.5) { let a = 1, s = 0, n = 0; for (let i = 0; i < oct; i++) { s += a * noise2(x, y); n += a; const nx = 0.8 * x - 0.6 * y, ny = 0.6 * x + 0.8 * y; x = nx * lac + 17.3; y = ny * lac + 5.1; a *= gain; } return s / n; }
export function ridged2(x, y, oct = 6, lac = 2.05, gain = 0.5) { let a = 1, s = 0, n = 0, w = 1; for (let i = 0; i < oct; i++) { let r = 1 - Math.abs(noise2(x, y)); r *= r; r *= w; w = clamp(r * 2, 0, 1); s += a * r; n += a; const nx = 0.8 * x - 0.6 * y, ny = 0.6 * x + 0.8 * y; x = nx * lac + 31.7; y = ny * lac + 11.9; a *= gain; } return s / n; }
