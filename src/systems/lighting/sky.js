import * as THREE from 'three';
import { ATMO_GLSL } from './atmosphere.js';
import { CLOUD_SAMPLE } from './clouds.js';
export const SKY_GLSL = ATMO_GLSL + CLOUD_SAMPLE;
const VS = /* glsl */`varying vec3 vDir; void main(){ vDir=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww; }`; // z=w: on the far plane, can never be clipped
const FS = /* glsl */`${SKY_GLSL}
varying vec3 vDir;
void main(){ vec3 d=normalize(vDir); vec3 c=atmoSky(d); vec4 cl=atmoClouds(d);
  float a=acos(clamp(dot(d,atmoSunDir),-1.,1.)); const float R=.0082; float r=a/R; float disc=smoothstep(1.04,.96,r); vec3 limb=pow(vec3(max(1.-min(r*r,1.),.001)),vec3(.18,.26,.38));
  float cor=exp(-a*42.)*.9+exp(-a*11.)*.16;                       // aureole: forward-scatter of the thin alpine haze
  vec3 sc=normalize(atmoSunE)*1.732; c+=sc*(disc*limb*38.+cor); float ct=cl.a*cl.a;
  c=(c-sc*disc*limb*38.)*cl.a+cl.rgb+sc*disc*limb*38.*ct;
  float n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  gl_FragColor=vec4(c*(1.+(n-.5)*.006),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const ENV = /* glsl */`${SKY_GLSL}
varying vec3 vDir; uniform vec3 groundL;
void main(){ vec3 d=normalize(vDir); vec3 s=min(atmoSkyClouds(vec3(d.x,max(d.y,.004),d.z)),vec3(3.)); float g=smoothstep(.015,-.05,d.y);
  float n=.5+.5*sin(d.x*7.+sin(d.z*5.)*2.); vec3 gr=mix(groundL*vec3(.9,1.02,.8),groundL*vec3(1.18,1.02,1.2),n);   // meadow / granite
  gr=mix(atmoSky(vec3(d.x,.02,d.z))*.7,gr,smoothstep(0.,-.3,d.y)*.8+.2); vec3 e=mix(s,gr,g); e=mix(vec3(dot(e,vec3(.2126,.7152,.0722))),e,.72); gl_FragColor=vec4(e*mix(1.55,1.3,g),1.); }`;
export function createSky(ctx, atmo, clouds) {
  const uniforms = { ...atmo.uniforms, ...clouds.uniforms }, geo = new THREE.IcosahedronGeometry(1, 3);
  const mat = new THREE.ShaderMaterial({ name: 'SkyDome', vertexShader: VS, fragmentShader: FS, uniforms, side: THREE.BackSide, depthWrite: false, depthTest: true });
  const dome = new THREE.Mesh(geo, mat); dome.name = 'SkyDome'; dome.frustumCulled = false; dome.renderOrder = 900; dome.userData.isSky = true; dome.raycast = () => {}; ctx.scene.add(dome); ctx.scene.background = null; // drawn last among opaques => no overdraw
  // image based lighting from the very same sky
  const env = new THREE.Scene(), em = new THREE.ShaderMaterial({ vertexShader: 'varying vec3 vDir; void main(){ vDir=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: ENV, uniforms: { ...uniforms, groundL: { value: atmo.groundRadiance } }, side: THREE.BackSide, depthWrite: false });
  env.add(new THREE.Mesh(new THREE.IcosahedronGeometry(10, 4), em)); const pm = new THREE.PMREMGenerator(ctx.renderer), rt = pm.fromScene(env, 0, .1, 100, { size: 256 }); pm.dispose(); em.dispose();
  ctx.scene.environment = rt.texture; ctx.scene.environmentIntensity = 1;
  return { dome, material: mat, envTarget: rt };
}
