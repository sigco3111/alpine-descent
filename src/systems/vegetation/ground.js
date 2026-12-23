// Toroidal ground map streamed around the camera: R height, G distance outside asphalt edge, B grass density (>0) or rockiness (<0), A forest cover.
import * as THREE from 'three';
import { clamp, smoothstep, noise2 } from '../../core/rng.js';
export const GN = 256, GT = .75, GS = GN * GT;
export function createGround(ctx, env) {
  const D = new Float32Array(GN * GN * 4), tex = new THREE.DataTexture(D, GN, GN, THREE.RGBAFormat, THREE.FloatType); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; const lin = ctx.renderer.extensions.has('OES_texture_float_linear'); tex.minFilter = tex.magFilter = lin ? THREE.LinearFilter : THREE.NearestFilter; tex.needsUpdate = true;
  let ox = NaN, oz = 0, dirty = 0; const mod = v => ((v % GN) + GN) % GN;
  function texel(ix, iz) { const x = (ix + .5) * GT, z = (iz + .5) * GT, o = (mod(iz) * GN + mod(ix)) * 4, r = env.roadAt(x, z), e = r.e - (r.e < 90 ? env.pavement(r.s) : 0), y = env.heightAt(x, z); D[o] = y; D[o + 1] = clamp(e, -20, 60);
    if (e < .4) { D[o + 2] = 0; D[o + 3] = 0; return; }
    const b = env.biomeAt(x, z), sl = env.slopeAt(x, z), sec = e < 30 && r.s >= 0 ? env.inSection(r.s, 1) : null; let g = clamp((b.grass ?? 0) * 1.25 + (b.forest ?? 0) * .8, 0, 1); const rock = clamp((b.scree ?? 0) + (b.rock ?? 0) * .8, 0, 1); g *= 1 - clamp((b.snow ?? 0) * 2, 0, 1); g *= 1 - smoothstep(.35, .8, rock); g *= 1 - smoothstep(.95, 1.6, sl); g *= smoothstep(1.0, 1.75, e + noise2(x * .9, z * .9) * .28);
    if (y < env.waterY + 1.6) g *= smoothstep(env.waterY + .25, env.waterY + 1.2, y); if (sec === 'gallery') g *= smoothstep(7, 10, e); else if (sec === 'bridge' && Math.abs(y - r.y) < 3 && e < 1.6) g = 0; const x0 = env.exclusion(x, z); if (x0 < 1) g *= smoothstep(0, .8, x0); if (env.isWater(x, z)) g = -0;
    D[o + 2] = g > .02 ? g : x0 > .3 && !env.isWater(x, z) ? -rock : 0; D[o + 3] = clamp(b.forest ?? 0, 0, 1); }
  function fillAll(cx, cz) { ox = cx; oz = cz; for (let k = 0; k < GN; k++) for (let i = 0; i < GN; i++) texel(cx - GN / 2 + i, cz - GN / 2 + k); tex.clearUpdateRanges(); tex.needsUpdate = true; dirty = 0; }
  // Movement is amortised by at most `MAXR` rows+cols per frame; leftover catches up next frames.
  const MAXR = 3; let stale = false;
  function update(x, z) { const cx = Math.floor(x / GT), cz = Math.floor(z / GT); if (Number.isNaN(ox) || Math.abs(cx - ox) > 90 || Math.abs(cz - oz) > 90) { fillAll(cx, cz); return true; }
    let n = MAXR + (Math.abs(cx - ox) + Math.abs(cz - oz) > 12 ? 6 : 0); while (n > 0 && (ox !== cx || oz !== cz)) { if (Math.abs(cx - ox) >= Math.abs(cz - oz)) { const s = Math.sign(cx - ox); ox += s; const c = s > 0 ? ox + GN / 2 - 1 : ox - GN / 2; for (let k = 0; k < GN; k++) texel(c, oz - GN / 2 + k); } else { const s = Math.sign(cz - oz); oz += s; const c = s > 0 ? oz + GN / 2 - 1 : oz - GN / 2; for (let i = 0; i < GN; i++) texel(ox - GN / 2 + i, c); } n--; dirty++; }
    if (dirty >= 4 || dirty && ox === cx && oz === cz) { dirty = 0; tex.needsUpdate = true; } return false; }
  const at = (x, z, c) => D[(mod(Math.floor(z / GT)) * GN + mod(Math.floor(x / GT))) * 4 + c];
  return { tex, update, at, D, get centre() { return [ox * GT, oz * GT]; }, refresh() { ox = NaN; } };
}
