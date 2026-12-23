// Foliage atlas: every branch/leaf card is painted at load from thousands of instanced needle/leaf/twig splats (albedo+alpha, normal+thickness MRT).
import * as THREE from 'three';
import { rng } from '../../core/rng.js';

export const SIZE = 2048;
// x,y,w,h in px (origin bottom-left)
const R = { spruceA: [0, 0, 1024, 512], spruceB: [1024, 0, 1024, 512], hang: [0, 512, 1024, 512], larch: [1024, 512, 1024, 512], arolla: [0, 1024, 1024, 512], birch: [1024, 1024, 512, 512], maple: [1536, 1024, 512, 512],
  dead: [0, 1536, 512, 256], dead2: [0, 1792, 512, 256], bark: [512, 1536, 256, 512], birchBark: [768, 1536, 256, 512], fern: [1024, 1536, 512, 256], blueberry: [1536, 1536, 512, 256], alprose: [1024, 1792, 512, 256], weeds: [1536, 1792, 512, 256] };
export const rect = n => { const [x, y, w, h] = R[n], p = 3; return [(x + p) / SIZE, (y + p) / SIZE, (x + w - p) / SIZE, (y + h - p) / SIZE]; };
const NEEDLE = 0, STEM = 1, LEAF = 2, MAPLE = 3, PETAL = 4, PINNA = 5;

class Cell { constructor(name, seed) { this.r = R[name]; this.asp = this.r[2] / this.r[3]; this.a = []; this.b = []; this.c = []; this.n = []; this.R = rng(seed); }
  // units: x 0..1 along width, y -.5/asp...; everything in fractions of cell width
  add(type, x, y, z, ang, len, wid, cr, cg, cb, tr = 1, nx = 0, ny = 0) { this.a.push(x, y, ang, z); this.b.push(len, wid, type, this.R()); this.c.push(cr, cg, cb, tr); this.n.push(nx, ny); }
  rnd(a, b) { return a + (b - a) * this.R(); } }
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

function needles(c, x0, y0, ang, len, z, o) { // needles along a twig
  const n = Math.max(2, len / o.step | 0), ca = Math.cos(ang), sa = Math.sin(ang);
  c.add(STEM, x0, y0, z - .002, ang, len * .97, o.stem, ...(o.stemCol ?? [.09, .055, .03]), .1);
  for (let i = 0; i <= n; i++) { const t = i / n; for (let k = 0; k < o.per; k++) { const side = k & 1 ? 1 : -1, sp = o.spread * (1 - .55 * t * t) + c.rnd(-.28, .28), a = ang + side * sp, L = o.len * c.rnd(.72, 1.15) * (1 - .3 * t), s = c.rnd(.6, 1.25), tip = Math.min(1, t * .9 + c.R() * .25);
      const col = mix(o.dark, o.light, tip * o.tip); const j = c.rnd(0, len / n);
      c.add(NEEDLE, x0 + ca * (len * t + j), y0 + sa * (len * t + j), z + c.rnd(-.006, .008), a, L, o.wid, col[0] * s, col[1] * s, col[2] * s, .4 + tip * .35, Math.cos(a) * .35 + c.rnd(-.4, .4), Math.sin(a) * .35 + c.rnd(-.4, .4)); } } }

function frond(c, o) { // flat branch: stem along +x with side twigs & sub twigs
  const top = .5 / c.asp; let y = 0, x = .004; const N = o.twigs; const stemY = t => Math.sin(t * 5 + o.ph) * .006;
  for (let i = 0; i < 26; i++) { const t = i / 26; c.add(STEM, t * .96 + .004, stemY(t), .02, Math.atan2(stemY(t + .04) - stemY(t), .037), .043, .0075 * (1 - t * .8), .10, .062, .036, .1, 0, 0); }
  for (let i = 0; i < N; i++) { const t = o.bare + (1 - o.bare) * i / N, side = i & 1 ? 1 : -1, prof = o.prof(t) * c.rnd(.72, 1.08), L = Math.min(top * 1.12 * prof, top * 1.1), a = side * (o.ang * (1 - .35 * t) + c.rnd(-.12, .12)), z = c.rnd(-.03, .03);
    x = t * .95; y = stemY(t); needles(c, x, y, a, L, z, o);
    const M = L / o.sub | 0; for (let j = 1; j < M; j++) { const u = j / M; for (const q of [-1, 1]) { if (c.R() < .3) continue; const l2 = L * .3 * (1 - u * .75) * c.rnd(.6, 1.15); if (l2 < .012) continue; needles(c, x + Math.cos(a) * L * u, y + Math.sin(a) * L * u, a + q * c.rnd(.6, .95), l2, z + c.rnd(-.015, .006), o); } } }
  needles(c, .82, stemY(.85), 0, .165, .03, o); }

function cells() { const out = {}; const mk = (n, s) => (out[n] = new Cell(n, s));
  const prof = t => Math.min(1, .25 + t * 3.2) * Math.pow(1 - t, .62) * 1.12;
  const spruce = { twigs: 27, bare: .02, ang: .92, prof, sub: .042, step: .0032, per: 3, len: .0165, wid: .0034, spread: .72, stem: .0036, dark: [.03, .06, .022], light: [.078, .14, .04], tip: .8, ph: 0 };
  frond(mk('spruceA', 11), spruce); frond(mk('spruceB', 12), { ...spruce, twigs: 23, bare: .07, ang: .86, ph: 2, dark: [.028, .056, .024], light: [.07, .128, .044] });
  { const c = mk('hang', 13), top = .5 / c.asp; for (let i = 0; i < 38; i++) { const x = .015 + .97 * i / 38 + c.rnd(-.006, .006), L = top * 2 * c.rnd(.35, .97) * (.55 + .45 * Math.sin(Math.PI * Math.min(1, x * 1.15 + .1))); let a = -Math.PI / 2 + c.rnd(-.16, .16) + .12, px = x, py = top - .004; const z = c.rnd(-.03, .03), seg = 5;
      for (let k = 0; k < seg; k++) { const l = L / seg; needles(c, px, py, a, l * 1.08, z, { ...spruce, per: 3, len: .0165, spread: .62, tip: .35 + .55 * k / seg }); if (k && c.R() < .75) needles(c, px, py, a + (c.R() < .5 ? -1 : 1) * c.rnd(.35, .6), l * c.rnd(.6, 1.2), z - .01, { ...spruce, per: 3, len: .015, spread: .62 }); px += Math.cos(a) * l; py += Math.sin(a) * l; a += (-Math.PI / 2 - a) * .3 + c.rnd(-.08, .08); } }
    for (let i = 0; i < 40; i++) c.add(STEM, i / 40, top - .006, 0, 0, .027, .006, .09, .056, .033, .1); }
  { const c = mk('larch', 14), top = .5 / c.asp; const tuft = (x, y, z, s) => { const n = 22; for (let i = 0; i < n; i++) { const a = i / n * 6.283 + c.rnd(-.2, .2), q = c.rnd(.65, 1.25), g = c.R(); c.add(NEEDLE, x, y, z + c.rnd(-.004, .006), a, .0215 * s * c.rnd(.7, 1.1), .0029, (.075 + .06 * g) * q, (.125 + .035 * g) * q, .026 * q, 1.25, Math.cos(a) * .5, Math.sin(a) * .5); } };
    const twig = (x, y, a, L, z, d) => { c.add(STEM, x, y, z - .003, a, L, d ? .0026 : .004, .13, .09, .05, .1); for (let t = .02; t < L; t += .0195) tuft(x + Math.cos(a) * t + c.rnd(-.003, .003), y + Math.sin(a) * t + c.rnd(-.003, .003), z, c.rnd(.75, 1.15)); if (d < 1) for (let t = .05; t < L; t += .045) if (c.R() < .8) twig(x + Math.cos(a) * t, y + Math.sin(a) * t, a + (c.R() < .5 ? -1 : 1) * c.rnd(.5, .9), (L - t) * c.rnd(.35, .6) + .015, z - .008, d + 1); };
    for (let i = 0; i < 24; i++) c.add(STEM, i / 25, 0, 0, 0, .046, .007 * (1 - i / 30), .12, .08, .05, .1);
    for (let i = 0; i < 32; i++) { const t = i / 32; twig(t * .95 + .01, 0, (i & 1 ? 1 : -1) * c.rnd(.65, 1.0), top * .98 * prof(t) * c.rnd(.65, 1.05), c.rnd(-.03, .03), 0); } twig(.8, 0, 0, .18, .02, 0); }
  { const c = mk('arolla', 15), top = .5 / c.asp; const brush = (x, y, a, s, z) => { const n = 80; for (let i = 0; i < n; i++) { const t = i / n, sp = (1.15 - .95 * t) * (c.R() < .5 ? -1 : 1) * c.rnd(.55, 1.1), L = .062 * s * c.rnd(.75, 1.1), q = c.rnd(.55, 1.3), g = t * .7 + c.R() * .3; c.add(NEEDLE, x + Math.cos(a) * t * .055 * s, y + Math.sin(a) * t * .055 * s, z + t * .012 + c.rnd(-.004, .004), a + sp, L, .0031, (.026 + .038 * g) * q, (.05 + .062 * g) * q, (.026 + .022 * g) * q, .5, Math.cos(a + sp) * .45 + c.rnd(-.3, .3), Math.sin(a + sp) * .45 + c.rnd(-.3, .3)); } };
    const limb = (x, y, a, L, z, w) => { let px = x, py = y; for (let k = 0; k < 5; k++) { c.add(STEM, px, py, z - .01, a, L / 5 * 1.1, w * (1 - k * .12), .11, .08, .055, .1); px += Math.cos(a) * L / 5; py += Math.sin(a) * L / 5; a *= .86; if (k > 0 || L < .08) brush(px, py, a + (k & 1 ? .5 : -.5) * c.rnd(.5, 1.2), c.rnd(.7, .95), z - .004); } brush(px - Math.cos(a) * .03, py - Math.sin(a) * .03, a, 1.05, z); };
    limb(0, 0, .02, .9, .02, .011); for (let i = 0; i < 15; i++) { const t = .06 + .86 * i / 15; limb(t * .92, 0, (i & 1 ? 1 : -1) * c.rnd(.6, 1.0), Math.max(.04, (top * .98 - .03) * prof(t) * c.rnd(.8, 1.05)), c.rnd(-.03, .03), .006); } }
  const broad = (name, seed, leaf, L, W, n, dark, light) => { const c = mk(name, seed); const spray = (x, y, a, len, d) => { let px = x, py = y; const k = 7; for (let i = 0; i < k; i++) { const l = len / k; c.add(STEM, px, py, -.02, a, l * 1.1, .009 * (1 - i / k * .7) / (d + 1), .13, .1, .075, .1); px += Math.cos(a) * l; py += Math.sin(a) * l; a += c.rnd(-.2, .2); if (d < 2 && i > 0) spray(px, py, a + (i & 1 ? 1 : -1) * c.rnd(.55, 1), len * c.rnd(.4, .62) * (1 - i / k * .45), d + 1);
        if (d && c.R() < .8) for (let q = 0; q < n; q++) { const g = c.R(), s = c.rnd(.65, 1.2), col = mix(dark, light, g), b = a + c.rnd(-1.5, 1.5); const er = Math.hypot((px - .54) / .4, py / .4), ea = Math.atan2(py, px - .54); if (er > .8 + .2 * Math.sin(ea * 5 + seed) + .1 * Math.sin(ea * 11) || Math.sin(px * 23 + seed) * Math.sin(py * 21 + seed * 2) > .42) continue; c.add(leaf, px, py, c.rnd(-.02, .03), b, L * s, W * s, ...col.map(v => v * c.rnd(.75, 1.2)), 1.2, c.rnd(-.6, .6), c.rnd(-.6, .6)); } } };
    spray(0, 0, .0, .84, 0); spray(.0, 0, .6, .5, 0); spray(0, 0, -.6, .5, 0); };
  broad('birch', 16, LEAF, .046, .034, 2, [.055, .1, .02], [.17, .21, .035]); broad('maple', 17, MAPLE, .064, .068, 2, [.05, .095, .02], [.14, .19, .03]);
  const dead = (name, seed) => { const c = mk(name, seed); const tw = (x, y, a, L, d) => { const k = 6; let w = .017 / (d * .8 + 1); for (let i = 0; i < k; i++) { const g = c.rnd(.7, 1.25); c.add(STEM, x, y, -d * .01, a, L / k * 1.12, w * (1 - i / k * .6), .085 * g, .072 * g, .06 * g, .1); x += Math.cos(a) * L / k; y += Math.sin(a) * L / k; a += c.rnd(-.18, .18); if (d < 3 && c.R() < .92) tw(x, y, a + (c.R() < .5 ? -1 : 1) * c.rnd(.5, 1.1), L * c.rnd(.25, .5) * (1 - i / k * .5), d + 1);
        if (d > 0 && c.R() < .16) for (let q = 0; q < 4; q++) c.add(NEEDLE, x, y, .01, -Math.PI / 2 + c.rnd(-.25, .25), c.rnd(.02, .05), .003, .085, .10, .065, .6); } }; tw(.005, 0, 0, .94, 0); }; // with beard lichen
  dead('dead', 18); dead('dead2', 19);
  { const c = mk('fern', 20), top = .5 / c.asp; for (let i = 0; i < 24; i++) c.add(STEM, i / 25, 0, .01, 0, .046, .007 * (1 - i / 28), .12, .13, .04, .2);
    for (let i = 0; i < 21; i++) { const t = .06 + .92 * i / 21, L = top * .97 * Math.sin(Math.PI * Math.pow(1 - t, .72) * .9 + .12) * (t < .3 ? .55 + t * 1.5 : 1); for (const q of [-1, 1]) { const a = q * (1.32 - t * .5), m = Math.max(4, L / .0135 | 0); c.add(STEM, t * .97, 0, 0, a, L, .003, .1, .13, .035, .3); for (let j = 0; j < m; j++) { const u = (j + .5) / m, w = .0185 * (1 - u * .75), g = c.rnd(.8, 1.2); for (const k of [-1, 1]) c.add(PINNA, t * .97 + Math.cos(a) * L * u, Math.sin(a) * L * u, c.rnd(-.01, .01), a + k * 1.0, w, .0105, .062 * g, .13 * g, .022 * g, 1.3, Math.cos(a) * .3, k * .35 + c.rnd(-.1, .1)); } } } }
  const bush = (name, seed, o) => { const c = mk(name, seed), bot = -.5 / c.asp; for (let i = 0; i < o.stems; i++) { let x = c.rnd(.25, .75), y = bot, a = Math.PI / 2 + (x - .5) * -2.6 + c.rnd(-.35, .35); const L = c.rnd(.5, 1) * (.46 - Math.abs(x - .5) * .25), z = c.rnd(-.1, .1), k = 9, sh = .6 + (z + .1) * 2.8;
      for (let j = 0; j < k; j++) { c.add(STEM, x, y, z - .003, a, L / k * 1.1, .005 * (1 - j / k * .5), ...o.stem, .1); x += Math.cos(a) * L / k; y += Math.sin(a) * L / k; a += c.rnd(-.2, .2); if (y > -bot - .03 || x < .04 || x > .96) break; if (j > 0) for (let q = 0; q < o.n; q++) { const g = c.R() * .6 + .4 * j / k, col = mix(o.dark, o.light, g); c.add(LEAF, x + c.rnd(-.008, .008), y + c.rnd(-.008, .008), z + c.rnd(-.01, .02), a + c.rnd(-1.6, 1.6), o.len * c.rnd(.7, 1.2), o.wid * c.rnd(.8, 1.2), ...col.map(v => v * sh * c.rnd(.8, 1.2)), 1, c.rnd(-.6, .6), c.rnd(-.4, .8)); }
        if (o.flower && j > 6 && c.R() < .42) for (let q = 0; q < 13; q++) { const f = c.rnd(.65, 1.2), fa = c.R() * 6.28, fr = c.rnd(0, .019); c.add(PETAL, x + Math.cos(fa) * fr, y + Math.sin(fa) * fr, z + .035 + c.rnd(0, .01), fa, .0185, .015, .50 * f, .085 * f, .19 * f, 1.4, Math.cos(fa) * .6, Math.sin(fa) * .6); }
        if (o.berry && c.R() < .3) c.add(PETAL, x, y - .01, z + .03, 0, .013, .012, .02, .028, .09, .1); } } };
  bush('blueberry', 21, { stems: 60, n: 4, len: .037, wid: .021, dark: [.035, .075, .018], light: [.11, .17, .035], stem: [.07, .09, .03], berry: true });
  bush('alprose', 22, { stems: 58, n: 5, len: .036, wid: .0145, dark: [.022, .052, .014], light: [.062, .115, .025], stem: [.1, .06, .035], flower: true });
  { const c = mk('weeds', 23), bot = -.5 / c.asp; for (let i = 0; i < 26; i++) { const x = .5 + c.rnd(-.12, .12), a = Math.PI / 2 + c.rnd(-1.15, 1.15), g = c.rnd(.7, 1.2); c.add(LEAF, x, bot + .004, c.rnd(-.05, .05), a, c.rnd(.2, .42), c.rnd(.05, .085), .07 * g, .125 * g, .028 * g, 1.2, Math.cos(a) * .5, .3); } }
  return out; }

const VS = /* glsl */`in vec3 position; in vec4 iA,iB,iC; in vec2 iN; uniform vec2 uHalf; out vec2 q; flat out vec4 fB,fC; out vec3 fN; flat out vec2 fD;
void main(){ q=position.xy; float s=sin(iA.z),c=cos(iA.z); vec2 l=vec2(q.x*iB.x,q.y*iB.y*.5); vec2 p=iA.xy+vec2(c*l.x-s*l.y,s*l.x+c*l.y);
 fB=iB; fC=iC; fD=vec2(c,s); fN=vec3(iN,1.); gl_Position=vec4(p.x*2.-1., p.y/uHalf.y, clamp(-iA.w*4.,-.99,.99),1.); }`;
const FS = /* glsl */`precision highp float; in vec2 q; flat in vec4 fB,fC; in vec3 fN; flat in vec2 fD; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
void main(){ float x=q.x,y=q.y,ay=abs(y),t=fB.z; vec3 c=fC.rgb; vec3 n=fN; float th=fC.a; float r;
 if(t<.5){ r=sqrt(max(0.,1.-x))*min(1.,x*8.+.5); if(ay>r) discard; c*=.75+.5*x; n.xy+=vec2(-fD.y,fD.x)*y*.5; }
 else if(t<1.5){ if(ay>1.) discard; n.xy+=vec2(-fD.y,fD.x)*y*1.1; c*=.65+.35*sqrt(1.-y*y)+.25*fB.w; }
 else if(t<2.5){ r=pow(max(0.,sin(3.1416*pow(x,.8))),.85); if(ay>r) discard; float v=smoothstep(.12,.0,ay); c*=.85+.25*v+.12*sin((x*9.-ay*3.)*6.2); n.xy+=vec2(-fD.y,fD.x)*y*.7*(1.); }
 else if(t<3.5){ vec2 p=vec2(x-.42,y*.5); float a=atan(p.y,p.x), R=length(p); float lobe=.30+.24*pow(abs(cos(a*2.5)),1.6)+.03*sin(a*23.); if(a>2.6||a<-2.6) lobe*=.75; bool st=x<.2&&ay<.05; if(R>lobe&&!st) discard; c*=.85+.3*smoothstep(.1,.0,abs(sin(a*2.5))*R)+.1*R; }
 else if(t<4.5){ vec2 p=vec2(x*2.-1.,y); if(dot(p,p)>1.) discard; c*=.7+.5*x; n.xy+=p*.4; }
 else { r=sqrt(max(0.,1.-x*x))*(.8+.2*sin(x*28.)); if(ay>r) discard; c*=.8+.35*x; }
 o0=vec4(sqrt(clamp(c,0.,1.)),1.); o1=vec4(normalize(n)*.5+.5,clamp(th*.6,0.,1.)); }`;
const QV = `in vec3 position; out vec2 q; void main(){ q=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }`;
export const NOISE_LIB = /* glsl */`
vec2 h22(vec2 p){ vec3 a=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); a+=dot(a,a.yzx+33.33); return fract((a.xx+a.yz)*a.zy); }
float vn(vec2 p,vec2 per){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); float a=h22(mod(i,per)).x,b=h22(mod(i+vec2(1,0),per)).x,c=h22(mod(i+vec2(0,1),per)).x,d=h22(mod(i+1.,per)).x; return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
float fb(vec2 p,vec2 per,int o){ float a=.5,s=0.,n=0.; for(int i=0;i<o;i++){ s+=a*vn(p,per); n+=a; p=p*2.+vec2(3.,7.); per*=2.; a*=.5; } return s/n; }
vec3 vor(vec2 p,vec2 per){ vec2 i=floor(p),f=fract(p); float d1=9.,d2=9.,id=0.; for(int a=-1;a<=1;a++)for(int b=-1;b<=1;b++){ vec2 g=vec2(a,b),h=h22(mod(i+g,per)); float d=length(g+h-f); if(d<d1){d2=d1;d1=d;id=h.x;}else if(d<d2)d2=d; } return vec3(d1,d2,id); }`;
const BARK = /* glsl */`precision highp float; in vec2 q; uniform float uKind; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; ${NOISE_LIB}
float hgt(vec2 u){ if(uKind<.5){ vec2 p=u*vec2(17.,12.)+vec2(vn(u*vec2(14.,9.),vec2(14.,9.))-.5,vn(u*vec2(9.,9.)+3.,vec2(9.))-.5)*1.5; vec3 v=vor(p,vec2(17.,12.)); return smoothstep(.0,.42,v.y-v.x)*(.45+.4*v.z)+.45*fb(u*vec2(30.,14.),vec2(30.,14.),5); }
  float b=smoothstep(.62,.7,vn(u*vec2(5.,34.),vec2(5.,34.))*.6+.5*fb(u*vec2(3.,9.),vec2(3.,9.),3)); return 1.-b*.7; }
void main(){ float h=hgt(q),e=.003; vec2 g=vec2(hgt(q+vec2(e,0.))-h,hgt(q+vec2(0.,e))-h)/e*.05; vec3 c; float nz=fb(q*vec2(16.,32.),vec2(16.,32.),4), l=fb(q*vec2(5.,5.)+3.,vec2(5.),4);
 if(uKind<.5){ c=mix(vec3(.05,.038,.03),vec3(.15,.118,.095),h*.8+nz*.2); c=mix(c,vec3(.2,.21,.16),smoothstep(.55,.72,l)*.65*h); }
 else { c=mix(vec3(.045,.04,.036),vec3(.42,.40,.36),h); c*=.8+.35*nz; g*=.5; }
 o0=vec4(sqrt(c),1.); o1=vec4(normalize(vec3(-g,1.))*.5+.5,0.); }`;
// flood colour/normal outward into transparent texels so mips never bleed background
const DILATE = /* glsl */`precision highp float; in vec2 q; uniform sampler2D t0,t1; uniform vec4 uCell; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
void main(){ ivec2 p=ivec2(gl_FragCoord.xy); vec4 a=texelFetch(t0,p,0),b=texelFetch(t1,p,0); if(a.a>.02){ a.rgb/=a.a; b=vec4(b.rgb/a.a,b.a/a.a); o0=a;o1=b; return; }
 vec4 s=vec4(0.),n=vec4(0.); float w=0.; ivec2 m0=ivec2(uCell.xy),m1=ivec2(uCell.zw)-1; for(int k=0;k<5;k++){ int r=1<<k; r+=k; for(int i=0;i<12;i++){ float an=float(i)*.5236+float(k); ivec2 u=clamp(p+ivec2(round(cos(an)*float(r)),round(sin(an)*float(r))),m0,m1); vec4 c=texelFetch(t0,u,0); float ww=c.a/float(r*r); s+=vec4(c.rgb/max(c.a,.01),1.)*ww; n+=texelFetch(t1,u,0)/max(c.a,.01)*ww; w+=ww; } if(w>0.) break; }
 if(w>0.){ o0=vec4(s.rgb/w,0.); o1=n/w; } else { o0=vec4(texelFetch(t0,p,0).rgb,0.); vec4 c=textureLod(t0,(vec2(m0+m1)*.5)/vec2(textureSize(t0,0)),0.); o0=vec4(.21,.30,.16,0.); o1=vec4(.5,.5,1.,.5); } }`;

export function makeRT(w, h, o = {}) { const rt = new THREE.WebGLRenderTarget(w, h, { count: 2, format: THREE.RGBAFormat, type: THREE.UnsignedByteType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: false, ...o }); return rt; }
const raw = (vs, fs, uniforms, extra = {}) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'precision highp float;' + vs, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending, side: THREE.DoubleSide, ...extra });
export const fsq = () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); const m = new THREE.Mesh(g); m.frustumCulled = false; return m; };
/** run fn with renderer state saved/restored */
export function offscreen(renderer, fn) { const t = renderer.getRenderTarget(), ac = renderer.autoClear, cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(), sm = renderer.shadowMap.enabled; renderer.shadowMap.enabled = false; renderer.autoClear = false; try { fn(); } finally { renderer.setRenderTarget(t); renderer.autoClear = ac; renderer.setClearColor(cc, ca); renderer.shadowMap.enabled = sm; } }
export function dilate(renderer, src, dst, cellRects) { const sc = new THREE.Scene(), m = fsq(), cam = new THREE.Camera(); m.material = raw(QV, DILATE, { t0: { value: src.textures[0] }, t1: { value: src.textures[1] }, uCell: { value: new THREE.Vector4() } }); sc.add(m);
  dst.scissorTest = true; for (const [x, y, w, h] of cellRects) { dst.scissor.set(x, y, w, h); m.material.uniforms.uCell.value.set(x, y, x + w, y + h); renderer.setRenderTarget(dst); renderer.render(sc, cam); } dst.scissorTest = false; m.material.dispose(); m.geometry.dispose(); }

export async function buildAtlas(ctx, yieldTask) { const { renderer } = ctx, cs = cells(); await yieldTask();
  const src = makeRT(SIZE, SIZE, { depthBuffer: true, samples: 4, minFilter: THREE.LinearFilter }), dst = makeRT(SIZE, SIZE, { generateMipmaps: true });
  const quad = new THREE.PlaneGeometry(1, 2); quad.translate(.5, 0, 0); const cam = new THREE.Camera(), sc = new THREE.Scene(), mat = raw(VS, FS, { uHalf: { value: new THREE.Vector2() } }, { depthTest: true, depthWrite: true });
  const mesh = new THREE.Mesh(quad, mat); mesh.frustumCulled = false; sc.add(mesh); let count = 0;
  offscreen(renderer, () => { renderer.setClearColor(0, 0); src.viewport.set(0, 0, SIZE, SIZE); renderer.setRenderTarget(src); renderer.clear(); src.scissorTest = true;
    for (const n in cs) { const c = cs[n], g = new THREE.InstancedBufferGeometry(); g.index = quad.index; g.setAttribute('position', quad.attributes.position); g.setAttribute('iA', new THREE.InstancedBufferAttribute(new Float32Array(c.a), 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(new Float32Array(c.b), 4)); g.setAttribute('iC', new THREE.InstancedBufferAttribute(new Float32Array(c.c), 4)); g.setAttribute('iN', new THREE.InstancedBufferAttribute(new Float32Array(c.n), 2)); g.instanceCount = c.a.length / 4; count += g.instanceCount;
      src.viewport.set(...c.r); src.scissor.set(...c.r); mat.uniforms.uHalf.value.set(.5, .5 / c.asp); mesh.geometry = g; renderer.setRenderTarget(src); renderer.render(sc, cam); g.dispose(); }
    const f = fsq(), s2 = new THREE.Scene(); f.material = raw(QV, BARK, { uKind: { value: 0 } }, { }); s2.add(f); for (const [k, n] of [[0, 'bark'], [1, 'birchBark']]) { src.viewport.set(...R[n]); src.scissor.set(...R[n]); f.material.uniforms.uKind.value = k; renderer.setRenderTarget(src); renderer.render(s2, cam); }
    src.scissorTest = false; dilate(renderer, src, dst, Object.values(R)); });
  src.dispose(); for (const t of dst.textures) { t.anisotropy = 8; } mat.dispose();
  return { albedo: dst.textures[0], normal: dst.textures[1], splats: count, rt: dst }; }

/** tileable noise: r,g fbm at different phases, b fine, a cellular/clump */
export function buildNoise(ctx) { const rt = new THREE.WebGLRenderTarget(256, 256, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: false }); const f = fsq(), s = new THREE.Scene(); s.add(f);
  f.material = raw(QV, `precision highp float; in vec2 q; out vec4 o; ${NOISE_LIB} void main(){ vec3 v=vor(q*16.,vec2(16.)); o=vec4(clamp((fb(q*5.,vec2(5.),4)-.5)*1.7+.5,0.,1.),clamp((fb(q*9.+4.,vec2(9.),4)-.5)*1.7+.5,0.,1.),fb(q*40.,vec2(40.),3),v.z*(1.-smoothstep(.3,.75,v.x)*.6)); }`, {}); offscreen(ctx.renderer, () => { ctx.renderer.setRenderTarget(rt); ctx.renderer.render(s, new THREE.Camera()); }); f.material.dispose(); return rt.texture; }
/** tileable granite: rgb sqrt albedo + height */
export function buildGranite(ctx) { const rt = new THREE.WebGLRenderTarget(512, 512, { count: 2, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: false }); for (const t of rt.textures) t.anisotropy = 8; const f = fsq(), s = new THREE.Scene(); s.add(f);
  f.material = raw(QV, `precision highp float; in vec2 q; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; ${NOISE_LIB}
  float H(vec2 u){ float a=fb(u*6.,vec2(6.),6); vec3 v=vor(u*vec2(5.)+fb(u*8.,vec2(8.),3)*.6,vec2(5.)); return a*.95+.09*smoothstep(.0,.06,v.y-v.x)+.1*vn(u*90.,vec2(90.)); }
  void main(){ float h=H(q),e=1./512.; vec2 g=vec2(H(q+vec2(e,0.))-h,H(q+vec2(0.,e))-h)/e*.028; float sp=h22(floor(q*340.)).x, sp2=vn(q*120.,vec2(120.)); vec3 c=mix(vec3(.15,.148,.155),vec3(.33,.32,.315),clamp(h*1.1-.25,0.,1.)); c*=.82+.36*sp2; c=mix(c,vec3(.05),step(.9,sp)*.5); c=mix(c,vec3(.5,.48,.46),step(sp,.1)*.35);
  vec3 v=vor(q*13.,vec2(13.)); float li=fb(q*7.+2.,vec2(7.),5); float l1=smoothstep(.54,.6,li+.12*(1.-v.x)), l2=smoothstep(.63,.66,fb(q*11.+5.,vec2(11.),5)); c=mix(c,vec3(.33,.35,.27)*(.75+.5*sp2),l1*.7); c=mix(c,vec3(.42,.3,.05)*(.7+.6*sp2),l2*.75); c=mix(c,vec3(.035),smoothstep(.66,.7,fb(q*9.+9.,vec2(9.),5))*.7);
  o0=vec4(sqrt(c),h); o1=vec4(normalize(vec3(-g,1.))*.5+.5,1.); }`, {}); offscreen(ctx.renderer, () => { ctx.renderer.setRenderTarget(rt); ctx.renderer.render(s, new THREE.Camera()); }); f.material.dispose(); return { albedo: rt.textures[0], normal: rt.textures[1] }; }
