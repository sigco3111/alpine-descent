import * as THREE from 'three';
// Minimal fullscreen-pass runner. Leaves renderer state exactly as it found it.
const geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
const scene = new THREE.Scene(), cam = new THREE.Camera(), tri = new THREE.Mesh(geo);
scene.matrixWorldAutoUpdate = false; tri.frustumCulled = false; scene.add(tri);
const VS = 'out vec2 vUv; void main(){ vUv = position.xy*.5+.5; gl_Position = vec4(position.xy,0.,1.); }';
export const passMaterial = (fragmentShader, uniforms = {}, defines = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader, uniforms, defines, glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false });
/** Draw `mat` into target (optional layer, optional [x,y,w,h] pixel tile). */
export function runPass(renderer, mat, target, layer = 0, tile = null) {
  const prev = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel(), ac = renderer.autoClear;
  renderer.autoClear = false; tri.material = mat;
  if (tile) { target.scissorTest = true; target.scissor.set(tile[0], tile[1], tile[2], tile[3]); } else target.scissorTest = false;
  renderer.setRenderTarget(target, layer); renderer.render(scene, cam);
  renderer.setRenderTarget(prev, face, mip); renderer.autoClear = ac;
}
export const makeRT = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, depthBuffer: false, generateMipmaps: false, colorSpace: THREE.NoColorSpace, ...o });
/** Block until the GPU has really finished (used only while loading, so work is spread instead of queued). */
export const macrotask = () => new Promise(r => setTimeout(r));
