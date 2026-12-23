import * as THREE from 'three';
import { createGPU, NOISE } from './gpu.js';
import { AXIS, POLY_TAIL, RIDGES, HORN, LAKE, LEVELS, WATER_Y } from './layout.js';
const f = v => { const s = String(+v.toFixed(4)); return /[.e]/.test(s) ? s : s + '.'; };
const COORD = `uniform float uSize,uN;vec2 wpos(){return (gl_FragCoord.xy-.5)*uSize/uN-uSize*.5;}vec2 wuv(vec2 p,float S,float N){return (p+S*.5)/S+.5/N;}`;
const BICUBIC = `vec4 bicubic(sampler2D t,vec2 uv,float N){vec2 c=uv*N-.5,i=floor(c),f=c-i;vec2 w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f);vec2 w12=w1+w2,o=w2/w12;vec2 a=(i-.5)/N,b=(i+.5+o)/N,d=(i+2.5)/N;
 return texture(t,vec2(a.x,a.y))*w0.x*w0.y+texture(t,vec2(b.x,a.y))*w12.x*w0.y+texture(t,vec2(d.x,a.y))*w3.x*w0.y+texture(t,vec2(a.x,b.y))*w0.x*w12.y+texture(t,vec2(b.x,b.y))*w12.x*w12.y+texture(t,vec2(d.x,b.y))*w3.x*w12.y+texture(t,vec2(a.x,d.y))*w0.x*w3.y+texture(t,vec2(b.x,d.y))*w12.x*w3.y+texture(t,vec2(d.x,d.y))*w3.x*w3.y;}`;
// low-frequency fields: low-ground elevation, distance outside of the valley polygon, road distance
const FIELD = `${COORD} uniform sampler2D uAnch,uPoly;out vec4 o;
void main(){vec2 p=wpos();float W=0.,H=0.,WA=0.,HA=0.;int n=textureSize(uAnch,0).x;for(int i=0;i<n;i++){vec4 a=texelFetch(uAnch,ivec2(i,0),0);vec2 d=p-a.xy;float r=max(a.w,1.),q=1./(dot(d,d)+r*r);float w=q*sqrt(q)*(a.w<100.?1.:3.);W+=w;H+=w*a.z;if(a.w!=30.){WA+=w;HA+=w*a.z;}}
 n=textureSize(uPoly,0).x;float D=1e12,R=1e12,s=1.;for(int i=0;i<n;i++){vec4 a=texelFetch(uPoly,ivec2(i,0),0),b=texelFetch(uPoly,ivec2((i+1)%n,0),0);vec2 e=b.xy-a.xy,w=p-a.xy,q=w-e*clamp(dot(w,e)/dot(e,e),0.,1.);float l=dot(q,q);D=min(D,l);if(a.z>.5&&b.z>.5)R=min(R,l);bvec3 c=bvec3(p.y>=a.y,p.y<b.y,e.x*w.y>e.y*w.x);if(all(c)||all(not(c)))s=-s;}
 o=vec4(H/W,s*sqrt(D),sqrt(R),HA/WA);}`;
const BASE = `${NOISE}${COORD}${BICUBIC} uniform sampler2D uField;out vec4 o;
float smax(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return max(a,b)+h*h*k*.25;}float smin(float a,float b,float k){return -smax(-a,-b,k);}
const int NR=${RIDGES.length};const vec4 RA[NR]=vec4[NR](${RIDGES.map(r => `vec4(${[r[0], r[1], r[2], r[6]].map(f)})`)});const vec3 RB[NR]=vec3[NR](${RIDGES.map(r => `vec3(${[r[3], r[4], r[5]].map(f)})`)});
void main(){vec2 p=wpos();vec4 F=bicubic(uField,wuv(p,uSize,512.),512.);float low=F.x,D=F.y,Rd=F.z,R0=length(p);{float t=smoothstep(8.,560.,Rd*(1.+.35*fbm(p/480.+3.,3)))*smoothstep(0.,-60.,D);low=mix(low,F.w,t);}
 vec2 q=p+vec2(fbm(p/1900.,4),fbm(p/1900.+77.,4))*520.+vec2(fbm(p/420.+9.,3),fbm(p/420.+37.,3))*110.;
 float R=-1e4;for(int i=0;i<NR;i++){vec2 e=RB[i].xy-RA[i].xy,w=q-RA[i].xy;float t=clamp(dot(w,e)/dot(e,e),0.,1.),d=length(w-e*t),h=mix(RA[i].z,RB[i].z,t)+(gn(vec2(t*length(e)/420.,float(i)*7.3)).x)*170.,S=RA[i].w;
  R=smax(R,h-S*(1500.*(1.-exp(-d/1150.))+.16*d),90.);}
 // far ranges: endless procedural alps
 float far=smoothstep(5200.,9500.,R0);vec2 fp=p/9000.+3.7;fp+=.35*vec2(gn(fp*.7).x,gn(fp*.7+9.).x);float pr=ridged(fp,7);float ampl=.75+.5*fbm(p/21000.+5.,2);R=smax(R,mix(-500.,560.+4100.*pr*ampl,far),220.);
 // the Horn: a concave four-sided pyramid with a slightly leaning tip
 {vec2 h=p-vec2(${f(HORN[0])},${f(HORN[1])});h+=vec2(fbm(p/700.,4),fbm(p/700.+31.,4))*150.*smoothstep(60.,900.,length(h));float a=.62;h=mat2(cos(a),sin(a),-sin(a),cos(a))*h;h.x-=90.*exp(-length(h)/260.);float m=abs(h.x)*.86+abs(h.y);m=mix(m,length(h)*1.12,.22);
  float H=${f(HORN[2])}-(1620.*(1.-exp(-m/1080.))+.5*m);R=smax(R,H,120.);}
 // valley walls: U-shaped, broken by spurs and side valleys
 float v=fbm(p/1700.+21.,4);float dd=max(D-70.-50.*v,0.);dd*=clamp(1.+1.5*v,.35,1.9);
 float eig=smoothstep(2300.,900.,length((p-vec2(-2800.,2100.))*vec2(.6,1.)));
 dd=max(0.,dd+eig*(ridged(p/1500.+2.,4)-.5)*520.*smoothstep(100.,600.,dd));
 float wall=dd*mix(.36,.5,eig)+mix(1.15,2.1,eig)*dd*dd/(dd+mix(620.,420.,eig));
 // glacial trough shoulder: cliffs then a bench
 float bench=smoothstep(140.,420.,dd)*smoothstep(1100.,500.,dd);wall-=bench*90.*(.6+v);
 float over=max(R-low,0.);float up=smin(wall,over+dd*.12,260.);up=max(up,0.);
 // inner low ground: hummocks, moraines
 float inner=smoothstep(0.,-250.,D);float hum=fbm(p/330.,5)*26.+fbm(p/1100.+4.,3)*34.;hum*=smoothstep(30.,330.,Rd)*(1.-.75*smoothstep(80.,-20.,low-520.));
 float farv=smoothstep(9000.,14000.,R0);
 o=vec4(low+up+hum*mix(1.,.6,inner),dd,Rd,D);}`;
const GULLY = `${NOISE}${COORD}${BICUBIC} uniform sampler2D uBase;uniform float uBN;uniform float uL,uA;uniform int uO;out vec4 o;
float H(vec2 p){return texture(uBase,wuv(p,uSize,uBN)).x;}
void main(){vec2 p=wpos();vec4 b=bicubic(uBase,wuv(p,uSize,uBN),uBN);float e=max(uL*.14,uSize/uBN);vec2 g=vec2(H(p+vec2(e,0))-H(p-vec2(e,0)),H(p+vec2(0,e))-H(p-vec2(0,e)))/(2.*e);float s=length(g);
 vec3 u=gullies(p/uL,g,uO);float k=smoothstep(.12,.85,s)*smoothstep(20.,260.,b.z);float r=u.x;r=r>0.?r*.8:-pow(-r,1.15);
 float cr=ridged(p/(uL*1.7)+13.,6)-.45;
 float h=b.x+uA*k*r+uA*.55*cr*smoothstep(.25,1.1,s)*smoothstep(40.,300.,b.z);
 float tt=(h+dot(p,vec2(.16,-.11)))/230.+fbm(p/900.+8.,5)*2.6,fr=fract(tt);h+=(smoothstep(.2,.8,fr)-fr)*230.*.34*smoothstep(-.12,.22,fbm(p/700.+51.,3))*smoothstep(500.,1900.,length(p-vec2(620.,-5450.)))*smoothstep(.75,1.5,s)*smoothstep(200.,600.,b.z);o=vec4(h,b.yzw);}`;
// road residual: smoothly warps the land so that it passes through every road elevation
const RESID = `${COORD}${BICUBIC} uniform sampler2D uH,uRes;uniform float uHN,uFall;out vec4 o;
void main(){vec2 p=wpos();vec4 h=bicubic(uH,wuv(p,uSize,uHN),uHN);float W=0.,E=0.,R=1e12;int n=textureSize(uRes,0).x;if(h.z<uFall*1.1){for(int i=0;i<n;i++){vec4 a=texelFetch(uRes,ivec2(i,0),0);vec2 d=p-a.xy;float l=dot(d,d),q=1./(l+90.);R=min(R,l);q*=q;W+=q;E+=q*a.z;}h.x+=E/W*smoothstep(uFall,uFall*.12,sqrt(R));}o=h;}`;
// virtual-pipe hydraulic erosion + thermal slumping. state=(bed, water, sediment, net deposition)
const FLUX = `uniform sampler2D uS,uF;out vec4 o;const float C=8.,DT=.25;
void main(){ivec2 i=ivec2(gl_FragCoord.xy),m=textureSize(uS,0)-1;vec4 s=texelFetch(uS,i,0);float h=s.x+s.y;vec4 n;n.x=dot(texelFetch(uS,clamp(i-ivec2(1,0),ivec2(0),m),0).xy,vec2(1));n.y=dot(texelFetch(uS,clamp(i+ivec2(1,0),ivec2(0),m),0).xy,vec2(1));n.z=dot(texelFetch(uS,clamp(i-ivec2(0,1),ivec2(0),m),0).xy,vec2(1));n.w=dot(texelFetch(uS,clamp(i+ivec2(0,1),ivec2(0),m),0).xy,vec2(1));
 vec4 f=max(vec4(0),texelFetch(uF,i,0)*.6+DT*C*9.8*(h-n));float t=(f.x+f.y+f.z+f.w)*DT;o=f*min(1.,.95*s.y*C*C/max(t,1e-6));}`;
const STEP = `uniform sampler2D uS,uF,uM;uniform float uRain;out vec4 o;const float C=8.,DT=.25;
void main(){ivec2 i=ivec2(gl_FragCoord.xy),m=textureSize(uS,0)-1;ivec2 l=clamp(i-ivec2(1,0),ivec2(0),m),r=clamp(i+ivec2(1,0),ivec2(0),m),d=clamp(i-ivec2(0,1),ivec2(0),m),u=clamp(i+ivec2(0,1),ivec2(0),m);
 vec4 s=texelFetch(uS,i,0),f=texelFetch(uF,i,0),sl=texelFetch(uS,l,0),sr=texelFetch(uS,r,0),sd=texelFetch(uS,d,0),su=texelFetch(uS,u,0);float il=texelFetch(uF,l,0).y,ir=texelFetch(uF,r,0).x,id=texelFetch(uF,d,0).w,iu=texelFetch(uF,u,0).z;
 float k=DT/(C*C),out_=(f.x+f.y+f.z+f.w)*k,in_=(il+ir+id+iu)*k;float w=max(s.y,1e-6);
 float sed=s.z*(1.-min(1.,out_/w))+k*(il*sl.z/max(sl.y,1e-6)+ir*sr.z/max(sr.y,1e-6)+id*sd.z/max(sd.y,1e-6)+iu*su.z/max(su.y,1e-6));
 float wat=max(0.,s.y-out_+in_);float q=(out_+in_)*.5; // unit discharge (m per step)
 vec4 nb=vec4(sl.x,sr.x,sd.x,su.x);vec2 g=vec2(nb.y-nb.x,nb.w-nb.z)/(2.*C);float S=length(g);float lo=min(min(nb.x,nb.y),min(nb.z,nb.w)),hi=max(max(nb.x,nb.y),max(nb.z,nb.w));
 float soft=texelFetch(uM,i,0).x;float cap=1.9*pow(q,.75)*min(S,1.4)*(1.+.4*S);float b=s.x,dep=s.w;
 if(cap>sed){float e=min(.35*(cap-sed)*soft,max(0.,(b-lo)*.35));b-=e;sed+=e;dep-=e*.5;}else{float e=min(.3*(sed-cap),max(0.,hi-b)*.4+.02);e=min(e,sed);b+=e;sed-=e;dep+=e;}
 vec4 dh=nb-s.x;vec4 T=vec4(mix(1.55,1.05,soft)*C);vec4 mv=sign(dh)*max(abs(dh)-T,0.);float th=dot(mv,vec4(.11));b+=th;dep+=max(th,0.);
 o=vec4(b,wat*.985+uRain,sed,dep);}`;
const SIMIN = `${COORD} uniform sampler2D uH;out vec4 o;void main(){vec4 h=texelFetch(uH,ivec2(gl_FragCoord.xy),0);o=vec4(h.x,.02,0.,0.);}`;
const SOFT = `${NOISE}${COORD} uniform sampler2D uH;out vec4 o;void main(){vec2 p=wpos();vec4 h=texelFetch(uH,ivec2(gl_FragCoord.xy),0);float hard=.5+.5*sin(h.x/38.+fbm(p/500.,4)*7.);o=vec4(mix(.35,1.,hard)*mix(.15,1.,smoothstep(20.,200.,h.z)));}`;
// final 4 m composition: eroded bed + small gullies/strata + lake basin + seam blend into the next level
const FINAL = `${NOISE}${COORD}${BICUBIC} uniform sampler2D uSim,uBase,uNext;out vec4 o;
const int NL=${LAKE.length};const vec3 LK[NL]=vec3[NL](${LAKE.map(l => `vec3(${l.map(f)})`)});
void main(){vec2 p=wpos();vec4 s=bicubic(uSim,wuv(p,uSize,1024.),1024.),b=texture(uBase,wuv(p,uSize,1024.));float e=9.;vec2 g=vec2(texture(uSim,wuv(p+vec2(e,0),uSize,1024.)).x-texture(uSim,wuv(p-vec2(e,0),uSize,1024.)).x,texture(uSim,wuv(p+vec2(0,e),uSize,1024.)).x-texture(uSim,wuv(p-vec2(0,e),uSize,1024.)).x)/(2.*e);float S=length(g);
 float h=s.x,rk=smoothstep(.55,1.2,S)*smoothstep(12.,90.,b.z);vec3 u=gullies(p/85.,g,4);h+=u.x*9.*rk;h+=(ridged(p/70.,5)-.45)*13.*rk;
 float st=h/17.+fbm(p/300.,3)*2.5;float fs=fract(st);h+=(smoothstep(.15,.85,fs)-fs)*2.*rk;
 h+=fbm(p/38.,4)*2.4*smoothstep(15.,120.,b.z)*(1.-rk);
 float dl=1e9;vec2 lp=p+vec2(gn(p/310.).x,gn(p/310.+5.).x)*70.*smoothstep(80.,300.,b.z)+vec2(gn(p/90.).x,gn(p/90.+5.).x)*14.;for(int i=0;i<NL-1;i++){vec2 e=LK[i+1].xy-LK[i].xy,w=lp-LK[i].xy;float t=clamp(dot(w,e)/dot(e,e),0.,1.);dl=min(dl,length(w-e*t)-mix(LK[i].z,LK[i+1].z,t));}
 float W=${f(WATER_Y)};float shore=W+.055*dl+.00006*dl*dl*step(0.,dl);if(dl<0.)h=W-min(38.,.075*-dl+.0011*dl*dl);else{h=mix(shore+clamp(h-shore,-2.,4.)*.15,h,smoothstep(0.,150.,dl));h=max(h,mix(W+.055*min(dl,40.),-1e4,smoothstep(420.,700.,dl)));}
 float ed=max(abs(p.x),abs(p.y));h=mix(h,texture(uNext,wuv(p,uSize*2.,2048.)).x,smoothstep(uSize*.5-420.,uSize*.5-uSize/uN*1.5,ed));
 o=vec4(h,s.w,s.y,dl);}`;
const SEAM = `${COORD} uniform sampler2D uH,uNext;out vec4 o;void main(){vec2 p=wpos();vec4 h=texelFetch(uH,ivec2(gl_FragCoord.xy),0);float ed=max(abs(p.x),abs(p.y));h.x=mix(h.x,texture(uNext,wuv(p,uSize*4.,2048.)).x,smoothstep(uSize*.5-900.,uSize*.5-uSize/uN*1.5,ed));o=h;}`;
const ROADS = `uniform sampler2D uH,uRes;uniform float uSize,uN;out vec4 o;void main(){vec2 p=texelFetch(uRes,ivec2(gl_FragCoord.xy),0).xy;o=texture(uH,(p+uSize*.5)/uSize+.5/uN);}`;

export async function generate(ctx, mark) {
  const { track, renderer } = ctx, G = createGPU(renderer), { px, py, pz, n } = track.samples, V = v => ({ value: v });
  const anch = []; for (let j = 0; j < n; j += 60) anch.push(px[j], pz[j], py[j], 30);
  for (let i = 0; i < AXIS.length - 1; i++) { const a = AXIS[i], b = AXIS[i + 1], m = Math.max(1, Math.round(Math.hypot(a[0] - b[0], a[1] - b[1]) / 220)); for (let k = 0; k < Math.min(m, 10); k++) { const t = k / Math.min(m, 10); anch.push(...a.map((v, c) => v + (b[c] - v) * t)); } }
  const poly = []; for (let j = 0; j < n; j += 40) poly.push(px[j], pz[j], 1, 0); poly.push(px[n - 1], pz[n - 1], 1, 0); for (const p of POLY_TAIL) poly.push(p[0], p[1], 0, 0);
  const uAnch = V(G.data(new Float32Array(anch), anch.length / 4, 1)), uPoly = V(G.data(new Float32Array(poly), poly.length / 4, 1));
  const rs = []; for (let j = 0; j < n; j += 8) rs.push(j); const resArr = new Float32Array(rs.length * 4); rs.forEach((j, i) => { resArr[i * 4] = px[j]; resArr[i * 4 + 1] = pz[j]; }); const resTex = G.data(resArr, rs.length, 1);
  const fieldM = G.mat(FIELD, { uSize: V(0), uN: V(512), uAnch, uPoly }), baseM = G.mat(BASE, { uSize: V(0), uN: V(0), uField: V(null) }), gulM = G.mat(GULLY, { uSize: V(0), uN: V(0), uBase: V(null), uBN: V(1024), uL: V(600), uA: V(100), uO: V(5) });
  const base = (S, N, L, A, O) => { const fld = G.target(512), b = G.target(1024), g = G.target(N, N, { keep: true }); fieldM.uniforms.uSize.value = S; G.run(fieldM, fld); let u = baseM.uniforms; u.uSize.value = S; u.uN.value = 1024; u.uField.value = fld.texture; G.run(baseM, b); u = gulM.uniforms; u.uSize.value = S; u.uN.value = N; u.uBase.value = b.texture; u.uL.value = L; u.uA.value = A; u.uO.value = O; G.run(gulM, g); return g; };
  const far = base(65536, 2048, 1500, 260, 5), mid0 = base(16384, 2048, 760, 170, 6), near0 = base(8192, 1024, 760, 170, 5);
  const mid = G.target(2048, 2048, { keep: true }); G.run(G.mat(SEAM, { uSize: V(16384), uN: V(2048), uH: V(mid0.texture), uNext: V(far.texture) }), mid);
  mark?.('macro');
  // residual 1
  const roadRT = G.target(rs.length, 1), roadM = G.mat(ROADS, { uSize: V(8192), uN: V(1024), uH: V(near0.texture), uRes: V(resTex) }), resM = G.mat(RESID, { uSize: V(8192), uN: V(1024), uHN: V(1024), uH: V(near0.texture), uRes: V(resTex), uFall: V(1100) });
  const residual = async (tex, N, win) => { roadM.uniforms.uH.value = tex; roadM.uniforms.uN.value = N; G.run(roadM, roadRT); const h = await G.read(roadRT); const e = rs.map((j, i) => py[j] - .3 - h[i * 4]); let mx = 0; e.forEach((v, i) => { let a = 0, c = 0; for (let k = -win; k <= win; k++) if (e[i + k] !== undefined) { a += e[i + k]; c++; } resArr[i * 4 + 2] = a / c; mx = Math.max(mx, Math.abs(v)); }); resTex.needsUpdate = true; return mx; };
  const r1 = await residual(near0.texture, 1024, 2), h1 = G.target(1024); G.run(resM, h1);
  mark?.('residual');
  // hydraulic erosion
  let A = G.target(1024, 1024, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), B = A.clone(), FA = A.clone(), FB = A.clone(); const soft = G.target(1024); for (const t of [B, FA, FB]) t.texture.type = THREE.FloatType;
  G.run(G.mat(SIMIN, { uSize: V(8192), uN: V(1024), uH: V(h1.texture) }), A); G.run(G.mat(SOFT, { uSize: V(8192), uN: V(1024), uH: V(h1.texture) }), soft); G.run(G.mat('out vec4 o;void main(){o=vec4(0);}'), FA);
  const fM = G.mat(FLUX, { uS: V(null), uF: V(null) }), sM = G.mat(STEP, { uS: V(null), uF: V(null), uM: V(soft.texture), uRain: V(.012) }); const ITER = 340;
  for (let i = 0; i < ITER; i++) { fM.uniforms.uS.value = A.texture; fM.uniforms.uF.value = FA.texture; G.run(fM, FB); [FA, FB] = [FB, FA]; sM.uniforms.uS.value = A.texture; sM.uniforms.uF.value = FA.texture; sM.uniforms.uRain.value = i < ITER - 50 ? .012 : 0; G.run(sM, B); [A, B] = [B, A]; if (i % 60 === 59) await new Promise(r => setTimeout(r)); }
  const simOut = G.target(1024); G.run(G.mat('uniform sampler2D uS;out vec4 o;void main(){o=texelFetch(uS,ivec2(gl_FragCoord.xy),0);}', { uS: V(A.texture) }), simOut);
  mark?.('erosion');
  const fin = G.target(2048), fin2 = G.target(2048); const finM = G.mat(FINAL, { uSize: V(8192), uN: V(2048), uSim: V(simOut.texture), uBase: V(h1.texture), uNext: V(mid.texture) }); G.run(finM, fin);
  const r2 = await residual(fin.texture, 2048, 1);
  // carry road distance in z for the residual gate, lake distance in w
  const pack = G.target(2048); G.run(G.mat(`${COORD} uniform sampler2D uH,uB;out vec4 o;void main(){vec4 h=texelFetch(uH,ivec2(gl_FragCoord.xy),0);o=vec4(h.x,h.y,texture(uB,wuv(wpos(),uSize,1024.)).z,h.z);}`, { uSize: V(8192), uN: V(2048), uH: V(fin.texture), uB: V(h1.texture) }), pack);
  resM.uniforms.uN.value = 2048; resM.uniforms.uHN.value = 2048; resM.uniforms.uH.value = pack.texture; resM.uniforms.uFall.value = 170; G.run(resM, fin2);
  const pk = G.mat('uniform sampler2D t;uniform int c;out vec4 o;void main(){ivec2 i=ivec2(gl_FragCoord.xy)*2;o=vec4(texelFetch(t,i,0)[c],texelFetch(t,i+ivec2(1,0),0)[c],texelFetch(t,i+ivec2(0,1),0)[c],texelFetch(t,i+ivec2(1,1),0)[c]);}', { t: V(null), c: V(0) });
  const grab = async (tex, c) => { const rt = G.target(1024, 1024, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); pk.uniforms.t.value = tex; pk.uniforms.c.value = c; G.run(pk, rt); const a = await G.read(rt), o = new Float32Array(2048 * 2048); for (let j = 0, k = 0; j < 1024; j++) { let q = j * 4096; for (let i = 0; i < 1024; i++, k += 4, q += 2) { o[q] = a[k]; o[q + 1] = a[k + 1]; o[q + 2048] = a[k + 2]; o[q + 2049] = a[k + 3]; } } return o; };
  const [h0, dep, hm, hf] = await Promise.all([grab(fin2.texture, 0), grab(fin2.texture, 1), grab(mid.texture, 0), grab(far.texture, 0)]), H = [h0, hm, hf];
  mark?.('readback');
  for (const t of [far, mid0, near0, mid]) t.dispose();
  G.dispose(); return { H, dep, r1, r2 };
}
