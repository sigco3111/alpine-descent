import * as THREE from 'three';
import { MAT_PACK, ATMO_FALLBACK } from './common.js';
import * as SH from './shaders.js';
import { createPasses, target, compiles, createTimer } from './passes.js';
import { createDrs } from './drs.js';
import { shaftShader } from './shafts.js';
import { damp, clamp } from '../../core/rng.js';

const TR = 21; // layer that holds transparent objects: drawn after lighting resolve so particles never pick up AO/SSR/fog of what is behind them
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

export async function create(ctx) {
  const { renderer, scene, camera, Q } = ctx, V2 = THREE.Vector2, V3 = THREE.Vector3, V4 = THREE.Vector4, M4 = THREE.Matrix4;
  if (!THREE.ShaderChunk.opaque_fragment.includes('ppW')) THREE.ShaderChunk.opaque_fragment += MAT_PACK;
  const params = { exposure: 1, key: .31, exposureMin: .85, exposureMax: 2.4, adapt: .55, tonemap: Q.has('tm') ? +Q.get('tm') : 3, saturation: 1.1, contrast: .15, sharpen: .16, bloom: .045, flare: .8, vignette: .26, grain: .008, ca: 1, motionBlur: 1, shutter: .0065,
    aoRadius: 1.6, aoThickness: .35, aoPower: 1.35, aoStrength: .95, giStrength: 1, contact: .85, ssr: 1, waterSSR: false /* the lake shader traces its own reflections */, shafts: 1, ambient: new V3(.42, .6, .95), taa: !Q.has('notaa'), drs: !Q.has('nodrs') && (!navigator.webdriver || Q.has('drs')), minScale: .6 };
  // --- shared uniforms (by reference in every pass)
  const U = {}; const def = (n, v) => (U[n] = { value: v }).value;
  const projZ = def('pProjZ', new V4()), unproj = def('pUnproj', new V4()), proj = def('pProj', new V4()), res = def('pRes', new V4()), half = def('pHalf', new V4()), out = def('pOut', new V4()), jit = def('pJit', new V2()), invView = def('pInvView', new THREE.Matrix3()), viewRot = def('pViewRot', new THREE.Matrix3()), camP = def('pCam', new V3()), camD = def('pCamDelta', new V3()), prevVP = def('pPrevVP', new M4()), sunV = def('pSunV', new V3()), sunUv = def('pSunUv', new V3()), sunCol = def('pSunCol', new V3(4.5, 3.8, 2.9));
  def('pSunW', ctx.uniforms.uSunDir.value); def('pTime', 0); U.pTime = ctx.uniforms.uTime; def('pReset', 1); def('pWaterY', -1e6);
  const P = createPasses(renderer, U), timer = createTimer(renderer, Q.has('gputime'));
  const NEAR = THREE.NearestFilter, F32 = THREE.FloatType;

  // --- targets
  const depth = new THREE.DepthTexture(16, 16, F32); depth.minFilter = depth.magFilter = NEAR;
  /* half-res g-buffer: two formats in one pass, z apart so ray marches touch 4 bytes per tap */
  const mkGeo = name => { const r = new THREE.WebGLRenderTarget(8, 8, { count: 2, type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: NEAR, magFilter: NEAR, generateMipmaps: false }); r.textures[0].type = F32; r.textures[0].format = THREE.RedFormat; r.textures.forEach(t => { t.colorSpace = THREE.NoColorSpace; t.name = 'post.' + name; }); return r; };
  const rtScene = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, depthTexture: depth, depthBuffer: true, stencilBuffer: false, minFilter: NEAR, magFilter: NEAR });
  const lit = target(16, 16, { filter: NEAR, name: 'lit' }), vel = target(16, 16, { filter: NEAR, name: 'vel' });
  const litT = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, depthTexture: depth, depthBuffer: true, stencilBuffer: false, minFilter: NEAR, magFilter: NEAR }); litT.textures[0] = lit.texture; // lit colour + scene depth: transparents go straight on top, no copy back
  const N = { filter: NEAR };
  let geo = [mkGeo('geo0'), mkGeo('geo1')], giRaw = target(8, 8, N), gi = [target(8, 8, N), target(8, 8, N)], giOut = target(8, 8, N), contact = target(8, 8, { filter: NEAR, type: THREE.UnsignedByteType });
  const ssrRaw = target(8, 8, { ...N, count: 2 }); let ssr = [target(8, 8), target(8, 8)], shafts = [target(8, 8), target(8, 8)];
  let taa = [target(16, 16), target(16, 16)], exp = [target(1, 1, N), target(1, 1, N)]; const prev = target(8, 8, { mips: true, name: 'prev' }), post0 = target(16, 16), post1 = target(16, 16);
  const MIPS = 6, down = [], up = []; for (let i = 0; i < MIPS; i++) { down.push(target(8, 8, { name: 'bd' + i })); up.push(target(8, 8, { name: 'bu' + i })); }

  // --- materials
  const T = v => ({ value: v }), t = { color: T(rtScene.texture), depth: T(depth), vel: T(vel.texture), geo: T(null), geoN: T(null), geoPrev: T(null), prev: T(prev.texture), exp: T(null) };
  const MOV = 9, movN = T(0), movInv = T(Array.from({ length: MOV }, () => new M4())), movPrev = T(Array.from({ length: MOV }, () => new M4())), movHalf = T(Array.from({ length: MOV }, () => new V3()));
  const mk = (src, u) => P.material(src, u);
  const CB = ctx.quality.name !== 'ultra' && !Q.has('fullgi'); // checkerboarded AO/GI
  const M = {
    velocity: mk(SH.VELOCITY, { pDepth: t.depth, pMovN: movN, pMovInv: movInv, pMovPrev: movPrev, pMovHalf: movHalf }), geo: mk(SH.GEO, { pDepth: t.depth, pColor: t.color }),
    giT: mk(SH.GI_TEMPORAL(CB), { pCur: T(giRaw.texture), pHist: T(null), pGeo: t.geo, pGeoN: t.geoN, pGeoPrev: t.geoPrev, pVel: t.vel }), giB: mk(SH.GI_BLUR, { pTex: T(null), pGeo: t.geo, pGeoN: t.geoN, pScale: T(5) }), contact: mk(SH.CONTACT, { pGeo: t.geo, pGeoN: t.geoN }),
    ssr: mk(SH.SSR, { pGeo: t.geo, pGeoN: t.geoN, pPrev: t.prev }), ssrT: mk(SH.SSR_TEMPORAL, { pCur: T(ssrRaw.textures[0]), pDist: T(ssrRaw.textures[1]), pHist: T(null), pGeo: t.geo, pGeoN: t.geoN, pVel: t.vel }),
    taa: mk(SH.TAA, { pColor: T(lit.texture), pHist: T(null), pVel: t.vel }), down2: mk(SH.DOWN2, { pTex: T(null), pPx: T(new V2()) }), bd: mk(SH.BLOOM_DOWN, { pTex: T(null), pPx: T(new V2()), pFirst: T(0) }), bu: mk(SH.BLOOM_UP, { pTex: T(null), pBase: T(null), pPx: T(new V2()), pMix: T(.6) }),
    exposure: mk(SH.EXPOSURE, { pTex: t.prev, pHist: T(null), pDepth: t.depth, pExp: T(new V4()), pDt: T(-1) }), motion: mk(SH.MOTION, { pTex: T(null), pVel: t.vel, pShutter: T(0) }), dof: mk(SH.DOF, { pTex: T(null), pDepth: t.depth, pDof: T(new V2()) }),
    final: mk(SH.FINAL, { pTex: T(null), pBloom: T(up[0].texture), pExpT: t.exp, pFx: T(new V4()), pGrade: T(new V4()), pFlare: T(1) }), debug: mk(SH.DEBUG, { pTex: T(null), pDepth: t.depth, pMode: T(1) }),
    gi: null, composite: null, shafts: null };
  const set = (m, k, v) => { m.uniforms[k].value = v; };

  // --- quality dependent programs
  const F = { ao: false, gi: false, ssr: false, shafts: false }; let builtKey = '';
  function build() {
    const q = ctx.quality; F.ao = q.ao ?? q.name !== 'low'; F.gi = F.ao && !!q.ssgi; F.ssr = !!q.ssr; F.shafts = !!q.volumetrics; for (const k of (Q.get('nofx') ?? '').split(',')) if (k in F) F[k] = false;
    const key = JSON.stringify(F) + q.name + !!ctx.atmo; if (key === builtKey) return; builtKey = key;
    for (const k of ['gi', 'composite', 'shafts']) { k === 'shafts' ? M[k]?.dispose() : P.dispose(M[k]); M[k] = null; }
    if (F.ao) M.gi = mk(SH.GI(F.gi, q.name === 'ultra' ? 2 : 1, q.name === 'medium' ? 5 : 7, CB), { pGeo: t.geo, pGeoN: t.geoN, pPrev: t.prev, pVel: t.vel, pRadius: params.aoRadius, pThick: params.aoThickness });
    if (F.shafts) { M.shafts = shaftShader(ctx, mk, t); }
    let atmo = ctx.atmo?.glsl, uni = ctx.atmo?.uniforms ?? {};
    if (atmo) { const [ok, log] = compiles(renderer, SH.COMPOSITE(atmo, F)); if (!ok) { console.warn('[post] ctx.atmo GLSL does not compile, using fallback\n' + log); atmo = null; } }
    if (!atmo) { atmo = ATMO_FALLBACK; uni = {}; }
    M.composite = mk(SH.COMPOSITE(atmo, F), { ...uni, pColor: t.color, pDepth: t.depth, pGeo: t.geo, pGeoN: t.geoN, pGI: T(giOut.texture), pContact: T(contact.texture), pSSR: T(null), pShafts: T(null), pAmb: T(params.ambient), pAO: T(new V4()), pSSRk: T(1), pShaftK: T(1) });
    reset = 2;
  }

  // --- sizes
  let W = 0, H = 0, scale = 1, iw = 0, ih = 0, reset = 2;
  function sizeInternal() {
    const e = x => Math.max(8, Math.round(x / 2) * 2); iw = e(W * scale); ih = e(H * scale); const hw = iw / 2, hh = ih / 2; res.set(iw, ih, 1 / iw, 1 / ih); half.set(hw, hh, 1 / hw, 1 / hh);
    rtScene.setSize(iw, ih); lit.setSize(iw, ih); litT.setSize(iw, ih); for (const r of [rtScene, lit, litT]) renderer.initRenderTarget(r); // storage must exist before the first draw: litT aliases lit + depth
    vel.setSize(iw, ih); giRaw.setSize(CB ? Math.ceil(hw / 2) : hw, hh); for (const r of [...geo, ...gi, giOut, contact, ssrRaw, ...ssr, ...shafts]) r.setSize(hw, hh); histReset = 2;
  }
  let histReset = 2;
  function resize(w, h) { if (!w || !h || w === W && h === H) return; W = w; H = h; out.set(W, H, 1 / W, 1 / H); for (const r of [...taa, post0, post1]) r.setSize(W, H); let a = W >> 1, b = H >> 1; prev.setSize(a, b); for (let i = 0; i < MIPS; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); down[i].setSize(a, b); up[i].setSize(a, b); } sizeInternal(); reset = 2; }

  // --- transparent pass bookkeeping
  const sceneT = new THREE.Scene(); sceneT.matrixWorldAutoUpdate = false; const moved = new Set(), lights = [], transp = []; let scan = 0;
  const isT = o => { const m = Array.isArray(o.material) ? o.material[0] : o.material; return m && m.transparent && !o.userData.reflective && !o.userData.postOpaque && !(m.depthTest === false && o.renderOrder < 0); };
  function rescan() { lights.length = transp.length = 0; scene.traverse(o => { if (o.isLight) { o.layers.enable(TR); lights.push(o); } else if (o.material) { const tr = isT(o); if (tr) { if (!moved.has(o)) { o.userData.ppMask = o.layers.mask; o.layers.set(TR); moved.add(o); } transp.push(o); } else if (moved.has(o)) { o.layers.mask = o.userData.ppMask; moved.delete(o); } } }); for (const o of moved) { let p = o; while (p.parent) p = p.parent; if (p !== scene) { o.layers.mask = o.userData.ppMask; moved.delete(o); } }
    for (let i = transp.length - 1; i >= 0; i--) for (let p = transp[i].parent; p; p = p.parent) if (moved.has(p)) { transp.splice(i, 1); break; } }
  const shown = o => { for (; o; o = o.parent) { if (!o.visible) return false; if (o === scene) return true; } return false; };
  function drawTransparent() { const c = sceneT.children; c.length = 0; for (const o of transp) if (shown(o)) c.push(o); if (!c.length) return; for (const l of lights) if (shown(l)) c.push(l); sceneT.environment = scene.environment; sceneT.environmentIntensity = scene.environmentIntensity; sceneT.environmentRotation.copy(scene.environmentRotation);
    const mask = camera.layers.mask, sm = renderer.shadowMap, au = sm.autoUpdate, nu = sm.needsUpdate, ac = renderer.autoClear; camera.layers.set(TR); sm.autoUpdate = sm.needsUpdate = false; renderer.autoClear = false; renderer.setRenderTarget(litT); try { renderer.render(sceneT, camera); } finally { camera.layers.mask = mask; sm.autoUpdate = au; sm.needsUpdate = nu; renderer.autoClear = ac; } }

  // --- rigid movers (hero box 0, then nearest vehicles) for per-object motion vectors
  const prevM = new WeakMap(), cur = new M4(), tmp = new M4(), tc = new M4(), tp = new M4(), one = new V3(1, 1, 1), v3 = new V3(), up3 = new V3(), prevCam = new V3(), near = [];
  function mover(key, pos, quat, hx, hy, hz) { cur.compose(pos, quat, one); let pm = prevM.get(key); if (!pm) prevM.set(key, pm = cur.clone()); const pe = pm.elements, ce = cur.elements; if (Math.hypot(pe[12] - ce[12], pe[13] - ce[13], pe[14] - ce[14]) > 6) pm.copy(cur);
    const i = movN.value; if (i < MOV) { movN.value++; const inv = tmp.copy(cur).invert(); inv.multiply(tc); movInv.value[i].copy(inv); movPrev.value[i].copy(tp).multiply(pm).multiply(inv); movHalf.value[i].set(hx, hy, hz); } pm.copy(cur); }
  function movers() { movN.value = 0; tc.makeTranslation(camP.x, camP.y, camP.z); tp.makeTranslation(-prevCam.x, -prevCam.y, -prevCam.z); const pl = ctx.player; up3.set(0, 1, 0).applyQuaternion(pl.quat); mover(pl, v3.copy(pl.pos).addScaledVector(up3, 1.235), pl.quat, 1.15, 1.2, 1.25);
    const vs = ctx.traffic?.vehicles; if (!vs) return; near.length = 0; for (const v of vs) if (v.pos && v.quat && v.half) { v._pd = v.pos.distanceToSquared(camP); near.push(v); } near.sort((a, b) => a._pd - b._pd); for (const v of near) { up3.set(0, 1, 0).applyQuaternion(v.quat); if (v.center) v3.copy(v.center).addScaledVector(up3, .06); else v3.copy(v.pos).addScaledVector(up3, v.half.y + .06); mover(v, v3, v.quat, v.half.x + .12, v.half.y + .02, v.half.z + .12); } }

  // --- dynamic resolution
  const ctl = createDrs({ minScale: params.minScale });
  function drs(dt) { const g = timer.ms.frame; if (!params.drs || document.hidden || ctx.game.paused || timer.ok && g === undefined) return; const n = ctl.step(dt, timer.ok ? g : undefined); if (n) { api.resScale = scale = n; timer.reset('frame'); sizeInternal(); } }

  // --- depth of field state
  const dof = { focus: 60, amount: 0, user: null, cur: 0 }; const setDof = (focus, amount) => { dof.user = amount === undefined || focus === null ? null : { focus, amount }; };
  const dbg = Q.get('debugpost'), modes = { ao: [0, () => giOut], gi: [2, () => giOut], ssr: [1, () => ssr[0]], ssrconf: [0, () => ssr[0]], normal: [3, () => ({ texture: geo[0].textures[1] })], depth: [4, null], shafts: [5, () => shafts[0]], contact: [6, () => contact], velocity: [7, () => vel], material: [8, () => ({ texture: geo[0].textures[1] })], bloom: [1, () => up[0]] };
  const debug = { view: dbg, gpu: timer.ms, gpuBest: timer.best, flags: F, get size() { return [iw, ih, W, H]; } };

  // --- warm-up: one frame behind the loading screen draws one user of EVERY material (hidden vehicles, far lakes, idle particles), so no shader is built mid-run
  function warm() { const seen = new Set(), undo = []; scene.traverse(o => { if (!o.material || !o.geometry) return; let fresh = false; for (const m of [o.material].flat()) { const k = m.uuid + (o.isInstancedMesh ? 'i' : '') + (o.isSkinnedMesh ? 's' : '') + (o.castShadow ? 'c' : ''); if (!seen.has(k)) { seen.add(k); fresh = true; } } if (!fresh) return;
    undo.push([o, 'frustumCulled', o.frustumCulled]); o.frustumCulled = false; for (let p = o; p; p = p.parent) if (!p.visible) { undo.push([p, 'visible', false]); p.visible = true; } }); reset = 2; return () => { for (const [o, k, v] of undo) o[k] = v; }; }

  let frame = 0, first = true, dofK = 0; const prevRot = new M4(), curRot = new M4(), curP = new M4(), prevVP0 = new M4(), sunP = new V4(), lastQ = new THREE.Quaternion(), sz = new V2(), camW = new V3(), camQ = new THREE.Quaternion(), camS = new V3();

  function render(rawDt) { if (frame !== 1) return draw(rawDt); const undo = warm(); try { draw(rawDt); } finally { undo(); } }
  function draw(rawDt) {
    renderer.getDrawingBufferSize(sz); if (sz.x !== W || sz.y !== H) resize(sz.x, sz.y);
    timer.startFrame(); drs(rawDt); frame++; build();
    if (scan-- <= 0) { rescan(); scan = frame < 20 ? 4 : 30; }
    // camera & jitter
    camera.matrixWorld.decompose(camW, camQ, camS); camP.copy(camW); if (first) { prevCam.copy(camP); }
    if (camP.distanceToSquared(prevCam) > 64 || Math.abs(lastQ.dot(camQ)) < .9) reset = Math.max(reset, 1); lastQ.copy(camQ);
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    curP.copy(camera.projectionMatrix); curRot.copy(camera.matrixWorldInverse).setPosition(0, 0, 0); prevRot.multiplyMatrices(curP, curRot); // unjittered P*R of this frame
    if (first || reset) { prevVP0.copy(prevRot); prevCam.copy(camP); } prevVP.copy(prevVP0); camD.subVectors(camP, prevCam);
    ctx.lighting?.setNoiseFrame?.(params.taa ? frame % 64 : 0);
    const j = params.taa ? frame % 32 + 1 : 0, jx = j ? halton(j, 2) - .5 : 0, jy = j ? halton(j, 3) - .5 : 0; jit.set(jx / iw, jy / ih);
    const pe = camera.projectionMatrix.elements, s8 = pe[8], s9 = pe[9]; pe[8] += 2 * jx / iw; pe[9] += 2 * jy / ih; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    const m3 = camera.matrixWorld.elements; invView.set(m3[0], m3[4], m3[8], m3[1], m3[5], m3[9], m3[2], m3[6], m3[10]); viewRot.copy(invView).transpose();

    // 1. scene
    timer.begin('scene'); renderer.setRenderTarget(rtScene); renderer.autoClear = true; renderer.render(scene, camera); timer.end('scene');
    projZ.set(pe[10], pe[14], camera.reversedDepth ? 1 : 0, frame % 4096); unproj.set(1 / pe[0], 1 / pe[5], pe[8], pe[9]); proj.set(pe[0], pe[5], pe[8], pe[9]);
    sunV.copy(ctx.uniforms.uSunDir.value).applyMatrix3(viewRot); sunP.set(sunV.x, sunV.y, sunV.z, 0); sunUv.set(((sunV.x * pe[0]) / -sunV.z - pe[8]) * .5 + .5, ((sunV.y * pe[5]) / -sunV.z - pe[9]) * .5 + .5, sunV.z < -.05 ? 1 : 0);
    if (ctx.sun?.color) { const c = ctx.sun.color, k = ctx.sun.intensity; sunCol.set(c.r * k, c.g * k, c.b * k); }
    U.pWaterY.value = params.waterSSR ? ctx.terrain?.waterY ?? -1e6 : -1e6; U.pReset.value = reset || histReset ? 1 : 0;

    // 2. geometry + motion
    timer.begin('geo'); movers(); P.draw(M.velocity, vel); geo.reverse(); t.geo.value = geo[0].textures[0]; t.geoN.value = geo[0].textures[1]; t.geoPrev.value = geo[1].textures[0]; P.draw(M.geo, geo[0]); timer.end('geo');

    // 3. ray tracing passes
    if (F.ao) { timer.begin('gi'); M.gi.uniforms.pRadius.value = params.aoRadius; P.draw(M.gi, giRaw); gi.reverse(); set(M.giT, 'pHist', gi[1].texture); P.draw(M.giT, gi[0]); set(M.giB, 'pTex', gi[0].texture); P.draw(M.giB, giOut); timer.end('gi'); timer.begin('contact'); P.draw(M.contact, contact); timer.end('contact'); }
    if (F.ssr) { timer.begin('ssr'); P.draw(M.ssr, ssrRaw); ssr.reverse(); set(M.ssrT, 'pHist', ssr[1].texture); P.draw(M.ssrT, ssr[0]); set(M.composite, 'pSSR', ssr[0].texture); timer.end('ssr'); }
    if (F.shafts) { timer.begin('shafts'); M.shafts.draw(P, shafts, frame, reset || histReset); set(M.composite, 'pShafts', shafts[0].texture); timer.end('shafts'); }

    // 4. resolve lighting + atmosphere, then transparents on top
    timer.begin('composite'); const c = M.composite.uniforms; c.pAO?.value.set(params.aoPower, params.aoStrength, F.gi ? params.giStrength : 0, params.contact); if (c.pSSRk) c.pSSRk.value = params.ssr; if (c.pShaftK) c.pShaftK.value = params.shafts;
    P.draw(M.composite, lit); timer.end('composite'); timer.begin('transparent'); drawTransparent(); timer.end('transparent');
    pe[8] = s8; pe[9] = s9; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();

    // 5. TAA(U) -> output resolution
    timer.begin('taa'); taa.reverse(); set(M.taa, 'pHist', taa[1].texture); U.pReset.value = reset || !params.taa ? 1 : 0; P.draw(M.taa, taa[0]); timer.end('taa');
    timer.begin('bloom'); set(M.down2, 'pTex', taa[0].texture); M.down2.uniforms.pPx.value.set(1 / W, 1 / H); P.draw(M.down2, prev);
    for (let i = 0; i < MIPS; i++) { const s = i ? down[i - 1] : prev; set(M.bd, 'pTex', s.texture); set(M.bd, 'pFirst', i ? 0 : 1); M.bd.uniforms.pPx.value.set(1 / s.width, 1 / s.height); P.draw(M.bd, down[i]); }
    for (let i = MIPS - 2; i >= 0; i--) { const s = i === MIPS - 2 ? down[MIPS - 1] : up[i + 1]; set(M.bu, 'pTex', s.texture); set(M.bu, 'pBase', down[i].texture); M.bu.uniforms.pPx.value.set(1 / s.width, 1 / s.height); P.draw(M.bu, up[i]); } timer.end('bloom');
    exp.reverse(); const e = M.exposure.uniforms; e.pHist.value = exp[1].texture; e.pExp.value.set(params.key * params.exposure, params.exposureMin * params.exposure, params.exposureMax * params.exposure, params.adapt); e.pDt.value = first || frame < 6 ? -1 : rawDt; P.draw(M.exposure, exp[0]); t.exp.value = exp[0].texture;

    // 6. lens: motion blur, DOF, final grade
    timer.begin('lens'); let src = taa[0]; const mb = params.motionBlur * (ctx.quality.motionBlur ?? 1);
    if (mb > 0 && ctx.quality.name !== 'low' && !reset) { M.motion.uniforms.pShutter.value = clamp(params.shutter / Math.max(rawDt, 1e-3), 0, 1) * mb; set(M.motion, 'pTex', src.texture); P.draw(M.motion, post0); src = post0; }
    const st = ctx.game.state, auto = st === 'menu' || st === 'finished', D = dof.user ?? (auto ? { focus: 160, amount: .1 } : null); dof.cur = damp(dof.cur, D && (auto || dof.user) ? D.amount : 0, 3, rawDt); if (D) dof.focus = damp(dof.focus, D.focus, 4, rawDt);
    if (dof.cur > .02 && ctx.quality.name !== 'low') { set(M.dof, 'pTex', src.texture); M.dof.uniforms.pDof.value.set(dof.focus, dof.cur); P.draw(M.dof, post1); src = post1; }
    const sp = clamp((ctx.player.speed - 10) / 22, 0, 1), f = M.final.uniforms; f.pTex.value = src.texture; f.pFx.value.set(params.bloom, (auto ? 0 : .0025 + sp * .0085) * params.ca, params.vignette, params.grain); f.pGrade.value.set(params.saturation, params.contrast, params.tonemap, params.sharpen + (1 - scale) * .2); f.pFlare.value = params.flare;
    const dm = modes[debug.view]; if (dm) { set(M.debug, 'pTex', dm[1] ? dm[1]().texture : depth); set(M.debug, 'pMode', dm[0]); P.draw(M.debug, null); } else P.draw(M.final, null); timer.end('lens');
    timer.endFrame(); prevVP0.copy(prevRot); prevCam.copy(camP); first = false; if (reset) reset--; if (histReset) histReset--;
  }
  const api = { render, resize, params, setDof, debug, resScale: 1, requestReset() { reset = 2; } };
  ctx.post = api; ctx.bus.on('setting', d => { if (d.key === 'quality') setTimeout(build); if (d.key === 'motionBlur' && d.value !== undefined) params.motionBlur = +d.value; }); ctx.bus.on('respawn', () => { reset = 2; });
  if (ctx.atmo?.skyMean) params.ambient.copy(ctx.atmo.skyMean).multiplyScalar(1.15);
  build(); if (Q.has('posttest')) (await import('./testscene.js')).add(ctx);
  return api;
}
