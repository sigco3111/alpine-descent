import * as THREE from 'three';
import { patchMaterial } from '../../core/patch.js';
const VHEAD = `#include <common>
attribute vec4 aUL; varying vec4 vUL; varying vec3 vObjP; varying float vAccA;
#ifdef USE_INSTANCING
attribute vec4 aAcc;
#endif
#ifdef PROP_RIG
attribute vec4 aRig; uniform float uTime; uniform vec3 uWind; uniform vec3 uPlayerPos;
mat2 r2(float a){ float c=cos(a),s=sin(a); return mat2(c,s,-s,c); }
`;
/** The one material: MeshStandardMaterial sampling the generated texture arrays. `anim` = GLSL body with `vec3 transformed`, `vec3 objectNormal`, seed `float sd`. `frag` = extra diffuse GLSL. */
export function makeMaterial(ctx, tex, key, { anim, frag, side = THREE.FrontSide, rough = 1, defs = '', acc = 0, widen = 0 } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: rough, metalness: 1, side }); m.name = 'props:' + key;
  const U = { uArr: { value: tex.arr }, uNrm: { value: tex.nrm }, uTime: ctx.uniforms.uTime, uWind: ctx.uniforms.uWind, uPlayerPos: ctx.uniforms.uPlayerPos };
  const vert = sh => { Object.assign(sh.uniforms, U); let v = sh.vertexShader; const head = VHEAD + '#endif\n' + defs; v = (anim ? '#define PROP_RIG\n' : '') + v.replace('#include <common>', head);
    const body = `vUL = aUL; vObjP = position;`; const a = anim ? `float sd = 0.;\n#ifdef USE_INSTANCING\n sd = fract(sin(dot(instanceMatrix[3].xz,vec2(12.9898,78.233)))*43758.5453);\n#endif\n` + anim : '';
    if (v.includes('#include <beginnormal_vertex>')) v = v.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\nvec3 trP = vec3(position);\n{ ${body} ${a.replaceAll('transformed', 'trP')} }`).replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = trP;');
    v = v.replace('#include <color_vertex>', `#include <color_vertex>\n vColor.rgb *= 2.; vAccA = 0.;\n#ifdef USE_INSTANCING\n vColor.rgb = mix(vColor.rgb, aAcc.rgb, aUL.w); vAccA = aAcc.w;\n#endif`); if (widen) v = v.replace('#include <begin_vertex>', '#include <begin_vertex>\n{ float dc = distance(position, cameraPosition); transformed += normal * min(dc * .00042, .09); }'); sh.vertexShader = v; };
  patchMaterial(m, 'props-' + key, sh => { vert(sh); let f = sh.fragmentShader;
    f = f.replace('#include <common>', `#include <common>
uniform mediump sampler2DArray uArr, uNrm; varying vec4 vUL; varying vec3 vObjP; varying float vAccA; vec4 gN;
vec3 propNormal(vec3 N, vec3 P, vec2 uv, vec2 n){ vec3 q0=dFdx(P),q1=dFdy(P); vec2 s0=dFdx(uv),s1=dFdy(uv); vec3 a=cross(q1,N),b=cross(N,q0); vec3 T=a*s0.x+b*s1.x, B=a*s0.y+b*s1.y; float d=max(dot(T,T),dot(B,B)); if(d<1e-20) return N; float k=inversesqrt(d); return normalize(T*k*n.x+B*k*n.y+N*sqrt(max(0.,1.-dot(n,n)))); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n float gLy = floor(vUL.z+.5); vec4 gA = texture(uArr, vec3(vUL.xy,gLy)); gN = texture(uNrm, vec3(vUL.xy,gLy)); diffuseColor.rgb *= gA.rgb*gA.rgb;`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${frag ?? ''}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor *= gN.b;').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor *= gN.a;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n normal = propNormal(normal, -vViewPosition, vUL.xy, (gN.xy*2.-1.)*(gl_FrontFacing?1.:-1.));`);
    sh.fragmentShader = f; });
  if (anim) { const d = new THREE.MeshDepthMaterial({ side }); patchMaterial(d, 'props-depth-' + key, sh => { Object.assign(sh.uniforms, U); let v = sh.vertexShader; v = '#define PROP_RIG\n' + v.replace('#include <common>', VHEAD + '#endif\n' + defs).replace('#include <begin_vertex>', `#include <begin_vertex>\n{ vec3 objectNormal = vec3(normal); float sd = 0.;\n#ifdef USE_INSTANCING\n sd = fract(sin(dot(instanceMatrix[3].xz,vec2(12.9898,78.233)))*43758.5453);\n#endif\n ${anim} }`); sh.vertexShader = v; }); m.userData.depth = d; }
  return m;
}
