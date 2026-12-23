// GPU bake of normals / occlusion / sun visibility and biome weights for every clip level, with full mip chains.
import * as THREE from 'three';
import { createGPU, NOISE } from './gpu.js';
export async function bakeSurface(ctx, { hTex, dep, F, heightAt }) {
  const G = createGPU(ctx.renderer), N = 2048, aniso = Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy()), sun = ctx.uniforms.uSunDir.value;
  const arr = type => { const rt = new THREE.WebGLArrayRenderTarget(N, N, 3, { type, format: THREE.RGBAFormat, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: false }); rt.texture.anisotropy = aniso; return rt; };
  const nrm = arr(THREE.HalfFloatType), bio = arr(THREE.UnsignedByteType); const depT = G.data(dep, N, N, THREE.RedFormat, THREE.LinearFilter);
  const common = `${NOISE} uniform sampler2D tH,tNx;uniform float uS,uC,uSn;out vec4 o;float H(vec2 p){return texture(tH,(p+uS*.5)/uS+.5/2048.).x;}float HX(vec2 p){float m=max(abs(p.x),abs(p.y));return m<uS*.5-uC?H(p):texture(tNx,(p+uSn*.5)/uSn+.5/2048.).x;}`;
  const nM = G.mat(`${common} uniform vec3 uSun;void main(){vec2 p=(gl_FragCoord.xy-.5)*uC-uS*.5;float e=uC,h=H(p);vec2 g=vec2(HX(p-vec2(e,0))-HX(p+vec2(e,0)),HX(p-vec2(0,e))-HX(p+vec2(0,e)))/(2.*e);vec3 n=normalize(vec3(g.x,1.,g.y));
   float ao=0.;float j=h22(ivec2(gl_FragCoord.xy)).x;for(int a=0;a<12;a++){float an=(float(a)+j)*PI/6.;vec2 d=vec2(cos(an),sin(an));float m=dot(-g,d)*0.;for(int k=0;k<7;k++){float r=uC*1.6*pow(2.1,float(k));m=max(m,(HX(p+d*r)-h)/r);}ao+=1.-m/sqrt(1.+m*m);}ao/=12.;
   vec2 sd=normalize(uSun.xz);float ts=uSun.y/length(uSun.xz),vis=1.;for(int k=0;k<72;k++){float r=uC*1.5*pow(1.075,float(k))+uC*float(k)*.6;if(r>14000.)break;float rh=h+uC*.25+r*ts;vis=min(vis,.5+(rh-HX(p+sd*r))/(r*.045+uC*.7));}vis=smoothstep(0.,1.,clamp(vis,0.,1.));
   o=vec4(n.x,n.z,ao,vis);}`, { tH: { value: null }, tNx: { value: null }, uS: { value: 0 }, uC: { value: 0 }, uSn: { value: 0 }, uSun: { value: sun } });
  // rock, snow, forest, scree
  const bM = G.mat(`${common} uniform sampler2D tDep;uniform float uHasDep;void main(){vec2 p=(gl_FragCoord.xy-.5)*uC-uS*.5;float h=H(p),e=max(uC,8.);vec2 g=vec2(HX(p+vec2(e,0))-HX(p-vec2(e,0)),HX(p+vec2(0,e))-HX(p-vec2(0,e)))/(2.*e);float s=length(g);float E=e*4.;float cur=(HX(p+vec2(E,0))+HX(p-vec2(E,0))+HX(p+vec2(0,E))+HX(p-vec2(0,E))-4.*h)/(E*4.);
   float n1=fbm(p/420.,5),n2=fbm(p/90.+7.,4),n3=fbm(p/1500.+3.,3);float d=uHasDep>.5?texture(tDep,(p+uS*.5)/uS+.5/2048.).x:max(0.,cur*12.);
   float north=clamp(g.y*.6+g.x*.35,-1.,1.);// >0: faces away from the sun (sun is WNW; N/E faces hold snow)
   float rock=smoothstep(.72,1.05,s+n2*.35-smoothstep(1500.,2300.,h)*.15);
   float sl=1880.+n3*450.+n1*300.-cur*1100.-north*260.;float snow=smoothstep(-160.,240.,h-sl)*smoothstep(2.05,1.2,s+n2*.55-smoothstep(2000.,2900.,h)*.35);
   snow=max(snow,smoothstep(2500.,3000.,h+n1*300.)*smoothstep(2.3,1.3,s+n2*.4));
   snow=max(snow,smoothstep(.35,.6,cur*3.2+n2*.9+n1*.5-smoothstep(1300.,900.,h)*.62)*smoothstep(860.,1000.,h)*smoothstep(1.2,.7,s)*.95);
   float scree=smoothstep(.42,.6,s)*(1.-rock)*smoothstep(.02,.3,cur+n2*.35+smoothstep(900.,1500.,h)*.5-.12);scree=max(scree,smoothstep(1250.,1750.,h+n1*300.)*(1.-rock)*.8);
   float tl=905.+n1*150.+n3*120.;float forest=smoothstep(tl+30.,tl-60.,h)*smoothstep(1.35,.9,s+n2*.3)*smoothstep(-.18,.12,n1*1.1+n2*.55+smoothstep(.12,.45,s)*.55-.22);
   forest*=smoothstep(446.,470.,h);
   // authored: clear around the hairpins, meadows and village; dense in the Arvenwald
   float fz=smoothstep(900.,350.,length((p-vec2(1350.,-1150.))*vec2(.9,.75)));forest=max(forest,fz*smoothstep(1.3,.8,s)*smoothstep(-.35,-.05,n1+n2*.5));
   forest*=1.-smoothstep(560.,330.,length((p-vec2(1640.,520.))*vec2(1.,.9)));float me=smoothstep(520.,300.,length((p-vec2(250.,-960.))*vec2(.42,1.)));forest*=1.-.93*me*smoothstep(-.42,-.2,-n1);forest*=1.-smoothstep(420.,260.,length((p-vec2(-520.,-840.))*vec2(.6,1.)));
   forest*=1.-rock;forest*=1.-snow;rock*=1.-snow;scree*=(1.-snow)*(1.-forest);
   o=clamp(vec4(rock,snow,forest,scree),0.,1.);}`, { tH: { value: null }, tNx: { value: null }, uS: { value: 0 }, uC: { value: 0 }, uSn: { value: 0 }, tDep: { value: depT }, uHasDep: { value: 0 } });
  const S = [8192, 16384, 65536]; for (let l = 0; l < 3; l++) { for (const m of [nM, bM]) { const u = m.uniforms; u.tH.value = hTex[l]; u.tNx.value = hTex[Math.min(l + 1, 2)]; u.uS.value = S[l]; u.uC.value = S[l] / N; u.uSn.value = S[Math.min(l + 1, 2)]; if (u.uHasDep) u.uHasDep.value = l ? 0 : 1; } for (const rt of [nrm, bio]) rt.texture.generateMipmaps = l === 2; G.run(nM, nrm, l); G.run(bM, bio, l); }
  const cpu = new Uint8Array(N * N * 4); { const r = ctx.renderer, p = r.getRenderTarget(), one = new THREE.WebGLRenderTarget(N, N, { depthBuffer: false }); G.run(G.mat(`uniform sampler2DArray t;out vec4 o;void main(){o=texelFetch(t,ivec3(gl_FragCoord.xy,0),0);}`, { t: { value: bio.texture } }), one); await r.readRenderTargetPixelsAsync(one, 0, 0, N, N, cpu); one.dispose(); r.setRenderTarget(p); }
  // 1 m normals along the road
  const an = new THREE.WebGLRenderTarget(F.W, F.AH, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
  { const a = new THREE.DataTexture(F.atlas, F.W, F.AH, THREE.RGFormat, THREE.FloatType); a.needsUpdate = true; G.run(G.mat(`uniform sampler2D t;out vec4 o;void main(){ivec2 i=ivec2(gl_FragCoord.xy);vec2 c=texelFetch(t,i,0).xy;float l=texelFetch(t,i-ivec2(1,0),0).x,r=texelFetch(t,i+ivec2(1,0),0).x,d=texelFetch(t,i-ivec2(0,1),0).x,u=texelFetch(t,i+ivec2(0,1),0).x;vec3 n=normalize(vec3(l-r,2.,d-u));o=vec4(n.x,n.z,c.y,clamp((l+r+d+u-4.*c.x)*.5,-1.,1.));}`, { t: { value: a } }), an); a.dispose(); }
  G.dispose();
  const out = { grass: 0, rock: 0, snow: 0, forest: 0, scree: 0 };
  const biomeAt = slopeAt => (x, z, o = { ...out }) => { const i = Math.max(0, Math.min(2047, Math.round((x + 4096) / 4))), j = Math.max(0, Math.min(2047, Math.round((z + 4096) / 4))), k = (j * N + i) * 4, s = slopeAt(x, z); const st = Math.min(1, Math.max(0, (s - .85) / .35)); const keep = 1 - st; o.snow = cpu[k + 1] / 255 * keep; o.rock = Math.max(cpu[k] / 255, st) * (1 - o.snow); o.forest = cpu[k + 2] / 255 * keep; o.scree = cpu[k + 3] / 255 * keep; o.grass = Math.max(0, 1 - o.snow - o.rock - o.scree); return o; };
  return { uniforms: { tNrm: { value: nrm.texture }, tBio: { value: bio.texture }, tAtN: { value: an.texture } }, biomeAt, nrm, bio, cpu };
}
