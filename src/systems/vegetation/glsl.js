// Shared shader code: noise, wind, foliage BRDF (translucency + root AO), dithering.
import { patchMaterial } from '../../core/patch.js';

export const COMMON = /* glsl */`
uniform float uTime; uniform vec3 uWind; uniform vec3 uCam; uniform sampler2D tNoise;
float vHash(vec2 p){ p=fract(p*vec2(.1031,.1030)+vec2(.071,.113)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
vec2 vHash2(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
// travelling gust fronts: 0..~1.4
float vGust(vec2 p){ vec2 w=normalize(uWind.xz+1e-4); vec2 q=p-w*uTime*7.5; float a=textureLod(tNoise,q*.0105,0.).r, b=textureLod(tNoise,q*.041+.37,0.).g; return smoothstep(.36,.78,a)*1.05+b*.4; }
`;
export const VERT_WIND_TREE = /* glsl */`
// p: local offset rotated to world, root: trunk base; flex = twig flexibility; h: height above root
vec3 treeWind(vec3 p, vec3 root, float flex, float ph, float seed){
  float g=vGust(root.xz+p.xz*.6), sp=length(uWind.xz); vec2 w=uWind.xz/max(sp,1e-3); float h=max(p.y,0.);
  float sway=(.35+.65*sin(uTime*(.9+seed*.5)+seed*40.))*g*sp; p.xz+=w*sway*h*h*.00045;
  float t=uTime*(2.1+seed)+ph*6.283+dot(root.xz,vec2(.31,.17)); float a=flex*sp*(.25+g);
  p+=vec3(w.x*(sin(t)*.05+g*.05),sin(t*1.31+1.7)*.075-g*.03,w.y*(sin(t)*.05+g*.05))*a; p.y+=sin(t*3.7+p.x*2.)*.012*a; return p; }
`;
export const FRAG_FOL = /* glsl */`
float folAO=1., folTrans=0.; vec3 folTransCol=vec3(0.);
float vIGN(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
void RE_Direct_Foliage(const in IncidentLight directLight,const in vec3 geometryPosition,const in vec3 geometryNormal,const in vec3 geometryViewDir,const in vec3 geometryClearcoatNormal,const in PhysicalMaterial material,inout ReflectedLight reflectedLight){
  vec3 s0=reflectedLight.directSpecular;
  RE_Direct_Physical(directLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);
  float nl=dot(geometryNormal,directLight.direction), vl=saturate(dot(geometryViewDir,-directLight.direction));
  reflectedLight.directSpecular=mix(s0,reflectedLight.directSpecular,folAO*.55*(1.-.93*smoothstep(.0,.75,vl)));
  reflectedLight.directDiffuse+=directLight.color*material.diffuseContribution*RECIPROCAL_PI*(saturate((nl+.45)/1.45)-saturate(nl))*.55*folAO;
  float back=saturate(-nl*.55+.45)*(.32+.55*vl*vl+1.5*pow(vl,9.));
  reflectedLight.directDiffuse+=directLight.color*folTransCol*back*folTrans*RECIPROCAL_PI;
}
#undef RE_Direct
#define RE_Direct RE_Direct_Foliage
`;
export function bindUniforms(shader, U) { for (const k in U) shader.uniforms[k] = U[k]; }

/** Patch a MeshStandardMaterial into foliage. o: {pars, normal, position, fpars, color, normalF, U} GLSL snippets */
export function foliage(mat, key, U, o) {
  return patchMaterial(mat, 'veg-' + key, sh => { bindUniforms(sh, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${COMMON}\n${o.pars ?? ''}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${o.normal ?? ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${o.position ?? ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${o.project ?? ''}`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${FRAG_FOL}\nuniform float uTime; uniform vec3 uCam; uniform sampler2D tNoise;\n${o.fpars ?? ''}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${o.color ?? ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${o.rough ?? ''}`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>\n${o.normalF ?? ''}`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\nreflectedLight.indirectDiffuse*=folAO; reflectedLight.indirectSpecular*=folAO*folAO*.45; reflectedLight.directDiffuse*=mix(1.,folAO,.55);`);
  });
}
/** Depth material with the same vertex animation and alpha cut */
export function foliageDepth(mat, key, U, o) {
  return patchMaterial(mat, 'vegd-' + key, sh => { bindUniforms(sh, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${COMMON}\n${o.pars ?? ''}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${o.position ?? ''}`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${o.fpars ?? ''}`).replace('#include <map_fragment>', o.cut ?? ''); });
}

/** Depth-only pre-pass twin: identical vertices & alpha cut, colour writes off. Lets early-z reject hidden foliage (and ground behind it) before the costly lighting runs. */
export function foliagePre(mat, key, U, o) {
  mat.colorWrite = false; mat.polygonOffset = true; mat.polygonOffsetFactor = .5; mat.polygonOffsetUnits = 2;
  return patchMaterial(mat, 'vegp-' + key, sh => { bindUniforms(sh, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${COMMON}\n${o.pars ?? ''}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${o.position ?? ''}`).replace('#include <project_vertex>', `#include <project_vertex>\n${o.project ?? ''}`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nfloat vIGN(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }\n${o.fpars ?? ''}`).replace('#include <map_fragment>', o.cut ?? ''); });
}
