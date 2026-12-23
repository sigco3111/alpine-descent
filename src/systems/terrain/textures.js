// Tileable ground materials, synthesised on the GPU into two mip-mapped 1024^2 texture arrays.
// tAlb: rgb = sqrt(albedo), a = height.  tDet: rg = normal.xz, b = roughness, a = cavity AO
import * as THREE from 'three';
import { createGPU, NOISE } from './gpu.js';
export const LAYERS = { grass: 0, dry: 1, floor: 2, soil: 3, rock: 4, scree: 5, gravel: 6, snow: 7, canopy: 8, noise: 9, moss: 10, water: 11 };
const NL = 12;
const PN = /* glsl */`${NOISE}
vec2 ph(ivec2 i,int P,int s){i=((i%P)+P)%P;return h22(i+s*ivec2(131,57));}
float pg(vec2 p,int P,int s){ivec2 i=ivec2(floor(p));vec2 f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.);
 #define GG(o) dot(normalize(ph(i+o,P,s)-.5+1e-4),f-vec2(o))
 return mix(mix(GG(ivec2(0,0)),GG(ivec2(1,0)),u.x),mix(GG(ivec2(0,1)),GG(ivec2(1,1)),u.x),u.y)*1.4;}
float pf(vec2 u,int P,int o,int s){float a=.5,r=0.;for(int i=0;i<o;i++){r+=a*pg(u*float(P),P,s+i*7);P*=2;a*=.5;}return r;}
float pr(vec2 u,int P,int o,int s){float a=.5,r=0.,w=1.;for(int i=0;i<o;i++){float n=1.-abs(pg(u*float(P),P,s+i*7))*1.6;n*=n;n*=w;w=clamp(n*1.7,0.,1.);r+=a*n;P*=2;a*=.5;}return r;}
// voronoi: f1, edge distance, cell random (xy)
vec4 vo(vec2 u,int P,int s,float jit){vec2 p=u*float(P);ivec2 i=ivec2(floor(p));vec2 f=fract(p);float m=9.;vec2 mr,mo;ivec2 mi;for(int a=-1;a<=1;a++)for(int b=-1;b<=1;b++){ivec2 o=ivec2(a,b);vec2 h=ph(i+o,P,s);vec2 r=vec2(o)+.5+(h-.5)*jit-f;float d=dot(r,r);if(d<m){m=d;mr=r;mi=o;mo=h;}}float e=9.;for(int a=-2;a<=2;a++)for(int b=-2;b<=2;b++){ivec2 o=mi+ivec2(a,b);vec2 h=ph(i+o,P,s);vec2 r=vec2(o)+.5+(h-.5)*jit-f;if(dot(r-mr,r-mr)>1e-5)e=min(e,dot(.5*(mr+r),normalize(r-mr)));}return vec4(sqrt(m),e,mo);}
// blades / needles: soft capsules, returns (coverage height, random, along)
vec3 blades(vec2 u,int P,int s,float len,float wid,float bias){vec2 p=u*float(P);ivec2 i=ivec2(floor(p));vec2 f=fract(p);vec3 best=vec3(0);for(int a=-2;a<=2;a++)for(int b=-2;b<=2;b++)for(int k=0;k<2;k++){ivec2 o=ivec2(a,b);vec2 h=ph(i+o,P,s+k*31),q=ph(i+o,P,s+k*31+11);vec2 c=vec2(o)+h-f;float an=q.x*6.283;vec2 d=vec2(cos(an),sin(an));d=normalize(d+vec2(.0,bias));float l=len*(.6+.8*q.y);float t=clamp(dot(-c,d)/l,0.,1.);float w=wid*(1.-t*.85);float dd=length(c+d*t*l);float z=(1.-smoothstep(w*.35,w,dd))*(.35+.65*h.y)*(.45+.55*t);if(z>best.x)best=vec3(z,q.y,t);}return best;}`;
const H = /* glsl */`${PN}
uniform float uN;uniform int uL;out vec4 o;
// stones: domed, tilted facets with rough skin
vec2 stones(vec2 u,int P,int s){vec2 w=u+vec2(pf(u,P,2,s+3),pf(u,P,2,s+5))*.16/float(P);vec4 v=vo(w,P,s,.82);float r=.32+.68*v.z;float d=smoothstep(.02,.02+.34*r,v.y);d=pow(d,.55);float tilt=dot(fract(w*float(P))-.5,v.zw-.5)*.5;return vec2(d*(r*.85+.15)+tilt*d*.35,v.w);}
void main(){vec2 u=(gl_FragCoord.xy)/uN;float h=0.,a=0.,b=0.,c=0.;
 if(uL==0||uL==1){vec3 g=blades(u,64,1+uL*50,1.5,.13,0.),g2=blades(u+.31,96,9+uL*50,1.5,.13,0.),g3=blades(u+.77,40,17+uL*50,1.7,.10,0.);float cl=pf(u,8,4,40+uL)*1.2;h=max(max(g.x*.8,g2.x*.62),g3.x*.95);h=h*.75+.18+cl*.45;a=g3.x*.95>max(g.x*.8,g2.x*.62)?g3.y:g.x*.8>g2.x*.62?g.y:g2.y;b=cl;c=max(max(g.z,g2.z)*.8,g3.z);}
 if(uL==2){vec3 g=blades(u,72,101,1.3,.07,0.),g2=blades(u+.4,110,109,1.4,.08,0.);float m=pf(u,6,5,120);float cn=smoothstep(.0,.3,vo(u,14,133,.9).x);h=.35+max(g.x*.5,g2.x*.4)+m*.5;a=g.x*.5>g2.x*.4?g.y:g2.y;b=smoothstep(-.25,.35,pf(u,9,6,140));h+=b*.12+b*pf(u,60,2,150)*.35;}
 if(uL==3){vec2 s=stones(u,22,201),s2=stones(u+.37,61,211);float m=pf(u,5,7,220);h=.35+m*.6;float k=step(.72,s.y)*s.x*.7;float k2=step(.62,s2.y)*s2.x*.32;a=max(smoothstep(.1,.3,k),smoothstep(.05,.15,k2));h+=max(k,k2);b=s.y;c=m;}
 if(uL==4){vec2 w=u+vec2(pf(u,4,5,301),pf(u,4,5,311))*.018;float r=pr(w,3,7,320);vec4 v=vo(w*1.,5,331,.95);vec4 v2=vo(w+.2,13,341,.95);vec4 v3=vo(w+.6,34,347,.95);float cr=smoothstep(0.,.045,v.y),cr2=smoothstep(0.,.05,v2.y);float facet=dot(fract(w*5.)-.5,v.zw-.5)*.42+v.z*.10*smoothstep(0.,.12,v.y);float f2=v2.z*.06*smoothstep(0.,.16,v2.y)+dot(fract((w+.2)*13.)-.5,v2.zw-.5)*.24,f3=v3.z*.03*smoothstep(0.,.2,v3.y)+dot(fract((w+.6)*34.)-.5,v3.zw-.5)*.10;h=.14+r*.38+facet+f2+f3;h-=(1.-cr)*.05*step(.45,v.z)+(1.-cr2)*.03*step(.5,v2.w);h+=pf(u,48,4,350)*.09;a=v2.w*.6+v.z*.4;b=pf(u,5,5,360);c=pf(u,90,2,370);}
 if(uL==5){vec2 s=stones(u,11,401),s2=stones(u+.21,23,411),s3=stones(u+.63,52,421);float big=s.x*step(.42,s.y);h=max(max(big,s2.x*.62*step(.25,s2.y)),s3.x*.34);a=h==big?s.y:h==s3.x*.34?s3.y:s2.y;h=h*.9+pf(u,40,4,430)*.09+.05;b=pf(u,4,4,440);}
 if(uL==6){vec2 s=stones(u,38,501),s2=stones(u+.21,66,511),s3=stones(u+.63,118,521);float big=s.x*step(.5,s.y);h=max(max(big,s2.x*.7*step(.2,s2.y)),s3.x*.45);a=h==big?s.y:h==s3.x*.45?s3.y:s2.y;h=h*.75+.1+pf(u,4,5,530)*.3;b=pf(u,4,4,540);}
 if(uL==7){float r=pf(u+vec2(pf(u,3,3,601))*.05,4,5,610);vec2 q=u+vec2(0.,pf(u,3,4,620)*.09);float rp=sin(q.y*6.2832*14.+pf(u,5,4,630)*5.);h=.5+r*.5+rp*.035*smoothstep(-.1,.3,pf(u,3,3,640))+pf(u,64,4,650)*.09;}
 if(uL==8){vec4 v=vo(u,17,701,.95),v2=vo(u+.43,23,711,.95);float c1=max(0.,1.-v.x*1.55)*(.55+.45*v.z),c2=max(0.,1.-v2.x*1.6)*(.4+.4*v2.z);h=max(c1,c2);a=c1>c2?v.w:v2.w;h=pow(h,.85);h+=pf(u,70,3,720)*.12*step(.05,h);b=v.z;}
 if(uL==9){o=vec4(.5+pf(u,4,8,801)*.9,.5+pf(u,4,8,861)*.9,.5+pf(u,8,7,911)*.9,.5+pf(u,32,5,961)*.9);return;}
 if(uL==10){h=.4+pf(u,24,5,1001)*.8;a=pf(u,5,5,1010);float s=vo(u,48,1020,1.).x;h+=(1.-s)*.25;b=s;}
 if(uL==11){vec2 w=u+vec2(pf(u,3,4,1201),pf(u,3,4,1211))*.05;h=.5;float am=.32;int P=5;for(int k=0;k<6;k++){h+=am*(.5-abs(pg(w*float(P)*vec2(1.,1.),P,1220+k*9))*1.5);am*=.5;P*=2;}a=pf(u,6,5,1290);b=pf(u,24,4,1300);}
 o=vec4(h,a,b,c);}`;
const OUT = /* glsl */`${PN}
uniform float uN;uniform int uL;uniform sampler2D tH;uniform int uMode;out vec4 o;
float hh(ivec2 i){int n=int(uN);return texelFetch(tH,((i%n)+n)%n,0).x;}
void main(){ivec2 i=ivec2(gl_FragCoord.xy);vec2 u=gl_FragCoord.xy/uN;vec4 t=texelFetch(tH,i,0);
 float K[12]=float[12](.05,.05,.05,.06,.115,.10,.055,.045,.06,0.,.04,.06);
 if(uMode==1){if(uL==9){o=t;return;}float k=K[uL]*uN*.5;vec2 g=vec2(hh(i-ivec2(1,0))-hh(i+ivec2(1,0)),hh(i-ivec2(0,1))-hh(i+ivec2(0,1)))*k*.5;vec3 n=normalize(vec3(g.x,1.,g.y));
  float av=0.;for(int a=0;a<12;a++){float an=float(a)*2.4;float r=uN*.0022*float(a+1);av+=max(0.,hh(i+ivec2(vec2(cos(an),sin(an))*r))-t.x);}float ao=1./(1.+av*.42);
  float rg=uL==7?.62:uL==4?.78-.12*t.w:uL==5||uL==6?.82:.95;o=vec4(n.xz*.5+.5,rg,ao);return;}
 vec3 c=vec3(.1);float h=clamp(t.x,0.,1.);
 if(uL==0){c=mix(vec3(.034,.050,.011),vec3(.128,.156,.038),smoothstep(.15,.85,h));c=mix(c,vec3(.19,.19,.055)*(.5+h*.7),smoothstep(.78,.98,t.y)*.75);c*=.85+.3*t.y;c=mix(c,c*vec3(.75,1.02,.8),smoothstep(-.1,.4,t.z));}
 if(uL==1){c=mix(vec3(.060,.055,.018),vec3(.235,.195,.075),smoothstep(.15,.85,h));c=mix(c,vec3(.09,.13,.03)*(.5+h*.8),smoothstep(.35,.0,t.y)*.8);}
 if(uL==2){c=mix(vec3(.030,.018,.010),vec3(.115,.072,.036),smoothstep(.25,.8,h)*(.5+.6*t.y));c=mix(c,vec3(.050,.072,.018)*(.5+h),clamp(t.z*.6+.25,0.,1.));}
 if(uL==3){c=mix(vec3(.050,.037,.022),vec3(.120,.090,.058),smoothstep(.1,.8,.5+t.w));c=mix(c,vec3(.19,.175,.155)*(.6+.6*t.z),t.y*.8);c*=.7+.45*h;}
 if(uL==4){c=mix(vec3(.135,.134,.142),vec3(.245,.238,.238),t.y);c=mix(c,vec3(.215,.182,.148),smoothstep(.05,.4,t.z)*.4);c*=.55+.75*smoothstep(.1,.8,h);c*=1.+.35*t.w;float li=smoothstep(.12,.3,pf(u,9,6,1100))*smoothstep(-.1,.2,pf(u,3,3,1111));c=mix(c,vec3(.20,.215,.12),li*.4);float sp=pg(u*240.,240,1130);c*=1.+.22*sp;c=mix(c,vec3(.05,.05,.055),smoothstep(.2,.42,pf(u*vec2(1.,1.),7,5,1120))*.45);}
 if(uL==5||uL==6){c=mix(vec3(.17,.165,.165),vec3(.36,.345,.33),t.y);c=mix(c,vec3(.29,.235,.175),smoothstep(.6,.95,fract(t.y*7.3))*.5);c*=.32+.8*smoothstep(.05,.65,h);c*=1.+.2*pg(u*200.,200,1140);if(uL==6)c*=.92;}
 if(uL==7){c=vec3(.83,.855,.885)*(.95+.06*h);}
 if(uL==8){c=mix(vec3(.006,.011,.005),vec3(.034,.054,.018),smoothstep(.05,.8,h));c*=mix(vec3(.8,.95,1.),vec3(1.35,1.15,.7),t.y);}
 if(uL==9){o=t;return;}
 if(uL==10){c=mix(vec3(.025,.034,.008),vec3(.105,.13,.028),smoothstep(.1,.8,h));c=mix(c,vec3(.14,.12,.04),smoothstep(.0,.4,t.y)*.4);}
 o=vec4(sqrt(clamp(c,0.,1.)),h);}`;
export function createTextures(renderer) {
  const G = createGPU(renderer), N = 1024, aniso = Math.min(4, renderer.capabilities.getMaxAnisotropy()), hr = G.target(N, N, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const mk = () => { const rt = new THREE.WebGLArrayRenderTarget(N, N, NL, { format: THREE.RGBAFormat, type: THREE.UnsignedByteType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false, generateMipmaps: false }); rt.texture.wrapS = rt.texture.wrapT = THREE.RepeatWrapping; rt.texture.anisotropy = aniso; return rt; };
  const A = mk(), D = mk(); D.texture.anisotropy = Math.min(4, aniso); const hm = G.mat(H, { uN: { value: N }, uL: { value: 0 } }), om = G.mat(OUT, { uN: { value: N }, uL: { value: 0 }, uMode: { value: 0 }, tH: { value: hr.texture } });
  for (let l = 0; l < NL; l++) { hm.uniforms.uL.value = om.uniforms.uL.value = l; G.run(hm, hr); A.texture.generateMipmaps = D.texture.generateMipmaps = l === NL - 1; om.uniforms.uMode.value = 0; G.run(om, A, l); om.uniforms.uMode.value = 1; G.run(om, D, l); }
  G.dispose(); return { tAlb: { value: A.texture }, tDet: { value: D.texture } };
}
