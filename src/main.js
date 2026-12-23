import * as THREE from 'three';
import { createTrack } from './core/track.js';
import { createBus } from './core/bus.js';
import { damp } from './core/rng.js';

const Q = new URLSearchParams(location.search), num = (k, d) => Q.has(k) ? +Q.get(k) : d;
const QUALITY = {
  low:    { name: 'low',    dpr: 1,    shadow: 1024, cascades: 3, grass: .35, trees: .5, ssr: false, ssgi: false, volumetrics: false, clouds: .5, reflections: false },
  medium: { name: 'medium', dpr: 1.25, shadow: 2048, cascades: 3, grass: .6,  trees: .8, ssr: false, ssgi: false, volumetrics: true,  clouds: .75, reflections: true },
  high:   { name: 'high',   dpr: 1.5,  shadow: 2048, cascades: 4, grass: 1,   trees: 1,  ssr: true,  ssgi: true,  volumetrics: true,  clouds: 1, reflections: true },
  ultra:  { name: 'ultra',  dpr: 2,    shadow: 4096, cascades: 4, grass: 1.5, trees: 1.3, ssr: true, ssgi: true,  volumetrics: true,  clouds: 1, reflections: true },
};
// creation order; every module is optional so one broken module never takes the game down
const ORDER = ['lighting', 'terrain', 'road', 'props', 'vegetation', 'traffic', 'physics', 'character', 'camera', 'vfx', 'audio', 'ui', 'post'];
const UPDATE = ['physics', 'traffic', 'character', 'camera', 'lighting', 'terrain', 'road', 'props', 'vegetation', 'vfx', 'audio', 'ui', 'post'];
const modules = import.meta.glob('./systems/*/index.js');
const loaderMod = import.meta.glob('./systems/ui/loader.js');

async function boot() {
  const canvas = document.getElementById('gl');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace; // post does tonemapping
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.info.autoReset = false;
  let saved; try { saved = localStorage.getItem('ad.quality'); } catch {}
  const quality = { ...(QUALITY[Q.get('q') ?? saved] ?? QUALITY.high) };
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, .25, 40000);
  const track = createTrack();
  const f0 = track.frame(num('s', track.startS));
  const player = { // written by physics (interpolated for render), read by everyone
    pos: track.point(f0.s, 1.75), quat: new THREE.Quaternion(), vel: new THREE.Vector3(), up: f0.U.clone(), forward: f0.T.clone(),
    speed: 0, s: f0.s, d: 1.75, heading: f0.heading, state: 'idle', // idle|ride|air|slide|grind|bail|finish
    grounded: true, airTime: 0, heightAbove: 0, steer: 0, lean: 0, crouch: 0, tuck: 0, braking: 0, pushing: 0, slideAngle: 0, manual: 0, stateTime: 0, gLat: 0, wobble: 0,
    trick: null, // null | {id,name,progress 0..1,flip,shuv,body,grab,tweak}  (radians)
    boardLocal: new THREE.Quaternion(), boardOffset: new THREE.Vector3(), bodyYaw: 0, bail: null, rampS: -1 };
  const ctx = { THREE, Q, renderer, scene, camera, canvas, uiRoot: document.getElementById('ui'), track, quality, QUALITY, bus: createBus(), player,
    input: { steer: 0, push: 0, brake: 0, jump: false, slide: false, q: false, e: false, r: false, f: false, look: { x: 0, y: 0 } },
    game: { state: 'menu', time: 0, runTime: 0, paused: false, timeScale: 1, score: 0, combo: null, best: 0 }, // menu|countdown|playing|finished
    exclusions: [], // {x,z,r} circles where vegetation must not grow
    dynamicColliders: [], systems: {}, uniforms: { uTime: { value: 0 }, uWind: { value: new THREE.Vector3(.8, 0, .35) }, uPlayerPos: { value: player.pos }, uSunDir: { value: new THREE.Vector3(-.55, .42, -.25).normalize() } } };
  window.__game = ctx;
  try { const l = loaderMod['./systems/ui/loader.js']; if (l && !Q.has('noloader')) window.__loader = (await l()).createLoader(ctx); } catch (e) { console.error('loader', e); }
  const only = Q.get('only')?.split(','), skip = Q.get('skip')?.split(',') ?? [], sys = ctx.systems;
  for (const n of ORDER) { const load = modules[`./systems/${n}/index.js`]; if (!load || only && !only.includes(n) || skip.includes(n)) continue;
    ctx.bus.emit('load', { name: n, i: ORDER.indexOf(n), n: ORDER.length }); await new Promise(r => setTimeout(r));
    const t = performance.now(); try { sys[n] = await (await load()).create(ctx); (ctx.loadTimes ??= {})[n] = performance.now() - t | 0; } catch (e) { console.error(`[system ${n}] create failed`, e); } }
  fallbacks(ctx);
  // optional second pass once everything exists (e.g. materials to patch, meshes to register)
  for (const n of ORDER) try { await sys[n]?.ready?.(ctx); } catch (e) { console.error(`[system ${n}] ready failed`, e); }

  function resize() { const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio, quality.dpr) * (ctx.resScale ?? 1); renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); const px = [Math.floor(w * dpr), Math.floor(h * dpr)]; for (const n in sys) sys[n]?.resize?.(px[0], px[1], dpr); }
  ctx.resize = resize; addEventListener('resize', resize); resize();
  const view = Q.get('view')?.split(',').map(Number), freeze = Q.has('freeze'); // view=x,y,z,tx,ty,tz absolute | roadview=s,d,h,ds,dd,dh relative to road
  const rv = Q.get('roadview')?.split(',').map(Number);
  if (Q.has('auto')) { ctx.autopilot = true; ctx.game.state = 'playing'; ctx.bus.emit('start', { auto: true }); }
  let last = performance.now(), fps = 60, frames = 0, bad = {};
  // Even pacing on 120/144 Hz panels: measure the refresh rate, then render every 2nd refresh (a locked 60 beats a wandering 80). ?uncapped or low quality = full rate.
  const capped = !Q.has('uncapped') && quality.name !== 'low'; const iv = []; let lastRaf = 0, skipN = 1, phase = 0;
  function tick(now) { requestAnimationFrame(tick);
    if (capped) { if (lastRaf && !document.hidden) { iv.push(now - lastRaf); if (iv.length >= 90) { iv.sort((a, b) => a - b); const hz = 1000 / iv[18]; skipN = hz > 100 ? Math.max(1, Math.round(hz / 60)) : 1; iv.length = 0; } } lastRaf = now; if (++phase % skipN) return; }
    const raw = Math.min((now - last) / 1000, .1); last = now; fps = damp(fps, 1 / Math.max(raw, 1e-3), 2, raw); window.__fps = fps; ctx.fps = fps; ctx.rawDt = raw;
    const dt = ctx.game.paused || freeze && frames > 3 ? 0 : raw * ctx.game.timeScale; ctx.game.time += dt; ctx.uniforms.uTime.value += dt; if (ctx.game.state === 'playing') ctx.game.runTime += dt;
    renderer.info.reset();
    for (const n of UPDATE) { const f = sys[n]?.update; if (!f || bad[n] > 30) continue; if (n === 'lighting') { if (view) { camera.position.set(...view); camera.lookAt(view[3], view[4], view[5]); } if (rv) { camera.position.copy(track.point(rv[0], rv[1], rv[2])); camera.up.set(0, 1, 0); camera.lookAt(track.point(rv[0] + (rv[3] ?? 20), rv[4] ?? 0, rv[5] ?? 1)); } camera.updateMatrixWorld(); }
      try { sys[n].update(dt, ctx.game.time, raw); } catch (e) { bad[n] = (bad[n] ?? 0) + 1; if (bad[n] < 3) console.error(`[system ${n}] update failed`, e); } }
    camera.updateMatrixWorld();
    if (sys.post?.render) sys.post.render(raw); else { renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.render(scene, camera); }
    if (++frames === 4) { window.__ready = true; ctx.bus.emit('ready'); } }
  requestAnimationFrame(tick);
}
function fallbacks(ctx) { const { systems: sys, scene, track, player, camera } = ctx;
  if (!sys.lighting) { scene.add(new THREE.HemisphereLight(0xbcd8ff, 0x55603a, 1.6)); const l = new THREE.DirectionalLight(0xfff0d8, 3.2); l.position.copy(ctx.uniforms.uSunDir.value).multiplyScalar(500); scene.add(l); scene.background = new THREE.Color(0x8fb8e8); }
  ctx.terrain ??= { heightAt: (x, z) => track.nearest(x, z)?.y ?? 440, normalAt: (x, z, o = new THREE.Vector3()) => o.set(0, 1, 0) };
  if (!sys.road) { const P = []; const v = new THREE.Vector3(); const I = []; let k = 0; for (let s = 0; s < track.length; s += 2) { for (const d of [-1, 1]) P.push(...track.point(s, d * track.halfWidth(s), 0, v)); if (k) { const a = k * 2; I.push(a - 2, a - 1, a, a - 1, a + 1, a); } k++; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); scene.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x444448, roughness: .9, side: 2 }))); }
  if (!sys.physics) { const f = track.makeFrame(), m = new THREE.Matrix4(); sys.physics = { update(dt) { if (ctx.game.state === 'playing') player.speed = damp(player.speed, 14, 1, dt); player.s = (player.s + player.speed * dt) % track.length; track.frame(player.s, f); track.point(player.s, player.d, 0, player.pos); player.forward.copy(f.T); player.up.copy(f.U); player.vel.copy(f.T).multiplyScalar(player.speed); player.heading = f.heading; m.makeBasis(f.R.clone().negate(), f.U, f.T); player.quat.setFromRotationMatrix(m); player.state = player.speed > .1 ? 'ride' : 'idle'; player.lean = f.curvature * 12; } }; }
  if (!sys.character) { const b = new THREE.Mesh(new THREE.BoxGeometry(.25, 1.7, .8), new THREE.MeshStandardMaterial({ color: 0xd04020 })); scene.add(b); sys.character = { update() { b.position.copy(player.pos).addScaledVector(player.up, .85); b.quaternion.copy(player.quat); } }; }
  if (!sys.camera) sys.camera = { update() { camera.position.copy(player.pos).addScaledVector(player.forward, -5).add(new THREE.Vector3(0, 2.2, 0)); camera.lookAt(player.pos.x + player.forward.x * 6, player.pos.y + 1 + player.forward.y * 6, player.pos.z + player.forward.z * 6); } };
}
boot().catch(e => { console.error('BOOT FAILED', e); });
