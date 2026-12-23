import * as THREE from 'three';
import { makeRT, passMaterial, runPass, macrotask } from './pass.js';
import { ATMO_GLSL } from './atmosphere.js';
/* Ray-marched cumulus + cirrus, rendered into a sky panorama a few tiles per frame. Three panoramas rotate: the dome cross-fades
   prev -> cur while the third is being built, so the drift is perfectly smooth and the cost per frame is one small tile. */
const NOISE = /* glsl */`precision highp float; in vec2 vUv; out vec4 o; uniform float z;
uvec3 pcg(uvec3 v){ v=v*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; return v; }
vec3 h3(ivec3 p, int f){ p=(p%f+f)%f; return vec3(pcg(uvec3(p)+uvec3(f*17)))/4294967295.; }
float worley(vec3 p, int f){ p*=float(f); ivec3 i=ivec3(floor(p)); vec3 r=fract(p); float d=1.; for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int k=-1;k<=1;k++){ ivec3 c=ivec3(x,y,k); vec3 q=vec3(c)+h3(i+c,f)-r; d=min(d,dot(q,q)); } return 1.-sqrt(d); }
float gn(vec3 p, int f){ p*=float(f); ivec3 i=ivec3(floor(p)); vec3 r=fract(p), u=r*r*r*(r*(r*6.-15.)+10.); float v=0.; for(int k=0;k<8;k++){ ivec3 c=ivec3(k&1,(k>>1)&1,k>>2); vec3 fc=vec3(c), w=mix(1.-u,u,fc); v+=w.x*w.y*w.z*dot(h3(i+c,f)*2.-1.,r-fc); } return v; }
void main(){ vec3 p=vec3(vUv,z); float pf=0.,a=.5; int f=4; for(int i=0;i<5;i++){ pf+=a*gn(p,f); f*=2; a*=.55; } pf=clamp(pf*1.15+.5,0.,1.);
 float w1=worley(p,4),w2=worley(p,8),w3=worley(p,16),w4=worley(p,32); float wf=w1*.625+w2*.25+w3*.125;
 float pw=clamp((pf-(wf-1.)*.0-(1.-wf)*.75)/(1.-(1.-wf)*.75),0.,1.);
 o=vec4(pw, wf, w2*.6+w3*.28+w4*.12, pf); }`;

const PANO = /* glsl */`precision highp float; precision highp sampler3D; in vec2 vUv; out vec4 o;
${ATMO_GLSL}
uniform sampler3D tN; uniform vec2 drift; uniform vec3 skyMean, groundL;
const float RG=6371000., B=2350., TT=4500., O=900.;
float sph(float mu, float h){ float r=RG+O, R=RG+h; return -r*mu+sqrt(r*r*mu*mu+R*R-r*r); }
float hgt(vec3 p){ return p.y + dot(p.xz,p.xz)/(2.*RG); }
float rm(float x,float a,float b){ return clamp((x-a)/(b-a),0.,1.); }
vec2 weather(vec2 q){ vec2 w=q+drift; float a=textureLod(tN,vec3(w/27000.,.13),0.).a, b=textureLod(tN,vec3(w/12500.,.57),0.).a; float n=a*.55+b*.45;
  float dist=length(q); vec2 sp=atmoSunDir.xz/atmoSunDir.y*(3000.-O); float hole=smoothstep(4200.,900.,length((q-sp)*vec2(1.,1.)));       // keep the sun itself mostly clear
  float cov=n-.455+smoothstep(3000.,9000.,dist)*.02-smoothstep(16000.,40000.,dist)*.045-hole*.22-smoothstep(3500.,0.,dist)*.06; return vec2(cov, b); }
float dens(vec3 p, vec2 w, bool fine){ float al=hgt(p), h=(al-B)/(TT-B); if(h<=0.||h>=1.) return 0.; float c=smoothstep(.01,.14,w.x); if(c<=0.) return 0.;
  float top=mix(.17,1.,smoothstep(.03,.24,w.x))*mix(.75,1.05,w.y); float r=h/max(top,.05), pr=smoothstep(0.,.03,h)*(1.-smoothstep(.45,1.,r)); if(pr<=0.) return 0.; float th=1.-mix(.12,.85,c)+r*r*.10; if(pr*1.25<th) return 0.;
  vec3 q=p; q.y*=.8; q.xz+=drift+h*vec2(260.,110.); vec4 n=textureLod(tN,q/7800.,0.); float bl=textureLod(tN,(p+vec3(drift.x,0,drift.y)).xzy/2100.+.3,0.).g; float s=n.r*.70+n.g*.40; s+=(bl-.55)*.34*(bl>.55?smoothstep(th-.02,th+.22,s*pr):1.);
  float d=rm(s*pr, th, 1.); if(d<=0.) return 0.;
  if(fine){ vec3 w2=textureLod(tN,(p+vec3(drift.x,0,drift.y)).xzy/1500.+.3,0.).rgb; float e=w2.g*.6+w2.b*.4;                     // billows: cauliflower tops, wispy bases
    float e2=textureLod(tN,(p+vec3(drift.x,0,drift.y))/430.,0.).g; e=e*.68+e2*.32; e=mix(1.-e,e,smoothstep(.0,.16,h)); d=rm(d,((1.-e)*.6+.16*(1.-smoothstep(.15,.7,c))+.05)*(1.-smoothstep(.25,.9,d)*.5),1.); }
  return d*mix(.4,1.,smoothstep(0.,.3,d))*mix(.55,1.3,h)*3.; }
float hg(float c,float g){ return atmoHG(c,g); }
void main(){ float az=vUv.x*6.28318531, el=1.5707963*pow(vUv.y,1.7); vec3 d=vec3(cos(az)*cos(el),sin(el),sin(az)*cos(el)); vec3 cam=vec3(0,O,0), L=vec3(0); float T=1.; float c=dot(d,atmoSunDir);
  float ign=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float t0=sph(d.y,B), t1=min(sph(d.y,TT),t0+26000.); 
  if(t0<75000.){ float base=max((t1-t0)/float(STEPS),26.), t=t0+base*ign*.35; vec3 sunE=atmoSunE*1.1; float md=0.,mw=0.; bool in_=false; float gap=0.; const float SG=.042;
    for(int i=0;i<STEPS*3;i++){ if(t>t1||T<.012) break; vec3 p=cam+d*t; vec2 w=weather(p.xz); if(w.x<=.01){ if(in_){ in_=false; gap=0.; } t+=base*1.35; continue; } float s=dens(p,w,in_);
      if(!in_&&s>0.){ in_=true; t=max(t0,t-base*1.2); continue; }                    // coarse hit: back up and refine, so edges are crisp and noise free
      if(in_&&s<=0.){ gap+=1.; t+=base*.4; if(gap>7.){ in_=false; gap=0.; } continue; }
      if(s>0.){ gap=0.; float ds=min(base*mix(.4,1.,smoothstep(1.,.5,T)),130.); s*=SG; float od=0.; float l=28.,a=0.; for(int j=0;j<LSTEPS;j++){ vec3 q=p+atmoSunDir*(a+l*.5); od+=dens(q,j<3?w:weather(q.xz),j<1)*l*(j<1?1.:.5); a+=l; l*=1.85; } od*=SG;
        float h=clamp((hgt(p)-B)/(TT-B),0.,1.), ph=0., A=1., b=1., g=1.; for(int k=0;k<4;k++){ ph+=A*exp(-od*b)*mix(hg(c,-.25*g),hg(c,.82*g),.62); A*=.54; b*=.36; g*=.6; }
        float pw=1.-exp(-s*150.-od*.7); vec3 S=sunE*ph*mix(1.,pw*1.3,.5)*3.3 + mix(groundL*.8+skyMean*.35,skyMean*1.25,.1+.9*h)*(.35+.65*exp(-od*.10));
        float tr=exp(-s*ds); L+=T*S*(1.-tr); md+=t*T*(1.-tr); mw+=T*(1.-tr); T*=tr; t+=ds; }
      else t+=base*1.35; }
    if(mw>0.){ vec3 aT,aS; md/=mw; atmoSegment(cam,cam+d*md*vec3(1,.55,1),aT,aS); float f=smoothstep(72000.,28000.,t0)*mix(.55,1.,smoothstep(.0,.09,d.y)); L=(L*aT+aS*(1.-T))*f; T=mix(1.,T,f); } }
  // cirrus at 9.5 km: warped, wind-combed fibres
  float tc=sph(d.y,9500.); vec2 q=(d.xz*tc+drift*2.2)/1000.; if(tc<190000.){ q=mat2(.86,.5,-.5,.86)*q; vec2 wv=textureLod(tN,vec3(q/95.,.2),0.).ra-.5; vec2 k=q+wv*5.; float m=textureLod(tN,vec3(k/120.,.71),0.).a; float n=textureLod(tN,vec3(k.x/52.,k.y/13.,.4),0.).a*.6+textureLod(tN,vec3(k.x/19.,k.y/4.6+wv.x*.9,.8),0.).a*.4;
    float ci=smoothstep(.44,.72,m)*smoothstep(.38,.78,n); ci*=smoothstep(.02,.16,d.y)*.42; vec3 cl=atmoSunE*(mix(hg(c,.0),hg(c,.72),.45)*2.6+.24)+skyMean*.8; vec3 aT,aS; atmoSegment(cam,cam+d*min(tc,40000.)*vec3(1,.4,1),aT,aS); float A=ci*.62; L+=T*A*(cl*aT+aS*.6); T*=1.-A; }
  o=vec4(min(L,vec3(9.)),T); }`;

export const CLOUD_SAMPLE = /* glsl */`
uniform sampler2D atmoCloudA, atmoCloudB; uniform float atmoCloudMix;
/* rgb = cloud radiance, a = transmittance to the sky behind */
vec4 atmoClouds(vec3 dir){ if(dir.y<=0.) return vec4(0,0,0,1); vec2 uv=vec2(atan(dir.z,dir.x)*.159154943, pow(asin(min(dir.y,1.))*.636619772,1./1.7)); vec4 c=mix(textureLod(atmoCloudA,uv,0.),textureLod(atmoCloudB,uv,0.),atmoCloudMix); return mix(vec4(0,0,0,1),c,smoothstep(0.,.012,dir.y)); }
vec3 atmoSkyClouds(vec3 dir){ vec4 c=atmoClouds(dir); return atmoSky(dir)*c.a+c.rgb; }
`;

export async function createClouds(ctx, atmo) {
  const { renderer, quality } = ctx, q = quality.clouds ?? 1, N = 128;
  const n3 = new THREE.WebGL3DRenderTarget(N, N, N, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
  n3.texture.wrapR = THREE.RepeatWrapping;
  const nm = passMaterial(NOISE, { z: { value: 0 } }); for (let i = 0; i < N; i++) { nm.uniforms.z.value = (i + .5) / N; runPass(renderer, nm, n3, i); } nm.dispose(); await macrotask();
  const W = q > .8 ? 4096 : q > .6 ? 3072 : 2048, H = W / 4, TX = 32, TY = 8, TILES = TX * TY, tw = W / TX, th = H / TY;
  const rts = [0, 1, 2].map(() => makeRT(W, H, { wrapS: THREE.RepeatWrapping }));
  const drift = new THREE.Vector2(3000, 17000), wind = new THREE.Vector2(4, 1.8);
  const mat = passMaterial(PANO, { ...atmo.uniforms, tN: { value: n3.texture }, drift: { value: drift.clone() }, skyMean: { value: atmo.skyMean }, groundL: { value: atmo.groundRadiance } }, { STEPS: q > .8 ? 84 : q > .6 ? 56 : 44, LSTEPS: 6 });
  const tile = [0, 0, tw, th];
  const draw = (rt, i) => { tile[0] = (i * 13 % TX) * tw; tile[1] = (i / TX | 0) * th; runPass(renderer, mat, rt, 0, tile); };
  for (let i = 0; i < TILES; i++) { draw(rts[0], i); if (i % 32 === 31) { renderer.getContext().flush(); await macrotask(); } }
  const uniforms = { atmoCloudA: { value: rts[0].texture }, atmoCloudB: { value: rts[0].texture }, atmoCloudMix: { value: 0 } };
  let a = 0, b = 0, c = 1, k = 0, t0 = 0;
  return { uniforms, noise: n3.texture, drift, target: rts,
    update(time) { if (k === 0) { mat.uniforms.drift.value.set(drift.x + wind.x * time, drift.y + wind.y * time); }
      draw(rts[c], k); k++; uniforms.atmoCloudMix.value = a === b ? 0 : k / TILES;
      if (k === TILES) { k = 0; const free = a === b ? 2 : a; a = b; b = c; c = free; uniforms.atmoCloudA.value = rts[a].texture; uniforms.atmoCloudB.value = rts[b].texture; uniforms.atmoCloudMix.value = 0; } } };
}
