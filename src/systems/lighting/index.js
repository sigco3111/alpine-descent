/* LIGHTING — sky, sun, shadows, IBL, terrain ray tracing.

ctx.atmo = { glsl, uniforms, sunE, skyMean, ... }     glsl is a string of uniforms + functions for GLSL3 / ShaderMaterial fragment shaders:
  vec3 atmoSky(dir)                  sky radiance, no sun disc / clouds         (needs only ctx.atmo.uniforms)
  vec4 atmoClouds(dir)               cloud radiance rgb, transmittance a
  vec3 atmoSkyClouds(dir)            sky with clouds: use for water / SSR misses
  vec3 atmoApply(col, cam, world)    aerial perspective. Do NOT apply to sky pixels (depth == 1): the dome already contains the atmosphere.
  void atmoSegment(cam, world, out T, out inscatter)
ctx.sun  = the sun light (a three `isSunLight`); .color .intensity .position usable as for a DirectionalLight.
ctx.lighting = { glsl, uniforms, ... }                for volumetric shafts etc. ShaderMaterial fragment shader:
  float lgtSunVis(vec3 world)        cascades (1 hardware PCF tap) * ray-traced mountains * clouds, 0..1
  float lgtTerrainSun(vec3 world), lgtSkyVis(vec3 world), lgtCloudShadow(vec3 world)
  .shadowMap (DepthTexture atlas, sampler2DShadow, 2 columns), .matrices[] (world -> cell-local 0..1), .cascadeData[] (texel m, 1/range, 1/width, half extent), .splits, .lightmap (texture)
  .setNoiseFrame(n)                  call each frame with 0..63 if you run TAA: decorrelates the shadow filter noise over time
  .invalidate()                      redraw all cascades next frame (teleports are detected automatically)
Every Standard/Physical/Lambert/Phong material gets cascades + mountain shadow + cloud shadow + sky occlusion automatically through a global
ShaderChunk override installed before anything compiles. One atlas + one lightmap = 2 texture units per lit material. */
import * as THREE from 'three';
import { createAtmosphere } from './atmosphere.js';
import { createClouds } from './clouds.js';
import { createSky, SKY_GLSL } from './sky.js';
import { createSun, installLightingChunks } from './shadows.js';
import { traceLightmap, LM_SIZE } from './lightmap.js';
import { LGT_COMMON } from './glsl.js';
import { makeRT } from './pass.js';

export async function create(ctx) {
  const { renderer, quality, uniforms, camera } = ctx, hq = quality.name === 'high' || quality.name === 'ultra', nC = quality.cascades >= 4 ? 4 : 3;
  const lmSize = LM_SIZE(quality.name), lm = makeRT(lmSize, lmSize), sd = uniforms.uSunDir.value;
  const P = [new THREE.Vector4(0, 0, 0, 0), new THREE.Vector4(sd.x, sd.y, sd.z, 0), new THREE.Vector4(0, 0, 1 / 1100, .52), new THREE.Vector4(0, 1, 0, 0), new THREE.Vector4()], shared = { map: [lm.texture], P };
  installLightingChunks(nC, hq, shared);
  const atmo = createAtmosphere(ctx); ctx.atmo = { ...atmo, glsl: SKY_GLSL };
  const g = atmo.groundRadiance; P[4].set(g.x, g.y, g.z, 0).multiplyScalar(Math.PI * .95);
  const clouds = await createClouds(ctx, atmo); Object.assign(ctx.atmo.uniforms, clouds.uniforms);
  const sky = createSky(ctx, atmo, clouds), S = createSun(ctx, atmo); ctx.sun = S.sun;
  const rows = Math.ceil(nC / 2);
  ctx.lighting = { shadowMap: S.shadow.map.depthTexture, matrices: S.shadow.matrices, cascadeData: S.shadow._cascadeData, splits: S.splits, count: nC, lightmap: lm.texture, params: P, noise3D: clouds.noise,
    uniforms: { lgtAtlas: { value: S.shadow.map.depthTexture }, lgtMat: { value: S.shadow.matrices }, lgtCas: { value: S.shadow._cascadeData }, lgtMap: { value: shared.map }, lgtP: { value: P } },
    glsl: `${LGT_COMMON}
uniform highp sampler2DShadow lgtAtlas; uniform mat4 lgtMat[ ${nC} ]; uniform vec4 lgtCas[ ${nC} ];
float lgtCascadeVis( vec3 wp ) { for ( int i = 0; i < ${nC}; i ++ ) { vec3 c = ( lgtMat[ i ] * vec4( wp, 1. ) ).xyz; vec2 e = abs( c.xy - .5 ); if ( max( e.x, e.y ) < lgtCas[ i ].w ) return texture( lgtAtlas, vec3( ( c.xy + vec2( i & 1, i >> 1 ) ) * vec2( .5, ${(1 / rows).toFixed(1)} ), c.z - .0004 ) ); } return 1.; }
float lgtSunVis( vec3 wp ) { return lgtTerrainSun( wp ) * lgtCloudShadow( wp ) * lgtCascadeVis( wp ); }
`, setNoiseFrame(n) { P[3].x = n; }, invalidate: S.invalidate };
  const last = new THREE.Vector3(1e9, 0, 0);
  return { sun: S.sun, sky, clouds, atmo,
    async ready() { const t = ctx.terrain; if (!t?.heightTex || !t.bounds) return; P[0].set(t.bounds.minX, t.bounds.minZ, 1 / t.bounds.sizeX, 1 / t.bounds.sizeZ); ctx.lighting.traceMs = await traceLightmap(ctx, lm); P[1].w = 1; S.invalidate(); },
    update(dt, t) { const w = uniforms.uWind.value; P[2].x = t * -11 * Math.sign(w.x || 1); P[2].y = t * -5; if (last.distanceToSquared(camera.position) > 400) S.invalidate(); last.copy(camera.position); S.update(camera); clouds.update(t); } };
}
