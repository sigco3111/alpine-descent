import { BPM, CH, MEL, HORN, SECTIONS } from './score.js';
import { mkRng } from './dsp/bank.js';
const S16 = 60 / BPM / 4, LOOK = .32;
// layer: [level, pan, hall send, intensity at which it fades in, width of fade]
const LAY = { pad: [.2, 0, .5, 0, 0], choir: [.15, 0, .8, .62, .22], gtr: [.34, -.28, .32, .02, .1], hack: [.4, .2, .42, 0, 0], horn: [.2, -.1, .9, 0, 0], syn: [.17, .32, .4, .42, .2], bass: [.36, 0, 0, .14, .1], kick: [.56, 0, .02, .26, .08], snare: [.36, .04, .28, .4, .12], hats: [.17, -.2, .08, .34, .14], shk: [.16, .3, .1, .55, .15], perc: [.32, .1, .3, 0, 0] };
export class Music {
  constructor(E) { this.E = E; this.sec = SECTIONS.menu; this.id = 'menu'; this.next = null; this.n = 0; this.t = 0; this.on = false; this.inten = .2; this.R = mkRng(77); this.lay = {}; const ac = E.ac;
    for (const k in LAY) { const [lv, pan, hall, th] = LAY[k]; const g = ac.createGain(); g.gain.value = th > .05 ? 0 : lv; const p = ac.createStereoPanner(); p.pan.value = pan; const s = ac.createGain(); s.gain.value = hall; g.connect(p); p.connect(E.musicIn); p.connect(s).connect(E.hallSend); this.lay[k] = g; g.lv = g.gain.value; }
    this.padF = ac.createBiquadFilter(); this.padF.type = 'lowpass'; this.padF.frequency.value = 1100; this.padF.Q.value = .8; this.pump = ac.createGain(); this.padF.connect(this.pump).connect(this.lay.pad); this.gtrPump = this.lay.gtr; }
  start(id = 'menu') { this.set(id, true); this.on = true; }
  /** change section: now (re-anchors the bar line) or at the next two-bar boundary */
  set(id, now = false) { const s = SECTIONS[id] ?? SECTIONS.summit; if (now) { this.id = id; this.sec = s; this.next = null; this.n = 0; this.t = this.E.ac.currentTime + .03; } else if (id !== this.id) this.next = id; }
  stop() { this.on = false; }
  setIntensity(x) { this.inten = x; }
  get chord() { return CH[this.sec.prog[(this.n >> 4) % this.sec.prog.length]]; }
  hum(ms = 5) { return (this.R() + this.R() - 1) * ms * .001; }
  note(layer, inst, m, t, v, o = {}) { const g = this.lay[layer]; if (g.lv < .004) return null; return this.E.play(inst, { note: m, when: t + this.hum(o.h ?? 4), gain: v * (.92 + .16 * this.R()), dest: o.dest ?? g, ...o }); }
  hit(layer, name, t, v, o) { const g = this.lay[layer]; if (g.lv < .004) return null; return this.E.play(name, { when: t + this.hum(2.5) + (o?.late ?? 0), gain: v * (.9 + .2 * this.R()), rate: 1 + (this.R() - .5) * .03, dest: g, ...o }); }
  update() { const E = this.E, now = E.ac.currentTime, I = now < (this.hold ?? 0) ? 1 : Math.min(this.inten, this.sec.max); for (const k in LAY) { const [lv, , , th, w] = LAY[k]; const x = w ? Math.min(1, Math.max(0, (I - th) / w + .0)) : 1; const g = this.lay[k]; g.lv = lv * x * x * (3 - 2 * x); E.to(g.gain, g.lv, x > 0 ? .25 : .5); } E.to(E.musicIn.gain, this.sec.max < .4 ? 1.65 : 1, .5); E.to(this.padF.frequency, 700 + 3400 * I * I, .4);
    if (!this.on) return; if (this.t < now - .05) { this.t = now + .02; } // starved or resumed: re-anchor, never burst
    let guard = 0; while (this.t < now + LOOK && guard++ < 16) { this.step(this.n, this.t, I); this.t += S16; this.n++; } }
  step(n, t, I) { if (this.next && n % 32 === 0) { this.id = this.next; this.sec = SECTIONS[this.next]; this.next = null; this.n = n = 0; if (I > .3) this.hit('perc', 'crash', t, .5); }
    const S = this.sec, p = n & 15, bar = n >> 4, b8 = bar & 7, pass = (bar >> 3) & 3, c = CH[S.prog[b8 % S.prog.length]], calm = S.max < .4, lift = pass === 3; const mk = S.mel[pass % S.mel.length];
    // --- pads: one bar per chord, crossfading
    if (p === 0) { for (let i = 0; i < c.pad.length; i++) this.note('pad', 'pad', c.pad[i], t, .3, { dest: this.padF, att: calm ? .5 : .16, dur: S16 * 16 - .05, rel: calm ? 1.1 : .55, h: 0, offset: this.R() * 3 }); if (I > .55) for (let i = 1; i < 4; i++) this.note('choir', 'cho', c.pad[i] + (lift ? 12 : 0), t, .3, { att: .35, dur: S16 * 16 - .1, rel: .7, h: 0, offset: this.R() * 3 }); }
    // --- arpeggio guitar
    const a = c.arp; if (S.arp === 'calm') { const q = [0, -1, 2, -1, 3, -1, 1, -1, 4, -1, 3, -1, 2, -1, 1, -1][p]; if (q >= 0) this.note('gtr', 'gtr', a[q], t, p ? .4 : .55, { h: 9 }); }
    else if (S.arp === 'eight') { const q = [0, -1, 2, 3, -1, 1, 4, -1, 2, -1, 3, 1, -1, 4, 2, -1][p]; if (q >= 0) this.note('gtr', 'gtr', a[q], t, [.7, .4, .5][p % 3], { h: 5 }); }
    else { const q = [0, 2, 3, 1, 4, 2, 3, 2, 1, 3, 4, 2, 3, 1, 4, 3][p]; this.note('gtr', 'gtr', a[q], t + (p & 1 ? .006 : 0), p % 4 === 0 ? .62 : p % 3 === 0 ? .46 : .3, { h: 4 }); }
    // --- synth pulse: dotted-eighth cross rhythm an octave above the arpeggio
    if (!calm && S.lead !== 'syn') { const q = (n * 1) % 3 === 0; if (q) this.note('syn', 'syn', a[2 + (n / 3 | 0) % 3] + 12, t, .42 + .2 * (p === 0), { h: 2, pan: (n / 3 | 0) & 1 ? .4 : -.5 }); }
    // --- melody
    if (mk) { const e = MEL[mk][b8 * 16 + p]; if (e) { const [, m, len] = e, ac = p === 0 ? 1 : p % 4 === 0 ? .88 : .74; const inst = S.lead === 'gtr' ? 'gtr' : S.lead === 'syn' ? 'syn' : 'hack', v = S.lead === 'syn' ? .62 : S.lead === 'gtr' ? .8 : .82; const hi = S.lead === 'gtr' && m > 74 ? 0 : 0; this.note('hack', inst, m + hi, t - .004, v * ac, { h: 7, dur: S16 * len + .5, rel: .5 });
        if (S.lead === 'hack' && len >= 4) this.note('hack', 'hack', m, t + S16 * .5, v * ac * .3, { h: 6 }); // hammer bounce
        if (lift && I > .45) { this.note('hack', 'syn', m - 12, t, .4 * ac, { h: 4 }); this.note('hack', 'hack', m + 12 > 90 ? m : m + 12, t, .28 * ac, { h: 6 }); }
        else if (pass === 1 && I > .35 && len >= 4) { const P2 = c.arp; let h = m - 3; for (let k = P2.length - 1; k >= 0; k--) { const u = P2[k] + 12; if (u < m - 2) { h = u; break; } } this.note('hack', 'gtr', h, t, .4 * ac, { h: 7 }); } } } // chord tone below the tune
    if (S.horn && (pass === 1 || lift || calm)) for (const e of HORN[S.horn]) if (e[0] === b8 * 16 + p) this.note('horn', 'alp', e[1], t, calm ? .5 : .75, { h: 12, dur: e[2] * S16 * .92, rel: .3, att: .02 });
    // --- bass
    const B = c.bass, F = c.fifth, bs = S.bass; const bn = (m, v, l) => this.note('bass', 'bass', m < 29 ? m + 12 : m, t, v, { h: 1.5, dur: l * S16 - .02, rel: .06 }); if (bs === 'long') { if (p === 0) bn(B, .6, 15); } else if (bs === 'pedal') { if (p % 2 === 0) bn(B, .35 + .03 * p, 1.6); }
    else if (bs === 'pulse') { if (p % 2 === 0) bn(p === 14 ? F : B, p % 8 === 0 ? .85 : p === 6 ? .72 : .5, 1.7); } else if (bs === 'bounce') { if (p === 0 || p === 6 || p === 10) bn(B, p ? .62 : .85, p === 0 ? 4 : 2); if (p === 8) bn(F, .7, 2); if (p === 14) bn(F, .5, 1.6); }
    else { if (p === 0) bn(B, .88, 3); if (p === 3) bn(B, .6, 2.5); if (p === 6) bn(B + 12, .62, 1.6); if (p === 8) bn(B, .8, 2.5); if (p === 11) bn(F, .6, 2.5); if (p === 14) bn(B + 12, .58, 1.5); }
    // --- drums
    const D = S.drums, brk = pass === 2 && !calm, fill = b8 === 7 && !calm; let K = 0, Sn = 0;
    if (D === 'drive') { K = brk ? (p === 0 || p === 10 ? .8 : 0) : I > .55 ? (p % 4 === 0 ? .95 : p === 14 ? .45 : 0) : p === 0 || p === 8 ? .92 : p === 10 && bar & 1 ? .6 : 0; Sn = p === 4 || p === 12 ? .9 : 0; }
    else if (D === 'break') { K = p === 0 ? .95 : p === 7 && bar & 1 ? .55 : p === 10 ? .82 : 0; Sn = p === 4 || p === 12 ? .85 : p === 15 && b8 % 4 === 3 ? .35 : 0; } else if (D === 'half') { K = p === 0 ? 1 : p === 6 ? .5 : p === 11 && bar & 1 ? .7 : 0; Sn = p === 8 ? 1 : 0; }
    else if (D === 'folk') { K = p === 0 || p === 8 ? .85 : p === 6 && bar & 1 ? .45 : 0; Sn = p === 4 || p === 12 ? .72 : 0; } else if (D === 'build') { K = p % 4 === 0 ? .6 : 0; }
    if (fill && p >= 12 && I > .4) Sn = 0; if (K) { this.hit('kick', 'kick', t, K, { rate: 1 }); this.sc(t, K * .5); } if (Sn) { this.hit('snare', 'snare', t, Sn * .8, { late: .004 }); if (D === 'folk') this.hit('snare', 'rim', t, .4); }
    if (D !== 'none') { if (p % 2 === 0) this.hit('hats', p % 4 === 2 && I > .5 && !brk && p !== 14 ? 'hatO' : 'hat' + (1 + (p >> 1 & 1)), t, p % 4 === 2 ? .85 : .5, p % 4 === 2 && I > .5 ? { dur: S16 * 1.4, rel: .06 } : undefined); else if (I > .7) this.hit('hats', 'hat2', t, .26);
      this.hit('shk', 'shk' + (1 + (p & 1)), t, p % 4 === 2 ? .9 : p & 1 ? .42 : .6); if ((p === 7 || p === 9 || p === 15) && I > .4) this.hit('snare', 'brush' + (1 + (p & 1 && p > 8 ? 1 : 0)), t, .22);
      if (fill && I > .4) { if (p === 0) this.hit('perc', 'revc', t, .3, { rate: 1 }); if (p === 10 || p === 12) this.hit('perc', 'tomH', t, .55); if (p === 13 || p === 14 || p === 15) this.hit('perc', 'tomL', t, .5 + .06 * (p - 13)); } if (bar % 8 === 0 && p === 0 && bar && I > .5) this.hit('perc', 'crash', t, .34); } }
  /** kick-keyed pump on pads */
  sc(t, d) { const g = this.pump.gain; g.setTargetAtTime(1 - d, t, .006); g.setTargetAtTime(1, t + .07, .09); }
  setAir(x) { const E = this.E; E.to(E.air.frequency, x ? 520 : 19000, x ? .09 : .045); E.to(E.hallSend.gain, x ? 2.1 : .9, x ? .12 : .3); }
  tape(on) { const p = this.E.tape.parameters?.get('stop'); if (p) p.value = on ? 1 : 0; else this.E.to(this.E.musicIn.gain, on ? 0 : 1, .3); }
  /** final cadence IV - V - I with fanfare, then the calm section */
  finale() { const E = this.E, t0 = E.ac.currentTime + .05, q = S16 * 4; this.on = false; const L = this.lay; for (const k in LAY) { L[k].lv = LAY[k][0]; E.to(L[k].gain, LAY[k][0], .02); } this.inten = 1; const O = { h: 3 };
    [['G', 0, 2], ['A', 2, 2], ['Dmaj', 4, 8]].forEach(([n, b, len]) => { const c = CH[n], t = t0 + b * q; for (const m of c.pad) { this.note('pad', 'pad', m, t, .34, { dest: this.padF, att: .02, dur: len * q - .05, rel: b > 3 ? 2.4 : .3, h: 0 }); this.note('choir', 'cho', m + 12, t, .3, { att: .06, dur: len * q - .05, rel: b > 3 ? 2 : .3, h: 0 }); } this.note('bass', 'bass', c.bass, t, .95, { dur: Math.min(2.4, len * q), rel: .2 }); this.hit('kick', 'kick', t, 1); this.hit('perc', 'crash', t, b > 3 ? .8 : .5); c.arp.forEach((m, i) => this.note('gtr', 'gtr', m, t + i * .018, .7, O)); });
    for (const [b, m, l] of [[0, 'D4', 1.4], [1.5, 'D4', .4], [2, 'A4', 1.4], [3.5, 'A4', .4], [4, 'D5', 5]]) this.note('horn', 'alp', { D4: 62, A4: 69, D5: 74 }[m], t0 + b * q, 1, { dur: l * q, rel: .5 }); for (const [b, m] of [[0, 83], [.5, 81], [1, 79], [1.5, 83], [2, 85], [2.5, 88], [3, 85], [3.5, 81]]) this.note('hack', 'hack', m, t0 + b * q, .85, O); [62, 66, 69, 74, 78, 81, 86, 90].forEach((m, i) => this.note('hack', 'hack', m, t0 + 4 * q + i * S16 * .5, .6 + i * .04, O)); [4, 4.75, 5, 5.5].forEach(b => this.hit('perc', b < 5 ? 'tomH' : 'tomL', t0 + b * q, .6)); for (let i = 0; i < 8; i++) this.hit('snare', 'snare', t0 + (3 + i / 8) * q, .3 + .08 * i);
    this.set('menu', true); this.t = t0 + 14 * q; this.on = true; this.hold = this.t; } }
