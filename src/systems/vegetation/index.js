import * as THREE from 'three';
import { createEnv, yieldTask } from './env.js';
import { buildAtlas, buildNoise, buildGranite } from './atlas.js';
import { createForest } from './forest.js';
import { createGround } from './ground.js';
import { createCells } from './cells.js';
import { createRocks } from './rocks.js';

export async function create(ctx) {
  const T = {}, tick = (n, t) => { T[n] = Math.round(performance.now() - t); }; let t = performance.now();
  const env = createEnv(ctx); tick('env', t); await yieldTask();
  t = performance.now(); const noise = buildNoise(ctx), granite = buildGranite(ctx), atlas = await buildAtlas(ctx, yieldTask); tick('atlas', t); await yieldTask();
  const uCam = { value: new THREE.Vector3() }, U = { uTime: ctx.uniforms.uTime, uWind: ctx.uniforms.uWind, uCam, tNoise: { value: noise } };
  t = performance.now(); const forest = await createForest(ctx, env, U, atlas); tick('forest', t); await yieldTask();
  t = performance.now(); const rocks = await createRocks(ctx, env, U, granite); tick('rocks', t); await yieldTask();
  t = performance.now(); const ground = createGround(ctx, env), cells = createCells(ctx, env, U, ground, atlas, granite); ground.update(ctx.player.pos.x, ctx.player.pos.z); tick('cells', t);
  let cost = 0; const api = { update(dt, time, raw) { const t0 = performance.now(), c = ctx.camera; c.updateMatrixWorld(); uCam.value.setFromMatrixPosition(c.matrixWorld);
      // look-ahead: keep the streamed window centred a little in front of the lens
      ground.update(uCam.value.x, uCam.value.z); forest.update(c); rocks.update(c); cells.update(c); cost += (performance.now() - t0 - cost) * .03; },
    ready() { if (env.syncExclusions()) ground.refresh(); },
    colliders: [...forest.colliders, ...rocks.colliders], forest, rocks, cells, ground, atlas, env, timings: T, get cost() { return cost; } };
  ctx.vegetation = api; return api;
}
