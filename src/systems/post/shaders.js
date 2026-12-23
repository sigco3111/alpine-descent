import { HEAD, COMMON } from './common.js';
// Half-res g-buffer is split: pGeo = R32F linear z (all ray marches read only this), pGeoN = oct normal xy + material code
export const GB = 'uniform highp sampler2D pGeo,pGeoN; vec4 ppGeo(ivec2 p){ return vec4(texelFetch(pGeo,p,0).x,texelFetch(pGeoN,p,0).xyz); }\n';
const S = (body, common = true) => HEAD + (common ? COMMON : '') + (body.includes('ppGeo(') ? GB : '') + body;

export const COPY = S(`uniform sampler2D pTex; layout(location=0) out vec4 o; void main(){ o=texelFetch(pTex,ivec2(gl_FragCoord.xy),0); }`, false);

// full-res motion vectors: camera reprojection + rigid motion of hero/traffic through oriented boxes. xy=uv velocity z=hero mask w=linear depth
export const VELOCITY = S(/* glsl */`
#define MOV 9
uniform sampler2D pDepth; uniform int pMovN; uniform mat4 pMovInv[MOV]; uniform mat4 pMovPrev[MOV]; uniform vec3 pMovHalf[MOV];
layout(location=0) out vec4 o;
void main(){ float z=ppLin(texelFetch(pDepth,ivec2(gl_FragCoord.xy),0).x); vec3 rel=pInvView*ppView(vUv,z); vec3 prev=rel+pCamDelta*(z>PP_SKY?0.:1.); float hero=0.;
  if(z<250.) for(int i=0;i<MOV;i++){ if(i>=pMovN) break; vec3 l=(pMovInv[i]*vec4(rel,1.)).xyz; if(all(lessThan(abs(l),pMovHalf[i]))){ prev=(pMovPrev[i]*vec4(rel,1.)).xyz; hero=i==0?1.:.5; break; } }
  float w; vec2 pu=ppPrevUv(prev,w); vec2 cur=vUv+pJit; o=vec4(w>0.?cur-pu:vec2(0.),hero,min(z,6e4)); }`);

// half-res geometry: linear z, oct view normal (reconstructed from depth, edge aware), material code
export const GEO = S(/* glsl */`
uniform sampler2D pDepth,pColor; layout(location=0) out highp vec4 o; layout(location=1) out vec4 oN;
float Z(ivec2 p){ return ppLin(texelFetch(pDepth,clamp(p,ivec2(0),ivec2(pRes.xy)-1),0).x); }
vec3 V(ivec2 p,float z){ return ppView((vec2(p)+.5)*pRes.zw,z); }
void main(){ ivec2 p=ivec2(gl_FragCoord.xy)*2; float z=Z(p); if(z>PP_SKY){ o=vec4(1e5); oN=vec4(0.,0.,1.,0.); return; } vec3 c=V(p,z);
  float l=Z(p-ivec2(1,0)),r=Z(p+ivec2(1,0)),b=Z(p-ivec2(0,1)),t=Z(p+ivec2(0,1)),l2=Z(p-ivec2(2,0)),r2=Z(p+ivec2(2,0)),b2=Z(p-ivec2(0,2)),t2=Z(p+ivec2(0,2));
  // extrapolate in 1/z (linear in screen space) to find the side on the same surface
  float iz=1./z; bool L=abs(2./l-1./l2-iz)<abs(2./r-1./r2-iz), B=abs(2./b-1./b2-iz)<abs(2./t-1./t2-iz); if(p.x<2) L=false; if(p.y<2) B=false; if(p.x+3>int(pRes.x)) L=true; if(p.y+3>int(pRes.y)) B=true;
  vec3 dx=L? c-V(p-ivec2(1,0),l) : V(p+ivec2(1,0),r)-c, dy=B? c-V(p-ivec2(0,1),b) : V(p+ivec2(0,1),t)-c;
  vec3 n=normalize(cross(dx,dy)); if(dot(n,c)>0.) n=-n; o=vec4(z); oN=vec4(ppOct(n),texelFetch(pColor,p,0).a,0.); }`);

// visibility-bitmask horizon tracing: AO + one-bounce diffuse GI from last frame's lit image
/* Checkerboard tracing: with cb the target is half as wide and only pixels with even (x+y+frame) are traced (packed, so no SIMD lane idles);
   the temporal pass fills the others from their 4 traced neighbours + history. */
export const GI = (gi, slices, steps, cb) => S(/* glsl */`
#define SLICES ${slices}
#define STEPS ${steps}
uniform sampler2D pPrev,pVel; uniform float pRadius,pThick; layout(location=0) out vec4 o;
uint bits(uint v){ v=v-((v>>1u)&0x55555555u); v=(v&0x33333333u)+((v>>2u)&0x33333333u); return (((v+(v>>4u))&0x0F0F0F0Fu)*0x01010101u)>>24u; }
float ac(float x){ x=clamp(x,-1.,1.); float a=abs(x); float r=(-.156583*a+1.570796)*sqrt(1.-a); return x>=0.?r:PI-r; }
void main(){ ivec2 ip=ivec2(gl_FragCoord.xy); ${cb ? 'ip.x=ip.x*2+((ip.y+int(pProjZ.w))&1);' : ''} vec2 fc=vec2(ip)+.5; vec4 g=ppGeo(ip); if(g.x>12000.||g.x<=0.){ o=vec4(0.,0.,0.,1.); return; }
  vec2 uv=(vec2(ip*2)+.5)*pRes.zw; vec3 N=ppUnoct(g.yz),P=ppView(uv,g.x); P+=N*g.x*.0012; vec3 Vd=normalize(-P);
  float R=max(pRadius,g.x*.07), rpx=clamp(R*pProj.y*.5/g.x*pHalf.y,5.,pHalf.y*.22), th=pThick+g.x*.012; vec2 mv=texelFetch(pVel,ip*2,0).xy;
  float n1=ppIGN(fc,pProjZ.w),n2=fract(n1*7.31+fract(pProjZ.w*.618034)+ppIGN(fc.yx+31.,pProjZ.w)); vec3 sum=vec3(0.); float occ=0.;
  for(int s=0;s<SLICES;s++){ float phi=(float(s)+n1)*PI/float(SLICES); vec3 d=vec3(cos(phi),sin(phi),0.);
    vec3 ax=normalize(cross(d,Vd)),pn=N-ax*dot(N,ax),T=cross(ax,Vd); float pl=length(pn); float na=-sign(dot(pn,T))*ac(dot(pn,Vd)/max(pl,1e-4)); uint mask=0u;
    for(int k=0;k<2;k++){ float sd=k==0?1.:-1.;
      for(int j=0;j<STEPS;j++){ float t=(float(j)+n2)/float(STEPS); t=t*t+1.2/rpx; vec2 q=fc+sd*d.xy*t*rpx; if(any(lessThan(q,vec2(0.)))||any(greaterThanEqual(q,pHalf.xy))) break;
        ivec2 iq=ivec2(q); float sz=texelFetch(pGeo,iq,0).x; if(sz>PP_SKY) continue; vec2 suv=(vec2(iq*2)+.5)*pRes.zw; vec3 D=ppView(suv,sz)-P; float dl=length(D); if(dl<1e-4) continue; vec3 L=D/dl;
        float fall=saturate(1.5-dl/(R*1.6)); if(fall<=0.) continue;
        vec2 fb=vec2(ac(dot(L,Vd)),ac(dot(normalize(D-Vd*th),Vd))); fb=saturate((sd*fb-na+PI*.5)/PI); fb=sd>0.?fb:fb.yx; 
        uint a=uint(fb.x*32.),c=uint(ceil(saturate(fb.y-fb.x)*32.)*fall+.25); if(c==0u||a>31u) continue; uint b=(0xFFFFFFFFu>>(32u-min(c,32u)))<<a; 
        ${gi ? `uint nb=b&~mask; if(nb!=0u){ float w=float(bits(nb))/32.*saturate(dot(N,L))*saturate(dot(ppUnoct(texelFetch(pGeoN,iq,0).xy),-L)*1.5+.15); vec2 pu=suv+pJit-mv; if(w>0.) sum+=min(textureLod(pPrev,pu,1.+t*3.).rgb,vec3(5.))*w*2.; }` : ''}
        mask|=b; } }
    occ+=float(bits(mask))/32.; }
  float ao=1.-occ/float(SLICES); o=vec4(sum/float(SLICES),ao); if(any(isnan(o))||any(isinf(o))) o=vec4(0.,0.,0.,1.); }`);

export const GI_TEMPORAL = cb => S(/* glsl */`
uniform sampler2D pCur,pHist,pVel; uniform highp sampler2D pGeo,pGeoPrev; uniform float pReset; layout(location=0) out vec4 o;
vec4 C(ivec2 p){ p=clamp(p,ivec2(0),ivec2(pHalf.xy)-1); return texelFetch(pCur,ivec2(p.x>>1,p.y),0); }
void main(){ ivec2 ip=ivec2(gl_FragCoord.xy); float z=texelFetch(pGeo,ip,0).x; if(z>PP_SKY){ o=vec4(0.,0.,0.,1.); return; }
  ${cb ? `vec4 c=vec4(0.),m=vec4(0.),m2=vec4(0.);
  if(((ip.x+ip.y+int(pProjZ.w))&1)==0){ c=C(ip); m=c; m2=c*c; for(int i=0;i<4;i++){ ivec2 d=ivec2((i&1)*2-1,(i>>1)*2-1); vec4 s=C(ip+d); m+=s; m2+=s*s; d=i<2?ivec2(d.x*2,0):ivec2(0,d.x*2); s=C(ip+d); m+=s; m2+=s*s; } m/=9.; m2/=9.; }
  else { float w=0.; for(int i=0;i<4;i++){ ivec2 d=i<2?ivec2(i*2-1,0):ivec2(0,i*2-5); vec4 s=C(ip+d); float k=1e-3+step(abs(texelFetch(pGeo,clamp(ip+d,ivec2(0),ivec2(pHalf.xy)-1),0).x-z),z*.04); c+=s*k; w+=k; m+=s; m2+=s*s; d=ivec2(d.x*2+d.y,d.y*2-d.x); s=C(ip+d); m+=s; m2+=s*s; } c/=w; m/=8.; m2/=8.; }
  vec4 sd=sqrt(max(m2-m*m,0.));` : `vec4 c=texelFetch(pCur,ip,0);
  vec4 m=vec4(0.),m2=vec4(0.); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec4 s=texelFetch(pCur,clamp(ip+ivec2(x,y),ivec2(0),ivec2(pHalf.xy)-1),0); m+=s; m2+=s*s; } m/=9.; vec4 sd=sqrt(max(m2/9.-m*m,0.));`}
  vec2 uv=(vec2(ip*2)+.5)*pRes.zw; vec4 v=texelFetch(pVel,ip*2,0); vec2 pu=uv+pJit-v.xy; vec3 rel=pInvView*ppView(uv,z)+pCamDelta; float w; ppPrevUv(rel,w);
  // manual bilinear with per-tap depth validation
  vec2 q=pu*pHalf.xy-.25; vec2 f=fract(q); ivec2 b=ivec2(floor(q)); vec4 h=vec4(0.); float ws=0.;
  for(int i=0;i<4;i++){ ivec2 t=ivec2(i&1,i>>1),k=b+t; if(any(lessThan(k,ivec2(0)))||any(greaterThanEqual(k,ivec2(pHalf.xy)))) continue; float pz=texelFetch(pGeoPrev,k,0).x; float wt=(t.x==1?f.x:1.-f.x)*(t.y==1?f.y:1.-f.y); wt*=v.z>.25?1.:step(abs(pz-w)/w,.06); h+=texelFetch(pHist,k,0)*wt; ws+=wt; }
  if(ws<.05||pReset>.5){ o=m; return; } h/=ws; float g=v.z>.25?1.:2.5; h=clamp(h,m-sd*g-.01,m+sd*g+.01); o=mix(h,c,.07); }`);

export const GI_BLUR = S(/* glsl */`
uniform sampler2D pTex; uniform float pScale; layout(location=0) out vec4 o;
void main(){ ivec2 ip=ivec2(gl_FragCoord.xy); vec4 g=ppGeo(ip); vec4 c=texelFetch(pTex,ip,0); if(g.x>PP_SKY){ o=c; return; } vec3 N=ppUnoct(g.yz); vec3 P=ppView((vec2(ip*2)+.5)*pRes.zw,g.x); float ws=1.;
  float a=ppIGN(gl_FragCoord.xy,pProjZ.w)*6.2831; mat2 R=mat2(cos(a),sin(a),-sin(a),cos(a));
  for(int i=0;i<8;i++){ float r=sqrt((float(i)+.7)/8.)*pScale,t=float(i)*2.39996; ivec2 k=ip+ivec2(round(R*vec2(cos(t),sin(t))*r)); if(any(lessThan(k,ivec2(0)))||any(greaterThanEqual(k,ivec2(pHalf.xy)))) continue; vec4 q=ppGeo(k);
    vec3 D=ppView((vec2(k*2)+.5)*pRes.zw,q.x)-P; float w=exp(-abs(dot(D,N))/(g.x*.004+.012))*pow(saturate(dot(N,ppUnoct(q.yz))),4.); c+=texelFetch(pTex,k,0)*w; ws+=w; } o=c/ws; }`);

// short sun rays traced through the depth buffer (contact shadows)
export const CONTACT = S(/* glsl */`
layout(location=0) out vec4 o;
void main(){ ivec2 ip=ivec2(gl_FragCoord.xy); vec4 g=ppGeo(ip); o=vec4(1.); if(g.x>400.) return; vec3 N=ppUnoct(g.yz); float nl=dot(N,pSunV); if(nl<.02) return;
  float len=.22+g.x*.028; vec3 P=ppView((vec2(ip*2)+.5)*pRes.zw,g.x)+N*(.006+g.x*.0022); float n=ppIGN(gl_FragCoord.xy,pProjZ.w),occ=0.;
  for(int i=0;i<8;i++){ float t=(float(i)+n+.15)/8.; vec3 Q=P+pSunV*len*t*t; if(Q.z>-.1) break; vec2 uv=ppProject(Q); if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.)))) break; float sz=texelFetch(pGeo,ivec2(uv*pHalf.xy),0).x; float d=-Q.z-sz; if(d>.004+g.x*.0008&&d<.12+len*.35){ occ=1.-t*t*.7; break; } }
  o=vec4(1.-occ*smoothstep(400.,250.,g.x)); }`);

// screen-space ray traced reflections: perspective-correct march with thickness from the ray's own z extent, then bisection
export const SSR = S(/* glsl */`
uniform sampler2D pPrev; uniform float pWaterY,pTime; layout(location=0) out vec4 o; layout(location=1) out vec4 oD;
float h2(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec2 ng(vec2 p){ vec2 i=floor(p),f=fract(p),u=f*f*(3.-2.*f); float a=h2(i),b=h2(i+vec2(1,0)),c=h2(i+vec2(0,1)),d=h2(i+1.); vec2 du=6.*f*(1.-f); return du*(vec2(b-a,c-a)+(a-b-c+d)*u.yx); }
void main(){ o=vec4(0.); oD=vec4(0.); ivec2 ip=ivec2(gl_FragCoord.xy); vec4 g=ppGeo(ip); if(g.x>9000.) return; vec4 m=ppMat(g.w); vec2 uv=(vec2(ip*2)+.5)*pRes.zw; vec3 P=ppView(uv,g.x),N=ppUnoct(g.yz); vec3 W=pInvView*P+pCam,Nw=pInvView*N;
  bool water=abs(W.y-pWaterY)<.4+g.x*.002&&Nw.y>.95; float rough=m.x; 
  if(water){ rough=.06; float f=1./(1.+g.x*.012); vec2 q=W.xz; vec2 gr=ng(q*.9+pTime*vec2(.5,.3))+ng(q*2.3-pTime*vec2(.4,.7))*.6; Nw=normalize(vec3(-gr.x*.035*f,1.,-gr.y*.035*f)); N=pViewRot*Nw; }
  else if(m.w<.5||rough>.5) return;
  float n=ppIGN(gl_FragCoord.xy,pProjZ.w),n2=ppIGN(gl_FragCoord.yx+17.,pProjZ.w); vec3 V=normalize(P),Ng=N;
  if(!water){ // smooth faceting from depth normals, then a GGX lobe sample
    vec3 s=N; for(int i=0;i<4;i++){ ivec2 k=clamp(ip+ivec2(i<2?(i*4-2):0,i<2?0:((i-2)*4-2)),ivec2(0),ivec2(pHalf.xy)-1); vec4 q=ppGeo(k); if(abs(q.x-g.x)<.03*g.x) s+=ppUnoct(q.yz); } N=Ng=normalize(s);
    float al=rough*rough; float th=atan(al*sqrt(n*.7/(1.-n*.7))),ph=n2*6.2831; vec3 T=normalize(abs(N.z)<.9?cross(N,vec3(0,0,1)):cross(N,vec3(1,0,0))),B=cross(N,T); N=normalize(N*cos(th)+(T*cos(ph)+B*sin(ph))*sin(th)); }
  vec3 D=reflect(V,N); if(!water){ float up=dot(D,Ng),mn=max(.35*-dot(V,Ng),.004); if(up<mn) D=normalize(D+Ng*(mn-up)); } vec3 S=P+N*(.01+g.x*.002); float far=water?4000.:min(40.+g.x*2.,600.); if(D.z>0.) far=min(far,(-S.z-.3)/D.z*.98); if(far<=0.) return;
  vec3 E=S+D*far; vec2 a=ppProject(S),b=ppProject(E); vec2 dl=b-a; // clip to the screen
  vec2 tm=mix(vec2(1e3),vec2((dl.x>0.?1.-a.x:-a.x)/dl.x,(dl.y>0.?1.-a.y:-a.y)/dl.y),step(1e-6,abs(dl))); float mx=min(1.,min(tm.x,tm.y)); float ia=1./-S.z,ib=1./-E.z;
  float px=length(dl*mx*pHalf.xy); const int NS=36; float t0=0.,hit=-1.; float za=-S.z; 
  for(int i=0;i<NS;i++){ float u=(float(i)+.3+n*.7)/float(NS); float t=u*mix(u,1.,saturate(1.-px/900.)*.7)*mx; vec2 q=a+dl*t; float zr=1./mix(ia,ib,t); float zs=texelFetch(pGeo,clamp(ivec2(q*pHalf.xy),ivec2(0),ivec2(pHalf.xy)-1),0).x;
    float lo=min(za,zr),hi=max(za,zr),thk=zs>90.?zs*.4:.35+zs*.07; if(zs<PP_SKY&&hi>zs*1.0015&&lo<zs+thk&&dot(ppView(q,zs)-P,Ng)>.03+.012*abs(zs-g.x)){ hit=t; break; } za=zr; t0=t; }
  if(hit<0.) return; float t1=hit; for(int i=0;i<6;i++){ float t=(t0+t1)*.5; vec2 q=a+dl*t; float zr=1./mix(ia,ib,t),zs=texelFetch(pGeo,ivec2(q*pHalf.xy),0).x; if(zr>zs) t1=t; else t0=t; }
  vec2 q=a+dl*t1; vec4 hg=ppGeo(ivec2(q*pHalf.xy)); if(hg.x>PP_SKY) return; float zr=1./mix(ia,ib,t1); if(abs(zr-hg.x)>(hg.x>90.?hg.x*.3:.4+hg.x*.08)) return;
  vec3 H=ppView(q,hg.x); if(hg.x<8.&&dot(ppUnoct(hg.yz),D)>.6) return; float w; vec2 pu=ppPrevUv(pInvView*H+pCamDelta,w); vec2 e=smoothstep(vec2(0.),vec2(.09,.07),pu)*smoothstep(vec2(0.),vec2(.09,.07),1.-pu); float hd=length(H-P);
  float lod=clamp(log2(1.+rough*rough*hd/hg.x*pHalf.y*.8),0.,5.); vec3 c=min(textureLod(pPrev,pu,lod).rgb,vec3(12.)); float conf=e.x*e.y*smoothstep(.5,.32,rough); if(any(isnan(c))) return; o=vec4(c*conf,conf); oD=vec4(hd); }`);

export const SSR_TEMPORAL = S(/* glsl */`
uniform sampler2D pCur,pDist,pHist,pVel; uniform float pReset,pWaterY; layout(location=0) out vec4 o;
void main(){ ivec2 ip=ivec2(gl_FragCoord.xy); vec4 g=ppGeo(ip); vec4 c=texelFetch(pCur,ip,0),m=vec4(0.),m2=vec4(0.); float hd=0.,hw=0.,cn=0.; if(ppMat(g.w).x>.5&&pWaterY<-1e5){ o=vec4(0.); return; }
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ ivec2 k=clamp(ip+ivec2(x,y),ivec2(0),ivec2(pHalf.xy)-1); if(pWaterY<-1e5&&ppMat(texelFetch(pGeoN,k,0).z).x>.5) continue; cn++; vec4 s=texelFetch(pCur,k,0); m+=s; m2+=s*s; float d=texelFetch(pDist,k,0).x; if(d>0.){ hd+=d; hw++; } }
  m/=cn; if(m.a<=0.){ o=vec4(0.); return; } { float k=smoothstep(.02,.3,m.a); m*=k; c*=k; } vec4 sd=sqrt(max(m2/cn-m*m,0.)); vec2 uv=(vec2(ip*2)+.5)*pRes.zw; vec3 v=ppView(uv,g.x); vec4 mv=texelFetch(pVel,ip*2,0); vec2 pu;
  if(mv.z>.25) pu=uv+pJit-mv.xy; else { float w; vec3 q=pInvView*(v+normalize(v)*(hw>0.?hd/hw:0.)); pu=ppPrevUv(q+pCamDelta,w); } // follow the virtual image, not the mirror surface
  if(pReset>.5||any(lessThan(pu,vec2(0.)))||any(greaterThan(pu,vec2(1.)))){ o=m; return; } vec4 h=clamp(textureLod(pHist,pu+.25*pHalf.zw,0.),m-sd*1.5,m+sd*1.5); o=mix(h,mix(c,m,.5),.1); }`);

// lighting resolve: split ambient/sun via material code, apply AO+GI to ambient, contact shadows to sun, aerial perspective, then reflections and shafts
export const COMPOSITE = (atmo, f) => HEAD + atmo + COMMON + GB + /* glsl */`
uniform sampler2D pColor,pDepth${f.ao ? ',pGI,pContact' : ''}${f.ssr ? ',pSSR' : ''}${f.shafts ? ',pShafts' : ''};
uniform vec3 pAmb; uniform vec4 pAO; // power, strength, gi strength, contact strength
uniform float pSSRk,pWaterY,pShaftK; layout(location=0) out vec4 o;
void main(){ ivec2 ip=ivec2(gl_FragCoord.xy); vec4 src=texelFetch(pColor,ip,0); vec3 col=min(max(src.rgb,0.),vec3(400.)); if(any(isnan(col))) col=vec3(0.); float z=ppLin(texelFetch(pDepth,ip,0).x); bool sky=z>PP_SKY;
  vec3 rel=pInvView*ppView(vUv,sky?30000.:z); vec3 W=pCam+rel; vec4 m=ppMat(src.a);
  // joint bilateral upsample weights
  ivec2 b=ip>>1; vec2 f=vec2(ip&1)*.5; ivec2 mxh=ivec2(pHalf.xy)-1; vec4 w; ivec2 k[4]; vec2 zz=vec2(0.);
  for(int i=0;i<4;i++){ ivec2 t=ivec2(i&1,i>>1); k[i]=min(b+t,mxh); float gz=texelFetch(pGeo,k[i],0).x; w[i]=(t.x==1?f.x:1.-f.x)*(t.y==1?f.y:1.-f.y)*(1./(.002+abs(1./gz-1./z)*z*4.))+1e-5; } w/=w.x+w.y+w.z+w.w;
  if(!sky){
  ${f.ao ? `vec4 gi=vec4(0.); float ct=0.; for(int i=0;i<4;i++){ gi+=texelFetch(pGI,k[i],0)*w[i]; ct+=texelFetch(pContact,k[i],0).x*w[i]; }
    if(m.w>.5){ vec3 sun=col*m.y,amb=col-sun; vec3 alb=clamp(amb/pAmb,vec3(0.),vec3(.9)); float a=mix(1.,pow(saturate(gi.a),pAO.x),pAO.y); vec3 mb=max(vec3(a),((a*(2.0404*alb-.3324)-(4.7951*alb-.6417))*a+(2.7552*alb+.6903))*a);
      col=sun*mix(1.,ct,pAO.w)*mix(1.,a,.12)+amb*mb+alb*gi.rgb*pAO.z; }` : ''}
    col=atmoApply(col,pCam,W);
  ${f.ssr ? `bool water=abs(W.y-pWaterY)<.4+z*.002; if(water||m.w>.5&&m.x<.55){ vec4 rf=vec4(0.); float rw=1e-4; for(int i=0;i<4;i++){ float rk=w[i]*(pWaterY>-1e5||ppMat(texelFetch(pGeoN,k[i],0).z).x<.5?1.:0.); rf+=texelFetch(pSSR,k[i],0)*rk; rw+=rk; } rf/=rw;
    if(rf.a>.01){ vec4 gg=ppGeo(b); vec3 V=normalize(rel),N=water?vec3(0.,1.,0.):pInvView*ppUnoct(gg.yz); float c=saturate(-dot(N,V)),f0=water?.02:m.z,F=f0+(1.-f0)*pow(1.-c,5.)*(water?1.:1.-m.x); vec3 E=atmoSky(normalize(reflect(V,N)*vec3(1.,water?1.:sign(reflect(V,N).y+.001),1.))); // the material already added sky IBL: swap it for the traced hit
      float amb=ppLum(col)*(1.-m.y*m.w); float k=min(ppLum(E*F)*rf.a*pSSRk,amb*.92); col=col*(1.-k/max(ppLum(col),1e-5))+rf.rgb*F*pSSRk; } }` : ''}
  }
  ${f.shafts ? `vec3 sh=vec3(0.); for(int i=0;i<4;i++) sh+=texelFetch(pShafts,k[i],0).rgb*w[i]; col+=sh*pShaftK;` : ''}
  o=vec4(col,1.); }`;

// temporal AA with upsampling: jitter-aware gaussian reconstruction, catmull-rom history, YCoCg variance clip
export const TAA = S(/* glsl */`
uniform sampler2D pColor,pHist,pVel; uniform vec4 pOut; uniform float pReset; layout(location=0) out vec4 o;
vec3 toY(vec3 c){ return vec3(.25*c.r+.5*c.g+.25*c.b,.5*c.r-.5*c.b,-.25*c.r+.5*c.g-.25*c.b); } vec3 toR(vec3 y){ return vec3(y.x+y.y-y.z,y.x+y.z,y.x-y.y-y.z); }
vec3 tm(vec3 c){ return c/(1.+max(c.r,max(c.g,c.b))); } vec3 itm(vec3 c){ return c/max(1.-max(c.r,max(c.g,c.b)),1e-3); }
vec3 hist(vec2 uv){ vec2 s=pOut.xy,p=uv*s,c=floor(p-.5)+.5,f=p-c; vec2 w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),w12=w1+w2; vec2 t0=(c-1.)/s,t3=(c+2.)/s,t12=(c+w2/w12)/s;
  vec4 r=vec4(tm(max(textureLod(pHist,vec2(t12.x,t0.y),0.).rgb,0.)),1.)*w12.x*w0.y+vec4(tm(max(textureLod(pHist,vec2(t0.x,t12.y),0.).rgb,0.)),1.)*w0.x*w12.y+vec4(tm(max(textureLod(pHist,t12,0.).rgb,0.)),1.)*w12.x*w12.y+vec4(tm(max(textureLod(pHist,vec2(t3.x,t12.y),0.).rgb,0.)),1.)*w3.x*w12.y+vec4(tm(max(textureLod(pHist,vec2(t12.x,t3.y),0.).rgb,0.)),1.)*w12.x*w3.y; return max(r.rgb/r.a,0.); }
void main(){ vec2 pu=vUv*pRes.xy,pj=pu-pJit*pRes.xy; ivec2 c=ivec2(floor(pj)),mx=ivec2(pRes.xy)-1; vec3 s=vec3(0.),m=vec3(0.),m2=vec3(0.),mn=vec3(1e3),mxx=vec3(-1e3); float ws=0.,wm=0.,best=1e9; vec3 vel=vec3(0.);
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ ivec2 q=clamp(c+ivec2(x,y),ivec2(0),mx); vec3 t=toY(tm(texelFetch(pColor,q,0).rgb)); vec2 d=vec2(c+ivec2(x,y))+.5-pj; float w=exp(-2.3*dot(d,d)); s+=t*w; ws+=w; wm=max(wm,w); m+=t; m2+=t*t; if((x&y)==0){ mn=min(mn,t); mxx=max(mxx,t); }
    if(x*x==y*y){ vec4 v=texelFetch(pVel,q,0); if(v.w<best){ best=v.w; vel=v.xyz; } } }
  s/=ws; m/=9.; vec3 sd=sqrt(max(m2/9.-m*m,0.)); vec2 hu=vUv-vel.xy; 
  if(pReset>.5||any(lessThan(hu,vec2(0.)))||any(greaterThan(hu,vec2(1.)))){ o=vec4(itm(toR(s)),1.); return; }
  vec3 h=toY(hist(hu)); float sp=length(vel.xy*pOut.xy); float g=vel.z>.25?1.:mix(1.35,1.,saturate(sp*.15)); vec3 e=sd*g+1e-4,dv=h-m; vec3 a=abs(dv/e); float k=max(a.x,max(a.y,a.z)); if(k>1.) h=m+dv/k; h=clamp(h,min(mn,m-sd*.5),max(mxx,m+sd*.5));
  float al=vel.z>.75?.16:.07+.05*saturate(sp*.1); al*=mix(.35,1.,wm); 
  float wc=al,wh=1.-al; o=vec4(itm(toR((s*wc+h*wh)/(wc+wh))),1.); if(any(isnan(o))) o=vec4(texelFetch(pColor,clamp(c,ivec2(0),mx),0).rgb,1.); }`);

export const DOWN2 = S(`uniform sampler2D pTex; uniform vec2 pPx; layout(location=0) out vec4 o; void main(){ vec3 c=vec3(0.); for(int i=0;i<4;i++){ vec3 s=min(textureLod(pTex,vUv+(vec2(i&1,i>>1)-.5)*pPx,0.).rgb,vec3(150.)); c+=s; } o=vec4(c*.25,1.); }`, false);
export const BLOOM_DOWN = S(/* glsl */`uniform sampler2D pTex; uniform vec2 pPx; uniform float pFirst; layout(location=0) out vec4 o;
vec3 T(float x,float y){ return textureLod(pTex,vUv+vec2(x,y)*pPx,0.).rgb; } float K(vec3 c){ return pFirst>.5?1./(1.+max(c.r,max(c.g,c.b))*.25):1.; }
void main(){ vec3 a=T(-2.,2.),b=T(0.,2.),c=T(2.,2.),d=T(-2.,0.),e=T(0.,0.),f=T(2.,0.),g=T(-2.,-2.),h=T(0.,-2.),i=T(2.,-2.),j=T(-1.,1.),k=T(1.,1.),l=T(-1.,-1.),m=T(1.,-1.);
  vec3 q0=(j+k+l+m)*.25,q1=(a+b+d+e)*.25,q2=(b+c+e+f)*.25,q3=(d+e+g+h)*.25,q4=(e+f+h+i)*.25; float w0=.5*K(q0),w1=.125*K(q1),w2=.125*K(q2),w3=.125*K(q3),w4=.125*K(q4); o=vec4((q0*w0+q1*w1+q2*w2+q3*w3+q4*w4)/(w0+w1+w2+w3+w4),1.); }`, false);
export const BLOOM_UP = S(/* glsl */`uniform sampler2D pTex,pBase; uniform vec2 pPx; uniform float pMix; layout(location=0) out vec4 o;
vec3 T(float x,float y){ return textureLod(pTex,vUv+vec2(x,y)*pPx,0.).rgb; } void main(){ vec3 c=T(0.,0.)*4.+(T(-1.,0.)+T(1.,0.)+T(0.,1.)+T(0.,-1.))*2.+T(-1.,-1.)+T(1.,-1.)+T(-1.,1.)+T(1.,1.); o=vec4(mix(textureLod(pBase,vUv,0.).rgb,c/16.,pMix),1.); }`, false);

// 1x1: r exposure, g sun visibility (both adapted over time)
export const EXPOSURE = S(/* glsl */`uniform sampler2D pTex,pHist,pDepth; uniform vec4 pExp; uniform vec3 pSunUv; uniform float pDt; layout(location=0) out vec4 o;
void main(){ float s=0.,w=0.; for(int y=0;y<10;y++)for(int x=0;x<12;x++){ vec2 u=(vec2(x,y)+.5)/vec2(12.,10.); vec2 d=u-vec2(.5,.45); float k=exp(-dot(d,d)*4.); s+=log2(clamp(ppLum(textureLod(pTex,u,4.).rgb),.01,6.))*k; w+=k; }
  float e=clamp(pow(pExp.x/exp2(s/w),pExp.w),pExp.y,pExp.z); float v=0.; if(pSunUv.z>0.) for(int i=0;i<16;i++){ float r=sqrt((float(i)+.5)/16.)*.011,t=float(i)*2.39996; vec2 u=pSunUv.xy+vec2(cos(t)*pRes.y*pRes.z,sin(t))*r; if(all(greaterThan(u,vec2(0.)))&&all(lessThan(u,vec2(1.)))&&ppLin(textureLod(pDepth,u,0.).x)>PP_SKY) v+=1./16.; }
  vec2 h=texelFetch(pHist,ivec2(0),0).rg; if(!(h.x>0.)||pDt<0.) o=vec4(e,v,0.,1.); else o=vec4(exp2(mix(log2(h.x),log2(e),1.-exp(-pDt*(e<h.x?2.2:1.3)))),mix(h.y,v,1.-exp(-pDt*14.)),0.,1.); }`);

// camera + object motion blur. Hero is flagged in velocity.z and never receives nor donates blur
export const MOTION = S(/* glsl */`uniform sampler2D pTex,pVel; uniform float pShutter; uniform vec4 pOut; layout(location=0) out vec4 o;
void main(){ vec4 c=textureLod(pTex,vUv,0.); vec4 v0=textureLod(pVel,vUv-pJit,0.); vec2 v=v0.xy*pShutter*(v0.z>.25?.6:1.); float l=length(v*vec2(pOut.x/pOut.y,1.)); if(v0.z>.75||l*pOut.y<1.){ o=c; return; } v*=min(1.,.045/l);
  float n=ppIGN(gl_FragCoord.xy,pProjZ.w); vec3 s=c.rgb; float w=1.; const int N=8; for(int i=0;i<N;i++){ float t=(float(i)+n)/float(N)-.5; vec2 u=vUv+v*t; if(any(lessThan(u,vec2(0.)))||any(greaterThan(u,vec2(1.)))) continue; vec4 vs=textureLod(pVel,u-pJit,0.); if(vs.z>.75) continue; float k=vs.w<v0.w*.6?saturate(length(vs.xy)/max(length(v0.xy),1e-5)):1.; s+=min(textureLod(pTex,u,0.).rgb,vec3(60.))*k; w+=k; } o=vec4(s/w,1.); }`);

export const DOF = S(/* glsl */`uniform sampler2D pTex,pDepth; uniform vec2 pDof; uniform vec4 pOut; layout(location=0) out vec4 o;
float coc(float z){ return saturate((z-pDof.x)/(z+pDof.x*.5))*pDof.y; } void main(){ float c0=coc(ppLin(textureLod(pDepth,vUv-pJit,0.).x)); vec3 s=textureLod(pTex,vUv,0.).rgb; float w=1.; float R=c0*pOut.y*.011; if(R>.6) for(int i=0;i<40;i++){ float r=sqrt((float(i)+.5)/40.)*R,t=float(i)*2.39996; vec2 u=vUv+vec2(cos(t),sin(t))*r*pOut.zw; float c=coc(ppLin(textureLod(pDepth,u-pJit,0.).x)); float k=smoothstep(0.,1.,c*pOut.y*.011-r+1.); s+=min(textureLod(pTex,u,0.).rgb,vec3(40.))*k; w+=k; } o=vec4(s/w,1.); }`);

export const FINAL = S(/* glsl */`uniform sampler2D pTex,pBloom,pExpT; uniform vec4 pOut; uniform vec4 pFx; // bloom, ca, vignette, grain
uniform vec3 pSunUv; uniform vec4 pGrade; // saturation, contrast, tonemapper, sharpen
uniform float pFlare; layout(location=0) out vec4 o;
float h1(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec3 agx(vec3 v){ const mat3 A=mat3(.856627153315983,.137318972929847,.11189821299995,.0951212405381588,.761241990602591,.0767994186031903,.0482516061458583,.101439036467562,.811302368396859); const mat3 B=mat3(1.1271005818144368,-.1413297634984383,-.14132976349843826,-.11060664309660323,1.157823702216272,-.11060664309660294,-.016493938717834573,-.016493938717834257,1.2519364065950405);
  const mat3 I=mat3(.6274,.0691,.0164,.3293,.9195,.0880,.0433,.0113,.8956),J=mat3(1.6605,-.1246,-.0182,-.5876,1.1329,-.1006,-.0728,-.0083,1.1187); v=A*(I*v); v=clamp((log2(max(v,1e-10))+12.47393)/16.5,0.,1.); vec3 x2=v*v,x4=x2*x2; v=15.5*x4*x2-40.14*x4*v+31.96*x4-6.868*x2*v+.4298*x2+.1191*v-.00232;
  float l=ppLum(v); v=pow(max(v,0.),vec3(1.22)); v=l+1.32*(v-l)*1.; v=B*v; v=pow(max(v,0.),vec3(2.2)); return clamp(J*v,0.,1.); }
vec3 aces(vec3 v){ v*=.92; v=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*v; v=(v*(v+.0245786)-.000090537)/(v*(.983729*v+.4329510)+.238081); return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*v,0.,1.); }
vec3 neutral(vec3 c){ float x=min(c.r,min(c.g,c.b)),k=x<.08?x-6.25*x*x:.04; c-=k; float p=max(c.r,max(c.g,c.b)); if(p<.76) return c; float d=.24,np=1.-d*d/(p+d-.76); c*=np/p; return mix(c,vec3(np),1.-1./(.15*(p-np)+1.)); }
vec3 ghost(vec2 u){ vec2 a=vec2(pOut.x/pOut.y,1.),s=(pSunUv.xy-.5)*a,p=(u-.5)*a; vec3 r=vec3(0.); 
  float d1=length(p+s*.55),d2=length(p+s*1.15),d3=length(p-s*.35),d4=length(p+s*.25); r+=vec3(.35,.8,.5)*smoothstep(.055,.03,d1)*.10; r+=vec3(.9,.45,.25)*smoothstep(.14,.09,d2)*smoothstep(.02,.13,d2)*.09; r+=vec3(.4,.55,1.)*smoothstep(.032,.015,d3)*.12; r+=vec3(1.,.7,.4)*smoothstep(.018,.006,d4)*.16;
  float hr=length(p-s); vec3 hal=exp(-pow((vec3(hr)-vec3(.415,.4,.385))*38.,vec3(2.))); r+=hal*.045*smoothstep(-.4,.6,dot(normalize(p-s+1e-4),normalize(-s+1e-4))); 
  vec2 q=p-s; float an=atan(q.y,q.x); float st=pow(abs(cos(an*3.+.35)),90.)+.35*pow(abs(cos(an*7.+1.1)),40.); r+=vec3(1.,.86,.66)*st*exp(-hr*9.)*.8; return r; }
float dirt(vec2 u){ vec2 a=vec2(pOut.x/pOut.y,1.); float d=0.; for(int i=0;i<3;i++){ float sc=5.+float(i)*6.; vec2 p=u*a*sc,c=floor(p); vec2 q=vec2(h1(c+float(i)*17.),h1(c+91.+float(i)*7.)); float r=.08+.3*h1(c+7.); d+=smoothstep(r,r*.75,length(fract(p)-.2-.6*q))*h1(c+3.)*step(.6,h1(c+11.)); } return d*.4; }
void main(){ vec2 e=vUv-.5; float r2=dot(e,e); vec3 c=textureLod(pTex,vUv,0.).rgb; vec2 px=pOut.zw;
  vec3 n=textureLod(pTex,vUv+vec2(0.,px.y),0.).rgb,s=textureLod(pTex,vUv-vec2(0.,px.y),0.).rgb,w=textureLod(pTex,vUv-vec2(px.x,0.),0.).rgb,E=textureLod(pTex,vUv+vec2(px.x,0.),0.).rgb;
  // contrast-adaptive sharpening on luminance (no halos: limited by local range)
  float lc=ppLum(c),ln=ppLum(n),ls=ppLum(s),lw=ppLum(w),le=ppLum(E),mn=min(lc,min(min(ln,ls),min(lw,le))),mx=max(lc,max(max(ln,ls),max(lw,le))); float am=sqrt(saturate(min(mn,1.6*mx-mx*.6-mn*.0)/max(mx,1e-4))); float l2=clamp(lc+(lc*4.-ln-ls-lw-le)*pGrade.w*am,mn*.9,mx*1.08); c*=l2/max(lc,1e-5);
  if(pFx.y>.0002){ vec2 ca=e*r2*pFx.y; c.r+=textureLod(pTex,vUv-ca,0.).r-textureLod(pTex,vUv,0.).r; c.b+=textureLod(pTex,vUv+ca,0.).b-textureLod(pTex,vUv,0.).b; }
  vec3 bl=textureLod(pBloom,vUv,0.).rgb; vec2 ex=texelFetch(pExpT,ivec2(0),0).rg; float dt=ex.y>.01&&pSunUv.z>0.?dirt(vUv):0.; c=mix(c,bl,pFx.x)+bl*dt*.05*ex.y*pFlare;
  if(pSunUv.z>0.&&ex.y>.01) c+=ghost(vUv)*ex.y*pFlare*.3*smoothstep(.8,.3,length(pSunUv.xy-.5));
  c=max(c*ex.x*(1.-pFx.z*smoothstep(.08,.6,r2)),0.);
  c=pGrade.z<.5?agx(c):pGrade.z<1.5?aces(c):pGrade.z<2.5?neutral(c):mix(agx(c),neutral(c*1.05),.5);
  // filmic split tone, contrast and vibrance in display-linear perceptual space
  vec3 g=pow(max(c,0.),vec3(1./2.2)); float l=dot(g,vec3(.299,.587,.114)); g+=(vec3(.0,.001,.003)*(1.-smoothstep(0.,.45,l))*smoothstep(0.,.08,l)+vec3(.014,.004,-.014)*smoothstep(.45,.95,l)*(1.-smoothstep(.95,1.,l)));
  { float k=pow(1.-saturate(l),6.); g=mix(g,pow(max(g,0.),vec3(.8)),k*.55); l=dot(g,vec3(.299,.587,.114)); }
  { float dk=1.-smoothstep(.05,.38,l),bl=saturate((g.b-max(g.r,g.g))*6.); g=mix(g,vec3(l),dk*bl*.42); } // sky-lit shadows stay cool but not navy
  float sat=max(g.r,max(g.g,g.b))-min(g.r,min(g.g,g.b)); g=mix(vec3(l),g,1.+(pGrade.x-1.)*(1.-sat*.8)); g=mix(g,g*g*(3.-2.*g),pGrade.y); c=pow(max(g,0.),vec3(2.2));
  c=mix(c*12.92,1.055*pow(max(c,1e-6),vec3(1./2.4))-.055,step(.0031308,c)); float gr=h1(gl_FragCoord.xy+fract(pProjZ.w*.137)*917.)+h1(gl_FragCoord.xy+fract(pProjZ.w*.271)*613.+5.)-1.; l=ppLum(c); c+=gr*(pFx.w*(1.-l*.7)+1./255.); o=vec4(c,1.); }`);

export const DEBUG = S(/* glsl */`uniform sampler2D pTex,pDepth; uniform int pMode; layout(location=0) out vec4 o; void main(){ vec4 t=textureLod(pTex,vUv,0.); vec3 c=t.rgb;
  if(pMode==0) c=vec3(t.a); else if(pMode==1) c=t.rgb; else if(pMode==2) c=pow(t.rgb*2.,vec3(.4545)); else if(pMode==3) c=pInvView*ppUnoct(t.xy)*.5+.5; else if(pMode==4) c=vec3(fract(log2(ppLin(t.x)))); else if(pMode==5) c=pow(t.rgb*4.,vec3(.4545)); else if(pMode==6) c=vec3(t.x); else if(pMode==7) c=vec3(abs(t.xy)*20.,t.z); else if(pMode==8){ vec4 m=ppMat(t.z); c=m.w>.5?m.xyz:vec3(1.,0.,1.); } o=vec4(c,1.); }`);

// fallback shafts when no shadow maps are readable: radial sky-occlusion streaks from the sun
export const RADIAL = S(/* glsl */`uniform sampler2D pGeo; uniform vec3 pSunUv,pSunCol; layout(location=0) out vec4 o; void main(){ o=vec4(0.); if(pSunUv.z<=0.) return; vec2 d=(pSunUv.xy-vUv); float n=ppIGN(gl_FragCoord.xy,pProjZ.w),s=0.; for(int i=0;i<20;i++){ vec2 u=vUv+d*(float(i)+n)/20.; if(any(lessThan(u,vec2(0.)))||any(greaterThan(u,vec2(1.)))) break; s+=step(PP_SKY,texelFetch(pGeo,ivec2(u*pHalf.xy),0).x)*(1.-float(i)/26.); }
  float a=length(d*vec2(pHalf.x*pHalf.w,1.)); o=vec4(pSunCol*s/20.*.05*exp(-a*3.2),1.); }`);
