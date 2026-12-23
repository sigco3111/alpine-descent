// Chainable onBeforeCompile. ALWAYS use this rather than assigning onBeforeCompile, so shadow/lighting patches compose.
export function patchMaterial(mat, key, fn) {
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey?.bind(mat);
  const keys = (mat.userData.patchKeys ??= []); if (keys.includes(key)) return mat; keys.push(key);
  mat.onBeforeCompile = function (shader, renderer) { prev?.call(this, shader, renderer); fn(shader, renderer); };
  mat.customProgramCacheKey = () => keys.join('|'); mat.needsUpdate = true; return mat;
}
