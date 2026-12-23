import * as THREE from 'three';
import { makeRT, passMaterial, runPass, macrotask } from './pass.js';
/* GPU ray tracing of the terrain heightfield into a world-XZ lightmap.
   out: R+G = height of the sun-shadow volume (split hi/lo so half floats keep cm precision), B = penumbra half width (m), A = sky visibility */
const HEAD = /* glsl */`precision highp float; precision highp sampler2D; in vec2 vUv; out vec4 o; uniform sampler2D tH; uniform vec2 size; uniform vec3 sun;
#ifdef MANUAL
float H(vec2 uv){ vec2 s=vec2(textureSize(tH,0)), p=clamp(uv,0.,1.)*s-.5, i=floor(p), f=p-i; ivec2 a=ivec2(i), m=ivec2(s)-1; 
 #define F(x,y) texelFetch(tH,clamp(a+ivec2(x,y),ivec2(0),m),0).r
 return mix(mix(F(0,0),F(1,0),f.x),mix(F(0,1),F(1,1),f.x),f.y); }
#else
float H(vec2 uv){ return textureLod(tH,uv,0.).r; }
#endif
bool outside(vec2 u){ return u.x<0.||u.y<0.||u.x>1.||u.y>1.; }`;
const SKYV = HEAD + /* glsl */`void main(){ float h0=H(vUv); vec2 e=8./size; vec2 g=vec2(H(vUv+vec2(e.x,0))-H(vUv-vec2(e.x,0)),H(vUv+vec2(0,e.y))-H(vUv-vec2(0,e.y)))/16.; float v=0.; const int A=24;
 float jit=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
 for(int a=0;a<A;a++){ float an=(float(a)+jit)*6.2831853/float(A); vec2 d=vec2(cos(an),sin(an)); float own=max(dot(g,d),0.), mx=own, r=14.; for(int i=0;i<30;i++){ vec2 u=vUv+d*r/size; if(outside(u)) break; mx=max(mx,(H(u)-h0-1.)/r); r*=1.21; }
  float s1=mx*mx/(1.+mx*mx), s0=own*own/(1.+own*own); v+=1.-(s1-s0*.75); }
 o=vec4(clamp(v/float(A),0.,1.),0,0,1); }`;
const SUNV = HEAD + /* glsl */`uniform sampler2D tV; void main(){ vec2 L=normalize(sun.xz); float tn=sun.y/length(sun.xz), h0=H(vUv), S=-1e4, tb=10.; float r=7.; vec2 uv; 
 for(int i=0;i<STEPS;i++){ uv=vUv+L*r/size; if(outside(uv)) break; float y=H(uv)-r*tn; if(y>S){ S=y; tb=r; } if(h0+r*tn>MAXH) break; r+=max(2.,r*.0105); }
 S=max(S,h0-400.); float w=max(tb*sqrt(1.+tn*tn)*.0047*2.2/ (sun.y),.7); // penumbra from the sun's angular size, slightly widened
 vec2 e=4./size; float gr=length(vec2(H(vUv+vec2(e.x,0))-H(vUv-vec2(e.x,0)),H(vUv+vec2(0,e.y))-H(vUv-vec2(0,e.y)))/8.); w=max(w,gr*3.2); S-=gr*3.4; // cliffs span many metres per texel: soften + bias with slope, no banding
 float hi=floor(S/64.+.5)*64.; vec2 px=1./vec2(textureSize(tV,0)); float v=0.; for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++) v+=textureLod(tV,vUv+vec2(x,y)*px,0.).r*(x==0?2.:1.)*(y==0?2.:1.); o=vec4(S,0.,w,v/16.); 
 o.r=hi; o.g=S-hi; }`;
export const LM_SIZE = q => q === 'low' ? 1024 : 2048;
export async function traceLightmap(ctx, target) {
  const { renderer, terrain } = ctx, tex = terrain.heightTex, b = terrain.bounds, t0 = performance.now(), gl = renderer.getContext();
  const manual = tex.magFilter !== THREE.LinearFilter || tex.type === THREE.FloatType && !gl.getExtension('OES_texture_float_linear');
  const u = { tH: { value: tex }, size: { value: new THREE.Vector2(b.sizeX, b.sizeZ) }, sun: { value: ctx.uniforms.uSunDir.value }, tV: { value: null } }, def = { ...(manual ? { MANUAL: 1 } : {}), STEPS: 420, MAXH: (terrain.maxHeight ?? 2600).toFixed(1) };
  const V = makeRT(512, 512), a = passMaterial(SKYV, u, def), s = passMaterial(SUNV, u, def);
  runPass(renderer, a, V); gl.flush(); await macrotask(); u.tV.value = V.texture;
  const n = 4, T = target.width / n; for (let j = 0; j < n; j++) { for (let i = 0; i < n; i++) runPass(renderer, s, target, 0, [i * T, j * T, T, T]); gl.flush(); await macrotask(); }
  a.dispose(); s.dispose(); V.dispose(); return performance.now() - t0;
}
