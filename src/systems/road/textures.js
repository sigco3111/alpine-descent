import * as THREE from 'three';
import { rng } from '../../core/rng.js';
/* All road / structure textures, generated on the GPU (tileable), plus a small CPU noise tile shared with gameplay queries.
   Packing: SURF arrays -> [albedo: rgb = sqrt(linear albedo), a = cavity AO] and [detail: rg = normal.xy, b = roughness, a = height] */
export const L = { GRANITE: 0, CONCRETE: 1, STEEL: 2, TIMBER: 3, PLAIN: 4, PLY: 5, MASONRY: 6, TURF: 7, PLATE: 8, STRAW: 9 };
export const TILE = [1.6, 3.2, 1.0, 1.4, 1.5, 2.4, 4.0, 5.0, .6, 1.1]; // metres per repeat
export const LAYERS = 10;

const COMMON = /* glsl */`
precision highp float; precision highp int;
in vec2 vUv; out vec4 o; uniform int uLayer, uPass; uniform float uRes;
uint uh(uvec2 p){ p=p*1664525u+1013904223u; p.x+=p.y*1664525u; p.y+=p.x*1664525u; p^=p>>16u; p.x+=p.y*1664525u; p.y+=p.x*1664525u; p^=p>>16u; return p.x^(p.y*2654435769u); }
float h1(ivec2 p,int s){ return float(uh(uvec2(p+ivec2(s*131+7,s*57+3)))&0xffffffu)/16777215.; }
vec2 h2(ivec2 p,int s){ return vec2(h1(p,s),h1(p,s+77)); }
ivec2 wr(ivec2 p, ivec2 n){ return ivec2(((p.x%n.x)+n.x)%n.x,((p.y%n.y)+n.y)%n.y); }
float vn(vec2 u, ivec2 n, int s){ vec2 p=u*vec2(n); ivec2 i=ivec2(floor(p)); vec2 f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(h1(wr(i,n),s),h1(wr(i+ivec2(1,0),n),s),f.x),mix(h1(wr(i+ivec2(0,1),n),s),h1(wr(i+ivec2(1,1),n),s),f.x),f.y); }
float fb(vec2 u, ivec2 n, int o, int s){ float a=.5,r=0.,w=0.; for(int i=0;i<o;i++){ r+=a*vn(u,n,s+i*13); w+=a; a*=.55; n*=2; } return r/w; }
/* worley: x=f1, y=f2-f1 edge-ish distance (true border distance), zw=cell hash */
vec4 wo(vec2 u, ivec2 n, float jit, int s){ vec2 p=u*vec2(n); ivec2 i=ivec2(floor(p)); vec2 f=fract(p); float md=9.; vec2 mr; ivec2 mg;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ ivec2 g=ivec2(x,y); vec2 r=vec2(g)+.5+(h2(wr(i+g,n),s)-.5)*jit-f; float d=dot(r,r); if(d<md){md=d;mr=r;mg=g;} }
  float e=9.; for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){ ivec2 g=mg+ivec2(x,y); vec2 r=vec2(g)+.5+(h2(wr(i+g,n),s)-.5)*jit-f; vec2 q=r-mr; if(dot(q,q)>1e-5) e=min(e,dot(.5*(mr+r),normalize(q))); }
  return vec4(sqrt(md),e,h2(wr(i+mg,n),s+500)); }
/* same but also gives offset to the cell centre, for tilted stone faces */
vec2 wc(vec2 u, ivec2 n, float jit, int s){ vec2 p=u*vec2(n); ivec2 i=ivec2(floor(p)); vec2 f=fract(p); float md=9.; vec2 mr; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ ivec2 g=ivec2(x,y); vec2 r=vec2(g)+.5+(h2(wr(i+g,n),s)-.5)*jit-f; float d=dot(r,r); if(d<md){md=d;mr=r;} } return mr; }
struct S { vec3 a; float h, r, ao; }; // albedo linear, height (metres-ish scaled by uBump), roughness, cavity
`;
const FULL = `out vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }`;

// --- aggregate textures (road): r = sqrt luminance factor, gb = normal, a = height
const ROADFRAG = COMMON + /* glsl */`
float H; float LUM;
void asphalt(vec2 u){ // 1.5 m tile
  float big=0.,lum=.36+.10*vn(u,ivec2(400),9);
  vec2 w=u+ (vec2(vn(u,ivec2(90),3),vn(u,ivec2(90),4))-.5)*.004;
  float bind=.18+.12*fb(u,ivec2(120),3,21); float h=bind;
  for(int k=0;k<3;k++){ ivec2 n= k==0?ivec2(118):k==1?ivec2(205):ivec2(380); int sd=30+k*9; vec4 c=wo(w,n,.92,sd); vec2 r=wc(w,n,.92,sd);
    float keep=step(k==0?.42:k==1?.35:.3,c.z); float m=smoothstep(.02,.17,c.y+(vn(u,ivec2(700),5)-.5)*.06)*keep;
    vec2 tilt=(vec2(fract(c.z*17.3),fract(c.w*23.7))-.5); float top=(k==0?.86:k==1?.68:.5)+.25*(c.w-.5)-dot(tilt,r)*.55; top-= (1.-smoothstep(.0,.34,c.y))*.16; top=min(top,.92+.05*c.w);
    float sh=mix(bind,top,m); if(sh>h){ h=sh; float t=fract(c.w*7.7+c.z*3.1); lum=mix(lum, t<.62? mix(.50,.72,t/.62) : t<.9? mix(.76,.98,(t-.62)/.28): .34, m); lum*= .92+.16*vn(u,ivec2(620),8); } }
  // pores
  float po=vn(u,ivec2(210),61); h-=smoothstep(.76,.95,po)*.22; lum*=1.-.35*smoothstep(.76,.95,po);
  H=h; LUM=clamp(lum,0.,1.); }
void gravel(vec2 u){ // 1.5 m tile
  float h=.12+.16*fb(u,ivec2(24),5,3); float lum=.36+.2*fb(u,ivec2(60),4,14);
  for(int k=0;k<3;k++){ ivec2 n=k==0?ivec2(22):k==1?ivec2(46):ivec2(100); int sd=140+k*11; vec2 w=u+(vec2(vn(u,n*2,3),vn(u,n*2,4))-.5)*.3/vec2(n); vec4 c=wo(w,n,.95,sd); vec2 r=wc(w,n,.95,sd);
    float keep=step(k==0?.55:k==1?.4:.25,c.z); vec2 t=vec2(fract(c.z*17.3),fract(c.w*23.7))-.5; float dome=smoothstep(0.,.42,c.y); dome=sqrt(dome);
    float amp=k==0?1.:k==1?.62:.38; float s=(.18+amp*.72*dome*(.7+.5*c.w)-dot(t,r)*.35*amp)*keep+ (fb(u,ivec2(130),3,71)-.5)*.05; if(s>h&&keep>.5){ h=s; lum=.5+.42*fract(c.w*5.3+c.z)+.12*(fb(u,ivec2(160),3,55)-.5); lum*=mix(.55,1.,dome); } }
  H=h*.95; LUM=clamp(lum,0.,1.); }
void setts(vec2 u){ // granite cobble 1.5 m tile, ~11 cm setts, running bond
  ivec2 n=ivec2(13,14); vec2 p=u*vec2(n); float row=floor(p.y); p.x+=mod(row,2.)*.5+ (h1(ivec2(int(row)%14,3),2)-.5)*.3; ivec2 id=ivec2(floor(p)); id.x=((id.x%13)+13)%13; id.y=id.y%14; vec2 f=fract(p)-.5; f+=(vec2(fb(u,ivec2(40),3,5),fb(u,ivec2(40),3,6))-.5)*.12;
  vec2 sz=vec2(.43,.42)-h2(id,4)*.045; vec2 q=abs(f)-sz+.1; float d=length(max(q,0.))+min(max(q.x,q.y),0.)-.1; float m=smoothstep(.03,-.05,d); float dome=1.-.35*dot(f,f)*2.;
  vec2 t=h2(id,8)-.5; float h=mix(.18+.12*fb(u,ivec2(150),3,8),.72*dome+dot(t,f)*.22+.10*(fb(u,ivec2(70),5,31)-.5)+.12*h1(id,6),m);
  H=h; LUM=mix(.34+.15*vn(u,ivec2(300),3),.52+.28*h1(id,12)+.22*(fb(u,ivec2(180),3,41)-.5),m); }
void ev(vec2 u){ if(uLayer==0) asphalt(u); else if(uLayer==1) gravel(u); else setts(u); }
void main(){ float e=1./uRes; float k = uLayer==0?.0045:uLayer==1?.017:.014; // relief in metres
  ev(vUv+vec2(e,0)); float hx=H; ev(vUv+vec2(0,e)); float hy=H; ev(vUv); float s=k/(1.5*e); vec3 n=normalize(vec3((H-hx)*s,(H-hy)*s,1.));
  o=vec4(LUM,n.xy*.5+.5,clamp(H,0.,1.)); }`;

// --- structure materials
const SURFFRAG = COMMON + /* glsl */`
S granite(vec2 u, int s){ S r; float f=fb(u,ivec2(5),6,s), g=fb(u,ivec2(40),4,s+3); vec4 c=wo(u,ivec2(330),1.,s+5); float sp=c.z;
  vec3 col=mix(vec3(.22,.215,.21),vec3(.36,.345,.32),f); col*= sp<.18?.62:sp>.80?1.28:1.; col*=.72+.56*g;
  float cr=wo(u+ (vec2(fb(u,ivec2(8),4,7),fb(u,ivec2(8),4,8))-.5)*.12,ivec2(3),1.,s+8).y; float ck=(1.-smoothstep(.0,.014,cr))*smoothstep(.5,.62,fb(u,ivec2(5),4,s+60)); 
  float h=f*.8+g*.35+.05*c.w-ck*.18; float li=smoothstep(.56,.66,fb(u,ivec2(7),6,s+20)); float ly=smoothstep(.63,.68,fb(u,ivec2(11),6,s+31));
  col=mix(col,vec3(.40,.42,.33)*(.7+.6*g),li*.65); col=mix(col,vec3(.40,.29,.09)*(.6+.7*g),ly*.6); col*=1.-.5*ck; r.a=col; r.h=h+li*.03; r.r=.86; r.ao=1.-.5*ck; return r; }
S concrete(vec2 u){ S r; float f=fb(u,ivec2(4),6,2), g=fb(u,ivec2(60),4,5); float nb=16.; float b=u.y*nb; ivec2 id=ivec2(int(floor(b)),1); float e=min(fract(b),1.-fract(b)); float grain=fb(u*vec2(1.,1.),ivec2(10,256),3,11+0);
  float xj=fract(u.x*2.+h1(id,3)); float vj=min(xj,1.-xj)*2.; float seam=max(1.-smoothstep(.0,.05,e),1.-smoothstep(0.,.006,vj)); float lvl=h1(id,9);
  vec3 col=mix(vec3(.34,.33,.308),vec3(.48,.468,.44),f*.7+.3*lvl); col*=.86+.28*g; col*=.93+.14*grain;
  float st=smoothstep(.45,.85,fb(vec2(u.x,u.y*.999),ivec2(22,2),4,40)); col=mix(col,col*vec3(.42,.40,.37),st*.7*smoothstep(.2,.8,fb(u,ivec2(5),4,43))); // drip staining
  float ef=smoothstep(.62,.8,fb(u,ivec2(12,3),5,47)); col=mix(col,vec3(.55,.54,.5),ef*.4);
  float bug=smoothstep(.82,.95,vn(u,ivec2(150),60))*step(.5,vn(u,ivec2(20),61)); 
  vec2 th=fract(u*vec2(4.,2.))-.5; float tie=1.-smoothstep(.010,.015,length(th*vec2(.5,1.))); 
  r.a=col*(1.-.5*seam*.8)*(1.-.6*bug)*(1.-.55*tie); r.h=.5+.05*lvl-.13*seam+.05*f+.03*grain-.14*bug-.4*tie+.02*g; r.r=.82+.1*g-.1*st; r.ao=1.-.35*seam-.5*tie; return r; }
S steel(vec2 u){ S r; vec4 c=wo(u+(vec2(vn(u,ivec2(60),1),vn(u,ivec2(60),2))-.5)*.02,ivec2(46),1.,4); float f=fb(u,ivec2(4),5,8), g=fb(u,ivec2(90),3,9); float st=fb(u,ivec2(40,2),4,12);
  vec3 col=mix(vec3(.42,.44,.46),vec3(.60,.615,.62),c.z*.55+f*.45); col*=.82+.3*st*f*1.3; float wh=smoothstep(.6,.78,fb(u,ivec2(8),6,17)); col=mix(col,vec3(.5),wh*.4);
  r.a=col; r.h=.5+.012*c.z+.02*g; r.r=.36+.18*c.w*.6+.25*wh+.12*f; r.ao=1.; return r; }
S timber(vec2 u){ S r; vec2 w=u+vec2(0.,(fb(u,ivec2(3,5),4,3)-.5)*.05); float ring=fb(w,ivec2(2,64),5,6); float fine=fb(w,ivec2(6,320),3,9); 
  float kn=0.; vec2 kc=vec2(0.); vec4 c=wo(u*vec2(1.,1.),ivec2(3,7),1.,21); vec2 kr=wc(u,ivec2(3,7),1.,21); float kd=length(kr*vec2(1.4,.5)); if(c.z>.6) kn=1.-smoothstep(.05,.13,kd); float rr=c.z>.6? .5+.5*sin(kd*90.):0.; ring=mix(ring,ring*.6+rr*.3,c.z>.6?1.-smoothstep(.1,.4,kd):0.);
  float ck=smoothstep(.70,.80,fb(w,ivec2(3,90),4,14)); vec3 col=mix(vec3(.20,.175,.15),vec3(.37,.34,.30),ring); col*=.75+.5*fine; col=mix(col,vec3(.24,.15,.085),smoothstep(.45,.75,fb(u,ivec2(3),4,30))*.45); col=mix(col,vec3(.07,.045,.03),kn*.8+ck*.8);
  r.a=col; r.h=.5+.22*(ring-.5)+.16*(fine-.5)-.35*ck-.06*kn; r.r=.85; r.ao=1.-.55*ck; return r; }
S plain(vec2 u){ S r; float f=fb(u,ivec2(4),6,2), g=fb(u,ivec2(50),4,5); float dr=smoothstep(.5,.85,fb(u,ivec2(30,2),4,7)); float chip=smoothstep(.72,.76,fb(u,ivec2(26),5,11))*smoothstep(.5,.6,f);
  r.a=vec3(.86)*(1.-.22*f)*(1.-.18*dr); r.a=mix(r.a,vec3(.28,.2,.15),chip*.7); r.h=.5+.01*g-.05*chip; r.r=.42+.25*f+.2*chip; r.ao=1.; return r; }
S ply(vec2 u){ S r; vec2 w=u+vec2(0.,(fb(u,ivec2(2,3),4,3)-.5)*.16); float gr=fb(w,ivec2(1,22),5,6), fine=fb(w,ivec2(5,300),3,9); float cath=.5+.5*sin((w.y+gr*.12)*160.); vec3 col=mix(vec3(.42,.27,.135),vec3(.60,.43,.25),gr*.6+.25*cath*gr+.2); col*=.88+.24*fine;
  vec4 c=wo(u,ivec2(4,5),1.,33); float kd=length(wc(u,ivec2(4,5),1.,33)*vec2(1.2,1.)); float kn=c.z>.72?1.-smoothstep(.03,.07,kd):0.; col=mix(col,vec3(.16,.08,.035),kn*.8); 
  float gm=fb(u,ivec2(6),6,40); col*=1.-.38*smoothstep(.45,.8,gm); float sc=smoothstep(.72,.8,fb(u,ivec2(90,3),4,50))*smoothstep(.4,.6,fb(u,ivec2(6),3,52)); col=mix(col,vec3(.05,.045,.04),sc*.55);
  float sj=min(fract(u.x*2.),1.-fract(u.x*2.))/2.; float jt=1.-smoothstep(.0008,.0018,sj); vec2 sv=vec2(sj*2.4,abs(fract(u.y*8.)-.5)/8.*2.4)-vec2(.03,0.); float scr=1.-smoothstep(.0035,.005,length(sv)); 
  r.a=col*(1.-.85*jt)*(1.-.7*scr); r.h=.5+.03*fine+.02*gr-.3*jt-.2*scr; r.r=.62+.2*gm; r.ao=1.-.6*jt; return r; }
S masonry(vec2 u){ S r; float rows=11.; float yy=u.y*rows+ (fb(u,ivec2(5,4),3,90)-.5)*.10; float row=floor(yy); int ri=int(mod(row,rows)); float cnt=5.+floor(h1(ivec2(ri,5),2)*3.); float xx=u.x*cnt+h1(ivec2(ri,9),3); float wob=(vn(vec2(u.x,float(ri)/11.),ivec2(int(cnt)*1,11),6)-.5)*.0; float cx=floor(xx+wob); ivec2 id=ivec2(int(mod(cx,cnt)),ri);
  float jl=(h1(id,14)-.5)*.35, jr=(h1(ivec2(int(mod(cx+1.,cnt)),ri),14)-.5)*.35; vec2 f=vec2((fract(xx)-jl)/(1.+jr-jl),fract(yy)); // jittered vertical joints
  if(fract(xx)<jl){ f.x=1.; } vec2 m=vec2(4./cnt,4./rows); vec2 dd=min(f,1.-f)*m; float n1=fb(u,ivec2(30),4,15); float d=min(dd.x,dd.y)-.012-.012*(n1-.5); vec2 q=max(vec2(.05)-dd,0.); d=min(d,.05-length(q)-.012); float mk=smoothstep(.0,.012,d);
  float f1=fb(u,ivec2(12),6,18), g=fb(u,ivec2(120),3,19); float t=h1(id,21), t2=h1(id,22); vec3 col=mix(vec3(.23,.22,.205),vec3(.40,.375,.335),t); if(t2>.86) col=mix(col,vec3(.36,.27,.19),.6); if(t2<.12) col*=.7; col*=.72+.55*f1; float sp=wo(u,ivec2(330),1.,5).z; col*=sp<.15?.6:sp>.85?1.25:1.;
  vec3 mor=vec3(.33,.315,.285)*(.75+.4*g); col=mix(mor,col,mk); float li=smoothstep(.60,.68,fb(u,ivec2(9),6,61)); col=mix(col,vec3(.36,.38,.29),li*.5); float run=smoothstep(.5,.8,fb(u,ivec2(26,3),4,66)); col*=1.-.42*run;
  float bulge=smoothstep(0.,.09,d); r.a=col; r.h=mix(.12+.05*g,.34+.42*sqrt(bulge)*(.6+.5*t2)+.42*(f1-.5)+.06*g,mk); r.r=.88; r.ao=mix(.55,1.,smoothstep(-.01,.03,d)); return r; }
S turf(vec2 u){ S r; float f=fb(u,ivec2(6),6,2), g=fb(u,ivec2(200),3,5), b=fb(u,ivec2(90,90),4,9); vec4 c=wo(u,ivec2(120),1.,14); vec3 gr=mix(vec3(.055,.085,.018),vec3(.15,.175,.045),b); gr=mix(gr,vec3(.22,.19,.075),smoothstep(.5,.75,f)*.6); gr*=.55+.9*c.z*smoothstep(0.,.4,c.y+.2); 
  float so=smoothstep(.60,.68,fb(u,ivec2(9),6,33)); vec3 s=mix(vec3(.12,.085,.05),vec3(.22,.18,.13),g); r.a=mix(gr,s,so); r.h=.4+.35*b+.25*c.z*(1.-so)+.3*f+.1*g; r.r=.95; r.ao=.6+.4*b; return r; }
S plate(vec2 u){ S r; vec2 p=u*12.; vec2 id=floor(p); vec2 f=fract(p)-.5; float a=mod(id.x+id.y,2.)<.5?.7854:-.7854; vec2 q=vec2(cos(a)*f.x+sin(a)*f.y,-sin(a)*f.x+cos(a)*f.y); float d=length(q/vec2(.46,.15)); float t=1.-smoothstep(.72,1.,d); float n=fb(u,ivec2(6),6,3), g=fb(u,ivec2(120),3,4); float ru=smoothstep(.55,.68,n)*(1.-.75*t);
  vec3 col=mix(vec3(.30,.30,.30),vec3(.50,.50,.49),t*.8+.2*g); col=mix(col,mix(vec3(.17,.065,.022),vec3(.30,.13,.045),g),ru); r.a=col; r.h=.3+.35*t+.05*g*ru+.02*g; r.r=mix(mix(.55,.30,t),.85,ru); r.ao=1.-.25*(1.-t)*smoothstep(1.4,.9,d); return r; }
S straw(vec2 u){ S r; float h=0.; float lum=.3; for(int k=0;k<5;k++){ float a=float(k)*.11-.2; ivec2 n=ivec2(5+k,70+k*17); vec2 w=u+vec2(0.,(fb(u,ivec2(4,3),3,k*7)-.5)*.10); float v=vn(w,n,k*11+3); float q=smoothstep(.5,.9,v)*(.6+.1*float(k)); if(q>h){h=q; lum=.35+.65*vn(w,n*ivec2(2,1),k*5+60);} } vec3 c=mix(vec3(.16,.10,.035),vec3(.56,.42,.17),lum*smoothstep(0.,.5,h)); r.a=c*(.85+.3*fb(u,ivec2(5),4,80)); r.h=h; r.r=.8; r.ao=.45+.55*smoothstep(0.,.5,h); return r; }
S ev(vec2 u){ if(uLayer==0) return granite(u,1); if(uLayer==1) return concrete(u); if(uLayer==2) return steel(u); if(uLayer==3) return timber(u); if(uLayer==4) return plain(u); if(uLayer==5) return ply(u); if(uLayer==6) return masonry(u); if(uLayer==7) return turf(u); if(uLayer==8) return plate(u); return straw(u); }
uniform float uTile, uRelief;
void main(){ S s=ev(vUv); if(uPass==0){ o=vec4(sqrt(clamp(s.a,0.,1.)),s.ao); return; } float e=1./uRes; float k=uRelief/(uTile*e); float hx=ev(vUv+vec2(e,0)).h, hy=ev(vUv+vec2(0,e)).h; vec3 n=normalize(vec3((s.h-hx)*k,(s.h-hy)*k,1.)); o=vec4(n.xy*.5+.5,s.r,clamp(s.h,0.,1.)); }`;
const RELIEF = [.03, .022, .012, .008, .01, .006, .05, .07, .009, .03];

function bake(renderer, frag, uniforms, jobs) {
  const cam = new THREE.Camera(), sc = new THREE.Scene(), mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FULL, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); m.frustumCulled = false; sc.add(m);
  const prev = renderer.getRenderTarget(), ac = renderer.autoClear; renderer.autoClear = false;
  for (const j of jobs) { j.set(uniforms); j.rt.texture.mipmapsAutoUpdate = j.last !== false; renderer.setRenderTarget(j.rt, j.layer ?? 0); renderer.render(sc, cam); }
  renderer.setRenderTarget(prev); renderer.autoClear = ac; mat.dispose(); m.geometry.dispose();
}
const opts = aniso => ({ depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: aniso });

export async function makeTextures(ctx) {
  const { renderer, quality } = ctx, lo = quality.name === 'low', aniso = Math.min(16, renderer.capabilities.getMaxAnisotropy());
  const yieldNow = () => new Promise(r => setTimeout(r));
  const RA = lo ? 1024 : 2048, RS = lo ? 512 : 1024;
  const asphalt = new THREE.WebGLRenderTarget(RA, RA, opts(aniso)), ground = new THREE.WebGLArrayRenderTarget(1024, 1024, 2, opts(aniso));
  const U = { uLayer: { value: 0 }, uPass: { value: 0 }, uRes: { value: RA }, uTile: { value: 1 }, uRelief: { value: 1 } };
  bake(renderer, ROADFRAG, U, [
    { rt: asphalt, set: u => { u.uLayer.value = 0; u.uRes.value = RA; } },
    { rt: ground, layer: 0, last: false, set: u => { u.uLayer.value = 1; u.uRes.value = 1024; } }, { rt: ground, layer: 1, set: u => { u.uLayer.value = 2; } }]);
  await yieldNow();
  const alb = new THREE.WebGLArrayRenderTarget(RS, RS, LAYERS, opts(aniso)), det = new THREE.WebGLArrayRenderTarget(RS, RS, LAYERS, opts(aniso)), jobs = [];
  for (const pass of [0, 1]) for (let i = 0; i < LAYERS; i++) jobs.push({ rt: pass ? det : alb, layer: i, last: i === LAYERS - 1, set: u => { u.uLayer.value = i; u.uPass.value = pass; u.uRes.value = RS; u.uTile.value = TILE[i]; u.uRelief.value = RELIEF[i]; } });
  bake(renderer, SURFFRAG, U, jobs); await yieldNow();
  const noise = makeNoise(aniso); await yieldNow();
  const damage = await makeDamage(aniso, lo ? 512 : 1024, yieldNow);
  return { asphalt: asphalt.texture, ground: ground.texture, alb: alb.texture, det: det.texture, noise, damage };
}

/* 256² tile, 4 decorrelated fbm channels (0..1, contrast-stretched). Sampled identically on the CPU by surfaceAt(). */
function makeNoise() {
  const N = 256, d = new Uint8Array(N * N * 4), r = rng(77);
  for (let c = 0; c < 4; c++) { const a = new Float32Array(N * N); let amp = 1; const f0 = c === 2 ? 16 : 4, oct = c === 2 ? 4 : 6;
    for (let o = 0; o < oct; o++) { const F = f0 << o; if (F > N) break; const g = new Float32Array(F * F); for (let i = 0; i < g.length; i++) g[i] = r(); const st = F / N;
      const w = new Float32Array(N), i0 = new Int32Array(N), i1 = new Int32Array(N); for (let x = 0; x < N; x++) { const p = x * st, i = Math.floor(p), f = p - i; i0[x] = i; i1[x] = (i + 1) % F; w[x] = f * f * (3 - 2 * f); }
      for (let y = 0; y < N; y++) { const a0 = i0[y] * F, a1 = i1[y] * F, wy = w[y]; for (let x = 0; x < N; x++) { const wx = w[x], p = g[a0 + i0[x]], q = g[a0 + i1[x]], s = g[a1 + i0[x]], t = g[a1 + i1[x]]; const u = p + (q - p) * wx; a[y * N + x] += amp * (u + (s + (t - s) * wx - u) * wy); } } amp *= c === 1 ? .62 : .5; }
    let mn = 1e9, mx = -1e9; for (const v of a) { if (v < mn) mn = v; if (v > mx) mx = v; } for (let i = 0; i < a.length; i++) d[i * 4 + c] = 255 * (a[i] - mn) / (mx - mn); }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
/* Damage strips: 10 m wide (u) x 24 m long (v), features never touch strip ends so any layer can follow any other.
   R = crack tent field (1 at centre -> 0 at 5 cm), G = bitumen crack-seal tent (r = 12 cm), B = stains */
export const DMG = { layers: 6, W: 10, H: 24 };
async function makeDamage(aniso, W, yieldNow) {
  const H = W * 2, LN = DMG.layers, data = new Uint8Array(W * H * 4 * LN), c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true });
  const kx = W / DMG.W, ky = H / DMG.H;
  for (let l = 0; l < LN; l++) { const r = rng(900 + l * 37); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'lighten'; g.lineCap = g.lineJoin = 'round';
    g.setTransform(kx, 0, 0, ky, 0, 0); // draw in metres
    const tent = (pts, rad, ch, n = 7) => { const p = new Path2D(); pts.forEach((q, i) => i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1])); for (let i = 1; i <= n; i++) { const v = Math.round(255 * i / n); g.strokeStyle = `rgb(${ch === 0 ? v : 0},${ch === 1 ? v : 0},${ch === 2 ? v : 0})`; g.lineWidth = 2 * rad * (1 - (i - .75) / n); g.stroke(p); } };
    const walk = (x, y, a, len, wander, st = .12) => { const o = [[x, y]]; let b = a; for (let q = 0; q < len; q += st) { b += (r() - .5) * wander; b += (a - b) * .12; x += Math.cos(b) * st; y += Math.sin(b) * st; if (y < .5 || y > DMG.H - .5 || x < .1 || x > DMG.W - .1) break; o.push([x, y]); } return o; };
    const branch = (x, y, a, len, dep) => { const p = walk(x, y, a, len, 1.1, .07); tent(p, .05, 0); if (dep > 0) for (let i = 0; i < 3; i++) { const q = p[(r() * p.length) | 0]; branch(q[0], q[1], a + (r() < .5 ? -1 : 1) * (.5 + r() * .8), len * (.25 + r() * .4), dep - 1); } };
    // hairline cracks
    for (let i = 0; i < 3 + l; i++) branch(1.5 + r() * 7, 2 + r() * 20, (r() < .5 ? 1 : -1) * Math.PI / 2 + (r() - .5) * .7, 1.5 + r() * 4, 2);
    // transverse thermal cracks, some of them sealed
    for (let i = 0; i < 2; i++) { const y = 3 + r() * 18, p = walk(.8 + r() * 3, y, (r() - .5) * .25, 3 + r() * 6, 1, .1); tent(p, .05, 0); if (r() < .75) tent(p, .07, 1, 6); }
    // tar snakes
    for (let i = 0; i < (l % 3 === 0 ? 5 : 2); i++) { const p = walk(1.5 + r() * 7, 1 + r() * 8, Math.PI / 2 + (r() - .5) * .3, 4 + r() * 13, .55, .16); tent(p, .06 + r() * .02, 1, 6); if (r() < .6) { const q = p[(p.length * .5) | 0]; tent(walk(q[0], q[1], (r() < .5 ? .3 : 2.6), 1 + r() * 2.5, .8, .12), .055, 1, 6); } }
    // alligator cracking patch in a wheel path
    if (l % 2) { const cx = [2.5, 4.1, 5.9, 7.4][l % 4], cy = 6 + r() * 11; for (let i = 0; i < 26; i++) { const x = cx + (r() - .5) * .9, y = cy + (r() - .5) * 3.4; const a = r() * 6.28; tent(walk(x, y, a, .25 + r() * .5, 1.8, .06), .04, 0, 5); tent(walk(x, y, a + 2.1, .2 + r() * .4, 1.8, .06), .04, 0, 5); } }
    // oil drips and stains along lane centres
    for (let i = 0; i < 70; i++) { const big = r() < .05, x = (r() < .5 ? 3.25 : 6.75) + (r() + r() - 1) * (big ? 1 : .55), y = 1 + r() * 22, R = big ? .12 + r() * .28 : .02 + r() * r() * .09, v = Math.round(70 + r() * 130); const gr = g.createRadialGradient(x, y, 0, x, y, R); gr.addColorStop(0, `rgb(0,0,${v})`); gr.addColorStop(.55, `rgb(0,0,${(v * .75) | 0})`); gr.addColorStop(1, 'rgb(0,0,0)'); g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, R, R * (1 + r() * .8), 0, 0, 7); g.fill(); }
    data.set(g.getImageData(0, 0, W, H).data, l * W * H * 4); if (l & 1) await yieldNow(); }
  const t = new THREE.DataArrayTexture(data, W, H, LN); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return t;
}
