import * as THREE from 'three';
import { damp, rng, smoothstep } from '../../core/rng.js';
import { sharedUniforms } from './shared.js';
import { createParticles } from './particles.js';
import { createSkids } from './skids.js';
import { createAmbient, createBillows } from './ambient.js';
import { createBirds, createButterflies } from './creatures.js';
import { createEmitters } from './emitters.js';
/* VFX: 7 draw calls in total (particles, skids, ambient motes, billows, birds, butterflies). ?vfxtest=dust,slide,grind,land,confetti,nearmiss,puck,trick,wallhit,wet */
const SCALE = { low: .4, medium: .7, high: 1, ultra: 1.4 };
export async function create(ctx) {
  const { track, player, camera, terrain } = ctx, test = ctx.Q.get('vfxtest')?.split(','), k = SCALE[ctx.quality.name] ?? 1, U = sharedUniforms(ctx);
  const P = createParticles(ctx, U, Math.round(3600 * k)), skids = createSkids(ctx, U, 3072), amb = createAmbient(ctx, U, Math.round(1100 * k)), E = createEmitters(ctx, U, P, skids, test); await new Promise(r => setTimeout(r));
  const birds = createBirds(ctx, U), flies = createButterflies(ctx, U, 22); let billows = null;
  // --- where the air is visible
  function billowList() { const L = [], r = rng(4242), p = new THREE.Vector3(), H = ctx.terrain?.heightAt, w = ctx.uniforms.uWind.value, add = o => L.push({ phase: r(), seed: r(), ...o });
    const mist = (s, d, h, n, size, a, spread, hug = .35) => { for (let i = 0; i < n; i++) { track.point(s + (r() - .5) * spread, d + (r() - .5) * spread * .55, 0, p); const g = H ? Math.max(H(p.x, p.z), -1e3) : p.y; const z = size * (.65 + r() * .7); add({ x: p.x, y: Math.max(g + z * .22, p.y + h + (r() - .5) * size * .3), z: p.z, vx: w.x * (.7 + r() * .7), vy: .06, vz: w.z * (.7 + r() * .7), life: 34 + r() * 30, s0: z * .75, s1: z * 1.35, aspect: 1.9 + r(), r: .92, g: .94, b: .97, a: a * (.6 + r() * .7), hug }); } };
    mist(60, 95, -14, 8, 30, .17, 190); mist(330, -95, -20, 7, 40, .18, 220); mist(720, 100, -28, 6, 50, .22, 240); // summit saddle, clouds spilling over the pass
    const br = track.sections.find(q => q.type === 'bridge'); if (br) { const m = (br.s0 + br.s1) / 2; mist(m, 34, -17, 7, 26, .30, 70); mist(m, -38, -20, 6, 28, .26, 80); }
    mist(3650, -60, 8, 5, 34, .15, 260); mist(7900, 150, 2, 7, 44, .13, 420, .2); // forest edge, lake haze
    const falls = []; for (const f of falls) { const q = f.base ?? f.pos ?? f; if (!Number.isFinite(q.x)) continue; const R = f.width ?? 6; for (let i = 0; i < 10; i++) add({ x: q.x + (r() - .5) * R, y: q.y + 1, z: q.z + (r() - .5) * R, vx: w.x * .6 + (r() - .5), vy: 1.2 + r(), vz: w.z * .6 + (r() - .5), life: 5 + r() * 4, s0: 3, s1: 13 + r() * 8, aspect: 1.1, r: .93, g: .95, b: .97, a: .22, hug: .15 }); }
    const ch = ctx.props?.chimneys ?? []; for (let i = 0; i < Math.min(ch.length, 14); i++) { const q = ch[i].pos ?? ch[i]; if (!Number.isFinite(q.x)) continue; const n = 7; for (let j = 0; j < n; j++) add({ x: q.x, y: q.y, z: q.z, vx: w.x * 1.0, vy: .85, vz: w.z * 1.0, life: 11, phase: (j + r() * .35) / n, s0: .35, s1: 3.6, aspect: 1, r: .62, g: .64, b: .68, a: .30, hug: 0 }); }
    // spindrift: snow torn off high ridges in view of the start
    if (H) { const b = ctx.terrain.biomeAt, c = []; track.point(150, 0, 0, p); for (let i = 0; i < 700; i++) { const a = r() * 6.283, D = 120 + r() * 900, x = p.x + Math.cos(a) * D, z = p.z + Math.sin(a) * D, y = H(x, z); if (y < p.y + 40) continue; const e = 14, crest = y * 4 - H(x + e, z) - H(x - e, z) - H(x, z + e) - H(x, z - e); if (crest < 14 || b && b(x, z).snow < .35) continue; c.push([crest + (y - p.y) * .03, x, y, z]); } c.sort((m, n) => n[0] - m[0]); const used = []; for (const q of c) { if (used.length >= 7) break; if (used.some(o => Math.hypot(o[1] - q[1], o[3] - q[3]) < 90)) continue; used.push(q); for (let j = 0; j < 5; j++) add({ x: q[1], y: q[2] + 1.5, z: q[3], vx: w.x * 6.5, vy: 1.5, vz: w.z * 6.5, life: 6.5, phase: j / 5, s0: 5, s1: 30, aspect: 1.9, r: .92, g: .94, b: .98, a: .30, hug: .1 }); } }
    return L; }
  const want = new THREE.Vector4(), camPrev = new THREE.Vector3(1e9, 0, 0), wind = ctx.uniforms.uWind.value; let sky = false, birdT = 0;
  function light() { if (ctx.sun?.color) { const c = ctx.sun.color, i = ctx.sun.intensity / Math.PI; U.uSunCol.value.setRGB(c.r * i, c.g * i, c.b * i); } const a = ctx.atmo?.skyMean; if (a?.isVector3) U.uSkyCol.value.setRGB(a.x, a.y, a.z); else if (a?.isColor) U.uSkyCol.value.copy(a); sky = true; }
  function update(dt, t) {
    if (!sky) light(); const f2 = Math.tan(camera.fov * Math.PI / 360), h = ctx.renderer.domElement.height || 900; U.uPx.value = 2 * f2 / h; // world size of one pixel at 1 m
    E.update(dt, t); P.flush(); skids.flush();
    // air mix from the surroundings
    const b = E.bio, s = player.s, meadow = track.zoneAt(s).id === 'meadow' ? 1 : b.grass * (1 - b.snow) * .5, W = amb.u.uW.value, W2 = amb.u.uW2.value, L = 1.2, gal = track.sectionAt(s, 'gallery') ? .4 : 1;
    want.set((.35 + .65 * Math.max(meadow, b.forest)) * (1 - .8 * b.snow) * gal, (.2 + .8 * meadow) * (1 - b.snow) * gal, Math.max(meadow, b.forest * .7) * (1 - b.snow) * gal, b.forest); for (const c of ['x', 'y', 'z', 'w']) W[c] = damp(W[c], want[c], L, dt);
    W2.x = damp(W2.x, Math.max(b.snow, s < 420 ? .5 : 0), L, dt); W2.y = damp(W2.y, smoothstep(17, 31, player.speed) * (ctx.game.state === 'playing' ? 1 : 0) * (ctx.cameraRig?.firstPerson ? .6 : 1), 2, dt);
    amb.u.uDrift.value.addScaledVector(wind, dt); const cv = amb.u.uCamVel.value; if (dt > 0) { cv.subVectors(camera.position, camPrev).divideScalar(dt); if (cv.lengthSq() > 3600) cv.set(0, 0, 0); } camPrev.copy(camera.position);
    flies.step(b.snow < .5 && b.forest < .75); }
  if (test?.includes('zoo')) { // inspection: birds and butterflies in front of the skater
    const a = birds.mesh.geometry.attributes, c = a.aC.array, n = birds.mesh.geometry.instanceCount, p = track.point(player.s + 7, 0, 2.6); for (let i = 0; i < n; i++) { const eagle = a.aK.array[i * 2 + 1] > .5; if (!eagle && i > 7) { c[i * 4 + 1] = -1e4; continue; } c.set([p.x, p.y + (eagle ? 1.2 : -1), p.z, eagle ? 4.5 : 2.2], i * 4); a.aO.array[i * 4 + 2] = .3; } a.aC.needsUpdate = a.aO.needsUpdate = true; const F = flies.mesh.geometry.attributes.aA; for (let i = 0; i < 22; i++) F.setXYZW(i, p.x, p.y - 2.4 - i * .01, p.z, (i + .5) / 22); flies.step = () => {}; }
  return { update, uniforms: U, particles: P, emit: E, birds: birds.mesh, flies: flies.mesh, ready() { light(); const L = billowList(); if (L.length) billows = createBillows(ctx, U, L); } };
}
