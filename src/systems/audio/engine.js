/* Mixer graph + sample playback. Works on an AudioContext or an OfflineAudioContext (tests).
   voices -> bus(level) -> world gate (pause/hidden) -> master worklet (glue + limiter) -> out ; ui bypasses the gate.  Env sends -> 3 crossfaded convolvers. */
import workletSrc from './dsp/worklet.js?raw';
import { HACK, GUIT, PADN, CHOIR, BASS, SYN, ALP, BELLS } from './dsp/bank.js';
const GROUPS = { hack: HACK, gtr: GUIT, pad: PADN, cho: CHOIR, bass: BASS, syn: SYN, alp: ALP, bell: BELLS };
// nominal trims; user volumes multiply these
export const TRIM = { music: .34, board: .15, sfx: .5, ambience: .5, vehicles: .27, wind: .27, ui: .42 };

export class Engine {
  constructor(ac) { this.ac = ac; this.buf = new Map(); this.live = 0; this.worklets = false; }
  async init() { const ac = this.ac;
    if (ac.audioWorklet) { const url = URL.createObjectURL(new Blob([workletSrc], { type: 'text/javascript' })); try { await ac.audioWorklet.addModule(url); this.worklets = true; } catch (e) { console.info('[audio] worklets unavailable, sample playback only', e?.message); } finally { URL.revokeObjectURL(url); } }
    const G = v => { const g = ac.createGain(); g.gain.value = v; return g; };
    this.master = G(1); // mute + master volume
    if (this.worklets) { this.out = new AudioWorkletNode(ac, 'ad-master', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], processorOptions: { ceiling: -1.4, makeup: 5, threshold: -20 } }); } else { this.out = ac.createDynamicsCompressor(); this.out.threshold.value = -16; this.out.ratio.value = 6; }
    this.master.connect(this.out).connect(ac.destination);
    this.world = G(1); this.world.connect(this.master);
    this.slow = ac.createBiquadFilter(); this.slow.type = 'lowpass'; this.slow.frequency.value = 20000; this.slow.Q.value = .5; this.slow.connect(this.world); // slow-mo / underwater-ish muffling of the world
    this.bus = {}; this.vol = {}; // bus = input (trim), vol = user volume
    for (const n of ['board', 'sfx', 'ambience', 'vehicles', 'wind']) { this.bus[n] = G(TRIM[n]); this.vol[n] = G(1); this.bus[n].connect(this.vol[n]).connect(this.slow); }
    this.bus.ui = G(TRIM.ui); this.vol.ui = G(1); this.bus.ui.connect(this.vol.ui).connect(this.master);
    this.bus.music = G(TRIM.music); this.vol.music = G(1); this.duckG = G(1); this.bus.music.connect(this.duckG).connect(this.vol.music).connect(this.world);
    // environment reverb
    this.env = {}; this.envIn = G(1); this.envOut = G(1); this.envOut.connect(this.slow);
    this.sendLvl = { board: .035, sfx: .16, ambience: .12, vehicles: .11 }; this.send = {}; for (const n in this.sendLvl) { const g = this.send[n] = G(this.sendLvl[n]); this.vol[n].connect(g).connect(this.envIn); }
    for (const n of ['open', 'forest', 'concrete']) { const g = G(n === 'open' ? 1 : 0); this.env[n] = g; g.on = n === 'open'; g.idle = 0; if (g.on) this.envIn.connect(g); }
    // music FX: layers -> air filter -> tape -> bus ; hall in parallel into the tape
    this.musicIn = G(1); this.sheen = ac.createBiquadFilter(); this.sheen.type = 'highshelf'; this.sheen.frequency.value = 4200; this.sheen.gain.value = 4; this.air = ac.createBiquadFilter(); this.air.type = 'lowpass'; this.air.frequency.value = 19000; this.air.Q.value = .6; this.hallSend = G(.9); this.hallOut = G(1);
    this.tape = this.worklets ? new AudioWorkletNode(ac, 'ad-tape', { outputChannelCount: [2] }) : G(1); this.musicIn.connect(this.sheen).connect(this.air).connect(this.tape); this.hallOut.connect(this.tape); this.tape.connect(this.bus.music);
    if (this.worklets) { this.board = new AudioWorkletNode(ac, 'ad-board', { numberOfInputs: 0, outputChannelCount: [2] }); this.board.connect(this.bus.board); this.wind = new AudioWorkletNode(ac, 'ad-wind', { numberOfInputs: 0, outputChannelCount: [2] }); this.wind.connect(this.bus.wind);
      for (const n of [this.board, this.wind]) { n.p = {}; n.parameters.forEach((v, k) => { n.p[k] = v; }); } } }
  addBuffer(n, b) { const o = new AudioBuffer({ length: b.ch[0].length, numberOfChannels: b.ch.length, sampleRate: b.sr }); b.ch.forEach((c, i) => o.copyToChannel(c, i)); o.isLoop = !!b.loop; this.buf.set(n, o);
    if (n.startsWith('ir')) { const c = this.ac.createConvolver(); c.normalize = false; c.buffer = o; c.channelCount = 1; c.channelCountMode = 'explicit'; // mono in, true-stereo IR out: half the FFT work
      if (n === 'irHall') { this.hallSend.connect(c).connect(this.hallOut); } else { const g = this.env[{ irOpen: 'open', irForest: 'forest', irConcrete: 'concrete' }[n]]; g.connect(c).connect(this.envOut); } } }
  /** smooth, zipper-free parameter move; skips no-ops to keep automation lists short */
  to(p, v, tc = .05) { if (Math.abs((p._t ?? 1e9) - v) < 1e-4 * (1 + Math.abs(v))) return; p._t = v; p.setTargetAtTime(v, this.ac.currentTime, tc); }
  /** one-shot / loop. o: {gain,rate,pan,bus,dest,when,lp,note,dur,att,rel,offset,loop,send} */
  play(name, o = {}) { const ac = this.ac; let rate = o.rate ?? 1; if (o.note !== undefined) { const g = GROUPS[name]; let b = g[0]; for (const m of g) if (Math.abs(m - o.note) < Math.abs(b - o.note) - .01) b = m; rate *= Math.pow(2, (o.note - b) / 12); name += b; }
    const buf = this.buf.get(name); if (!buf || this.live > 110) return null; const t = Math.max(ac.currentTime, o.when ?? 0), s = ac.createBufferSource(), g = ac.createGain(); s.buffer = buf; s.loop = o.loop ?? buf.isLoop; s.playbackRate.value = rate; let n = s;
    if (o.lp) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; f.Q.value = .5; n = n.connect(f); } n = n.connect(g); if (o.pan) { const p = ac.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, o.pan)); n = n.connect(p); } n.connect(o.dest ?? this.bus[o.bus ?? 'sfx']); if (o.send) { const q = ac.createGain(); q.gain.value = o.send; n.connect(q).connect(o.sendTo ?? this.envIn); }
    const v = o.gain ?? 1; if (o.att) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + o.att); } else g.gain.setValueAtTime(v, t);
    s.start(t, o.offset ?? 0); if (o.dur) { const e = t + o.dur, r = o.rel ?? .08; g.gain.setTargetAtTime(0, e, r / 3); s.stop(e + r * 2.2); }
    this.live++; s.onended = () => { this.live--; n.disconnect(); }; s.g = g; return s; }
  stop(s, r = .15) { if (!s) return; const t = this.ac.currentTime; s.g.gain.cancelScheduledValues(t); s.g.gain.setTargetAtTime(0, t, r / 3); try { s.stop(t + r * 2.5); } catch {} }
  /** sidechain: music (and ambience) dips under a big moment */
  duck(db, hold = .12, rel = .5) { const t = this.ac.currentTime, v = Math.pow(10, -db / 20), g = this.duckG.gain; if (t < (this.duckUntil ?? 0) && v > this.duckV) return; this.duckUntil = t + hold; this.duckV = v; g.cancelScheduledValues(t); g.setTargetAtTime(v, t, .012); g.setTargetAtTime(1, t + hold, rel / 3); }
  setEnv(open, forest, concrete) { this.env1(this.env.open, open, .25); this.env1(this.env.forest, forest, .25); this.env1(this.env.concrete, concrete, .12); }
  /** unused spaces are unplugged so their convolver goes to sleep */
  env1(g, v, tc) { if (v > 0) { g.idle = 0; if (!g.on) { g.on = true; this.envIn.connect(g); } } else if (g.on && ++g.idle > 150) { g.on = false; this.envIn.disconnect(g); } this.to(g.gain, v, tc); }
}
