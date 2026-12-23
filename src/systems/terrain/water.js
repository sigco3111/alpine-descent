// Lake (depth-tinted, rippled, planar + IBL reflection), rivers and cascades.
import * as THREE from 'three';
import { patchMaterial } from '../../core/patch.js';
import { WATER_Y } from './layout.js';
import { patchGeometry, createSelector } from './mesh.js';
export function createWater(ctx, { shared, F, heightAt, terrain, bounds, reflMaterial, reflCam, index }) {
  const { scene, camera, renderer, quality, uniforms } = ctx, box = new THREE.Box3(new THREE.Vector3(-3750, WATER_Y - 1, -1000), new THREE.Vector3(-800, WATER_Y + 1, 900));
  const U = { uTime: uniforms.uTime, uSunD: uniforms.uSunDir, tRefl: { value: null }, uReflM: { value: new THREE.Matrix4() }, uReflK: { value: 0 }, tAlb: shared.tAlb, tDet: shared.tDet, tH0: shared.tH0, uCamT: shared.uCamT };
  const HEAD = `precision highp sampler2DArray;varying vec3 vW;uniform sampler2DArray tAlb,tDet;uniform highp sampler2D tH0;uniform sampler2D tRefl;uniform mat4 uReflM;uniform float uReflK,uTime;uniform vec3 uCamT,uSunD;`;
  const lakeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .06, metalness: 0 });
  patchMaterial(lakeMat, 'terrainLake', sh => { Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${HEAD}
vec3 wN;float wF,wDist,wAmp;vec2 rp(vec2 p,float s,vec2 v){return texture(tDet,vec3((p+v*uTime)/s,11.)).xy*2.-1.;}
float bedH(vec2 p){return texture(tH0,(p+4096.)/8192.+.5/2048.).x;}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{vec2 p=vW.xz;vec3 V=normalize(uCamT-vW);wDist=distance(uCamT,vW);float gust=texture(tAlb,vec3((p+vec2(7.,3.)*uTime)/900.,9.)).x;wAmp=mix(.35,1.25,smoothstep(.38,.66,gust));
 float dep=max(${WATER_Y}.-bedH(p),0.);float calm=smoothstep(0.,3.,dep)*.75+.25;
 vec2 n=(rp(p,11.,vec2(.9,.4))*.55+rp(p.yx,4.3,vec2(-.5,.6))*.4+rp(p,43.,vec2(1.8,-.9))*.5+rp(p.yx+9.,170.,vec2(3.,2.))*.45)*wAmp*calm;wN=normalize(vec3(n.x*.34,1.,n.y*.34));
 vec2 q=p-(V.xz/max(V.y,.25)*.35-n*.5)*min(dep,4.);vec4 b=texture(tAlb,vec3(q/3.4,6.)),b2=texture(tAlb,vec3(q/13.,5.));vec3 bed=b.rgb*b.rgb*.7+b2.rgb*b2.rgb*.3;bed*=vec3(.75,.72,.6);
 float cau=texture(tDet,vec3((q+uTime*.3)/3.7,11.)).a*texture(tDet,vec3((q.yx-uTime*.25)/5.1,11.)).a;bed*=1.+(cau-.7)*1.6*exp(-dep*.4);
 float path=dep*(1.+1./max(sqrt(1.-(1.-V.y*V.y)*.565),.3));vec3 T=exp(-path*vec3(.42,.075,.085));vec3 body=mix(vec3(.030,.215,.215),vec3(.010,.115,.150),smoothstep(3.,30.,dep));
 diffuseColor.rgb=bed*T+body*(1.-T);
 float lap=dep-.10-.07*sin(uTime*.9+gust*30.+p.x*.05);float fn=texture(tAlb,vec3(p/2.1+n*.1,9.)).y;wF=smoothstep(.16,.0,abs(lap))*smoothstep(.42,.62,fn)*smoothstep(260.,60.,wDist);
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.7),wF*.7);}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(mix(.045,.17,smoothstep(30.,1500.,wDist)),.7,wF);')
      .replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(wN,0.)).xyz);')
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
#ifdef RE_IndirectSpecular
{vec3 rr=reflect(normalize(vW-uCamT),wN);radiance=mix(radiance,vec3(.10,.16,.20)*2.2,(1.-uReflK)*smoothstep(.5,.12,rr.y)*.85);}
if(uReflK>0.){vec4 c=uReflM*vec4(vW,1.);vec2 u=c.xy/c.w;u+=wN.xz*vec2(.35,.55)*mix(.35,1.,smoothstep(5.,60.,wDist));vec4 r=texture(tRefl,clamp(u,.002,.998));vec4 r2=texture(tRefl,clamp(u+wN.zx*.03,.002,.998));r=(r+r2)*.5;radiance=mix(radiance,r.rgb/max(r.a,.01),r.a*uReflK);}
#endif`); });
  const g = new THREE.PlaneGeometry(2950, 1900, 24, 16); g.rotateX(-Math.PI / 2); const lake = new THREE.Mesh(g, lakeMat); lake.position.set(-2275, WATER_Y, -50); lake.receiveShadow = true; lake.name = 'lake'; lake.updateMatrixWorld(); scene.add(lake);

  // ---- running water: ribbons that follow channels / the fall line of the rock
  const P = [], N = [], A = [], I = []; const ribbon = (pts, white = 0) => { const base = P.length / 3; let len = 0; for (let i = 0; i < pts.length; i++) { const a = pts[Math.max(i - 1, 0)], b = pts[Math.min(i + 1, pts.length - 1)], p = pts[i], tx = b.x - a.x, tz = b.z - a.z, l = Math.hypot(tx, tz) || 1, run = Math.hypot(tx, tz), sl = Math.max(0, (a.y - b.y) / Math.max(run, .5)); if (i) len += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y, p.z - pts[i - 1].z);
    for (const s of [-1, 0, 1]) { P.push(p.x - tz / l * s * p.w, p.y + (s ? 0 : p.crown ?? 0), p.z + tx / l * s * p.w); const n = new THREE.Vector3(tx * sl, l, tz * sl).normalize(); N.push(n.x, n.y, n.z); A.push(s, len, Math.min(1, white + sl * 3.2), Math.min(1, i / 2, (pts.length - 1 - i) / 2)); }
    if (i) { const q = base + i * 3; for (const k of [0, 1]) I.push(q + k - 3, q + k, q + k - 2, q + k - 2, q + k, q + k + 1); } } };
  const channel = (L, w, d) => { const pts = []; for (let i = 0; i < L.length - 1; i++) { const a = L[i], b = L[i + 1], n = Math.max(1, Math.round(Math.hypot(a[0] - b[0], a[1] - b[1]) / 5)); for (let k = 0; k < n; k++) { const t = k / n; pts.push({ x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t }); } } let y = 1e9; for (const p of pts) { y = p.y = Math.min(y, heightAt(p.x, p.z) + d); p.w = w; } ribbon(pts.filter(p => p.y > WATER_Y - .3)); return pts; };
  channel(F.gorgePath, 5.5, .55); channel(F.riverPath, 11, .8);
  const falls = [];
  const cascade = (x, z, w, drop) => { // follow the steepest descent with inertia, leaping off ledges
    const pts = []; let vx = 0, vz = 0, y = heightAt(x, z) + .5; const y0 = y; let vy = 0; for (let i = 0; i < 500 && y0 - y < drop; i++) { const e = 7, gx = heightAt(x + e, z) - heightAt(x - e, z), gz = heightAt(x, z + e) - heightAt(x, z - e), l = Math.hypot(gx, gz) || 1; if (l < 9 && i > 8) break; vx = vx * .72 - gx / l * .28; vz = vz * .72 - gz / l * .28; const m = Math.hypot(vx, vz) || 1, st = 3; x += vx / m * st; z += vz / m * st; const h = heightAt(x, z) + .7; vy = Math.min(vy + 1.3, 9); y = Math.min(y - .05, Math.max(h, y - vy)); if (y <= h + .01) { y = Math.max(y, h); vy *= .55; } pts.push({ x, y: Math.max(y, h), z, w: w * (.45 + .4 * Math.min(1, i / 25) + .5 * Math.abs(Math.sin(i * .21) * Math.sin(i * .083 + x))), crown: .5 }); } if (pts.length > 12) { ribbon(pts, .72); falls.push(pts); } };
  for (const [x, z, w, d] of [[-120, -2650, 9, 900], [-760, -2350, 7, 800], [620, -2500, 7, 800], [2650, 820, 6, 650], [2700, -520, 6, 700], [2450, 1750, 6, 600], [-1750, 2050, 10, 1300], [-2500, 1950, 9, 1100]]) { let bx = x, bz = z, bd = 0; for (let j = -450; j <= 450; j += 25) for (let i = -450; i <= 450; i += 25) { const e = 28, X = x + i, Z = z + j, gx = heightAt(X + e, Z) - heightAt(X - e, Z), gz = heightAt(X, Z + e) - heightAt(X, Z - e), q = Math.hypot(gx, gz), conc = heightAt(X + gz / (q || 1) * 30, Z - gx / (q || 1) * 30) + heightAt(X - gz / (q || 1) * 30, Z + gx / (q || 1) * 30) - 2 * heightAt(X, Z), v = q + conc * 1.6; if (v > bd) { bd = v; bx = X + gx / (q || 1) * 45; bz = Z + gz / (q || 1) * 45; } } cascade(bx, bz, w, d); }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); rg.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); rg.setAttribute('aS', new THREE.Float32BufferAttribute(A, 4)); rg.setIndex(I);
  const sm = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .2, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  patchMaterial(sm, 'terrainStream', sh => { Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aS;varying vec4 vS;varying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvS=aS;vW=position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${HEAD}varying vec4 vS;float sF;vec2 sN;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{float sp=mix(1.6,9.,vS.z);vec2 u=vec2(vS.x*.35,(vS.y-uTime*sp)/mix(16.,42.,vS.z));vec4 a=texture(tAlb,vec3(u*vec2(1.,1.),9.)),b=texture(tAlb,vec3(u*vec2(2.7,3.1)+.3,9.));float n=a.y*.6+b.w*.4;sN=texture(tDet,vec3(vec2(vS.x*1.2,(vS.y-uTime*sp*.8)/7.),11.)).xy*2.-1.;
 float ed=abs(vS.x)+(a.x-.5)*.7;sF=smoothstep(.78-.62*vS.z,1.02-.55*vS.z,n+vS.z*.22+smoothstep(.55,.95,abs(vS.x))*.18);
 diffuseColor.rgb=mix(vec3(.035,.115,.105),vec3(.74,.78,.80),sF);diffuseColor.a=smoothstep(1.,.62,ed)*mix(.72,1.,sF)*vS.w;diffuseColor.a*=mix(1.,smoothstep(.12,.6,n+.12),vS.z);}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.12,.8,sF);')
      .replace('#include <normal_fragment_maps>', 'normal=normalize(normal*faceDirection+(viewMatrix*vec4(sN.x*.5,0.,sN.y*.5,0.)).xyz);'); });
  const streams = new THREE.Mesh(rg, sm); streams.name = 'streams'; streams.receiveShadow = true; streams.renderOrder = 2; scene.add(streams);

  // ---- planar reflection of the mountains (terrain only; sky comes from IBL where alpha = 0)
  let rt = null, rmesh, rsel, K = 0, frame = 0; const vc = new THREE.PerspectiveCamera(), fr = new THREE.Frustum(), M = new THREE.Matrix4(), dir = new THREE.Vector3(), up = new THREE.Vector3(), cp = new THREE.Vector3(), cc = new THREE.Color(), BIAS = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);
  if (quality.reflections) { rt = new THREE.WebGLRenderTarget(800, 450, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); U.tRefl.value = rt.texture; const rgeo = patchGeometry(700); rmesh = new THREE.Mesh(rgeo, reflMaterial); rmesh.frustumCulled = false; rmesh.layers.set(5); rmesh.name = 'terrainReflection'; scene.add(rmesh); vc.layers.set(5); rsel = createSelector(bounds, index, 90, 700); }
  const api = { lake, streams, falls, lakeMat, get reflecting() { return K; }, ready() { scene.traverse(o => { if (o.isLight) o.layers.enable(5); }); },
    resize(w, h) { rt?.setSize(Math.max(64, w >> 1), Math.max(64, h >> 1)); },
    update() { if (!rt) return; cp.setFromMatrixPosition(camera.matrixWorld); K = 1 - THREE.MathUtils.smoothstep(box.distanceToPoint(cp), 1500, 2000); if (K > 0) { M.copy(camera.matrixWorld).invert().premultiply(camera.projectionMatrix); fr.setFromProjectionMatrix(M); if (!fr.intersectsBox(box)) K = 0; } U.uReflK.value = K; if (++frame < 4) { U.uReflK.value = K = 0; return; } /* shadow atlas does not exist before the first main render */
      if (K <= 0 || cp.y < WATER_Y) return;
      const e = camera.matrixWorld.elements; vc.position.set(cp.x, 2 * WATER_Y - cp.y, cp.z); dir.set(-e[8], e[9], -e[10]); up.set(e[4], -e[5], e[6]); vc.up.copy(up); dir.add(vc.position); vc.lookAt(dir); vc.near = camera.near; vc.far = camera.far; vc.updateMatrixWorld(); vc.projectionMatrix.copy(camera.projectionMatrix); vc.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
      reflCam.value.copy(vc.position); rsel.select(rmesh.geometry, vc); U.uReflM.value.copy(BIAS).multiply(vc.projectionMatrix).multiply(vc.matrixWorldInverse);
      const prt = renderer.getRenderTarget(), au = renderer.shadowMap.autoUpdate, ca = renderer.getClearAlpha(), ac = renderer.autoClear, bg = scene.background; renderer.getClearColor(cc); scene.background = null; renderer.shadowMap.autoUpdate = false; renderer.setClearColor(0, 0); renderer.autoClear = true; renderer.setRenderTarget(rt); renderer.render(scene, vc); renderer.setRenderTarget(prt); renderer.setClearColor(cc, ca); renderer.autoClear = ac; renderer.shadowMap.autoUpdate = au; scene.background = bg; } };
  return api;
}
