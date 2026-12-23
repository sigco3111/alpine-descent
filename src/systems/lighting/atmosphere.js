import * as THREE from 'three';
import { makeRT, passMaterial, runPass } from './pass.js';
/* Hillaire-style atmosphere: transmittance LUT -> multi-scatter LUT -> sky-view LUT. The sun never moves so it is all baked once.
   Radiance is in engine units: the sun's direct irradiance at road level is ~SUN_E (matches the DirectionalLight). */
export const SUN_E = 4.6;
const VIEW_H = 900; // m, altitude the sky-view LUT is baked at

const MEDIUM = /* glsl */`
#define PI 3.14159265359
const float RG = 6371000., RT = 6451000.;
const vec3 bR = vec3(5.802,13.558,33.1)*1e-6; const float bMs = 2.9e-6, bMe = 3.2e-6; const vec3 bO = vec3(.650,1.881,.085)*1e-6;
void medium(float h, out float r, out float m, out vec3 ext){ r=exp(-h/8000.); m=exp(-h/1300.); ext=bR*r+bMe*m+bO*max(0.,1.-abs(h-25000.)/15000.); }
float hitS(vec3 o, vec3 d, float R){ float b=dot(o,d), c=dot(o,o)-R*R, D=b*b-c; if(D<0.) return -1.; D=sqrt(D); float t=-b-D; return t>0.?t:-b+D; }
vec2 trUv(float h, float mu){ return vec2(.5+.5*sign(mu)*pow(abs(mu),.5), sqrt(clamp(h/(RT-RG),0.,1.))); }
float phR(float c){ return .0596831*(1.+c*c); }
float phM(float c){ const float g=.8; return .1193662*((1.-g*g)*(1.+c*c))/((2.+g*g)*pow(1.+g*g-2.*g*c,1.5)); }
`;
const TRANS = MEDIUM + /* glsl */`in vec2 vUv; out vec4 o; void main(){ float x=vUv.x*2.-1., mu=sign(x)*x*x, h=vUv.y*vUv.y*(RT-RG); vec3 p=vec3(0,RG+max(h,1.),0), d=vec3(sqrt(max(0.,1.-mu*mu)),mu,0);
 float g=hitS(p,d,RG); if(mu<0.&&g>0.&&dot(p,p)-pow(dot(p,d),2.)<RG*RG){ o=vec4(0,0,0,1); return; } float L=hitS(p,d,RT); vec3 a=vec3(0); for(int i=0;i<64;i++){ vec3 q=p+d*L*(float(i)+.5)/64.; float r,m; vec3 e; medium(length(q)-RG,r,m,e); a+=e; } o=vec4(exp(-a*L/64.),1); }`;
const MULTI = MEDIUM + /* glsl */`in vec2 vUv; out vec4 o; uniform sampler2D tTr; void main(){ float mu=vUv.x*2.-1., h=vUv.y*(RT-RG); vec3 sun=vec3(sqrt(max(0.,1.-mu*mu)),mu,0), P=vec3(0,RG+max(h,10.),0); vec3 L2=vec3(0), F=vec3(0);
 for(int i=0;i<64;i++){ float ct=1.-2.*(float(i)+.5)/64., st=sqrt(1.-ct*ct), ph=float(i)*2.39996; vec3 d=vec3(cos(ph)*st,ct,sin(ph)*st); float g=hitS(P,d,RG); bool gr=ct<0.&&g>0.&&dot(P,P)-pow(dot(P,d),2.)<RG*RG; float L=gr?g:hitS(P,d,RT), ds=L/20.; vec3 T=vec3(1), l=vec3(0), f=vec3(0);
  for(int j=0;j<20;j++){ vec3 q=P+d*ds*(float(j)+.5); float R=length(q), r,m; vec3 e; medium(R-RG,r,m,e); vec3 s=bR*r+bMs*m, st2=exp(-e*ds), k=(1.-st2)/max(e,1e-9); vec3 Ts=texture(tTr,trUv(R-RG,dot(q,sun)/R)).rgb; l+=T*k*s*Ts*.0795775; f+=T*k*s; T*=st2; }
  if(gr){ vec3 n=normalize(P+d*g); l+=T*.25/PI*max(dot(n,sun),0.)*texture(tTr,trUv(0.,dot(n,sun))).rgb; } L2+=l/64.; F+=f/64.; }
 o=vec4(L2/(1.-F),1); }`;
const SKY = MEDIUM + /* glsl */`in vec2 vUv; out vec4 o; uniform sampler2D tTr,tMs; uniform vec3 sunS; uniform float E0; void main(){ float az=vUv.x*vUv.x*PI, x=vUv.y*2.-1., el=sign(x)*x*x*PI*.5; float under=max(-el,0.); el=el<0.?min(under*.25+.004,.35):max(el,.004);
 vec3 d=vec3(cos(az)*cos(el),sin(el),sin(az)*cos(el)), p=vec3(0,RG+${VIEW_H}.,0); float L=hitS(p,d,RT); vec3 T=vec3(1), l=vec3(0); float c=dot(d,sunS), pr=phR(c), pm=phM(c), t0=0.;
 for(int i=0;i<64;i++){ float u=float(i+1)/64., t1=L*u*u, t=mix(t0,t1,.4), ds=t1-t0; t0=t1; vec3 q=p+d*t; float R=length(q), r,m; vec3 e; medium(R-RG,r,m,e); vec3 k=exp(-e*ds), Ts=texture(tTr,trUv(R-RG,dot(q,sunS)/R)).rgb, ms=texture(tMs,vec2(dot(q,sunS)/R*.5+.5,(R-RG)/(RT-RG))).rgb;
  vec3 S=(bR*r*pr+bMs*m*pm)*Ts+(bR*r+bMs*m)*ms; l+=T*S*(1.-k)/max(e,1e-9); T*=k; }
 l*=E0; l*=mix(vec3(1),vec3(1.10,.985,1.06),exp(-abs(el)*7.)); l=mix(l,l*vec3(.62,.7,.78),smoothstep(0.,.35,under)); o=vec4(l,1); }`;

/** Public GLSL. Every identifier is prefixed `atmo`. */
export const ATMO_GLSL = /* glsl */`
uniform sampler2D atmoLUT; uniform vec3 atmoSunDir, atmoSunE, atmoAmb; uniform vec4 atmoK; // K: x=air density scale, y=mie scale, z=valley haze density /m, w=haze scale height
vec3 atmoSky(vec3 dir){ float el=asin(clamp(dir.y,-1.,1.)); vec2 h=normalize(dir.xz+vec2(1e-6,0.)), s=normalize(atmoSunDir.xz); float az=acos(clamp(dot(h,s),-1.,1.));
  return texture(atmoLUT, vec2(sqrt(az*.318309886), .5+.5*sign(el)*sqrt(abs(el)*.636619772))).rgb; }
float atmoAvg(float a, float b, float H){ float d=(b-a)/H; return abs(d)<.002 ? exp(-a/H) : (exp(-a/H)-exp(-b/H))/d; }
float atmoHG(float c, float g){ return .0795775*(1.-g*g)/pow(1.+g*g-2.*g*c,1.5); }
/* transmittance + inscatter of the segment camPos -> worldPos */
void atmoSegment(vec3 camPos, vec3 worldPos, out vec3 T, out vec3 inscatter){ vec3 d=worldPos-camPos; float L=length(d); vec3 v=d/max(L,1e-3); L=max(L-15.,0.); float c=dot(v,atmoSunDir);
  float y0=max(camPos.y,380.), y1=max(worldPos.y,380.);
  vec3 r=vec3(5.802,13.558,33.1)*1e-6*atmoK.x*atmoAvg(y0,y1,8000.); float m=3.e-6*atmoK.y*atmoAvg(y0,y1,1300.), z=atmoK.z*atmoAvg(y0-440.,y1-440.,atmoK.w);
  vec3 e=r+m*1.1+z*1.04; T=exp(-e*L);
  vec3 S=r*(.0596831*(1.+c*c)*atmoSunE+atmoAmb)+m*(atmoHG(c,.76)*atmoSunE+atmoAmb)+z*(mix(atmoHG(c,.55),.0795775,.45)*atmoSunE+atmoAmb);
  inscatter=S/max(e,vec3(1e-9))*(1.-T); }
vec3 atmoApply(vec3 col, vec3 camPos, vec3 worldPos){ vec3 T,S; atmoSegment(camPos,worldPos,T,S); return col*T+S; }
`;

export function createAtmosphere(ctx) {
  const { renderer } = ctx, S = ctx.uniforms.uSunDir.value;
  // --- scalar integrals on the CPU: sun colour at road level
  const bR = [5.802e-6, 13.558e-6, 33.1e-6], bO = [.65e-6, 1.881e-6, .085e-6], tau = [0, 0, 0], RG = 6371000;
  for (let i = 0, ds = 250; i < 600; i++) { const t = (i + .5) * ds, y = RG + VIEW_H + S.y * t, x = Math.sqrt(1 - S.y * S.y) * t, h = Math.hypot(x, y) - RG; if (h > 80000) break; for (let k = 0; k < 3; k++) tau[k] += ds * (bR[k] * Math.exp(-h / 8000) + 3.2e-6 * Math.exp(-h / 1300) + bO[k] * Math.max(0, 1 - Math.abs(h - 25000) / 15000)); }
  const tr = tau.map(t => Math.exp(-t)), lum = .2126 * tr[0] + .7152 * tr[1] + .0722 * tr[2], E0 = SUN_E / lum;
  const sunE = new THREE.Vector3(tr[0], tr[1], tr[2]).multiplyScalar(E0); // physical ground irradiance rgb
  const uniforms = { atmoLUT: { value: null }, atmoSunDir: { value: S }, atmoSunE: { value: sunE }, atmoAmb: { value: new THREE.Vector3(.2, .3, .45) }, atmoK: { value: new THREE.Vector4(1.35, 1.1, 2.6e-5, 75) } };

  const tTr = makeRT(256, 64), tMs = makeRT(32, 32), tSky = makeRT(256, 192), mats = [];
  const run = (fs, u, rt) => { const m = passMaterial(fs, u); mats.push(m); runPass(renderer, m, rt); };
  run(TRANS, {}, tTr); run(MULTI, { tTr: { value: tTr.texture } }, tMs);
  const el = Math.asin(S.y); run(SKY, { tTr: { value: tTr.texture }, tMs: { value: tMs.texture }, sunS: { value: new THREE.Vector3(Math.cos(el), S.y, 0) }, E0: { value: E0 } }, tSky);
  mats.forEach(m => m.dispose()); tTr.dispose(); tMs.dispose(); uniforms.atmoLUT.value = tSky.texture;

  // --- read back once: mean sky radiance (ambient of the aerial perspective, cloud ambient) and zenith irradiance
  const W = 256, H = 192, px = new Uint16Array(W * H * 4), f = THREE.DataUtils.fromHalfFloat; renderer.readRenderTargetPixels(tSky, 0, 0, W, H, px);
  const mean = new THREE.Vector3(), irr = new THREE.Vector3(); let wm = 0;
  for (let j = H / 2; j < H; j += 2) for (let i = 0; i < W; i += 2) { const u = (i + .5) / W, x = (j + .5) / H * 2 - 1, e = x * x * Math.PI / 2, w = u * x * Math.cos(e), q = (j * W + i) * 4, r = f(px[q]), g = f(px[q + 1]), b = f(px[q + 2]); wm += w; mean.x += r * w; mean.y += g * w; mean.z += b * w; const c = w * 2 * Math.PI * Math.sin(e); irr.x += r * c; irr.y += g * c; irr.z += b * c; }
  mean.divideScalar(wm); irr.divideScalar(wm);
  const ground = new THREE.Vector3(.13, .15, .09).multiply(sunE.clone().multiplyScalar(S.y).add(irr)).divideScalar(Math.PI); // radiance leaving average alpine ground
  uniforms.atmoAmb.value.copy(mean).add(ground).multiplyScalar(.5);
  return { glsl: ATMO_GLSL, uniforms, sunE, skyMean: mean, skyIrradiance: irr, groundRadiance: ground, lut: tSky.texture };
}
