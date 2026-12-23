import { HEAD, COMMON } from './common.js';
import { RADIAL } from './shaders.js';
import { compiles } from './passes.js';
import { damp } from '../../core/rng.js';

const MARCH = glsl => HEAD + glsl + COMMON + /* glsl */`
uniform sampler2D pGeo,pHist; uniform vec3 pSunW,pSunCol; uniform vec4 pMed; uniform float pReset; layout(location=0) out vec4 o; // pMed: density, max distance, ambient floor y, height falloff
void main(){ ivec2 ip=ivec2(gl_FragCoord.xy); float z=texelFetch(pGeo,ip,0).x; vec2 uv=(vec2(ip*2)+.5)*pRes.zw; vec3 vd=ppView(uv,1.); float sl=length(vd); vec3 D=pInvView*(vd/sl); float L=min(z*sl,pMed.y); float c=dot(D,pSunW);
  float ph=mix((1.-.49)/pow(1.49-1.4*c,1.5),(1.-.09)/pow(1.09-.6*c,1.5),.45)*.0795775; float n=ppIGN(gl_FragCoord.xy,pProjZ.w),s=0.,t0=0.; const int NS=8;
  for(int i=0;i<NS;i++){ float u=float(i+1)/float(NS),t1=L*u*(.35+.65*u); float t=mix(t0,t1,n); vec3 w=pCam+D*t; s+=(t1-t0)*lgtTerrainSun(w)*lgtCascadeVis(w)*smoothstep(0.,3.,t); t0=t1; }
  vec3 v=pSunCol*(s*pMed.x*ph); if(any(isnan(v))) v=vec3(0.); float zz=min(z*sl,45.); vec3 rel=D*zz; float pw; vec2 pu=ppPrevUv(rel+pCamDelta,pw);
  if(pReset<.5&&all(greaterThan(pu,vec2(0.)))&&all(lessThan(pu,vec2(1.)))){ vec4 h=textureLod(pHist,pu+.25*pHalf.zw,0.); v=mix(h.rgb,v,abs(h.a-min(z,2e4))<.2*h.a+2.?.08:.35); } o=vec4(v,min(z,2e4)); }`;

/** volumetric sun shafts: ray-marched through the cascades + terrain light map; radial sky-occlusion streaks when unavailable */
export function shaftShader(ctx, mk, t) {
  const L = ctx.lighting; let ok = false, log = ''; if (L?.glsl) { [ok, log] = compiles(ctx.renderer, MARCH(L.glsl)); if (!ok) console.warn('[post] shaft march disabled\n' + log); }
  if (!ok) { const m = mk(RADIAL, { pGeo: t.geo }); return { dispose: () => m.dispose(), draw(P, rt) { P.draw(m, rt[0]); } }; }
  const m = mk(MARCH(L.glsl), { ...L.uniforms, pGeo: t.geo, pHist: { value: null }, pMed: { value: new ctx.THREE.Vector4(.0004, 90, 0, 0) } }); let den = .0004;
  return { dispose: () => m.dispose(), draw(P, rt) { const s = ctx.player.s, z = ctx.track.zoneAt(s)?.id, near = ctx.track.sections.some(q => q.type === 'gallery' && s > q.s0 - 40 && s < q.s1 + 20);
    den = damp(den, near ? .0014 : z === 'forest' ? .0014 : .00022, 1, ctx.rawDt ?? .016); m.uniforms.pMed.value.x = den; rt.reverse(); m.uniforms.pHist.value = rt[1].texture; P.draw(m, rt[0]); } };
}
