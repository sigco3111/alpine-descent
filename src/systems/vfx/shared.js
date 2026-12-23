import * as THREE from 'three';
import { rng } from '../../core/rng.js';
/** 256^2 tileable: R billowy fbm, G finer independent fbm, B streaks (long in V), A ridged wisps. One texture feeds every effect. */
export function noiseTexture(renderer) {
  const S = 256, d = new Uint8Array(S * S * 4), r = rng(911), L = new Float32Array(64 * 64); for (let i = 0; i < L.length; i++) L[i] = r();
  const n = (x, y, px, py, o) => { const X = Math.floor(x), Y = Math.floor(y); let u = x - X, v = y - Y; u = u * u * u * (u * (u * 6 - 15) + 10); v = v * v * v * (v * (v * 6 - 15) + 10); const at = (a, b) => L[((((b % py) + py) % py + o * 7) & 63) * 64 + ((((a % px) + px) % px + o * 13) & 63)]; const a = at(X, Y), b = at(X + 1, Y), c = at(X, Y + 1), e = at(X + 1, Y + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + e) * u * v; };
  for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i += 4) { let a = 0, b = 0, c = 0, w = 0; for (let o = 0, f = 4, m = .5; o < 4; o++, f *= 2, m *= .55) { const u = x / S * f, v = y / S * f; a += m * (1 - Math.abs(n(u, v, f, f, o) * 2 - 1)); b += m * n(u * 2, v * 2, f * 2, f * 2, o + 9); w += m; } a /= w; b /= w;
    c = n(x / S * 32, y / S * 4, 32, 4, 20) * .6 + n(x / S * 64, y / S * 8, 64, 8, 24) * .4; const e = 1 - Math.abs(n(x / S * 6 + b, y / S * 6 + a, 6, 6, 30) * 2 - 1);
    d[i] = a * 255; d[i + 1] = b * 255; d[i + 2] = c * 255; d[i + 3] = e * e * 255; }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; }
/** Uniforms shared by reference by all vfx materials */
export function sharedUniforms(ctx) { return { uTime: ctx.uniforms.uTime, uWind: ctx.uniforms.uWind, uSunDir: ctx.uniforms.uSunDir, uNoise: { value: noiseTexture(ctx.renderer) },
  uSunCol: { value: new THREE.Color(1.4, 1.22, .95) }, uSkyCol: { value: new THREE.Color(.26, .36, .52) }, uPx: { value: .001 }, uLight: { value: 1 }, uGrad: { value: new THREE.Vector2() } }; }
export const LIGHT = /* glsl */`
uniform vec3 uSunDir, uSunCol, uSkyCol; uniform sampler2D uNoise;
// Lit smoke: wrapped diffuse from a fake volume normal, plus strong forward scattering through the thin rim when looking towards the sun
vec3 puffLight(vec3 albedo, vec3 nWorld, vec3 viewDir, float dens, float sun) {
  float wrap = clamp(dot(nWorld, uSunDir) * .55 + .45, 0., 1.); float c = max(dot(viewDir, uSunDir), 0.); float fwd = pow(c, 5.) * 1.5 + pow(c, 40.) * 2.5;
  return albedo * (uSunCol * sun * (wrap * .85 + fwd * exp(-dens * 1.7)) + uSkyCol * (1.05 + .35 * nWorld.y)); }`;
/** per-particle sun visibility: cascades, ray-traced mountains and cloud shadow, sampled once per vertex */
export const sunVis = ctx => ctx.lighting?.glsl ? { glsl: ctx.lighting.glsl + '\nfloat sunAt(vec3 p) { return lgtSunVis(p); }', uniforms: ctx.lighting.uniforms } : { glsl: 'float sunAt(vec3 p) { return 1.; }', uniforms: {} };
export const PREMUL = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, premultipliedAlpha: true };
export const quad = (nx = 1, ny = 1) => { const g = new THREE.InstancedBufferGeometry(), p = new THREE.PlaneGeometry(1, 1, nx, ny); g.index = p.index; g.setAttribute('position', p.attributes.position); g.setAttribute('uv', p.attributes.uv); return g; };
export const OUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
export function finish(mesh, name, order = 10) { mesh.frustumCulled = false; mesh.renderOrder = order; mesh.castShadow = mesh.receiveShadow = false; mesh.name = 'vfx:' + name; mesh.userData.vfx = true; mesh.matrixAutoUpdate = false; return mesh; }
