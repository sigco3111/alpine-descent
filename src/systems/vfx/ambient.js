import * as THREE from 'three';
import { rng } from '../../core/rng.js';
import { LIGHT, PREMUL, quad, OUT, finish, sunVis } from './shared.js';
/* Air life, stateless, one draw call: a box of motes that wraps around the camera. Pollen, dandelion parachutes, insects, larch needles,
   snow glitter and high-speed air streaks. All of it is lit mostly by forward scattering, so it only comes alive against the sun. */
export function createAmbient(ctx, U, N) {
  const geo = quad(), r = rng(77), seed = new Float32Array(N * 4), type = new Float32Array(N); const share = [.36, .08, .14, .14, .2, .08]; // pollen seed insect needle snow air
  for (let i = 0, k = 0, acc = share[0]; i < N; i++) { while (i / N >= acc && k < 5) acc += share[++k]; type[i] = k; for (let j = 0; j < 4; j++) seed[i * 4 + j] = r(); }
  geo.setAttribute('aS', new THREE.InstancedBufferAttribute(seed, 4)); geo.setAttribute('aT', new THREE.InstancedBufferAttribute(type, 1)); geo.instanceCount = N;
  const L = sunVis(ctx), u = { ...U, ...L.uniforms, uW: { value: new THREE.Vector4() }, uW2: { value: new THREE.Vector2() }, uCamVel: { value: new THREE.Vector3() }, uDrift: { value: new THREE.Vector3() } };
  const mat = new THREE.ShaderMaterial({ ...PREMUL, side: THREE.DoubleSide, uniforms: u, vertexShader: L.glsl + /* glsl */`
uniform float uTime, uPx; uniform vec4 uW; uniform vec2 uW2; uniform vec3 uCamVel, uDrift, uSunDir; attribute vec4 aS; attribute float aT; varying vec2 vUv; varying vec4 vC; flat varying float vT; varying float vSun;
void main() {
  vec3 B = aT > 4.5 ? vec3(26., 12., 26.) : aT == 2. ? vec3(26., 9., 26.) : vec3(38., 14., 38.); float w = aT < .5 ? uW.x : aT < 1.5 ? uW.y : aT < 2.5 ? uW.z : aT < 3.5 ? uW.w : aT < 4.5 ? uW2.x : uW2.y;
  if (aS.w > w * .999) { gl_Position = vec4(2., 2., 2., 1.); return; }
  vec3 p = aS.xyz * B, s = aS.xyz * 6.2831853; float t = uTime * (.7 + aS.y * .6), size, fall = 0.;
  vec3 wob = vec3(sin(t * .7 + s.x) + .4 * sin(t * 1.9 + s.y), .6 * sin(t * .9 + s.z), cos(t * .6 + s.y)); 
  if (aT < .5) { size = .010 + .008 * aS.y; p += uDrift * .55 + wob * .35; }
  else if (aT < 1.5) { size = .055 + .03 * aS.y; p += uDrift * .8 + wob * .5; fall = .05; }
  else if (aT < 2.5) { size = .015 + .012 * aS.y; p += uDrift * .1 + 1.1 * vec3(sin(t * 2.3 + s.x) + .5 * sin(t * 5.1 + s.z), .7 * sin(t * 3.3 + s.y), cos(t * 2.7 + s.z) + .4 * cos(t * 6.1 + s.x)); }
  else if (aT < 3.5) { size = .034; p += uDrift * .7 + wob * .25; fall = .75 + .3 * aS.x; }
  else if (aT < 4.5) { size = .012 + .012 * aS.y; p += uDrift * 1.6 + wob * .3; fall = .35; }
  else { size = .006; p += uDrift; }
  p.y -= uTime * fall; vec3 rel = mod(p - cameraPosition + B * .5, B) - B * .5; float d = length(rel); vec3 c = cameraPosition + rel, V = rel / max(d, .01);
  float edge = (1. - smoothstep(.36, .5, max(abs(rel.x) / B.x, abs(rel.z) / B.z))) * (1. - smoothstep(.38, .5, abs(rel.y) / B.y)) * smoothstep(.5, 1.6, d);
  vec3 mv = uCamVel * (aT > 4.5 ? .055 : .009); float len = length(mv), px = uPx * d, W = max(size, px * 1.15); vec3 axis = len > 1e-4 ? mv / len : vec3(0., 1., 0.);
  vec3 vr = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), vu = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  float cov = size / W; cov *= cov; float a = edge * cov / (1. + len / W * .6); vec3 wp;
  if (len > W * .5 || aT > 4.5) { vec3 side = normalize(cross(axis, V) + 1e-5); wp = c + axis * position.y * (len + W) + side * position.x * W; }
  else { float r = t * (aT > 2.5 && aT < 3.5 ? 2.5 : .5) + s.x, cr = cos(r), sr = sin(r); vec2 q = vec2(position.x * cr - position.y * sr, position.x * sr + position.y * cr) * W; wp = c + vr * q.x + vu * q.y; }
  if (aT > 4.5) { vec3 f = len > 1e-4 ? axis : vec3(0., 0., 1.); float off = length(rel - f * dot(rel, f)); a = edge * smoothstep(1.7, 3.2, off) * .11 * min(1., size / (px * 1.15)) * w; }
  float gl = aT > 1.5 && aT < 2.5 ? .6 + .4 * sin(uTime * 90. + s.x * 9.) : aT > 3.5 && aT < 4.5 ? .15 + 2.6 * pow(.5 + .5 * sin(uTime * (3. + 4. * aS.y) + s.x * 7.), 14.) : 1.;
  float cs = max(dot(V, uSunDir), 0.); vC = vec4(gl, cs, a, d); vUv = uv; vT = aT; vSun = a > .001 ? sunAt(c) : 1.; gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.); }`,
    fragmentShader: /* glsl */`
varying float vSun; varying vec2 vUv; varying vec4 vC; flat varying float vT; ${LIGHT}
void main() { vec2 q = vUv * 2. - 1.; float r = length(q), a, f = pow(vC.y, 4.) * 1.6 + pow(vC.y, 24.) * 4.; vec3 alb = vec3(.75, .68, .42);
  if (vT < .5) { a = exp(-r * r * 3.) - .05; f *= 1.5; }
  else if (vT < 1.5) { float an = atan(q.y, q.x), sp = pow(abs(cos(an * 9.)), 14.) * smoothstep(1., .75, r) * smoothstep(.08, .3, r); a = max(sp * .75, smoothstep(.16, .06, r)) + .10 * smoothstep(1., .5, r); alb = vec3(.86, .85, .8); }
  else if (vT < 2.5) { a = exp(-r * r * 3.) - .05; alb = vec3(.32, .27, .2); f *= 1.8; }
  else if (vT < 3.5) { a = smoothstep(.22, .1, abs(q.x)) * smoothstep(1., .8, abs(q.y)); alb = vec3(.62, .4, .1); }
  else if (vT < 4.5) { a = exp(-r * r * 3.) - .05; alb = vec3(.9); f = f * 1.2 + .5; }
  else { a = (1. - q.x * q.x) * (1. - q.y * q.y); alb = vec3(.8); f *= .5; }
  a *= vC.z; if (a < .002) discard; vec3 c = alb * (uSunCol * vSun * (.32 + f) * vC.x + uSkyCol); gl_FragColor = vec4(c * a, a * .85); ${OUT} }` });
  const mesh = finish(new THREE.Mesh(geo, mat), 'ambient', 21); ctx.scene.add(mesh); return { mesh, u };
}
/* Looping billows, one draw call: mist cards at the summit and gorge, waterfall spray, chimney smoke, spindrift off the ridges.
   Cards are subdivided and fade per vertex against the ground plane below them, so they never cut a hard line into the hillside. */
export function createBillows(ctx, U, list) {
  const L = sunVis(ctx), N = list.length, geo = quad(5, 5), a = { aP: 4, aV: 4, aA: 4, aB: 4, aG: 4 }, H = ctx.terrain?.heightAt; for (const k in a) a[k] = new Float32Array(N * 4);
  list.forEach((b, i) => { const o = i * 4, m = b.life * .5, mx = b.x + b.vx * m, mz = b.z + b.vz * m, e = 6, h = H ? H(mx, mz) : -1e4, gx = H ? (H(mx + e, mz) - H(mx - e, mz)) / (2 * e) : 0, gz = H ? (H(mx, mz + e) - H(mx, mz - e)) / (2 * e) : 0;
    a.aP.set([b.x, b.y, b.z, b.phase], o); a.aV.set([b.vx, b.vy, b.vz, b.life], o); a.aA.set([b.s0, b.s1, b.aspect ?? 1, b.seed], o); a.aB.set([b.r, b.g, b.b, b.a], o); a.aG.set([h - gx * mx - gz * mz, gx, gz, b.hug ?? 0], o); });
  for (const k in a) geo.setAttribute(k, new THREE.InstancedBufferAttribute(a[k], 4)); geo.instanceCount = N;
  const mat = new THREE.ShaderMaterial({ ...PREMUL, uniforms: { ...U, ...L.uniforms }, vertexShader: L.glsl + /* glsl */`
uniform float uTime; attribute vec4 aP, aV, aA, aB, aG; varying vec2 vUv; varying vec4 vC, vP; varying vec3 vW; varying float vSun;
void main() { float t = mod(uTime + aP.w * aV.w, aV.w), u = t / aV.w, size = mix(aA.x, aA.y, sqrt(u)); vec3 c = aP.xyz + aV.xyz * vec3(t, aV.w * .35 * (1. - exp(-u * 2.85)) * step(.0, aV.y) + t * step(aV.y, -.0001), t);
  float s = aA.w * 6.28; c.xz += vec2(sin(s + t * .35), cos(s * 1.7 + t * .29)) * size * .16 * u; float d = distance(c, cameraPosition);
  vec3 vr = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), vu = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); vu = normalize(mix(vu, vec3(0., 1., 0.), step(1.5, aA.z)));
  vec3 wp = c + vr * position.x * size * aA.z + vu * position.y * size; float g = aG.x + aG.y * wp.x + aG.z * wp.z; float hug = aG.w > 0. ? smoothstep(-.02, aG.w, (wp.y - g) / size) : 1.;
  float a0 = aB.a * smoothstep(0., .18, u) * (1. - smoothstep(.55, 1., u)) * smoothstep(size * .35, size * 1.3, d), a = a0 * hug; if (a0 < .002) { gl_Position = vec4(2., 2., 2., 1.); } else gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.);
  vUv = uv; vC = vec4(aB.rgb, a); vP = vec4(u, aA.w, aA.z, t); vW = wp; vSun = a0 > .002 ? sunAt(mix(c, wp, .6)) : 1.; }`,
    fragmentShader: /* glsl */`
varying vec2 vUv; varying vec4 vC, vP; varying vec3 vW; varying float vSun; ${LIGHT}
void main() { vec2 q = vUv * 2. - 1.; float r = dot(q, q); if (r > 1.) discard; vec2 k = vec2(vP.z, 1.) * .30, o = vec2(vP.y * 5.1, vP.y * 9.7); vec4 n = texture2D(uNoise, vUv * k + o + vP.w * vec2(.0016, .0022)), m = texture2D(uNoise, vUv * k * 2.7 + o.yx - vP.w * vec2(.003, .005));
  float f = n.r * .55 + m.r * .25 + n.g * .3, body = (1. - r) * (1. - r * .35), d = smoothstep(.10, .85, body * (f * 1.9 - .15 - vP.x * .25)), a = d * vC.a; if (a < .002) discard;
  vec3 V = normalize(vW - cameraPosition), vr = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); vec2 b = q + (vec2(n.g, m.g) - .5) * 1.6; vec3 N = normalize(vr * b.x + vec3(0., 1., 0.) * b.y - V * .6);
  vec3 c = puffLight(vC.rgb, N, V, .8 + d * 1.6, vSun); gl_FragColor = vec4(c * a, a); ${OUT} }` });
  const mesh = finish(new THREE.Mesh(geo, mat), 'billows', 12); ctx.scene.add(mesh); return { mesh };
}
