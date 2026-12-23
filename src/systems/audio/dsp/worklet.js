/* Self-contained AudioWorklet module (loaded as text -> Blob URL). No imports allowed.
   Processors: ad-board (rolling / slide / grind / brake / wobble), ad-wind, ad-vehicle (engine + tyres + horn + doppler + binaural), ad-tape, ad-master. */
const SR = sampleRate, TAU = Math.PI * 2;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const k = (name, defaultValue = 0, minValue = -1e5, maxValue = 1e5) => ({ name, defaultValue, minValue, maxValue, automationRate: 'k-rate' });
// one shared noise bank: white, unit variance-ish
const NL = 1 << 17, NM = NL - 1, NOISE = new Float32Array(NL);
{ let a = 0x1234567; for (let i = 0; i < NL; i++) { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; NOISE[i] = ((t ^ (t >>> 14)) >>> 0) / 2147483648 - 1; } }
/** Zavalishin state-variable filter; coefficients set per block, stable under modulation */
class SVF { constructor(f = 1000, q = .7) { this.a = 0; this.b = 0; this.bp = 0; this.lp = 0; this.hp = 0; this.set(f, q); }
  set(f, q) { const g = Math.tan(Math.PI * clamp(f, 10, SR * .45) / SR); this.k = 1 / q; this.g = g; this.a1 = 1 / (1 + g * (g + this.k)); this.a2 = g * this.a1; this.a3 = g * this.a2; }
  run(x) { const v3 = x - this.b, v1 = this.a1 * this.a + this.a2 * v3, v2 = this.b + this.a2 * this.a + this.a3 * v3; this.a = 2 * v1 - this.a; this.b = 2 * v2 - this.b; this.lp = v2; this.bp = v1 * this.k; this.hp = x - this.k * v1 - v2; return v1 * this.k; } }
/** ringing mode: impulse response = decaying sine of unit amplitude */
class Mode { constructor(f, t60, g) { this.y1 = 0; this.y2 = 0; this.set(f, t60, g); }
  set(f, t60, g = 1) { const r = Math.pow(10, -3 / (t60 * SR)), w = TAU * Math.min(f, SR * .45) / SR; this.c1 = 2 * r * Math.cos(w); this.c2 = -r * r; this.b = Math.sin(w); this.g = g; }
  run(x) { const y = this.b * x + this.c1 * this.y1 + this.c2 * this.y2; this.y2 = this.y1; this.y1 = y; return y * this.g; } }
const coef = tau => 1 - Math.exp(-1 / (tau * SR)), blk = tau => 1 - Math.exp(-128 / (tau * SR));
let rs = 987654321; const rnd = () => { rs ^= rs << 13; rs ^= rs >>> 17; rs ^= rs << 5; return (rs >>> 0) / 4294967296; };

// surface id -> [roughness, contact-lowpass Hz, grit density /m, grit level, deck-resonance, joint period m, joint level, metal ring]
const SURF = [
  [1.00, 3600,  5, .16, 1.0, 0,    0,   0 ],   // 0 asphalt
  [.34,  1700,  1, .06, .8,  0,    0,   0 ],   // 1 paint / smooth
  [1.25, 6500, 60, .55, 1.3, 0,    0,   0 ],   // 2 gravel
  [.55,  2000,  2, .10, 2.6, .16,  .30, 0 ],   // 3 wood planks
  [.45,  3000,  2, .10, 1.4, .30,  .22, .8],   // 4 steel
  [1.0, 2600, 12, .22, 2.4, .13,  .55, 0 ],   // 5 cobbles
  [.72,  3000,  3, .10, 1.1, 5.0,  .55, 0 ],   // 6 concrete slabs
  [1.10, 1500, 14, .10, .5,  0,    0,   0 ] ]; // 7 grass / dirt
class Board extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [k('speed'), k('contact', 1), k('lean'), k('load'), k('slide'), k('surf'), k('joint'), k('grind'), k('gtype'), k('brake'), k('wobble')]; }
  constructor() { super(); this.p = new Float32Array(11); this.cs = new Float32Array(8); this.cs.set(SURF[0]);
    this.pos = 0; this.dist = 0; this.wheel = 0; this.phL = 0; this.b = [0, 0, 0, 0]; this.wv = 0; this.grit = 0; this.jx = 0; this.rear = -1; this.nextRear = 0; this.jdist = 0; this.n = 0;
    this.lp = [0, 0, 0, 0]; this.mid = [new SVF(), new SVF()]; this.hiss = [new SVF(), new SVF()]; this.low = [new SVF(160, .9), new SVF(173, .9)];
    this.deck = [new Mode(121, .07, 1), new Mode(236, .055, .8), new Mode(417, .035, .6)]; this.truck = [new Mode(1240, .02, .5), new Mode(1870, .03, .6), new Mode(3170, .025, .5), new Mode(4630, .018, .35)];
    this.ring = [new Mode(640, .35, .3), new Mode(1130, .3, .3), new Mode(2090, .22, .25)];
    this.sq = 0; this.sq2 = 0; this.jit = 0; this.gate = 0; this.chat = 0; this.sf = [new SVF(940, 5), new SVF(1830, 6), new SVF(3150, 5)]; this.sn = [new SVF(2600, .6), new SVF(2900, .6)]; this.slow = new SVF(240, 1.2);
    this.gt = -1; this.gm = []; for (let i = 0; i < 8; i++) this.gm.push(new Mode(500, .1, 1)); this.gd = 0; this.gi = 0; this.gg = [new SVF(1500, .5), new SVF(1700, .5)];
    this.br = [new SVF(1050, .8), new SVF(2600, .9)]; this.brg = 0; this.wph = 0; }
  setGrind(t) { this.gt = t; const M = [
      [[395, .16, .8], [812, .22, .7], [1287, .26, .7], [2110, .3, .55], [2950, .24, .45], [4120, .2, .34], [5630, .14, .24], [7340, .1, .16]],
      [[210, .03, 1], [460, .025, .9], [930, .02, .8], [1710, .016, .7], [2600, .013, .55], [3900, .01, .4], [5200, .008, .3], [6800, .006, .2]],
      [[142, .07, 1.2], [268, .06, 1.1], [505, .045, .9], [880, .03, .7], [1390, .022, .5], [2150, .015, .35], [3300, .01, .2], [4700, .008, .12]] ][t | 0] ; for (let i = 0; i < 8; i++) this.gm[i].set(M[i][0], M[i][1], M[i][2]); }
  process(_, outs, P) { const L = outs[0][0], R = outs[0][1] ?? outs[0][0], p = this.p, s1 = blk(.03);
    const tgt = [P.speed[0], P.contact[0], P.lean[0], P.load[0], P.slide[0], 0, P.joint[0], P.grind[0], P.gtype[0], P.brake[0], P.wobble[0]]; const p0 = p[1], sl0 = p[4], g0 = p[7], b0 = p[9];
    for (let i = 0; i < 11; i++) p[i] += (tgt[i] - p[i]) * (i === 1 ? blk(.006) : i === 7 ? blk(.01) : s1); p[8] = tgt[8]; p[6] = tgt[6];
    const S = SURF[P.surf[0] | 0] ?? SURF[0], cs = this.cs, sc = blk(.02); for (let i = 0; i < 8; i++) cs[i] = i === 5 ? S[i] : cs[i] + (S[i] - cs[i]) * sc;
    const v = Math.max(0, p[0]), vn = v / 20, con0 = p0, dcon = (p[1] - p0) / 128, lean = clamp(p[2], -1, 1), al = Math.abs(lean), load = clamp(p[3], 0, 1.5);
    this.wv += (v - this.wv) * (tgt[1] > .5 ? blk(.05) : blk(2.5)); // wheels freewheel in the air
    const amp = Math.pow(vn, 1.15) * cs[0] * (1 + .35 * load) * (1 - .6 * p[4]);
    const rate = vn * .8, tpm = SR * .8 / 20, wb = .71 * tpm, fc = clamp(cs[1] * (.3 + .75 * vn), 200, 16000), lpA = 1 - Math.exp(-TAU * fc / SR);
    this.mid[0].set(330 + 21 * v + 130 * al, .75); this.mid[1].set(360 + 22 * v + 130 * al, .75); this.hiss[0].set(2100 + 70 * v, .6); this.hiss[1].set(2250 + 74 * v, .6);
    const gl = 1 + .4 * lean, gr = 1 - .4 * lean, pg = v * cs[2] / SR, jp = p[6] > 0 ? p[6] : cs[5], jl = p[6] > 0 ? .9 : cs[6];
    const bf = this.wv / (TAU * .0365), bi = TAU / SR, blev = .011 * clamp(this.wv / 14, 0, 1.6) ** 1.5 * (1 + 1.3 * (1 - p[1]));
    const slip = p[4], sv = slip * vn, sq0 = 520 + 420 * clamp(vn, 0, 1.4) + 160 * (1 - slip), toneAmt = Math.sin(Math.PI * clamp(slip * .85, 0, 1)) ** 1.5; this.sf[0].set(880 + 160 * vn, 4.5); this.sf[1].set(1750 + 220 * vn, 6);
    const doSlide = slip > .004 || sl0 > .004, doGrind = p[7] > .002 || g0 > .002, doBrake = p[9] > .003 || b0 > .003; if (doGrind && this.gt !== p[8]) this.setGrind(p[8]);
    for (let i = 0; i < L.length; i++) { const f = i / 128; let l = 0, r = 0; const con = con0 + dcon * i;
      // --- rolling: the road height profile is read at travel speed by four wheels
      this.pos += rate; if (this.pos >= NL * 8) this.pos -= NL * 8; const q = this.pos | 0, fr = this.pos - q;
      const N = o => { const a = NOISE[(q + o) & NM]; return a + (NOISE[(q + o + 1) & NM] - a) * fr; };
      const lp = this.lp, xl = N(0) + .8 * N(131072 - wb | 0), xr = N(41017) + .8 * N(41017 + 131072 - wb | 0);
      lp[0] += (xl - lp[0]) * lpA; lp[1] += (xr - lp[1]) * lpA; const a = amp * con;
      if (rnd() < pg) this.grit = (.3 + rnd()) * cs[3]; const gx = this.grit; this.grit *= .72;
      const el = lp[0] * a + gx * a * .5, er = lp[1] * a + gx * a * .35;
      this.mid[0].run(el); this.mid[1].run(er); this.hiss[0].run(el); this.hiss[1].run(er); this.low[0].run(el); this.low[1].run(er);
      l = (this.mid[0].bp * 1.0 + this.hiss[0].bp * .5 + this.low[0].bp * .8) * gl; r = (this.mid[1].bp * 1.0 + this.hiss[1].bp * .5 + this.low[1].bp * .8) * gr;
      // --- joints: front axle then rear axle
      let jx = 0; if (jp > 0 && con > .3) { this.jdist += v / SR; if (this.jdist > jp) { this.jdist -= jp * (jp < 1 ? .85 + .3 * rnd() : 1); if (this.jdist > jp) this.jdist = 0; this.jx = jl * (.7 + .4 * rnd()) * Math.min(1.3, .35 + vn); this.rear = jp > .5 ? Math.min(20000, .71 / Math.max(v, 1) * SR | 0) : -1; } if (this.rear >= 0 && this.rear-- === 0) this.jx = jl * .8 * Math.min(1.3, .35 + vn); }
      jx = this.jx * con; this.jx *= .82;
      // --- wobble rattle
      if (p[10] > .02) { this.wph += (7 + 3 * p[10]) / SR; if (this.wph > .5) { this.wph -= .5; this.grit += .8 * p[10]; jx += .5 * p[10]; } }
      const dx = (el + er) * .0075 + jx * .15, d0 = this.deck, dk = (d0[0].run(dx) + d0[1].run(dx) + d0[2].run(dx)) * .55 * cs[4]; const tx = gx * a * .55 + jx * .3, t0 = this.truck, tk = (t0[0].run(tx) + t0[1].run(tx) + t0[2].run(tx) + t0[3].run(tx)) * .6;
      l += dk + tk * .9; r += dk + tk * 1.05; if (cs[7] > .01) { const g = this.ring, z = (g[0].run(dx) + g[1].run(dx) + g[2].run(dx)) * cs[7] * .5; l += z; r += z * .8; }
      // --- bearings
      if (blev > 1e-5) { this.phL += bf * bi; if (this.phL > TAU * 1000) this.phL -= TAU * 1000; const h = this.phL, w = blev * (1 + .5 * NOISE[(this.n >> 7) & NM]); l += w * (Math.sin(h * 7) + .7 * Math.sin(h * 13.42 + 1) + .45 * Math.sin(h * 21.3)); r += w * (Math.sin(h * 7.06) + .7 * Math.sin(h * 13.31) + .45 * Math.sin(h * 21.7 + 2)); }
      const n1 = NOISE[this.n & NM], n2 = NOISE[(this.n * 3 + 777) & NM]; this.n++;
      // --- powerslide: stick-slip relaxation oscillator + urethane dust hiss + deck chatter
      if (doSlide) { const sl = (sl0 + (slip - sl0) * f), s = 3.2 * sl * Math.min(1.35, .25 + sv) * con; this.jit += (n1 - this.jit) * .0025; this.gate += (n2 - this.gate) * .0011;
        const ff = sq0 * (1 + 2.2 * this.jit); this.sq += ff / SR; if (this.sq >= 1) { this.sq -= 1; this.sqA = .75 + .5 * rnd(); } this.sq2 += ff * 1.507 / SR; if (this.sq2 >= 1) this.sq2 -= 1;
        const saw = (this.sq < .82 ? this.sq / .82 : (1 - this.sq) / .18) * 2 - 1, saw2 = this.sq2 * 2 - 1; const g = clamp(.62 + this.gate * 22, 0, 1), ex = (saw * .7 + saw2 * .22) * (this.sqA ?? 1) * toneAmt * g * 1.5 + n1 * .45;
        const F = this.sf; const v1 = F[0].run(ex) * .5 + F[1].run(ex) * .42 + F[2].run(ex) * .3; this.sn[0].run(n1); this.sn[1].run(n2); this.chat += (34 + 30 * vn) / SR; if (this.chat > 1) { this.chat -= 1; this.chA = rnd(); } const ch = Math.exp(-this.chat * 5) * (this.chA ?? 1); const lw = this.slow.run(n1 * (.4 + 1.6 * ch));
        l += s * (v1 * .8 + this.sn[0].bp * .42 * (.6 + .8 * ch) + lw * .9); r += s * (v1 * .8 + this.sn[1].bp * .42 * (.6 + .8 * ch) + lw * .9); }
      // --- grind: rough contact exciting rail modes
      if (doGrind) { const g = g0 + (p[7] - g0) * f, st = p[8]; let e = n1 * (st === 0 ? .32 : .5) * (.1 + .16 * Math.abs(this.jit * 12 + .5)); this.jit += (n2 - this.jit) * .004;
        if (rnd() < (st === 0 ? 90 : 260) * (.3 + vn) / SR) this.gi = (rnd() * 2 - 1) * (st === 0 ? 1.1 : 1.5); this.gd += v / SR; if (this.gd > (st === 2 ? 2.4 : st === 0 ? 2 : .9)) { this.gd = 0; this.gi += st === 0 ? 2.2 : st === 2 ? 2.6 : 1.6; } e += this.gi; this.gi *= .6;
        let m = 0; const G = this.gm; for (let j = 0; j < 8; j++) { const y = G[j].run(e); m += y; if (j & 1) l += y * g * .03; else r += y * g * .03; } this.gg[0].run(n1); this.gg[1].run(n2); const w = g * (.35 + .75 * Math.min(1.3, vn)), nz = st === 1 ? .5 : st === 2 ? .22 : .16; m *= st === 0 ? .1 : st === 1 ? .11 : .07;
        l += w * (m + this.gg[0].bp * nz); r += w * (m + this.gg[1].bp * nz); }
      // --- shoe sole on asphalt
      if (doBrake) { const g = b0 + (p[9] - b0) * f; this.brg += (n2 - this.brg) * .012; const w = 2.6 * g * Math.min(1.2, .2 + vn) * (.35 + 5 * Math.abs(this.brg)); this.br[0].run(n1); this.br[1].run(n2); l += w * (this.br[0].bp * .5 + this.br[1].bp * .2); r += w * (this.br[0].bp * .42 + this.br[1].bp * .26); }
      L[i] = l; R[i] = r; } return true; } }
registerProcessor('ad-board', Board);

/* Wind in the rider's ears + buffeting. speed = airspeed m/s, tuck, side = wind incidence (-1 left ear hit .. 1 right), gust = ambient bed */
class Wind extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [k('speed'), k('tuck'), k('side'), k('gust', .3), k('muffle')]; }
  constructor() { super(); this.v = 0; this.t = 0; this.sd = 0; this.g = 0; this.m = 0; this.n = 0; const ear = o => ({ o, pk: [0, 0, 0], f: [new SVF(200, .8), new SVF(500, .7), new SVF(1300, .8), new SVF(3400, .7)], w: new SVF(1100, 14), t1: 0, t2: 0, t3: 0, b: new SVF(48, .9), a0: 0, a1: 0, a2: 0, a3: 0, aw: 0, ab: 0 }); this.e = [ear(0), ear(50021)]; this.c1 = 0; this.c2 = 0; }
  process(_, outs, P) { const s = blk(.06); this.v += (P.speed[0] - this.v) * s; this.t += (P.tuck[0] - this.t) * s; this.sd += (P.side[0] - this.sd) * blk(.15); this.g += (P.gust[0] - this.g) * blk(.5); this.m += (P.muffle[0] - this.m) * s;
    const v = this.v / 20, a = v * v * .3 + v * .05, t = this.t, open = (1 - .45 * t) * (1 - .6 * this.m);
    for (let c = 0; c < 2; c++) { const e = this.e[c], out = outs[0][c]; if (!out) continue; const side = clamp(1 + (c ? 1 : -1) * .45 * this.sd, .4, 1.6);
      // turbulence: three random walks updated per block (gust 0.7Hz, eddies 5Hz, flutter 16Hz), eddies partly shared by both ears
      const r1 = rnd() * 2 - 1, r2 = rnd() * 2 - 1; if (!c) { this.c1 += (r1 - this.c1) * blk(.25); this.c2 += (r2 - this.c2) * blk(.035); }
      e.t1 += ((rnd() * 2 - 1) - e.t1) * blk(.3); e.t2 += ((rnd() * 2 - 1) - e.t2) * blk(.03); e.t3 += ((rnd() * 2 - 1) - e.t3) * blk(.01);
      const gu = clamp(1 + 5 * this.c1 + 2.5 * e.t1, .35, 2), ed = clamp(1 + 1.5 * this.c2 + 1.6 * e.t2 + .5 * e.t3 * v, .25, 2.4), fm = .8 + .25 * gu * ed;
      e.f[0].set(150 + 60 * v, .7); e.f[1].set((330 + 260 * v) * fm, .7); e.f[2].set((820 + 700 * v) * fm * (1 - .3 * t), .8); e.f[3].set((2600 + 1300 * v) * fm, .6); e.w.set((760 + 330 * v) * (1 + .12 * e.t1 * 4), 16);
      const amb = this.g * .06 * gu, A = a * side, g0 = A * .5 * ed + amb * .9, g1 = A * .42 * open * ed + amb * .7, g2 = A * .26 * open * ed * gu + amb * .28, g3 = A * .12 * open * ed * ed * (1 + .5 * this.sd * (c ? 1 : -1)), gw = (amb * .16 + A * .02) * gu * gu, gb = A * (.55 + .45 * t) * clamp(e.t2 * 8 + .4, 0, 2.2);
      const S = 1 / 128, d0 = (g0 - e.a0) * S, d1 = (g1 - e.a1) * S, d2 = (g2 - e.a2) * S, d3 = (g3 - e.a3) * S, dw = (gw - e.aw) * S, db = (gb - e.ab) * S; let n = this.n; const k0 = e.pk;
      for (let i = 0; i < out.length; i++) { const w = NOISE[(n + e.o) & NM]; n++; k0[0] = .99765 * k0[0] + w * .099; k0[1] = .963 * k0[1] + w * .2965; k0[2] = .57 * k0[2] + w * 1.0527; const x = (k0[0] + k0[1] + k0[2] + w * .1848) * .5;
        out[i] = e.f[0].run(x) * (e.a0 += d0) + e.f[1].run(x) * (e.a1 += d1) + e.f[2].run(x) * (e.a2 += d2) + e.f[3].run(x) * (e.a3 += d3) + e.w.run(x) * (e.aw += dw) + e.b.run(x) * (e.ab += db) * .6; } }
    this.n += outs[0][0].length; return true; } }
registerProcessor('ad-wind', Wind);

/* type table: firing offsets within one 720deg cycle, pulse decay s, pipe modes [f,t60,g], muffler delay ms/feedback, intake noise, diesel clatter, whine, level, tyre level, horn */
const even = n => Array.from({ length: n }, (_, i) => i / n);
const VEH = [
  { fire: even(4), tau: .0006, m: [[92, .04, .4], [205, .035, .6], [470, .02, .8], [1150, .012, .8]], dl: 6.2, fb: -.45, intake: .16, clat: .02, whine: .012, wm: 21, lev: .5, tyre: .9, horn: 0 },           // 0 car I4
  { fire: even(6), tau: .00042, m: [[135, .035, .4], [330, .03, .8], [820, .022, 1.1], [1720, .015, 1]], dl: 4.1, fb: -.5, intake: .3, clat: .01, whine: .02, wm: 27, lev: .72, tyre: 1.1, horn: 0 },       // 1 sports flat six
  { fire: even(6), tau: .0011, m: [[66, .06, .5], [128, .05, .7], [290, .03, .8], [730, .014, .8]], dl: 9.5, fb: -.5, intake: .2, clat: .2, whine: .05, wm: 74, lev: .85, tyre: 1.7, horn: 1 },           // 2 truck
  { fire: even(6), tau: .0012, m: [[62, .06, .5], [118, .05, .7], [262, .03, .75], [640, .014, .7]], dl: 10.5, fb: -.45, intake: .18, clat: .13, whine: .035, wm: 66, lev: .75, tyre: 1.6, horn: 2 },      // 3 yellow bus
  { fire: [0, .375], tau: .0006, m: [[118, .045, .6], [262, .035, .9], [610, .025, 1.1], [1480, .014, 1]], dl: 5.1, fb: -.55, intake: .3, clat: .03, whine: .015, wm: 31, lev: .95, tyre: .45, horn: 3 },    // 4 motorbike twin
  { fire: even(3), tau: .0013, m: [[74, .06, .6], [152, .05, .8], [340, .035, .9], [900, .015, .8]], dl: 8.3, fb: -.4, intake: .22, clat: .26, whine: .02, wm: 40, lev: .9, tyre: .6, horn: 1 } ];         // 5 tractor
const HORN = [[[415.3, 523.3], .012, .05, 1750], [[146.8, 185, 220], .05, .12, 1100], [[293.7, 493.9, 392], .03, .09, 1300], [[466.2], .008, .03, 2300]];
const DN = 1 << 16, DM = DN - 1;
class Vehicle extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [k('type'), k('rpm', 900), k('load', .3), k('vspd'), k('dist', 400), k('pan'), k('front', 1), k('horn'), k('gain')]; }
  constructor() { super(); this.buf = new Float32Array(DN); this.w = 0; this.d1 = 400; this.d2 = 400; this.type = -1; this.fade = 0; this.st = 0; this.g = 0; this.cyc = rnd(); this.ci = 0; this.e = 0; this.e2 = 0; this.ne = 0; this.rpm = 900; this.ld = .3; this.v = 0; this.pan = 0; this.fr = 1;
    this.m = [0, 1, 2, 3].map(() => new Mode(100, .05, 1)); this.mb = new Float32Array(2048); this.mw = 0; this.elp = 0; this.int = new SVF(900, .8); this.cl = new SVF(2900, .9); this.ty = new SVF(880, .55); this.lo = new SVF(130, .8); this.wh = 0; this.n = rnd() * NL | 0; this.hp = new Float32Array(6); this.he = 0; this.ht = -1; this.hf = new SVF(1700, 1.1); this.hk = 0; this.cylA = new Float32Array(8).map(() => .85 + .3 * rnd());
    this.hx = 0; this.hy = 0; this.la = [0, 0]; this.lb = [0, 0]; this.src = new Float32Array(128); this.gl = 0; this.gr = 0; }
  setType(t) { this.type = t; const T = VEH[t] ?? VEH[0]; this.T = T; for (let i = 0; i < 4; i++) this.m[i].set(T.m[i][0], T.m[i][1], T.m[i][2]); const H = HORN[T.horn]; this.hf.set(H[3], .9); }
  process(_, outs, P) { const L = outs[0][0], R = outs[0][1] ?? L, gT = P.gain[0]; if (gT < .001 && this.g < .001) { this.st = 0; this.fade = 0; this.type = -1; return true; }
    const D = clamp(P.dist[0], .5, 420); if (this.type < 0) { this.setType(P.type[0] | 0); this.d1 = this.d2 = D; this.st = 1; this.rpm = P.rpm[0]; this.v = P.vspd[0]; this.pan = P.pan[0]; this.buf.fill(0); }
    if (P.type[0] !== this.type || Math.abs(D - this.d1) > 22) this.st = 2; // reassigned or camera cut: dip, jump, return
    if (this.st === 2 && this.fade < .002) { this.setType(P.type[0] | 0); this.d1 = this.d2 = D; this.rpm = P.rpm[0]; this.v = P.vspd[0]; this.pan = P.pan[0]; this.fr = P.front[0]; this.st = 1; }
    const T = this.T, s = blk(.05), f0 = this.fade, fT = this.st === 1 ? 1 : 0; this.fade += (fT - this.fade) * blk(this.st === 1 ? .05 : .008); if (this.st === 2 && this.fade < .003) this.fade = 0;
    this.g += (gT - this.g) * blk(.06); this.rpm += (P.rpm[0] - this.rpm) * blk(.09); this.ld += (P.load[0] - this.ld) * blk(.08); this.v += (P.vspd[0] - this.v) * s; this.pan += (clamp(P.pan[0], -1, 1) - this.pan) * blk(.03); this.fr += (P.front[0] - this.fr) * s;
    const inc = this.rpm / 120 / SR, n = T.fire.length, ld = this.ld, ka = Math.exp(-1 / (T.tau * SR)), kb = Math.exp(-1 / (T.tau * .22 * SR)), kn = Math.exp(-1 / (T.tau * 2.2 * SR)), dl = T.dl * .001 * SR, di = dl | 0, vn = this.v / 20, tg = T.tyre * vn * vn * 1.1 + .04 * vn, lpc = 1 - Math.exp(-TAU * (900 + 5200 * ld + this.rpm * .35) / SR);
    this.ty.set(700 + 260 * vn, .5); this.int.set(420 + this.rpm * .22, .9); const wi = this.rpm / 60 * T.wm / SR;
    const hornOn = P.horn[0] > .5, H = HORN[T.horn], ha = coef(H[1]), hr = coef(H[2]); if (T.horn === 2 && hornOn && this.ht < 0) this.ht = 0; const src = this.src;
    for (let i = 0; i < L.length; i++) { const w = NOISE[this.n & NM], w2 = NOISE[(this.n * 5 + 99) & NM]; this.n++;
      this.cyc += inc; const nx = T.fire[this.ci]; if (this.ci === 0 ? this.cyc >= 1 : this.cyc >= nx) { if (this.ci === 0) this.cyc -= 1; const A = this.cylA[this.ci] * (.93 + .14 * rnd()) * (.3 + .8 * ld); this.e += A; this.e2 += A; this.ne += A; this.ci = (this.ci + 1) % n; }
      this.e *= ka; this.e2 *= kb; this.ne *= kn; let x = this.e - this.e2; x += x * w * .25; let y = x * .8; for (let j = 0; j < 4; j++) y += this.m[j].run(x * .2);
      const mf = this.mb[(this.mw - di) & 2047]; y += mf * T.fb; this.mb[this.mw & 2047] = y; this.mw++; y += (this.int.run(w) * T.intake * (.25 + ld)) * (.35 + this.ne) + this.cl.run(w2) * T.clat * this.ne * 1.4; this.elp += (y - this.elp) * lpc; y = this.elp; this.hx += (y - this.hx) * .006; y -= this.hx; this.hy += (y - this.hy) * .055; y = this.hy * .75 + (y - this.hy) * 2.1; y = y / (1 + Math.abs(y) * .5);
      this.wh += wi; if (this.wh > 1) this.wh -= 1; let o = y * T.lev + Math.sin(this.wh * TAU) * T.whine * (.3 + ld) * .35; o += this.ty.run(w2) * tg + this.lo.run(w) * tg * .5;
      // horns
      if (T.horn === 2) { if (this.ht >= 0) { const q = this.ht / SR, nI = q < .24 ? 0 : q < .5 ? 1 : q < 1.25 ? 2 : 3; const tt = nI === 3 || q > .215 && q < .24 || q > .475 && q < .5 ? 0 : 1; this.he += (tt - this.he) * (tt ? ha * 1.5 : hr * 2); if (nI < 3) this.hN = H[0][nI]; this.ht++; if (q > 1.5) this.ht = -1; o += this.brass(this.hN, this.he) * 2.2; } }
      else { this.he += ((hornOn ? 1 : 0) - this.he) * (hornOn ? ha : hr); if (this.he > .0005) { let h = 0; const F = H[0]; for (let j = 0; j < F.length; j++) { const fq = F[j] * (.97 + .03 * this.he); this.hp[j] += fq / SR; if (this.hp[j] >= 1) this.hp[j] -= 1; const ph = this.hp[j]; h += this.saw(ph, fq / SR) * .6 + (ph < .5 ? .3 : -.3); } h = h / Math.sqrt(F.length); this.hf.run(h); o += (this.hf.bp * .9 + this.hf.lp * .35) * this.he * 2.4; } }
      src[i] = o; }
    // --- propagation: two-pole smoothed distance -> fractional delay (= physically correct doppler) per ear, ground bounce, air absorption, head shadow
    const sd = 1 - Math.exp(-128 / (.05 * SR)), d2o = this.d2; this.d1 += (D - this.d1) * sd; this.d2 += (this.d1 - this.d2) * sd; const C = SR / 343, dA = d2o * C, dB = this.d2 * C, itd = this.pan * .00031 * SR, dist = this.d2;
    const g = this.g * 3.2 / (Math.max(dist, 1.6) + 1.6) * (1 - clamp((dist - 170) / 90, 0, 1)), sh = .5 * this.pan, gL = g * (1 - .62 * Math.max(0, this.pan)), gR = g * (1 + .62 * Math.min(0, this.pan)); const air = 17000 * Math.exp(-dist / 75) + 900, back = this.fr < 0 ? 1 + .45 * this.fr : 1, cl = 1 - Math.exp(-TAU * Math.min(16000, air * back * (sh > 0 ? 1 - .75 * sh : 1)) / SR), cr = 1 - Math.exp(-TAU * Math.min(16000, air * back * (sh < 0 ? 1 + .75 * sh : 1)) / SR);
    const bounce = 2 * .6 * 1.6 / Math.max(2, dist) * C, buf = this.buf, S = 1 / 128, dgL = (gL - this.gl) * S, dgR = (gR - this.gr) * S;
    for (let i = 0; i < L.length; i++) { buf[this.w & DM] = src[i]; const f = i * S, d = dA + (dB - dA) * f + 3, fa = (f0 + (this.fade - f0) * f);
      const rd = q => { const a = this.w - q, z = Math.floor(a), t = a - z, x0 = buf[(z - 1) & DM], x1 = buf[z & DM], x2 = buf[(z + 1) & DM], x3 = buf[(z + 2) & DM]; const c1 = .5 * (x2 - x0), c2 = x0 - 2.5 * x1 + 2 * x2 - .5 * x3, c3 = .5 * (x3 - x0) + 1.5 * (x1 - x2); return ((c3 * t + c2) * t + c1) * t + x1; };
      const a = rd(d + 14 + itd) + .45 * rd(d + 14 + itd + bounce), b = rd(d + 14 - itd) + .45 * rd(d + 14 - itd + bounce); this.la[0] += (a - this.la[0]) * cl; this.la[1] += (b - this.la[1]) * cr; this.lb[0] += (this.la[0] - this.lb[0]) * Math.min(1, cl * 1.8); this.lb[1] += (this.la[1] - this.lb[1]) * Math.min(1, cr * 1.8);
      this.gl += dgL; this.gr += dgR; L[i] = this.lb[0] * this.gl * fa; R[i] = this.lb[1] * this.gr * fa; this.w++; } return true; }
  saw(t, dt) { let v = 2 * t - 1; if (t < dt) { const x = t / dt; v -= x + x - x * x - 1; } else if (t > 1 - dt) { const x = (t - 1) / dt; v -= x * x + x + x + 1; } return v; }
  brass(f, e) { if (!f || e < .0005) return 0; let h = 0; for (let j = 0; j < 2; j++) { this.hp[j] += f * (j ? 1.003 : .998) / SR; if (this.hp[j] >= 1) this.hp[j] -= 1; h += this.saw(this.hp[j], f / SR); } const c = 1 - Math.exp(-TAU * (500 + 2600 * e * e) / SR); this.hk += (h * .5 - this.hk) * c; this.hf.run(this.hk); return (this.hf.bp * .8 + this.hk * .6) * e; } }
registerProcessor('ad-vehicle', Vehicle);

/* Tape: pass-through until stop=1, then the reel brakes; stop=0 spins back in from live */
class Tape extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [k('stop')]; }
  constructor() { super(); this.b = [new Float32Array(1 << 18), new Float32Array(1 << 18)]; this.w = 0; this.lag = 0; this.r = 1; this.g = 1; }
  process(ins, outs, P) { const I = ins[0], O = outs[0], stop = P.stop[0] > .5, M = (1 << 18) - 1, N = O[0].length; for (let i = 0; i < N; i++) { const w = this.w + i; for (let c = 0; c < 2; c++) this.b[c][w & M] = I[c] ? I[c][i] : I[0] ? I[0][i] : 0;
      if (stop) { this.r = Math.max(0, this.r - 1 / (1.05 * SR)); this.lag += 1 - this.r; if (this.r < .22) this.g *= .99975; if (this.lag > M - 4) this.lag = M - 4; }
      else if (this.lag > 0) { this.g *= .998; if (this.g < .002) { this.lag = 0; this.r = 1; this.g = 0; } } else if (this.g < 1) this.g = Math.min(1, this.g + 1 / (.35 * SR));
      const a = w - this.lag, z = Math.floor(a), t = a - z; for (let c = 0; c < O.length; c++) { const b = this.b[c & 1], x = b[z & M]; O[c][i] = (t ? x + (b[(z + 1) & M] - x) * t : x) * this.g; } } this.w += N; return true; } }
registerProcessor('ad-tape', Tape);

/* Master: DC/sub filter -> stereo-linked glue compressor (2:1, soft knee) -> soft saturation -> 3 ms lookahead limiter with inter-sample peak estimate. Meters via port on request. */
class Master extends AudioWorkletProcessor {
  constructor(o) { super(); const q = o?.processorOptions ?? {}; this.ceil = Math.pow(10, (q.ceiling ?? -1.4) / 20); this.make = Math.pow(10, (q.makeup ?? 3) / 20); this.thr = q.threshold ?? -20; this.h = [0, 0, 0, 0]; this.rms = 0; this.gr = 0; const N = this.N = 144; this.d = [new Float32Array(N), new Float32Array(N)]; this.i = 0; this.rq = new Float32Array(N).fill(1); this.sm = new Float32Array(N).fill(1); this.sum = N; this.mn = 1; this.rel = 1; this.p = [0, 0]; this.meter = [0, 0, 0]; }
  process(ins, outs) { const I = ins[0], O = outs[0]; const l = I[0], r = I[1] ?? l; if (!l) { if (this.idle > 300) return true; this.idle = (this.idle ?? 0) + 1; } else this.idle = 0; const h = this.h, hc = 1 - TAU * 24 / SR, ra = coef(.03), N = this.N, at = coef(.012), re = coef(.22), rl = coef(.11);
    for (let i = 0; i < O[0].length; i++) { let a = l ? l[i] : 0, b = r ? r[i] : 0; if (!(Math.abs(a) < 50)) a = 0; if (!(Math.abs(b) < 50)) b = 0; h[0] = hc * (h[0] + a - h[1]); h[1] = a; a = h[0]; h[2] = hc * (h[2] + b - h[3]); h[3] = b; b = h[2];
      const e = (a * a + b * b) * .5; this.rms += (e - this.rms) * ra; const db = 4.3429 * Math.log(this.rms + 1e-9), ov = db - this.thr, g = ov <= -4 ? 0 : ov < 4 ? (ov + 4) * (ov + 4) / 16 * .5 : ov * .5; this.gr += (g - this.gr) * (g > this.gr ? at : re); const m = this.make * Math.exp(-this.gr * .115129); a *= m; b *= m;
      a = a / Math.pow(1 + Math.abs(a * a * a) * .12, 1 / 3); b = b / Math.pow(1 + Math.abs(b * b * b) * .12, 1 / 3);
      const pk = Math.max(Math.abs(a), Math.abs(b), Math.abs(a * .5 + this.p[0] * .5) * 1.12, Math.abs(b * .5 + this.p[1] * .5) * 1.12); this.p[0] = a; this.p[1] = b; const need = pk > this.ceil ? this.ceil / pk : 1; const j = this.i; const old = this.rq[j]; this.rq[j] = need; if (need <= this.mn) this.mn = need; else if (old <= this.mn) { let q = 1; for (let z = 0; z < N; z++) if (this.rq[z] < q) q = this.rq[z]; this.mn = q; }
      this.rel = this.mn < this.rel ? this.mn : this.rel + (this.mn - this.rel) * rl; this.sum += this.rel - this.sm[j]; this.sm[j] = this.rel; const G = Math.min(1, this.sum / N); const oa = this.d[0][j], ob = this.d[1][j]; this.d[0][j] = a; this.d[1][j] = b; this.i = (j + 1) % N; O[0][i] = clamp(oa * G, -this.ceil, this.ceil); if (O[1]) O[1][i] = clamp(ob * G, -this.ceil, this.ceil); }
    if (this.i === 0) { let q = 0; for (let z = 0; z < N; z++) q += this.sm[z]; this.sum = q; } return true; } }
registerProcessor('ad-master', Master);
