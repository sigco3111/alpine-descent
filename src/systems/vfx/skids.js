import * as THREE from 'three';
import { patchMaterial } from '../../core/patch.js';
import { quad, finish } from './shared.js';
/* Urethane "thane lines": instanced ribbon segments lying on the asphalt, lit and shadowed like the road. Ring buffer, 30 s life. */
export const SKID_LIFE = 32;
export function createSkids(ctx, U, N) {
  const geo = quad(), data = new Float32Array(N * 16), buf = new THREE.InstancedInterleavedBuffer(data, 16, 1); buf.setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < N; i++) data[i * 16 + 3] = -1e4;
  ['aP0', 'aP1', 'aR0', 'aR1'].forEach((n, i) => geo.setAttribute(n, new THREE.InterleavedBufferAttribute(buf, 4, i * 4))); geo.instanceCount = N;
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(12).fill(0).map((_, i) => i % 3 === 1 ? 1 : 0), 3));
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .72, metalness: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, side: THREE.DoubleSide });
  patchMaterial(mat, 'vfx-skid', sh => { sh.uniforms.uTime = U.uTime; sh.uniforms.uNoise = U.uNoise;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
attribute vec4 aP0, aP1, aR0, aR1; // pos,birth | pos,alongMetres | right*halfwidth,alpha0 | right*halfwidth,alpha1
uniform float uTime; varying vec3 vSk;`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(cross(aR0.xyz, aP1.xyz - aP0.xyz) + vec3(0., 1e-5, 0.)); if (objectNormal.y < 0.) objectNormal = -objectNormal;')
      .replace('#include <begin_vertex>', `float skAge = uTime - aP0.w, skV = position.y + .5; vec3 transformed = mix(aP0.xyz + aR0.xyz * position.x * 2., aP1.xyz + aR1.xyz * position.x * 2., skV);
transformed += objectNormal * (.004 + .00012 * distance(transformed, cameraPosition)); vSk = vec3(position.x * 2., aP1.w + skV * distance(aP0.xyz, aP1.xyz), mix(aR0.w, aR1.w, skV) * (1. - smoothstep(${(SKID_LIFE * .55).toFixed(1)}, ${SKID_LIFE.toFixed(1)}, skAge))); if (skAge > ${SKID_LIFE.toFixed(1)}) transformed = vec3(0., -1e4, 0.);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uNoise; varying vec3 vSk;')
      .replace('#include <color_fragment>', `float skN = texture2D(uNoise, vec2(vSk.x * .16 + .5, vSk.y * .09)).b, skG = texture2D(uNoise, vec2(vSk.x * .3, vSk.y * 3.1)).g; float skE = 1. - smoothstep(.55, 1., abs(vSk.x) + (skG - .5) * .5);
diffuseColor.rgb = mix(vec3(.05, .047, .045), vec3(.47, .44, .39), smoothstep(.25, .55, skN + (skG - .5) * .4)); diffuseColor.a = .8 * vSk.z * skE * (.35 + .65 * smoothstep(.15, .6, skN)) * (.55 + .45 * smoothstep(.3, .6, skG));`); });
  const mesh = finish(new THREE.Mesh(geo, mat), 'skids', 2); mesh.receiveShadow = true; ctx.scene.add(mesh);
  let head = 0, lo = 0, count = 0, until = 0; const W = 4, last = Array.from({ length: W }, () => ({ on: false, x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, a: 0, m: 0 }));
  return { mesh, lift() { for (const l of last) l.on = false; },
    /** wheel i now at (x,y,z); (rx,ry,rz) = across-track half-width vector; a = strength */
    mark(i, x, y, z, rx, ry, rz, a) { const l = last[i]; if (l.on) { const d = Math.hypot(x - l.x, y - l.y, z - l.z); if (d < .16) return; if (d < 4) { const o = head * 16; data[o] = l.x; data[o + 1] = l.y; data[o + 2] = l.z; data[o + 3] = U.uTime.value; data[o + 4] = x; data[o + 5] = y; data[o + 6] = z; data[o + 7] = l.m; data[o + 8] = l.rx; data[o + 9] = l.ry; data[o + 10] = l.rz; data[o + 11] = l.a; data[o + 12] = rx; data[o + 13] = ry; data[o + 14] = rz; data[o + 15] = a; head = (head + 1) % N; count++; until = U.uTime.value + SKID_LIFE; } l.m = (l.m + d) % 500; }
      else { a = 0; l.m = i * 7.3; } l.on = true; l.x = x; l.y = y; l.z = z; l.rx = rx; l.ry = ry; l.rz = rz; l.a = a; },
    flush() { mesh.visible = U.uTime.value < until; if (!count) return; if (lo + count <= N) buf.addUpdateRange(lo * 16, count * 16); else { buf.addUpdateRange(lo * 16, (N - lo) * 16); buf.addUpdateRange(0, (lo + count - N) * 16); } buf.needsUpdate = true; lo = head; count = 0; } };
}
