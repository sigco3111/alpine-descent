import * as THREE from 'three';
import { VERT } from './common.js';

/** minimal fullscreen-pass toolkit: one triangle, raw GLSL3 materials, shared uniform objects */
export function createPasses(renderer, shared) {
  const scene = new THREE.Scene(); scene.matrixWorldAutoUpdate = false; const cam = new THREE.Camera(); cam.matrixWorldAutoUpdate = false;
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const tri = new THREE.Mesh(geo); tri.frustumCulled = false; tri.matrixAutoUpdate = false; scene.add(tri);
  const used = new Set();
  return {
    material(fragmentShader, uniforms = {}) {
      const u = {}; for (const m of fragmentShader.matchAll(/uniform\s+(?:highp\s+)?\w+\s+([^;]+);/g)) for (let n of m[1].split(',')) { n = n.trim().replace(/\[.*/, ''); u[n] = uniforms[n] !== undefined ? (uniforms[n]?.value !== undefined && Object.keys(uniforms[n]).length === 1 ? uniforms[n] : { value: uniforms[n] }) : shared[n] ?? { value: null }; }
      const mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader, uniforms: u, depthTest: false, depthWrite: false, blending: THREE.NoBlending }); used.add(mat); return mat;
    },
    dispose(m) { if (m) { used.delete(m); m.dispose(); } },
    draw(mat, target) { tri.material = mat; const ac = renderer.autoClear; renderer.autoClear = false; renderer.setRenderTarget(target); renderer.render(scene, cam); renderer.autoClear = ac; },
  };
}
export const target = (w, h, { type = THREE.HalfFloatType, format = THREE.RGBAFormat, filter = THREE.LinearFilter, mips = false, count = 1, name = '' } = {}) => {
  const t = new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { type, format, count, depthBuffer: false, stencilBuffer: false, generateMipmaps: mips, minFilter: mips ? THREE.LinearMipmapLinearFilter : filter, magFilter: filter, colorSpace: THREE.NoColorSpace }); t.texture.name = 'post.' + name; return t; };

/** compile-check foreign GLSL so that a broken atmosphere never blacks out the whole game */
export function compiles(renderer, src) { const gl = renderer.getContext(), s = gl.createShader(gl.FRAGMENT_SHADER); gl.shaderSource(s, '#version 300 es\n' + src); gl.compileShader(s); const ok = gl.getShaderParameter(s, gl.COMPILE_STATUS); const log = ok ? '' : gl.getShaderInfoLog(s); gl.deleteShader(s); return [ok, log]; }

/** GPU timers. `frame` measures the whole post.render (incl. scene); with profiling on, cycles through named sections instead */
export function createTimer(renderer, profile) {
  const gl = renderer.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'), free = [], pending = [], ms = {}, best = {}, names = []; let active = null, pick = 0, want = null, n = 0, gen = 0;
  const begin = name => { const q = free.pop() ?? gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); active = { q, name, gen }; };
  const end = () => { gl.endQuery(ext.TIME_ELAPSED_EXT); pending.push(active); active = null; };
  return { ok: !!ext, ms, best, reset(name) { delete ms[name]; gen++; },
    startFrame() { if (!ext) return; while (pending.length && gl.getQueryParameter(pending[0].q, gl.QUERY_RESULT_AVAILABLE)) { const p = pending.shift(); if (!gl.getParameter(ext.GPU_DISJOINT_EXT) && p.gen === gen) { const v = gl.getQueryParameter(p.q, gl.QUERY_RESULT) / 1e6; if (profile) best[p.name] = Math.min(best[p.name] ?? 1e9, v); ms[p.name] = ms[p.name] === undefined ? v : ms[p.name] + (v - ms[p.name]) * .12; } free.push(p.q); }
      n++; want = null; if (pending.length > 6) return; if (profile && names.length && n % 2) want = names[pick++ % names.length]; else if (n % 3 === 0 || profile) begin('frame'); },
    begin(name) { if (!ext || !profile) return; if (!names.includes(name)) names.push(name); if (want === name && !active) begin(name); },
    end(name) { if (active && active.name === name) end(); },
    endFrame() { if (active) end(); } };
}
