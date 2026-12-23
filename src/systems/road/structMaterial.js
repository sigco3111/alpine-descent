import * as THREE from 'three';
import { patchMaterial } from '../../core/patch.js';
/* One material for walls, rails, concrete, wood, steel, straw: texture-array layer per vertex, macro variation from world position. */
export function makeStructMaterial(tex) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, envMapIntensity: 1 });
  patchMaterial(m, 'road-struct', sh => {
    Object.assign(sh.uniforms, { tAlb: { value: tex.alb }, tDet: { value: tex.det }, tNoise: { value: tex.noise } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aTint; attribute vec4 aMat; varying vec4 vTint; varying vec4 vMat; varying vec2 vSuv; varying vec3 vWp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTint=aTint; vMat=aMat; vSuv=uv; vWp=(modelMatrix*vec4(position,1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec4 vTint; varying vec4 vMat; varying vec2 vSuv; varying vec3 vWp; uniform mediump sampler2DArray tAlb, tDet; uniform sampler2D tNoise; vec4 stD; float stAO, stW;
mat3 stTBN(vec3 N,vec3 p,vec2 uv){ vec3 q0=dFdx(p),q1=dFdy(p); vec2 s0=dFdx(uv),s1=dFdy(uv); vec3 a=cross(q1,N),b=cross(N,q0); vec3 T=a*s0.x+b*s1.x,B=a*s0.y+b*s1.y; float d=max(dot(T,T),dot(B,B)); float k=d==0.?0.:inversesqrt(d); return mat3(T*k,B*k,N); }`)
    .replace('#include <map_fragment>', `
{ float ly=floor(vMat.x+.5); vec4 a=texture(tAlb,vec3(vSuv,ly)); stD=texture(tDet,vec3(vSuv,ly)); vec3 c=a.rgb*a.rgb; float nz=texture2D(tNoise,vWp.xz*.031+vWp.y*.023).r, nv=texture2D(tNoise,vec2(vWp.x+vWp.z,vWp.y)*.11).g; 
  c*=vTint.rgb*2.; c*=.80+.40*nz; float organic=step(ly,1.5)+step(5.5,ly)*step(ly,6.5)+step(2.5,ly)*step(ly,3.5); c*=mix(1.,.80+.36*nv,organic);
  stAO=vTint.a*mix(1.,a.a,.9); stW= vMat.w>250.?0.:vMat.w/250.*smoothstep(.35,.6,nv*.6+nz*.4); c*=1.-.45*stW; diffuseColor.rgb=c; }`)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(stD.b*vMat.y/128.,.08,1.); roughnessFactor=mix(roughnessFactor,.22,stW*.8);')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vMat.z/255.*smoothstep(1.,.7,stD.b);')
    .replace('#include <normal_fragment_maps>', '{ vec3 n=vec3(stD.rg*2.-1.,1.); n.xy*=1.-.5*stW; mat3 tb=stTBN(normal,-vViewPosition,vSuv); normal=normalize(tb*n); }')
    .replace('#include <emissivemap_fragment>', 'if(vMat.w>250.) totalEmissiveRadiance+=diffuseColor.rgb*9.;')
    .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse*=stAO; reflectedLight.indirectSpecular*=stAO;');
  });
  return m;
}
