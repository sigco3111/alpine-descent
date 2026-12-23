import * as THREE from 'three';
import { LIGHT, PREMUL, quad, OUT, finish, sunVis } from './shared.js';
/* All transient particles in one instanced draw call. An emission writes 20 floats once; the vertex shader solves the whole trajectory
   (drag, gravity, wind, curl, two bounces) in closed form, so there is no per-particle CPU work and motion is exact at any frame rate. */
export const K = { PUFF: 0, SPARK: 1, CHUNK: 2, LEAF: 3, CONFETTI: 4, DROP: 5, RING: 6, AIR: 7 };
export function createParticles(ctx, U, N) {
  const L = sunVis(ctx);
  const geo = quad(), data = new Float32Array(N * 20), buf = new THREE.InstancedInterleavedBuffer(data, 20, 1); buf.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < N; i++) data[i * 20 + 3] = -1e4;
  ['aPos', 'aVel', 'aA', 'aB', 'aC'].forEach((n, i) => geo.setAttribute(n, new THREE.InterleavedBufferAttribute(buf, 4, i * 4))); geo.instanceCount = N;
  const mat = new THREE.ShaderMaterial({ ...PREMUL, side: THREE.DoubleSide, uniforms: { ...U, ...L.uniforms }, vertexShader: L.glsl + /* glsl */`
uniform float uTime, uPx; uniform vec3 uWind; uniform vec2 uGrad;
attribute vec4 aPos, aVel, aA, aB, aC; // xyz,birth | vel,life | size0,size1,kind,seed | rgb,alpha | drag,gravity,groundY,light
varying vec2 vUv; varying vec4 vCol; varying vec4 vP; varying vec3 vW, vN; varying float vLight; flat varying float vK;
#define PI2 6.2831853
float kind;
vec3 at(float t) {
  float k = max(aC.x, .02), e = (1. - exp(-k * t)) / k; vec3 v = aVel.xyz; bool light = kind < .5 || kind == 3. || kind == 4.; vec3 W = light ? uWind * (kind < .5 ? .9 : 1.3) : vec3(0.);
  vec3 p = W * t + (v - W) * e; float g = aC.y;
  if (kind == 1. || kind == 2. || kind == 5.) { // ballistic with bounces, solved in the plane of the slope
    float h = max(aPos.y - aC.z, 0.), vy = v.y - dot(uGrad, v.xz), t1 = (vy + sqrt(max(vy * vy + 2. * g * h, 0.))) / g; float y;
    if (t < t1) y = h + vy * t - .5 * g * t * t; else { float r = kind == 5. ? 0. : .42, b = r * sqrt(max(vy * vy + 2. * g * h, 0.)), q = t - t1, t2 = 2. * b / g; if (q < t2) y = b * q - .5 * g * q * q; else { q -= t2; b *= r; float t3 = 2. * b / g; y = q < t3 ? b * q - .5 * g * q * q : 0.; } }
    p.y = y - h + dot(uGrad, p.xz); }
  else p.y -= g * (t - e) / k;
  float s = aA.w * PI2;
  if (kind < .5) { float a = sqrt(t) * aA.y * .22; p += a * vec3(sin(s * 3. + t * 1.7), .5 * sin(s * 5. + t * 1.3), cos(s * 4. + t * 1.9)); }
  if (kind == 3. || kind == 4.) p += min(t, 1.5) * .16 * vec3(sin(t * 3.1 + s), .4 * sin(t * 6.2 + s), cos(t * 2.7 + s * 2.));
  return aPos.xyz + p; }
mat3 rot(vec3 a, float r) { float c = cos(r), s = sin(r), o = 1. - c; return mat3(o*a.x*a.x+c, o*a.x*a.y-a.z*s, o*a.z*a.x+a.y*s, o*a.x*a.y+a.z*s, o*a.y*a.y+c, o*a.y*a.z-a.x*s, o*a.z*a.x-a.y*s, o*a.y*a.z+a.x*s, o*a.z*a.z+c); }
void main() {
  float t = uTime - aPos.w, life = aVel.w; kind = floor(aA.z + .5);
  if (t < 0. || t >= life) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float u = t / life, sd = aA.w; vec3 c = at(t), right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]), wp; vec2 q = position.xy; float a = aB.a;
  float dist = max(distance(c, cameraPosition), .05), px = uPx * dist, size = mix(aA.x, aA.y, 1. - (1. - u) * (1. - u)); vec3 V = (cameraPosition - c) / dist; vN = V;
  if (kind == 1. || kind == 5. || kind == 7.) { // streaks: real shutter segment
    float sh = kind == 1. ? .022 : kind == 5. ? .014 : aA.y; vec3 p1 = at(max(t - sh, 0.)), axis = c - p1; float len = length(axis); axis = len > 1e-4 ? axis / len : up; vec3 side = normalize(cross(axis, V) + 1e-5);
    float w = kind == 7. ? aA.x : size, W = max(w, px * 1.3); a *= w / W; float L = max(len, W); wp = c - axis * L * (.5 - q.y) + side * q.x * W * (kind == 1. ? 2.6 : 1.);
    a *= kind == 1. ? 1. - u * u : kind == 7. ? sin(3.14159 * u) : 1. - smoothstep(.6, 1., u); }
  else if (kind == 6.) { vec3 n = normalize(vec3(-uGrad.x, 1., -uGrad.y)), r = normalize(cross(n, vec3(0., 0., 1.))); wp = c + (r * q.x + cross(r, n) * q.y) * size * 2. + n * .03; a *= (1. - u) * (1. - u); vN = n; }
  else if (kind == 3. || kind == 4.) { vec3 ax = normalize(vec3(sin(sd * 91.), cos(sd * 57.), sin(sd * 33. + 1.)) + .01); mat3 R = rot(ax, sd * 40. + t * (kind == 4. ? 7. + sd * 6. : 3. + sd * 4.)); size = max(aA.x, px * 1.5); a *= aA.x / size * smoothstep(.6, 1.6, dist); wp = c + R * vec3(q.x * size * (kind == 4. ? .62 : .55), 0., q.y * size); vN = R * vec3(0., 1., 0.); if (dot(vN, V) < 0.) vN = -vN; a *= 1. - smoothstep(.85, 1., u); }
  else { float r = sd * PI2 + (kind == 2. ? t * 14. * (sd - .5) : (sd - .5) * t * .9), cr = cos(r), sr = sin(r); if (kind == 2.) { float s2 = max(aA.x, px * 1.4); a *= min(1., aA.x * aA.x / (s2 * s2) * 1.5); size = s2; a *= 1. - smoothstep(.85, 1., u); }
    else { a *= smoothstep(0., .06, u) * pow(1. - u, 1.3); a *= smoothstep(size * .25 + .15, size * .9 + .9, dist); }
    vec2 o = vec2(q.x * cr - q.y * sr, q.x * sr + q.y * cr) * size; wp = c + right * o.x + up * o.y; vP.zw = vec2(cr, sr); }
  vP.xy = vec2(u, sd); vUv = uv; vCol = vec4(aB.rgb, a); vLight = aC.w * (kind == 1. ? 1. : sunAt(c)); vW = wp; vK = kind; gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.); }`,
    fragmentShader: /* glsl */`
varying vec2 vUv; varying vec4 vCol, vP; varying vec3 vW, vN; varying float vLight; flat varying float vK; ${LIGHT}
void main() {
  vec2 q = vUv * 2. - 1.; float u = vP.x, sd = vP.y, a = vCol.a; vec3 c = vCol.rgb, V = normalize(vW - cameraPosition), sun = uSunCol * vLight; float add = 0.;
  if (vK < .5) { // puff: noise-eroded sphere, dissolves from the outside in as it ages
    float r = length(q); if (r > 1.) discard; vec2 nuv = vUv * .42 + vec2(sd * 7.3, sd * 3.1); vec4 n = texture2D(uNoise, nuv + u * .05); vec4 n2 = texture2D(uNoise, nuv * 2.3 - u * .09);
    float ns = n.r * .55 + n2.g * .45, rr = r + (ns - .5) * (.55 + .35 * u), d = exp(-rr * rr * 3.2) * (1. - smoothstep(.72, 1., r)); d *= mix(1., smoothstep(.18, .72, ns), .45 + .4 * u); a *= d; if (a < .003) discard;
    vec3 rt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); vec2 o = q + (vec2(n.g, n2.r) - .5) * 1.5; o = vec2(o.x * vP.z - o.y * vP.w, o.x * vP.w + o.y * vP.z);
    vec3 N = normalize(rt * o.x + up * o.y - V * sqrt(max(1. - r * r, .05))); c = puffLight(c, N, V, d * vCol.a * 2., vLight); }
  else if (vK < 1.5) { float x = abs(q.x), tail = vUv.y; float core = exp(-x * x * 14.), glow = exp(-x * x * 3.) * (1. - x); a *= (core + glow * .22) * smoothstep(0., .75, tail) * (1. - smoothstep(.94, 1., tail)); c *= mix(vec3(1.), vec3(1., .42, .12), smoothstep(.05, .85, u)); add = 1.; }
  else if (vK < 2.5) { vec2 p = abs(q); float s = max(p.x * (.8 + sd * .3) + p.y * .45, p.y * .95); a *= 1. - smoothstep(.72, .92, s); if (a < .01) discard; float f = .45 + .55 * step(q.x * (sd - .5) * 3. + q.y, .15 - sd * .3); c *= sun * f * .8 + uSkyCol; }
  else if (vK < 4.5) { vec3 N = normalize(vN); float ndl = dot(N, uSunDir), back = max(-ndl, 0.), vs = pow(max(dot(V, uSunDir), 0.), 3.);
    if (vK < 3.5) { float w = (1. - q.y * q.y) * (.62 + .25 * sin(sd * 40.)) * (1. - .25 * q.y); a *= 1. - smoothstep(w - .12, w, abs(q.x)); if (a < .02) discard; c *= .82 + .3 * smoothstep(.1, 0., abs(q.x)); c *= sun * (max(ndl, 0.) + (back * .8 + vs * .6)) + uSkyCol; }
    else { vec3 H = normalize(uSunDir - V); c = c * (sun * abs(ndl) + uSkyCol) + sun * pow(max(abs(dot(N, H)), 0.), 60.) * 2.5; } }
  else if (vK < 5.5) { float x = abs(q.x); a *= (1. - x * x) * smoothstep(0., .4, vUv.y); c = uSkyCol * .9 + sun * (.25 + 2.2 * pow(max(dot(V, uSunDir), 0.), 6.)); }
  else if (vK < 6.5) { float r = length(q); if (r > 1.) discard; vec2 p = vec2(atan(q.y, q.x) / 6.2831853 * 3., r * .35 - u * .1); float n = texture2D(uNoise, p + sd).r * texture2D(uNoise, vUv * 1.2 + sd).g * 2.4; float w = .10 + .22 * u; if (vCol.r > 1.5) n = .8; else { n = smoothstep(.25, .8, n); r += (texture2D(uNoise, vUv * .9 + sd * 3.).g - .5) * .34; w *= 1.7; } a *= smoothstep(1., 1. - w * .6, r) * smoothstep(1. - w * 2.6, 1. - w * .6, r) * n; if (vCol.r > 1.5) add = 1.; else c *= sun * .8 + uSkyCol; }
  else { a *= pow(max(1. - q.x * q.x, 0.), 2.) * smoothstep(0., .5, vUv.y) * (1. - smoothstep(.6, 1., vUv.y)); c *= sun * (.3 + pow(max(dot(V, uSunDir), 0.), 4.)) + uSkyCol; }
  gl_FragColor = vec4(c * a, a * (1. - add)); ${OUT} }` });
  const mesh = finish(new THREE.Mesh(geo, mat), 'particles', 20); ctx.scene.add(mesh);
  let head = 0, lo = 0, count = 0, alive = 0;
  return { mesh, get count() { return count; },
    emit(kind, x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, drag = 1, grav = 0, gy = -1e5, light = U.uLight.value, delay = 0) { const o = head * 20, now = U.uTime.value + delay;
      data[o] = x; data[o + 1] = y; data[o + 2] = z; data[o + 3] = now; data[o + 4] = vx; data[o + 5] = vy; data[o + 6] = vz; data[o + 7] = life; data[o + 8] = s0; data[o + 9] = s1; data[o + 10] = kind; data[o + 11] = Math.random();
      data[o + 12] = r; data[o + 13] = g; data[o + 14] = b; data[o + 15] = a; data[o + 16] = drag; data[o + 17] = grav; data[o + 18] = gy; data[o + 19] = light; head = (head + 1) % N; count++; alive = Math.max(alive, now + life); },
    flush() { mesh.visible = U.uTime.value < alive; if (!count) return; if (count >= N) buf.clearUpdateRanges(); else if (lo + count <= N) buf.addUpdateRange(lo * 20, count * 20); else { buf.addUpdateRange(lo * 20, (N - lo) * 20); buf.addUpdateRange(0, (lo + count - N) * 20); } buf.needsUpdate = true; lo = head; count = 0; } };
}
