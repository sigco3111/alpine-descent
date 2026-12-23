// Rider + longboard: procedural skinned hero, layered procedural animation, ragdoll bails.
import * as THREE from 'three';
import { clamp, lerp } from '../../core/rng.js';
import { createSkeleton, B, J } from './rig.js';
import { buildBody } from './body.js';
import { createMaterials } from './materials.js';
import { createBoard, PIVOT } from './board.js';
import { createAnimator } from './anim.js';
import { createRagdoll } from './ragdoll.js';
export async function create(ctx) {
  const { scene, player: P, quality } = ctx, q = quality.name === 'low' ? .72 : quality.name === 'medium' ? .85 : 1;
  const parts = await buildBody(q); await new Promise(r => setTimeout(r)); const M = createMaterials(ctx), rig = createSkeleton(), root = new THREE.Group(); root.name = 'rider'; root.userData.noMotionBlur = true; scene.add(root);
  const meshes = {}, I4 = new THREE.Matrix4(); let verts = 0, tris = 0;
  for (const k in parts) { const m = new THREE.SkinnedMesh(parts[k], M.mats[k]); m.name = 'rider-' + k; m.bindMode = 'detached'; m.bind(rig.skeleton, I4); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.customDepthMaterial = M.depth; m.userData.noMotionBlur = true; root.add(m); meshes[k] = m; verts += parts[k].attributes.position.count; tris += parts[k].index.count / 3; }
  const board = createBoard(ctx, M.tex); root.add(board.root); board.root.traverse(o => { o.userData.noMotionBlur = true; }); verts += board.verts;
  const anim = createAnimator(ctx, rig, board), rag = createRagdoll(ctx, rig), head = new THREE.Object3D(); head.name = 'rider-head'; scene.add(head);
  const v = new THREE.Vector3(), w = new THREE.Vector3(), qi = new THREE.Quaternion(); let bailing = false, flut = 0;
  function placeBoard(dt) { const air = P.state === 'air', roll = clamp(anim.S.lean * .36, -.21, .21) * (air ? .15 : 1); let fwd = v.copy(P.vel).dot(w.set(0, 0, 1).applyQuaternion(P.quat)); if (P.state === 'slide') fwd *= .5; board.update(dt, roll, fwd, !air);
    board.root.quaternion.copy(P.quat).multiply(P.boardLocal); board.root.position.copy(P.boardOffset).applyQuaternion(P.quat); }
  function step(dt) {
    if (P.state === 'bail' || rag.live) { if (!bailing) { bailing = true; w.copy(P.vel); if (P.bail?.vel) w.copy(P.bail.vel); if (w.length() < 1) w.copy(P.forward).multiplyScalar(Math.max(P.speed, 3)); v.set(0, PIVOT, 0).applyQuaternion(board.root.quaternion).add(board.root.position).add(root.position); rag.start(root.position, P.bail, w, v, board.root.quaternion); }
      if (P.state !== 'bail' && !('chartest' in api)) { snap(); return; }
      rag.step(dt); root.position.copy(rag.rootPos); board.update(dt, 0, rag.board.vel.length() * .4, false); board.root.quaternion.copy(rag.board.quat); board.root.position.copy(rag.board.pos).sub(root.position).add(w.set(0, -PIVOT, 0).applyQuaternion(rag.board.quat)); }
    else { root.position.copy(P.pos); placeBoard(dt); if (dt > 0 || !api.posed) anim.step(Math.min(dt, .05)); api.posed = true; }
    // cloth flutter follows airspeed; the wind vector is expressed in chest space
    const sp = bailing ? 6 : P.speed; flut = lerp(flut, clamp(sp / 24, .06, 1.15), 1 - Math.exp(-4 * dt)); v.copy(P.vel).multiplyScalar(-1 / 24).clampLength(0, 1.2).applyQuaternion(qi.copy(rig.quat[B.chest]).invert()); M.U.uFlut.value.set(flut, v.x, v.y, v.z);
    head.position.set(0, .09, 0).applyQuaternion(rig.quat[B.head]).add(rig.pos[B.head]).add(root.position); head.quaternion.copy(rig.quat[B.head]); head.updateMatrixWorld();
  }
  function snap() { rag.stop(); bailing = false; anim.reset(); root.position.copy(P.pos); placeBoard(0); anim.step(0); }
  ctx.bus.on('respawn', snap); ctx.bus.on('restart', snap);
  const api = { root, board: board.root, head, bones: rig.skeleton.bones, meshes, rig, footContact: anim.contact, contact: anim.contact, get ragdoll() { return rag.live; }, bodyPos: root.position, boardPos: () => rag.live ? rag.board.pos : P.pos, headWorld: (o = new THREE.Vector3()) => o.copy(head.position), pelvisWorld: (o = new THREE.Vector3()) => o.copy(rig.pos[B.hips]).add(root.position), snap, stats: { verts, tris, draws: Object.keys(parts).length + 2, parts: Object.fromEntries(Object.entries(parts).map(([k, g]) => [k, g.attributes.position.count])) }, update: step };
  if (ctx.Q.has('chartest')) { const { installTest } = await import('./test.js'); api.chartest = true; api.ready = () => installTest(ctx, api, step); }
  return api;
}
