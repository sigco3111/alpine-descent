import * as THREE from 'three';
import { patchMaterial } from '../../core/patch.js';
import { HEIGHT_GLSL, NODE_GLSL } from './mesh.js';
import { TS, AP } from './field.js';
import { createTextures } from './textures.js';
import { WATER_Y } from './layout.js';
const FRAG = (F, low, near) => /* glsl */`
varying vec3 vW;precision highp sampler2DArray;uniform sampler2DArray tNrm,tBio,tAlb,tDet;uniform highp sampler2D tAtN,tIdx;uniform vec3 uCamT,uSunD;uniform float uHaveLight;
vec4 tnG,tbG;float tuL,tSp,tNear;float tSnow,tGrassy,tVis,tAO,tRough,tFoot;vec3 tN;
void tArr(vec2 p,vec2 dx,vec2 dy){float m=max(abs(p.x),abs(p.y));vec3 c;float s;if(m<4070.){s=8192.;c.z=0.;}else if(m<8150.){s=16384.;c.z=1.;}else{s=65536.;c.z=2.;}tuL=c.z;c.xy=p/s+.5+.5/2048.;tnG=textureGrad(tNrm,c,dx/s,dy/s);tbG=textureGrad(tBio,c,dx/s,dy/s);}
vec4 nz(vec2 u,vec2 dx,vec2 dy,float s){return textureGrad(tAlb,vec3(u*s,9.),dx*s,dy*s);}
struct Mt{vec3 c;float h;vec2 n;float r,ao;};
// two-tap stochastic offset sampling hides repetition
Mt smp(float L,vec2 u,vec2 dx,vec2 dy,float k){float l=k*8.,i=floor(l),f=l-i;vec2 oa=sin(vec2(3.,7.)*i)*.5+vec2(i*.37),ob=sin(vec2(3.,7.)*(i+1.))*.5+vec2((i+1.)*.37);float w=tNear>.5?smoothstep(.4,.6,f):step(.5,f);bool nr=tNear>.5||L>7.5;vec4 a,d=vec4(.5,.5,.93,.9);if(w<.99){a=textureGrad(tAlb,vec3(u+oa,L),dx,dy);if(nr)d=textureGrad(tDet,vec3(u+oa,L),dx,dy);}
 if(w>.01){vec4 a2=textureGrad(tAlb,vec3(u+ob,L),dx,dy),d2=d;if(nr)d2=textureGrad(tDet,vec3(u+ob,L),dx,dy);if(w>=.99){a=a2;d=d2;}else{w=smoothstep(.3,.7,w+(a2.a-a.a)*.3);a=mix(a,a2,w);d=mix(d,d2,w);}}Mt m;m.c=a.rgb*a.rgb;m.h=a.a;m.n=d.xy*2.-1.;m.r=d.z;m.ao=d.w;return m;}
Mt smp1(float L,vec2 u,vec2 dx,vec2 dy){vec4 a=textureGrad(tAlb,vec3(u,L),dx,dy),d=textureGrad(tDet,vec3(u,L),dx,dy);Mt m;m.c=a.rgb*a.rgb;m.h=a.a;m.n=d.xy*2.-1.;m.r=d.z;m.ao=d.w;return m;}
vec4 tC;vec3 tNa;float tR,tA,tH_;
void add(inout float W,Mt m,vec3 nrm,float w){tC.rgb+=m.c*w;tNa+=nrm*w;tR+=m.r*w;tA+=m.ao*w;W+=w;}
void terrain(vec3 P){vec2 p=P.xz;vec3 dX=dFdx(P),dY=dFdy(P);vec2 dx=dX.xz,dy=dY.xz;float dist=distance(P,uCamT);tNear=step(dist,${near}.);tFoot=max(length(dX),length(dY));tArr(p,dx,dy);
 vec3 N=vec3(tnG.x,0.,tnG.y);N.y=sqrt(max(.02,1.-dot(N,N)));N=normalize(N);float rd=99.;tAO=mix(1.,tnG.z,uHaveLight>.5&&tuL<.5?.3:1.);
 ${low ? '' : `if(dist<420.&&max(abs(p.x),abs(p.y))<4080.){int t=int(texelFetch(tIdx,ivec2(floor((p+4096.)/64.)),0).x)-1;if(t>=0){vec2 q=vec2(t%${F.AW},t/${F.AW})*${TS}.+${AP}.5+mod(p+4096.,64.);vec4 a=textureLod(tAtN,q/vec2(${F.W}.,${F.AH}.),0.);float k=1.-smoothstep(250.,410.,dist);vec3 n2=vec3(a.x,0.,a.y);n2.y=sqrt(max(.02,1.-dot(n2,n2)));N=normalize(mix(N,n2,k));rd=mix(99.,a.z,k);tAO*=1.-clamp(a.w,0.,1.)*.5*k;}}`}
 float alt=P.y;vec4 m1=texture(tAlb,vec3(p/1370.,9.)),m2=texture(tAlb,vec3(p/211.,9.)),m3=texture(tAlb,vec3(p/29.,9.));float n1=m1.x*2.-1.,n2=m2.x*2.-1.,n3=m3.x*2.-1.;
 float slope=sqrt(max(0.,1.-N.y*N.y))/N.y;vec3 gN=N;if(dist<420.){gN=normalize(cross(dX,dY)+1e-9);gN*=sign(gN.y+1e-6);slope=max(slope,mix(slope,sqrt(max(0.,1.-gN.y*gN.y))/max(gN.y,.05),.75));gN=normalize(gN+N*.5);}
 float rk=tbG.x,sn=tbG.y,fo=tbG.z,sc=tbG.w;
 // sharpen biome edges with texture-scale noise
 rk=smoothstep(.28,.62,rk+(n3*.5+n2*.3)*.55);rk=max(rk,smoothstep(.66,.92,slope+n3*.24+n2*.16)*smoothstep(420.,250.,dist));
 sn=smoothstep(.34,.56,sn+(n3*.6+n2*.4)*.5);sn*=smoothstep(1.5,1.,slope);
 sc=smoothstep(.3,.62,sc+(n3*.5+n2*.5)*.6);sc=max(sc,smoothstep(1180.,1560.,alt+n1*260.+n2*120.));float far=smoothstep(260.,900.,dist);
 float beach=smoothstep(${WATER_Y + 1.7},${WATER_Y + .7},alt+n3*1.1)*step(max(abs(p.x),abs(p.y)),5000.);
 float road=1.-smoothstep(1.9,3.5,rd+n3*1.5+n2*.4);
 road*=smoothstep(1.15,.7,slope);float wf=(1.-smoothstep(.35,.7,fo+n3*.25));wf=1.-wf;
 float dry=smoothstep(-.05,.35,n1*.6+n2*.55+n3*.25+smoothstep(700.,1150.,alt)*.42-.12);
 float dirt=smoothstep(.34,.52,n2*.45+n3*.75+smoothstep(.45,.9,slope)*.3-.12)*(1.-far)+smoothstep(4.6,2.,rd+n3*2.)*.55;dirt=clamp(dirt,0.,1.);
 float W=0.;tC=vec4(0);tNa=vec3(0);tR=0.;tA=0.;float rest=1.;
 float wS=sn*(1.-road);rest-=wS;float wB=max(beach,road)*rest;rest-=wB;float wR=rk*rest;rest-=wR;float wSc=sc*rest;rest-=wSc;float wCan=wf*far*rest;float wFl=wf*(1.-far)*rest;rest-=wf*rest;float wDi=dirt*rest;rest-=wDi;float wDr=dry*rest;float wG=rest-wDr;
 float k=m3.y,det=1.-smoothstep(120.,420.,dist);
 #define FLAT(L,S,w0) if(w0>.04){float w=w0-.035;vec2 s=vec2(1./S);Mt m=smp(L,p*s,dx*s,dy*s,k);float ww=w*mix(1.,.25+m.h*1.5,det*.85);add(W,m,vec3(m.n.x,0.,m.n.y),ww);}
 FLAT(0.,2.9,wG) FLAT(1.,3.1,wDr) FLAT(2.,2.6,wFl) FLAT(3.,3.7,wDi) FLAT(7.,5.3,wS)
 if(wB>.012){vec2 s=vec2(road>beach?1./2.6:1./3.4);Mt m=smp(6.,p*s,dx*s,dy*s,k);add(W,m,vec3(m.n.x,0.,m.n.y),wB*(.3+m.h*1.4));}
 if(wSc>.012){float S=mix(5.5,24.,smoothstep(70.,500.,dist));vec2 s=vec2(dist>240.?1./23.:1./5.5);Mt m=smp(5.,p*s,dx*s,dy*s,k);if(dist>70.&&dist<=240.){s=vec2(1./23.);Mt b=smp(5.,p*s,dx*s,dy*s,k);float f=smoothstep(70.,240.,dist);m.c=mix(m.c,b.c,f);m.n=mix(m.n,b.n,f);m.ao=mix(m.ao,b.ao,f);}add(W,m,vec3(m.n.x,0.,m.n.y),wSc*(.25+m.h*1.5));}
 if(wCan>.012){vec2 s=vec2(1./118.);Mt m=smp(8.,p*s,dx*s,dy*s,m2.y);add(W,m,vec3(m.n.x,0.,m.n.y)*1.5,wCan);}
 if(wR>.012){ // rock: triplanar, octave chosen by distance so detail never runs out
  vec3 b=pow(abs(gN),vec3(5.));b=max(b-.2*(b.x+b.y+b.z),0.);b/=b.x+b.y+b.z;float lv=max(0.,log2(max(dist,1.)/38.)*.5),li=floor(lv),lf=smoothstep(.42,.58,lv-li);float s0=1./(7.*pow(4.,li));vec3 q=P;q.y+=n2*3.;
  Mt R;R.c=vec3(0);R.h=0.;R.n=vec2(0);R.r=0.;R.ao=0.;vec3 rn=vec3(0);
  for(int o=0;o<2;o++){float w0=o==0?1.-lf:lf;if(w0<.02)continue;float s=o==0?s0:s0*.25;
   if(b.y>.0){Mt m=smp1(4.,q.xz*s,dX.xz*s,dY.xz*s);float w=b.y*w0;R.c+=m.c*w;R.h+=m.h*w;R.ao+=m.ao*w;rn+=vec3(m.n.x,0.,m.n.y)*w;}
   if(b.x>.0){Mt m=smp1(4.,q.zy*s*vec2(1.,1.35),dX.zy*s*vec2(1.,1.35),dY.zy*s*vec2(1.,1.35));float w=b.x*w0;R.c+=m.c*w;R.h+=m.h*w;R.ao+=m.ao*w;rn+=vec3(0.,m.n.y,m.n.x)*w;}
   if(b.z>.0){Mt m=smp1(4.,q.xy*s*vec2(1.,1.35),dX.xy*s*vec2(1.,1.35),dY.xy*s*vec2(1.,1.35));float w=b.z*w0;R.c+=m.c*w;R.h+=m.h*w;R.ao+=m.ao*w;rn+=vec3(m.n.x,m.n.y,0.)*w;}}
  // strata bands and iron/lichen staining
  float st=P.y/21.+n1*3.+n2*.7;float band=nz(vec2(st*.13,.37),vec2(dFdx(st))*.13,vec2(dFdy(st))*.13,1.).x;R.c*=mix(vec3(.86,.86,.90),vec3(1.13,1.10,1.05),smoothstep(.3,.7,band));R.c=mix(R.c,R.c*vec3(1.16,.98,.80),smoothstep(.1,.5,n2+n1*.4)*.5);
  R.c=mix(R.c,vec3(.075,.09,.035)*(.5+R.h),smoothstep(.35,.75,N.y+n3*.35-.12)*smoothstep(1750.,1000.,alt)*.55);R.c*=mix(.55,1.12,smoothstep(.35,.92,tnG.z));R.r=.82;R.c=mix(R.c,vec3(.185,.18,.182)*(.75+.5*R.h),smoothstep(300.,2500.,dist)*.55);add(W,R,rn*mix(1.35,.6,smoothstep(100.,1500.,dist)),wR*(.3+R.h*1.5));}
 W=max(W,1e-4);vec3 c=tC.rgb/W;vec3 dn=tNa/W;tRough=tR/W;float ca=tA/W;
 float gr=clamp((wG+wDr)/1.,0.,1.);
 // macro colour: hue drift, mown/grazed patches, flowers seen from afar
 vec3 hue=mix(vec3(.86,1.02,.78),vec3(1.22,1.06,.92),clamp(.5+n1*.9+n2*.35,0.,1.));c=mix(c,c*hue*(1.+n2*.32+n3*.22),gr);
 float fl=smoothstep(.12,.4,m2.z*2.-1.+n3*.4)*gr*smoothstep(1150.,900.,alt);float fk=m1.z;c=mix(c,mix(vec3(.30,.27,.05),mix(vec3(.33,.31,.27),vec3(.22,.12,.24),step(.56,fk)),step(.47,fk)),fl*.13*(.4+m3.w));
 c*=1.+(m3.z-.5)*.35*(1.-sn);
 if(wS>.02&&alt>1500.){float cv=smoothstep(.52,.66,m3.x+(m2.w-.5)*.5)*smoothstep(.3,.6,slope)*smoothstep(1500.,2000.,alt)*smoothstep(1.4,.9,slope);c=mix(c,vec3(.36,.55,.68),cv*wS*.55);}
 float wet=smoothstep(${WATER_Y + 1.1},${WATER_Y + .15},alt+n3*.25)*step(max(abs(p.x),abs(p.y)),5000.);c*=mix(1.,.45,wet);tRough=mix(tRough,.35,wet);
 float str=mix(1.,.55,smoothstep(300.,3000.,dist));tN=normalize(N+(dn-N*dot(dn,N)*.5)*str);
 tSp=clamp(.18+wS+wR*.45+wet,0.,1.);tC.rgb=c;tSnow=wS;tGrassy=gr;tAO*=mix(1.,ca,.85);tVis=mix(1.,tnG.w,uHaveLight>.5?smoothstep(3950.,4070.,max(abs(p.x),abs(p.y))):1.);}
`;
export async function createMaterial(ctx, shared, F) {
  Object.assign(shared, createTextures(ctx.renderer), { tBioV: shared.tBio, uSunD: ctx.uniforms.uSunDir, uHaveLight: { value: 0 } });
  shared.tAlbV = shared.tAlb; if (ctx.lighting || ctx.systems.lighting) shared.uHaveLight.value = 1;
  const reflShared = { ...shared, uCamT: { value: new THREE.Vector3() } }; const atmo = ctx.atmo;
  const make = low => { const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .95, metalness: 0 });
    patchMaterial(m, 'terrain' + (low ? 'L' : ''), sh => { Object.assign(sh.uniforms, low ? reflShared : shared, low && atmo ? atmo.uniforms : {});
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + HEIGHT_GLSL(F.W, F.AH, F.AW) + NODE_GLSL + 'varying vec3 vW;').replace('#include <beginnormal_vertex>', 'float tLod;vec3 tP=tNode(tLod);vec3 objectNormal=vec3(0.,1.,0.);').replace('#include <begin_vertex>', 'vec3 transformed=tP;vW=tP;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG(F, low, low ? 0 : { low: 60, medium: 160 }[ctx.quality.name] ?? 210) + (low && atmo ? '\n' + atmo.glsl : ''))
        .replace('#include <color_fragment>', '#include <color_fragment>\n' + (ctx.Q.has('tcheap') ? 'tN=vec3(0.,1.,0.);tRough=.9;tAO=1.;tVis=1.;tSp=0.;tSnow=0.;tGrassy=0.;' : 'terrain(vW);') + 'diffuseColor.rgb=tC.rgb;')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=tRough;')
        .replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(tN,0.)).xyz);')
        .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
 {vec3 V=normalize(uCamT-vW);reflectedLight.directDiffuse*=tVis;reflectedLight.directSpecular*=tVis;float bk=pow(max(dot(-V,uSunD),0.),4.);reflectedLight.directDiffuse*=1.+tGrassy*bk*vec3(.5,.6,.1);reflectedLight.directSpecular*=tSp;
 if(tSnow>.02){float ds=distance(uCamT,vW);if(ds<60.){vec2 sp=vW.xz*55.;ivec2 si=ivec2(floor(sp));vec3 r=fract(sin(vec3(dot(vec2(si),vec2(127.1,311.7)),dot(vec2(si),vec2(269.5,183.3)),dot(vec2(si),vec2(419.2,371.9))))*43758.5453);vec3 gn_=normalize(tN+(r-.5)*1.1);float gl=pow(max(dot(gn_,normalize(V+uSunD)),0.),900.);gl*=smoothstep(.45,.1,length(fract(sp)-.5))*smoothstep(60.,8.,ds)*step(tFoot*55.,3.);reflectedLight.directSpecular+=reflectedLight.directDiffuse*gl*60.*tSnow;}}}`)
        .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse*=tAO*mix(vec3(1.),vec3(.86,.97,1.14),tSnow);reflectedLight.indirectSpecular*=tAO*tAO;'); });
    if (low) patchMaterial(m, 'terrainRefl', sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `if(vW.y<${WATER_Y - .3})discard;\n#include <color_fragment>`).replace('#include <opaque_fragment>', '#include <opaque_fragment>\n' + (atmo ? 'gl_FragColor.rgb=atmoApply(gl_FragColor.rgb,uCamT,vW);' : '') + 'gl_FragColor.a=1.;'); });
    return m; };
  return { reflCam: reflShared.uCamT, material: make(false), reflMaterial: make(true) };
}
