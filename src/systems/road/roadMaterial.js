import * as THREE from 'three';
import { patchMaterial } from '../../core/patch.js';
/* Asphalt hero material. Everything is evaluated in road space (d,s) so nothing can swim or tile visibly:
   stochastic aggregate detail + per-24 m damage strips + analytic, box-filtered markings. `decal:true` = extra painted symbols on the same asphalt. */
export function makeRoadMaterial(tex, ctx, { decal = null } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  if (decal) { m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -4; m.defines.DECAL = 1; }
  const U = { tAsph: { value: tex.asphalt }, tGround: { value: tex.ground }, tNoise: { value: tex.noise }, tDmg: { value: tex.damage }, tDecal: { value: decal } };
  patchMaterial(m, decal ? 'road-decal' : 'road-asphalt', sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
attribute vec4 aRoad; attribute vec4 aZone; attribute vec4 aZone2; attribute vec3 aT; varying highp vec4 vRoad; varying vec4 vZone; varying vec4 vZone2; varying vec3 vTanV;
#ifdef DECAL
attribute vec3 aDecal; varying vec3 vDecal;
#endif`).replace('#include <begin_vertex>', `#include <begin_vertex>
vRoad=aRoad; vZone=aZone; vZone2=aZone2; vTanV=normalMatrix*aT;
#ifdef DECAL
vDecal=aDecal;
#endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying highp vec4 vRoad; varying vec4 vZone; varying vec4 vZone2; varying vec3 vTanV;
uniform sampler2D tAsph, tNoise; uniform mediump sampler2DArray tGround, tDmg;
#ifdef DECAL
varying vec3 vDecal; uniform sampler2D tDecal;
#endif
float rdH(float n){ return fract(sin(n*12.9898+4.1)*43758.5453); }
float rdLine(float x,float w,float F){ return clamp((x+w)/F+.5,0.,1.)-clamp((x-w)/F+.5,0.,1.); }
vec4 rdStoch(vec2 uv,vec2 dx,vec2 dy,float k){ float l=k*9.,i=floor(l),f=fract(l); vec2 a=sin(vec2(3.,7.)*i),b=sin(vec2(3.,7.)*(i+1.)); vec4 A=textureGrad(tAsph,uv+a,dx,dy); float t=smoothstep(.3,.7,f); if(t<.002) return A; vec4 B=textureGrad(tAsph,uv+b,dx,dy); return mix(A,B,smoothstep(.0,1.,t+(B.a-A.a)*.5*(1.-abs(2.*t-1.)))); }
vec3 rdN; float rdRough, rdAO; vec3 rdGlow;`)
    .replace('#include <map_fragment>', `
{ float sL=vRoad.x, d=vRoad.y, hw=vRoad.z, S=vRoad.x+vRoad.w; vec2 p=vec2(d,sL); vec2 dx=dFdx(p), dy=dFdy(p);
  float Fd=max(length(vec2(dx.x,dy.x)),.003), Fs=max(length(vec2(dx.y,dy.y)),.003), foot=max(Fd,Fs); float near=1.-smoothstep(.012,.10,foot);
  float ad=abs(d), age=vZone2.x, vill=vZone.w; vec4 nA=texture2D(tNoise,p/32.), nB=texture2D(tNoise,p.yx/6.+.37), nC=texture2D(tNoise,p/1.2), nL=texture2D(tNoise,vec2(d*.35,S)/97.);
  // --- aggregate
  vec4 ag=rdStoch(p/1.5,dx/1.5,dy/1.5,nB.b*.6+nA.b*.4); vec2 nrm=(ag.yz*2.-1.); float lum=ag.x, hgt=ag.a;
  // --- wheel paths: polished, darker binder squeezed up, less relief
  float w1=ad-1.02-.05*(nA.g-.5), w2=ad-2.52-.05*(nA.r-.5); float wp=exp(-w1*w1*9.)+exp(-w2*w2*9.); wp=clamp(wp*(.55+.7*nL.r),0.,1.);
  vec3 base=mix(vec3(.018,.0182,.019),vec3(.205,.200,.190),lum*lum*1.15); vec3 oldc=base*vec3(1.26,1.24,1.19)+vec3(.016,.0155,.014), newc=base*vec3(.40,.41,.43)+vec3(.004);
  vec3 col=mix(newc,oldc,smoothstep(0.,1.,age)); col*=.78+.30*nA.r+.22*nB.g*nL.g; col*=1.-wp*mix(.10,.24,age); col*=1.+.10*(1.-smoothstep(.0,.9,ad))*age;
  float rough=mix(.80,.93,hgt)-wp*.10; float ns=mix(1.,.62,wp);
  // --- cracks, crack sealing, stains
  float seg=floor(S/24.); float hsh=rdH(seg), h2=rdH(seg+91.); float fl=h2<.5?-1.:1.; vec3 du=vec3(d*fl/10.+.5,(S-seg*24.)/24.,floor(hsh*5.999)); vec2 gx=vec2(dx.x*fl/10.,dx.y/24.), gy=vec2(dy.x*fl/10.,dy.y/24.);
  float amt=smoothstep(.28,.62,age); vec3 dm=textureGrad(tDmg,du,gx,gy).rgb; dm.xy*=amt;
  float joint=abs(d-.02-.10*(nB.r-.5)-.05*(nC.r-.5)); dm.x=max(dm.x,(1.-joint/.05)*step(.5,nL.b+.15*nB.b)*amt*step(0.,.05-joint));
  float crw=.95-.17*nC.b*nB.r; float cr=smoothstep(crw-.12,crw+.05,dm.x+(hgt-.5)*.10); cr*=near*.85+.15; float halo=smoothstep(.1,.9,dm.x);
  float tar=smoothstep(.30,.46,dm.y+(nC.g-.5)*.28+(hgt-.5)*.08);
  float st=dm.z*smoothstep(.28,.62,nC.b*.55+nB.r*.25+dm.z*.22)*(1.-vill*.4); col*=1.-.62*smoothstep(.05,.95,st); rough-=.24*smoothstep(.4,1.,st);
  // --- rectangular reinstatement patches with sealed seams (analytic)
  { float ps=floor(S/48.), a=rdH(ps*1.7+3.), b=rdH(ps*2.3+5.), c=rdH(ps*3.1+7.); if(a>.45&&age>.3){ vec2 pc=vec2((b<.5?-1.:1.)*(1.0+1.1*c),10.+28.*b), hs=vec2(.45+.85*c,1.2+7.*a*c*c+1.2*b); vec2 q=abs(vec2(d,S-ps*48.)-pc)-hs+(nB.rg-.5)*.03; float pd=length(max(q,0.))+min(max(q.x,q.y),0.); float in_=1.-smoothstep(-.004,.004+Fd,pd); 
      vec3 pcol=mix(newc,oldc,.18+.35*c); col=mix(col,pcol*(.86+.3*nB.g),in_); cr*=1.-in_; tar*=1.-in_; float seam=rdLine(abs(pd+.0)-.0,.035+.02*(nC.r-.5),max(foot*.6,.006)); tar=max(tar,seam*step(.35,nC.b+.45)); } }
  col*=1.-.28*halo*(1.-tar)*near; col=mix(col,vec3(.013,.0125,.012),cr*.85); nrm*=1.-cr; rough=mix(rough,1.,cr);
  col=mix(col,vec3(.0135,.0135,.0145)*(.8+.5*nC.g)+vec3(.02)*lum*(1.-near*.4),tar*.95); rough=mix(rough,.52+.2*nC.r+.12*hgt,tar); ns*=1.-.72*tar;
  // --- skid marks (hairpins + occasional panic braking)
  float sk=0.; if(vZone.z>.01){ for(int i=0;i<6;i++){ float fi=float(i); float ln=floor(S/70.)*7.+fi; float c0=(rdH(ln)-.5)*2.; float off=c0*2.6+.9*sin(S*(.035+.03*rdH(ln+3.))+rdH(ln+9.)*6.28)*rdH(ln+5.); float gate=smoothstep(.35,.6,sin(S*(.05+.06*rdH(ln+1.))+rdH(ln+2.)*6.28)*.5+.5); float e1=rdLine(d-off,.085,max(Fd,.03)), e2=rdLine(d-off-1.45,.085,max(Fd,.03)); sk=max(sk,(e1*.95+e2*.75)*gate*(.35+.65*rdH(ln+7.))); } sk*=vZone.z*(.55+.6*nC.g); }
  { float ps=floor(S/64.), a=rdH(ps*5.1+1.); if(a>.80){ float o=rdH(ps+.5)<.5?-1.75:1.75, q=S-ps*64., L0=8.+20.*rdH(ps+.7); float g=smoothstep(L0,L0+3.,q)*(1.-smoothstep(L0+14.,L0+22.+9.*a,q)); float w=.12*sin(q*.11); sk=max(sk,g*(rdLine(abs(d-o-w)-.72,.095,max(Fd,.02)))*(.5+.5*nC.r)); } }
  col*=1.-.74*clamp(sk,0.,1.)*mix(.55,1.,hgt); rough-=.14*sk;
  // --- paint
  float F=max(Fd,.004); float wearN=nB.r*.5+texture2D(tNoise,vec2(d/1.2+sL/32.,sL/3.2)).r*.3+nA.g*.35; float paint=0., wearA=.0; vec3 pc=vec3(.60,.59,.555);
  { float wd=(nC.b-.5)*.008*near; float ds=mod(sL,12.); float np=vZone.x; float dash= np>.75?1.: np>.25? rdLine(mod(sL,8.)-4.,2.75,max(Fs,.01)) : rdLine(ds-6.,3.,max(Fs,.01));
    float cl=rdLine(d+wd,.066,F)*dash; float ed=rdLine(ad-(hw-.26)+wd,.075,F)*(1.-step(1e4,S)); paint=max(cl,ed); wearA=.30*smoothstep(.35,.0,abs(ad-(hw-.26)))*0.; }
#ifdef DECAL
  { float mk=texture2D(tDecal,vDecal.xy).r; paint=smoothstep(.5-.5*near-.02,.5+.5*near+.02,mk)*step(.02,mk); if(mk<.02) discard; pc=mix(pc,vec3(.68,.40,.035),vDecal.z); }
#endif
  float worn=smoothstep(.0,.16,wearN+.30*(1.-hgt)*near+.12-mix(.38,.62,age*.7+.3*wp)*(.62+.7*nL.g)); float pk=paint*mix(.25,1.,worn); pk*=1.-cr*.9; pk*=1.-tar*.75;
  float edgeB=near*clamp(paint*(1.-paint)*4.,0.,1.); vec3 pcc=pc*(.74+.26*nB.g)*(.86+.2*lum); pcc=mix(pcc,pcc*vec3(.62,.60,.56),smoothstep(.35,.9,nC.g*nA.b*1.6+sk*.8)); pcc*=1.-.30*st;
  col=mix(col,pcc,pk); col*=1.-.25*edgeB; rough=mix(rough,.56+.16*hgt,pk); ns*=1.-.42*pk; nrm.x+=edgeB*.0;
  // --- crumbling edge into gravel / granite setts gutter in the village
  float e=ad-hw+ (nC.r-.5)*.13*(1.-vill)+(nB.g-.5)*.26*(1.-vill)-.03; float am=1.-smoothstep(-.012-F,.012+F,e+(hgt-.55)*.05*near); float dustW=smoothstep(-.95,.05,e)*(1.-vill*.7);
  vec3 dust=vec3(.265,.235,.19); float du1=dustW*dustW*(.35+.9*nB.b*nC.r)*(1.-pk*.55); col=mix(col,dust*(.7+.4*lum),clamp(du1*.62,0.,.75)); rough=mix(rough,.95,du1*.7);
#ifndef DECAL
  if(am<.999){ float ly=step(.5,vill); vec2 gu=vill>.5? p.yx/1.5 : p/1.5; vec2 ggx=vill>.5?dx.yx/1.5:dx/1.5, ggy=vill>.5?dy.yx/1.5:dy/1.5; vec4 g1=textureGrad(tGround,vec3(gu,ly),ggx,ggy);
    if(vill<.5){ vec4 g2=textureGrad(tGround,vec3(gu.yx*.77+.31,ly),ggx.yx*.77,ggy.yx*.77); g1=mix(g1,vec4(g2.x,g2.zy,g2.w),smoothstep(.42,.58,nB.b)); }
    vec3 gc=mix(vec3(.05,.045,.04),vec3(.40,.375,.335),g1.x*g1.x)*(vill>.5?.62:.86); float soil=(1.-vill)*smoothstep(.42,.70,nB.r*.55+nC.g*.3+smoothstep(.25,1.1,e)*.42); gc=mix(gc,mix(vec3(.075,.056,.036),vec3(.20,.155,.105),nC.r)*(.55+.8*g1.x),soil*.75);
    vec2 gn=(g1.yz*2.-1.); if(vill>.5) gn=gn.yx; float lip=smoothstep(.10,.0,e)*(1.-vill); gc*=1.-.62*lip; col=mix(gc,col,am); nrm=mix(gn*1.15,nrm*ns,am); ns=1.; rough=mix(.93-.12*vill,rough,am); hgt=mix(g1.w,hgt,am); }
  // granite kerb strip flush with the setts
  if(vill>.5){ float kb=rdLine(ad-hw-.07,.075,F); float kj=1.-rdLine(mod(sL,1.)-.5,.494,max(Fs,.006)); col=mix(col,vec3(.20,.195,.185)*(.6+.7*nC.g)*(1.-.6*kj),kb); nrm*=1.-.6*kb; }
#endif
  // --- melt water: film flows down the camber in streaks, ponds in the recesses, dries on the wheel paths
  float wz=vZone.y; float wet=0.; if(wz>.01){ float fn=texture2D(tNoise,vec2(d/21.+sL/96.,sL/48.)).r*.62+texture2D(tNoise,vec2(d/9.6,sL/24.)+.2).g*.38; wet=smoothstep(1.02-wz,1.02-wz+.16,fn+.05*(nC.r-.5)); wet*=1.-.35*wp; wet*=mix(.30,1.,am); }
  float film=wet*smoothstep(1.05,.35,hgt-wet*.55); col*=mix(vec3(1.),vec3(.40,.415,.44),wet*(1.-.45*pk)); rough=mix(rough,mix(.46,.13,film),wet); ns*=1.-.86*film*wet; 
  // far field: no sparkle
  rough=clamp(rough+smoothstep(.01,.2,foot)*.05*(1.-wet),.07,1.); nrm*=ns*mix(.28,1.15,near);
  rdN=vec3(nrm,1.); rdRough=rough; rdAO=(1.-vZone2.y)*mix(1.,.72+.28*smoothstep(.15,.7,hgt),near*(1.-wet)); 
  // gallery ceiling lamps, period 12 m on the crown of the lane
  rdGlow=vec3(0.); if(vZone2.y>.02){ float q=mod(S-vZone2.z*0.,12.)-6.; float r2=q*q+d*d; float I=1./(1.+r2/12.); rdGlow=vec3(1.,.70,.36)*I*I*1.1*smoothstep(.0,.35,vZone2.y)*col; }
  diffuseColor.rgb=col; }`)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=rdRough;')
    .replace('#include <normal_fragment_maps>', `{ vec3 T=normalize(vTanV-normal*dot(vTanV,normal)); vec3 R=cross(T,normal); normal=normalize(R*rdN.x+T*rdN.y+normal*rdN.z); }`)
    .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=rdGlow;')
    .replace('#include <aomap_fragment>', `#include <aomap_fragment>
reflectedLight.indirectDiffuse*=rdAO; reflectedLight.indirectSpecular*=mix(1.,rdAO,.8);`);
  });
  return m;
}
