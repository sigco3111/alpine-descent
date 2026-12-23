import * as THREE from 'three';
import { patchMaterial } from '../../core/patch.js';
/* One uber PBR material for all opaque vehicle parts: per-vertex albedo/AO/roughness/metalness/clearcoat + "surface id" (paint, lamps, plate...).
   Every vehicle owns material instances (same GPU program) carrying its paint, lights, wheel spin and dissolve uniforms. */
const VPARS = `attribute vec4 aCol; attribute vec4 aSurf; varying vec4 vCol; varying vec4 vSurf; varying vec3 vObj;
#ifdef WHEELS
attribute vec4 aWheel; uniform vec3 uWheel; // spin front, spin rear, steer
vec3 wheelRot(vec3 p){ float k=floor(aWheel.w+.5); if(k==1.||k==3.){ float a=k==3.?uWheel.x:uWheel.y,c=cos(a),s=sin(a); p=vec3(p.x,c*p.y-s*p.z,s*p.y+c*p.z);} if(k>=2.){ float c=cos(uWheel.z),s=sin(uWheel.z); p=vec3(c*p.x+s*p.z,p.y,c*p.z-s*p.x);} return p; }
#endif
`;
const FPARS = `varying vec4 vCol; varying vec4 vSurf; varying vec3 vObj; uniform vec3 uPaint,uPaint2,uShirt; uniform vec4 uLights; uniform vec4 uVeh; // uVeh: metallic, fade, dirt, blur
uniform vec3 uPlate;
float h13(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
vec3 h33(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
float vn(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x),f.y),mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x),mix(h13(i+vec3(0,1,1)),h13(i+1.),f.x),f.y),f.z); }
`;
export function vehicleUniforms() { return { uPaint: { value: new THREE.Color(.5, .02, .02) }, uPaint2: { value: new THREE.Color(.8, .8, .75) }, uShirt: { value: new THREE.Color(.2, .3, .5) }, uLights: { value: new THREE.Vector4(0, 0, 0, 0) }, uVeh: { value: new THREE.Vector4(0, 1, .5, 0) }, uPlate: { value: new THREE.Vector3() }, uWheel: { value: new THREE.Vector3() } }; }
const inject = (sh, u, wheels) => { Object.assign(sh.uniforms, u);
  sh.vertexShader = (wheels ? '#define WHEELS\n' : '') + sh.vertexShader.replace('#include <common>', '#include <common>\n' + VPARS).replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
  vCol=vec4(aCol.rgb*aCol.rgb,aCol.a); vSurf=aSurf; vObj=position;
  #ifdef WHEELS
  objectNormal=wheelRot(objectNormal);
  #endif`).replace('#include <begin_vertex>', `#include <begin_vertex>
  #ifdef WHEELS
  transformed=wheelRot(transformed-aWheel.xyz)+aWheel.xyz;
  #endif`);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FPARS); };
const FADE = 'if(uVeh.y<.999 && fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>=uVeh.y) discard;';

export function bodyMaterial(atlas, u, wheels = false) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: atlas, roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: .035, side: wheels ? THREE.FrontSide : THREE.DoubleSide, envMapIntensity: 1 }); m.name = wheels ? 'vehicleWheels' : 'vehicleBody';
  return patchMaterial(m, wheels ? 'veh-wheel' : 'veh-body', sh => { inject(sh, u, wheels);
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `${FADE}
    int vid=int(vSurf.w*17.+.5); float vAO=vCol.a; bool vBack=!gl_FrontFacing;
    { vec2 muv=vMapUv; if(vid==9) muv+=uPlate.xy; vec3 tex=texture2D(map,muv).rgb; vec3 c=vCol.rgb; if(vid==1) c=uPaint; else if(vid==2) c=uPaint2; else if(vid==11) c=uShirt; else if(vid==12){ c=tex.r>.985&&tex.g>.985&&tex.b>.985?uPaint:tex; tex=mix(uPaint,tex,smoothstep(1.,.86,min(tex.r,min(tex.g,tex.b)))); c=vec3(1.); } diffuseColor.rgb=c*tex; }
    float vRough=vSurf.x, vMetal=vSurf.y, vCoat=vSurf.z; bool vPaint=(vid==1||vid==2||vid==12);
    if(vPaint) vMetal=(vid==12?0.:uVeh.x);
    #ifndef WHEELSF
    if(vBack){ diffuseColor.rgb=vec3(.022,.021,.020); vRough=.95; vMetal=0.; vCoat=0.; vAO=.45; vid=0; vPaint=false; }
    // road dust: heavier low down and behind the wheels, only on outside skin
    if(vPaint||vid==12){ float n=vn(vObj*7.)*.6+vn(vObj*23.)*.4; float dl=smoothstep(.85,.2,vObj.y+n*.25)*uVeh.z; dl=clamp(dl*(.15+n*.9),0.,.5); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.085,.074,.06),dl); vMetal*=1.-dl; vCoat*=1.-dl*.8; vRough=mix(vRough,.85,dl); }
    #else
    if(vSurf.x>.8){ float n=vn(vObj*14.); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.05,.046,.04),.04+.22*n*uVeh.z); }
    #endif
    `).replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vMetal;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
    #ifndef WHEELSF
    if(vPaint&&uVeh.x>.05){ vec3 q=vObj*620.; float w=length(fwidth(q)); float k=(1.-smoothstep(.6,2.6,w)); if(k>0.){ vec3 r=h33(floor(q))-.5; normal=normalize(normal+r*.42*k*uVeh.x); } }
    #endif`)
      .replace('#include <emissivemap_fragment>', `{ vec3 e=vec3(0.); vec3 V=normalize(vViewPosition); float f=pow(saturate(dot(normal,V)),1.5);
      if(vid==3) e=vec3(1.,.95,.86)*(uLights.x*(4.+26.*f)); else if(vid==13) e=vec3(1.,.97,.9)*(3.+uLights.x*14.); else if(vid==4) e=vec3(.92,.97,1.)*(uLights.x>1.9?14.:9.); else if(vid==5) e=vec3(1.,.02,.012)*(.35+uLights.x*1.3+uLights.y*2.6); else if(vid==6) e=vec3(1.,.025,.012)*(.12+uLights.x*.5+uLights.y*9.); else if(vid==7) e=vec3(1.,.3,.01)*uLights.z*9.; else if(vid==8) e=vec3(1.,.3,.01)*uLights.w*9.; else if(vid==10) e=diffuseColor.rgb*5.;
      if(vid>=5&&vid<=8){ vec2 g=fract(vObj.xy*vec2(150.,190.))-.5; float l=mix(smoothstep(.55,.1,length(g)),.5,smoothstep(.3,1.,fwidth(vObj.y)*190.)); float sl=.6+.5*smoothstep(.2,.8,abs(fract(vObj.y*22.)-.5)*2.); e*=(.6+.8*l)*sl; diffuseColor.rgb*=.6+.6*l; } totalEmissiveRadiance+=e; }`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
    #ifdef USE_CLEARCOAT
    material.clearcoat*=vCoat;
    #endif`)
      .replace('#include <aomap_fragment>', `reflectedLight.indirectDiffuse*=vAO; float vSO=saturate(vAO*1.25-.12); reflectedLight.indirectSpecular*=vSO; reflectedLight.directDiffuse*=mix(.35,1.,smoothstep(.0,.35,vAO)); reflectedLight.directSpecular*=smoothstep(.1,.45,vAO);
    #ifdef USE_CLEARCOAT
    clearcoatSpecularIndirect*=vSO; clearcoatSpecularDirect*=smoothstep(.1,.45,vAO);
    #endif`); if (wheels) sh.fragmentShader = '#define WHEELSF\n' + sh.fragmentShader; }); }

export function glassMaterial(atlas, u) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: atlas, roughness: 1, metalness: 0, clearcoat: 0, ior: 1.6, transparent: true, depthWrite: false, side: THREE.FrontSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }); m.name = 'vehicleGlass';
  return patchMaterial(m, 'veh-glass', sh => { inject(sh, u, false);
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `${FADE}
    int vid=int(vSurf.w*17.+.5); float gA=vid==1?.10:vid==2?.3:.62; vec3 gC=vCol.rgb*.4; if(vid==3){ gC=texture2D(map,vMapUv).rgb*vCol.rgb*.5; gA=uVeh.w; } if(vid==1) gC=vec3(.02); diffuseColor.rgb=gC*gA;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vSurf.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=0.;')
      .replace('#include <opaque_fragment>', `float gF=pow(1.-saturate(dot(normal,normalize(vViewPosition))),5.); if(vid==3) outgoingLight=(reflectedLight.directDiffuse+reflectedLight.indirectDiffuse); gl_FragColor=vec4(outgoingLight,clamp(gA+(vid==3?0.:gF*.6),0.,1.));`); }); }
