// Trees: placement, near/mid geometry LODs, baked multi-view impostors to the horizon, sun-facing shadow cards.
import * as THREE from 'three';
import { rng, clamp, lerp, smoothstep, fbm2, noise2 } from '../../core/rng.js';
import { foliage, foliageDepth, foliagePre, VERT_WIND_TREE } from './glsl.js';
import { buildTree, buildLog, buildStump, SPECIES } from './trees.js';
import { makeRT, offscreen, dilate } from './atlas.js';
import { yieldTask } from './env.js';

const VAR = [ // [species, seed, trans strength]
  ['spruceTall', 1], ['spruceTall', 2], ['spruceTall', 3], ['spruceOpen', 4], ['spruceYoung', 5], ['larchA', 6], ['larchB', 7], ['arollaA', 8], ['arollaB', 9], ['birch', 10], ['maple', 11] ];
const LOG = VAR.length, STUMP = LOG + 1, NV = VAR.length;
const NEAR = 36, MID = 112, SHADOW_NEAR = 28, FADE = 8, CELL = 32;
const AZ = 8, EL = [.05, .42, .85], FW = 128, FH = 256, IW = 2048; // impostor atlas: each variant 8 az x 3 el; two variants per row

const HSV = /* glsl */`vec3 folTint(vec3 c,float t,float d){ c*=mix(vec3(.80,.86,.88),vec3(1.22,1.13,.92),t); return mix(c,vec3(dot(c,vec3(.33)))*vec3(1.25,1.0,.55),d); }`;

export async function createForest(ctx, env, U, atlas) {
  const { scene, renderer, quality, track } = ctx, q = quality.trees, group = new THREE.Group(); group.name = 'forest'; group.matrixAutoUpdate = false; scene.add(group);
  // ---------- geometry
  const geos = []; for (let v = 0; v < NV; v++) { geos.push([buildTree(VAR[v][0], VAR[v][1], 0), buildTree(VAR[v][0], VAR[v][1], 1)]); if (v % 3 === 2) await yieldTask(); }
  const lg = buildLog(3), sg = buildStump(4); geos.push([lg, lg], [sg, sg]);
  const dims = geos.map(([g]) => { g.computeBoundingBox(); const b = g.boundingBox, P = g.attributes.position.array; let r = 0; for (let i = 0; i < P.length; i += 3) r = Math.max(r, P[i] * P[i] + P[i + 2] * P[i + 2]); return { h: b.max.y, r: Math.sqrt(r) }; });

  // ---------- impostor bake
  const rows = Math.ceil(NV / 2), IH = rows * EL.length * FH, imp = makeRT(IW, IH, { generateMipmaps: true }), isrc = makeRT(IW, IH, { depthBuffer: true, samples: 4, minFilter: THREE.LinearFilter }); for (const t of imp.textures) t.anisotropy = 2;
  const frame = (v, e, a) => [((v & 1) * AZ + a) * FW, ((v >> 1) * EL.length + e) * FH, FW, FH];
  const ext = v => ({ r: dims[v].r * 1.04, h: dims[v].h * .5 + .15 }); // half sizes
  { const bm = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: { tA: { value: atlas.albedo }, tN: { value: atlas.normal }, uD: { value: new THREE.Vector3() }, uR: { value: new THREE.Vector3() }, uUp: { value: new THREE.Vector3() }, uE: { value: new THREE.Vector4() } },
      vertexShader: `precision highp float; in vec3 position,normal; in vec2 uv; in vec4 aFol; uniform vec3 uD,uR,uUp; uniform vec4 uE; out vec2 vU; out vec3 vN; out vec4 vF; void main(){ vU=uv; vN=normal; vF=aFol; vec3 p=position-vec3(0.,uE.z,0.); gl_Position=vec4(dot(p,uR)/uE.x,dot(p,uUp)/uE.y,-dot(p,uD)/60.,1.); }`,
      fragmentShader: `precision highp float; in vec2 vU; in vec3 vN; in vec4 vF; uniform sampler2D tA,tN; layout(location=0) out vec4 a; layout(location=1) out vec4 b; void main(){ vec4 t=texture(tA,vU,-.5); if(vF.w<.5&&t.a<.42) discard; vec4 m=texture(tN,vU); vec3 n=normalize(normalize(vN)+vec3(m.x-.5,0.,m.y-.5)*.8); a=vec4(t.rgb,1.); b=vec4(n*.5+.5,vF.x*mix(.6,1.,m.z)); }` });
    const s = new THREE.Scene(), m = new THREE.Mesh(geos[0][0], bm), cam = new THREE.Camera(), rects = []; m.frustumCulled = false; s.add(m);
    offscreen(renderer, () => { renderer.setClearColor(0, 0); renderer.setRenderTarget(isrc); renderer.clear(); isrc.scissorTest = true;
      for (let v = 0; v < NV; v++) for (let e = 0; e < EL.length; e++) for (let a = 0; a < AZ; a++) { const az = a / AZ * Math.PI * 2, el = EL[e], u = bm.uniforms, x = ext(v), f = frame(v, e, a); rects.push(f); u.uD.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)); u.uR.value.set(Math.cos(az), 0, -Math.sin(az)); u.uUp.value.crossVectors(u.uD.value, u.uR.value); u.uE.value.set(x.r, x.h * Math.cos(el) + x.r * Math.sin(el), dims[v].h * .5, 0);
        isrc.viewport.set(...f); isrc.scissor.set(...f); m.geometry = geos[v][0]; renderer.setRenderTarget(isrc); renderer.render(s, cam); }
      isrc.scissorTest = false; dilate(renderer, isrc, imp, rects); }); bm.dispose(); isrc.dispose(); }
  await yieldTask();

  // ---------- placement
  const zone = id => track.zones.find(z => z.id === id), ZF = zone('forest'), ZM = zone('meadow'), ZV = zone('village'), ZL = zone('lake'), ZC = zone('cliff'), ZH = zone('hairpins'), ZS = zone('summit');
  const B = env.bounds, G = 32, gw = Math.ceil((B.x1 - B.x0) / G) + 1, gh = Math.ceil((B.z1 - B.z0) / G) + 1, fd = new Float32Array(gw * gh), hh = new Float32Array(gw * gh); let clock = performance.now();
  const breathe = async () => { if (performance.now() - clock > 45) { await yieldTask(); clock = performance.now(); } };
  for (let k = 0; k < gh; k++) { for (let i = 0; i < gw; i++) { const x = B.x0 + i * G, z = B.z0 + k * G, b = env.biomeAt(x, z), o = k * gw + i, y = hh[o] = env.heightAt(x, z);
      let f = b.forest ?? 0; const cl = fbm2(x * .0042 + 31, z * .0042 - 7, 3); f = clamp(f * 1.15 + Math.max(0, (b.grass ?? 0) - .3) * smoothstep(.12, .42, cl) * .55, 0, 1) * (1 - clamp((b.snow ?? 0) * 1.6, 0, 1)) * (1 - clamp((b.rock ?? 0) * 1.25 - .15, 0, 1)); if (y < env.waterY + .6) f = 0; fd[o] = f; } await breathe(); }
  const forestAt = (x, z) => { const u = clamp((x - B.x0) / G, 0, gw - 1.001), w = clamp((z - B.z0) / G, 0, gh - 1.001), i = u | 0, k = w | 0, a = u - i, c = w - k, o = k * gw + i; return lerp(lerp(fd[o], fd[o + 1], a), lerp(fd[o + gw], fd[o + gw + 1], a), c); };
  const list = [], R = rng(77); // flat [x,y,z,scale, rot,tint,hs,seed, variant]
  const nTmp = new THREE.Vector3(); const colliders = [];
  const pick = (r, kind, y, young) => { if (kind === 'wood') { if (young < .16) return 4; if (r < .56) return r * 3 / .56 | 0; if (r < .62) return 3; if (r < .8) return 7; if (r < .86) return 8; return 5; }
    if (kind === 'alp') return r < .3 ? 8 : r < .5 ? 6 : r < .72 ? 7 : r < .86 ? 4 : 3; if (kind === 'valley') return r < .13 ? 9 : r < .25 ? 10 : r < .66 ? 3 : r < .84 ? 5 : r < .92 ? 4 : 0; /* meadow */ return r < .42 ? 3 : r < .56 ? 6 : r < .66 ? 4 : r < .78 ? 10 : r < .9 ? 9 : 7; };
  function tryTree(x, z, near, jitterSeed) {
    const rdist = env.roadDist(x, z); if (rdist < 5) return; const wx = x + fbm2(x * .03, z * .03, 2) * 14, wz = z + fbm2(x * .03 + 50, z * .03, 2) * 14; let p = forestAt(wx, wz), kind = 'wood', e = 1e6, s = -1, ry = 0; const r1 = R(), r2 = R(), r3 = R(), r4 = R(), r5 = R();
    if (rdist < 95) { const r = env.roadAt(x, z); e = r.e; s = r.s; ry = r.y; if (e < 3.4) return;
      const inF = s > ZF.s0 + 130 && s < ZF.s1 + 10 ? 1 : s > ZF.s1 ? 1 - smoothstep(ZF.s1, ZF.s1 + 50, s) : 0; // the bridge leads into the wood
      if (inF > 0) { const wall = smoothstep(100, 60, e); p = Math.max(p, inF * wall * clamp(1.02 + noise2(x * .035, z * .035) * .9, .22, .95)); if (e < 6.5) p *= .62; const k = Math.abs(track.samples.curvature[s | 0]); if (k > .012 && Math.sign(r.d) === Math.sign(track.samples.curvature[s | 0]) && e < 7) p *= .25; }
      else { p *= smoothstep(9, 34, e) * .8; if (e > 9) p = Math.max(p, s > ZS.s1 ? .012 : .003); if (e < 9) return; }
      for (const o of track.barriers) if (0) p = 0; const sec = env.inSection(s, 8); if (sec === 'gallery' && e < 26 || sec === 'bridge' && e < 9 || sec === 'finish' && e < 22 || sec === 'village' && e < 11) return; }
    if (r1 > p) return; const y = near ? env.heightAt(x, z) : env.heightAt(x, z); if (y < env.waterY + .5 || env.isWater(x, z)) return; if (env.exclusion(x, z) < 1.2) return;
    const n = env.normalAt(x, z, nTmp); if (n.y < .66) return; const inZF = s > ZF.s0 + 100 && s < ZF.s1 + 30;
    if (!inZF) { kind = y > 800 ? 'alp' : y < env.waterY + 45 || s > ZM.s1 ? 'valley' : p > .55 ? 'wood' : 'meadow'; }
    if (y > 905 && r2 < .82 && !inZF) return; let v = pick(r3, kind, y, r4); const young = noise2(x * .05, z * .05);
    let sc = lerp(.72, 1.18, Math.pow(r5, .8)) * (1 + young * .12); if (kind === 'alp') sc *= lerp(.85, .42, smoothstep(780, 930, y)); if (inZF && e < 40 && v < 3) sc *= 1.06;
    const ht = dims[v].h * sc; if (s >= 0 && !inZF && e < 90 && s < ZM.s1 && y < ry - .4 && y + ht > ry + .5 && (s > ZS.s0 && s < ZF.s0 + 160)) { if (R() < .97) return; } // keep the valley side open
    if (rdist < 95 && dims[v].r * sc * .55 > e - 1.2 && e < 9) { if (v === 3 || v > 8) v = 0; } 
    list.push(x, y - .12, z, sc, R() * 6.283, clamp(.5 + noise2(x * .02, z * .02) * .35 + (R() - .5) * .5, 0, 1), lerp(.88, 1.14, R()), R(), v); if (e < 12) colliders.push({ x, z, r: (SPECIES[VAR[v][0]].tr) * sc * 1.1 + .04 }); }
  const D = 1 / Math.sqrt(clamp(q, .4, 1.3)), PG = 72, ox = Math.floor(B.x0 / PG), oz = Math.floor(B.z0 / PG), nx = Math.ceil((B.x1 - B.x0) / PG), nz = Math.ceil((B.z1 - B.z0) / PG);
  for (let k = 0; k < nz; k++) { for (let i = 0; i < nx; i++) { const x0 = (ox + i) * PG, z0 = (oz + k) * PG, cx = x0 + PG / 2, cz = z0 + PG / 2, d = env.roadDist(cx, cz); let m = 0; for (let a = 0; a < 9; a++) m = Math.max(m, forestAt(x0 + (a % 3) * PG / 2, z0 + (a / 3 | 0) * PG / 2)); const near = d < 150; if (!near && m < .04) continue;
      const step = (near ? 5.3 : 8.6) * D, n = Math.max(1, Math.round(PG / step)), st = PG / n; for (let a = 0; a < n; a++) for (let c = 0; c < n; c++) { const x = x0 + (a + .08 + .84 * R()) * st, z = z0 + (c + .08 + .84 * R()) * st; tryTree(x, z, near); } } await breathe(); }
  // fallen logs & stumps in the wood
  for (let s = ZF.s0 + 170, i = 0; s < ZF.s1; s += 9.5, i++) { const side = R() < .5 ? -1 : 1, d = side * (track.halfWidth(s) + lerp(4.6, 26, R() ** 1.4)), p = track.point(s, d); if (env.roadAt(p.x, p.z).e < 4.4 || env.exclusion(p.x, p.z) < 1 || env.isWater(p.x, p.z) || env.normalAt(p.x, p.z, nTmp).y < .85) continue; const log = i % 3 === 0; list.push(p.x, env.heightAt(p.x, p.z) - .02, p.z, lerp(.7, 1.15, R()), R() * 6.28, R(), 1, R(), log ? LOG : STUMP); if (Math.abs(d) < 14 && !log) colliders.push({ x: p.x, z: p.z, r: .35 }); }

  // ---------- spatial cells sorted by variant
  const F = 9, N = list.length / F, cells = new Map(); for (let i = 0; i < N; i++) { const k = Math.floor(list[i * F] / CELL) * 65537 + Math.floor(list[i * F + 2] / CELL); (cells.get(k) ?? cells.set(k, []).get(k)).push(i); }
  const data = new Float32Array(N * 8), vari = new Uint8Array(N), C = new Map(); { let o = 0; for (const [k, a] of cells) { const c = { a: o, b: 0, y0: 1e9, y1: -1e9, x: 0, z: 0 }; for (const i of a) { const s = i * F; for (let j = 0; j < 8; j++) data[o * 8 + j] = list[s + j]; vari[o] = list[s + 8]; c.y0 = Math.min(c.y0, list[s + 1]); c.y1 = Math.max(c.y1, list[s + 1] + 30); o++; } c.b = o; c.x = Math.floor(list[a[0] * F] / CELL); c.z = Math.floor(list[a[0] * F + 2] / CELL); C.set(k, c); } }
  await yieldTask();

  // ---------- materials
  const UU = { ...U, tAtlas: { value: atlas.albedo }, tAtlasN: { value: atlas.normal }, uLod: { value: new THREE.Vector4(NEAR, MID, FADE, 0) } };
  const PARS = `attribute vec4 iA,iB,aFol; varying vec2 vAt; varying vec4 vFo; varying vec4 vIn; varying vec3 vWp; ${VERT_WIND_TREE}`;
  const NORMAL = `{ float cr=cos(iB.x),sr=sin(iB.x); objectNormal=vec3(cr*objectNormal.x+sr*objectNormal.z,objectNormal.y,-sr*objectNormal.x+cr*objectNormal.z); }`;
  const POS = `{ float cr=cos(iB.x),sr=sin(iB.x); vec3 lp=position*iA.w; lp.y*=iB.z; vec3 q=vec3(cr*lp.x+sr*lp.z,lp.y,-sr*lp.x+cr*lp.z); transformed=iA.xyz+treeWind(q,iA.xyz,aFol.y,aFol.z,iB.w); vAt=uv; vFo=aFol; vWp=transformed; vIn=vec4(iB.y,iB.w,distance(iA.xyz.xz,uCam.xz),0.); }`;
  const FP = `varying vec2 vAt; varying vec4 vFo; varying vec4 vIn; varying vec3 vWp; uniform sampler2D tAtlas,tAtlasN; uniform vec4 uLod; ${HSV}
    float atCut(float a,vec2 uv,float size){ vec2 dx=dFdx(uv)*size,dy=dFdy(uv)*size; float m=max(0.,.5*log2(max(dot(dx,dx),dot(dy,dy)))); return a*(1.+m*.2); }`;
  const FADEG = lod => `float ig=vIGN(gl_FragCoord.xy); float fa=${lod ? `smoothstep(uLod.x-uLod.z,uLod.x+uLod.z,vIn.z); if(ig<=1.-fa) discard; fa=1.-smoothstep(uLod.y-uLod.z*1.5,uLod.y+uLod.z*1.5,vIn.z); if(ig>fa) discard;` : `1.-smoothstep(uLod.x-uLod.z,uLod.x+uLod.z,vIn.z); if(ig>fa) discard;`}`;
  const mkPre = lod => foliagePre(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 'tree' + lod, UU, { pars: PARS, position: POS, fpars: FP, cut: `{ ${FADEG(lod)} if(vFo.w<.5&&atCut(texture2D(tAtlas,vAt,-.8).a,vAt,1200.)<.5) discard; }` });
  const mkMat = lod => { const m = new THREE.MeshStandardMaterial({ roughness: .72, metalness: 0, side: THREE.DoubleSide }); m.name = 'tree' + lod; return foliage(m, 'tree' + lod, UU, { pars: PARS, normal: NORMAL, position: POS, fpars: FP + ' vec4 atN;',
    color: `{ ${FADEG(lod)}
      vec4 t=texture2D(tAtlas,vAt,-.8); if(vFo.w<.5&&atCut(t.a,vAt,1200.)<.5) discard; atN=texture2D(tAtlasN,vAt); diffuseColor.rgb=t.rgb*t.rgb;
      if(vFo.w<.5){ diffuseColor.rgb=folTint(diffuseColor.rgb,vIn.x,step(.965,vIn.y)*.5); folAO=vFo.x; folTrans=.85*atN.a/.6*mix(.35,1.,vFo.x); folTransCol=diffuseColor.rgb*vec3(1.5,1.65,.55)+vec3(.012,.018,.0); }
      else { folAO=vFo.x; float ms=smoothstep(.42,.62,texture2D(tNoise,vWp.xz*.21+vWp.y*.13).r+.22*(1.-smoothstep(0.,2.2,vWp.y-0.)*0.)-.12); diffuseColor.rgb*=.85+.4*vIn.x; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.045,.075,.015)*(.6+.8*t.r),ms*.4); } }`,
    normalF: `normal=normalize(vNormal); { vec3 dp1=dFdx(-vViewPosition),dp2=dFdy(-vViewPosition); vec2 du1=dFdx(vAt),du2=dFdy(vAt); vec3 T=dp1*du2.y-dp2*du1.y,Bt=dp2*du1.x-dp1*du2.x; float il=1./sqrt(max(max(dot(T,T),dot(Bt,Bt)),1e-20)); vec3 mn=atN.xyz*2.-1.; float sg=sign(du1.x*du2.y-du1.y*du2.x); normal=normalize(normal+(T*mn.x+Bt*mn.y)*il*sg*(vFo.w<.5?.75:1.1)); }` }); };
  const dm = foliageDepth(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }), 'tree', UU, { pars: PARS, position: POS, fpars: FP, cut: `if(vFo.w<.5&&atCut(texture2D(tAtlas,vAt).a,vAt,2048.)<.5) discard;` });
  const mats = [mkMat(0), mkMat(1)], pres = [mkPre(0), mkPre(1)];
  const prepass = !ctx.Q.has('noprepass'); const twin = (m, mat, ro) => { m.renderOrder = ro; if (!prepass) return; const p = new THREE.Mesh(m.geometry, mat); p.name = 'pre-' + m.name; p.frustumCulled = m.frustumCulled; p.matrixAutoUpdate = false; p.renderOrder = ro - 10; group.add(p); return p; };

  // ---------- dynamic instanced meshes
  const mk = (geo, mat, cap, name) => { const g = new THREE.InstancedBufferGeometry(); g.index = geo.index; for (const a in geo.attributes) g.setAttribute(a, geo.attributes[a]); const ib = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * 8), 8); ib.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iA', new THREE.InterleavedBufferAttribute(ib, 4, 0)); g.setAttribute('iB', new THREE.InterleavedBufferAttribute(ib, 4, 4)); g.instanceCount = 0; const m = new THREE.Mesh(g, mat); m.name = name; m.frustumCulled = false; m.matrixAutoUpdate = false; m.receiveShadow = true; group.add(m); return { m, g, ib, a: ib.array, n: 0, cap }; };
  const flush = b => { b.g.instanceCount = b.n; b.m.visible = b.n > 0; if (b.pre) b.pre.visible = b.m.visible; if (!b.n) return; b.ib.clearUpdateRanges(); b.ib.addUpdateRange(0, b.n * 8); b.ib.needsUpdate = true; };
  const shadowOnly = b => { b.m.castShadow = true; b.m.receiveShadow = false; b.m.onBeforeRender = () => { b.g.instanceCount = 0; }; b.m.onAfterRender = () => { b.g.instanceCount = b.n; }; b.m.onBeforeShadow = () => { b.g.instanceCount = b.n; }; return b; };
  const nearB = [], midB = [], shB = []; for (let v = 0; v < NV + 2; v++) { nearB.push(mk(geos[v][0], mats[0], 420, 'treeN' + v)); midB.push(mk(geos[v][1], mats[1], 1600, 'treeM' + v)); for (const [b, l] of [[nearB[v], 0], [midB[v], 1]]) b.pre = twin(b.m, pres[l], l - 9); const s = shadowOnly(mk(geos[v][1], mats[1], 260, 'treeS' + v)); s.m.customDepthMaterial = dm; shB.push(s); }

  // ---------- impostors
  const quad = new THREE.PlaneGeometry(2, 2), dimA = VAR.map((_, v) => new THREE.Vector4(ext(v).r, ext(v).h, dims[v].h * .5, (v === 5 || v === 6 || v > 8) ? .75 : .26));
  const IU = { ...U, tImp: { value: imp.textures[0] }, tImpN: { value: imp.textures[1] }, uDim: { value: dimA }, uLod: UU.uLod };
  const IPARS = shadow => `attribute vec4 iA,iB; attribute float iV; uniform vec4 uDim[${NV}]; uniform vec4 uLod; varying vec4 vI0; varying vec4 vI1; varying vec3 vI2; uniform vec3 uSunDir;
   vec3 impPos(){ int v=int(iV+.5); vec4 D=uDim[v]; vec3 c=iA.xyz+vec3(0.,D.z*iA.w*iB.z,0.); vec3 d=${shadow ? 'uSunDir' : 'uCam-c'}; float dist=length(${shadow ? 'uCam.xz-iA.xz' : 'd.xz'}); d=normalize(d); float el=asin(clamp(d.y,-1.,1.));
    float r=iB.w; float ef=el<.05?0.:el<.42?(el-.05)/.37:1.+min(1.,(el-.42)/.43); float e=${shadow ? '1.' : 'min(2.,floor(ef+mix(.25,.75,r)))'}; float ea=e<.5?.05:e<1.5?.42:.85;
    float az=atan(d.x,d.z)-iB.x; float a=fract(az/6.2831853)*8.; float a0=floor(a),f=a-a0; float a1=mod(a0+1.,8.);
    vec3 rt=normalize(vec3(d.z,0.,-d.x)); vec3 up=normalize(cross(d,rt)); float hx=D.x*iA.w, hy=(D.y*cos(ea)+D.x*sin(ea))*iA.w*iB.z; 
    float tp=D.w>.5&&v>8?1.:(e<.5?.34:e<1.5?.55:.85); float qx=position.x*mix(1.,tp,position.y*.5+.5); vec2 uvq=vec2(qx,position.y)*.5+.5; uvq=clamp(uvq,.006,.994); vec2 o=vec2(mod(iV+.1,2.)>=1.?8.:0.,floor(iV*.5+.05)*3.+e); vec2 sc=vec2(1./16.,1./${(rows * 3).toFixed(1)});
    vI0=vec4((o+vec2(a0,0.)+uvq)*sc,(o+vec2(a1,0.)+uvq)*sc); vI1=vec4(smoothstep(.25,.75,f),iB.y,iB.w,dist); vI2=vec3(cos(iB.x),sin(iB.x),D.w);
    ${shadow ? 'if(dist<' + (SHADOW_NEAR) + '.) return iA.xyz-vec3(0.,500.,0.);' : 'if(dist<uLod.y-uLod.z*1.6) return vec3(0.,-9999.,0.);'}
    return c+rt*qx*hx+up*position.y*hy${shadow ? '-uSunDir*D.x*iA.w*.25' : ''}; }`;
  const IFP = `varying vec4 vI0; varying vec4 vI1; varying vec3 vI2; uniform sampler2D tImp,tImpN; uniform vec4 uLod; ${HSV} float iCut(float a,vec2 uv){ vec2 s=vec2(${IW}.,${IH}.); vec2 dx=dFdx(uv)*s,dy=dFdy(uv)*s; float m=max(0.,.5*log2(max(dot(dx,dx),dot(dy,dy)))); return a*(1.+m*.22); }`;
  const IPROJ = `{ vec3 tc=normalize(-mvPosition.xyz); vec4 cp=projectionMatrix*vec4(mvPosition.xyz+tc*min(uDim[int(iV+.5)].x*iA.w*.8,length(mvPosition.xyz)*.3),1.); gl_Position.z=cp.z/cp.w*gl_Position.w; }`;
  const ipre = foliagePre(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 'imp', IU, { pars: IPARS(false), position: 'transformed=impPos();', project: IPROJ, fpars: IFP, cut: `{ float ig=vIGN(gl_FragCoord.xy); if(ig<=1.-smoothstep(uLod.y-uLod.z*1.5,uLod.y+uLod.z*1.5,vI1.w)) discard; bool two=vI1.w<420.; float bw=two?vI1.x:step(.5,vI1.x); vec4 t=texture2D(tImp,bw>.5&&!two?vI0.zw:vI0.xy); if(two) t=mix(t,texture2D(tImp,vI0.zw),bw); if(iCut(t.a,vI0.xy)<.48) discard; }` });
  const im = foliage(new THREE.MeshStandardMaterial({ roughness: .85, side: THREE.DoubleSide }), 'imp', IU, { pars: IPARS(false), position: 'transformed=impPos();', normal: 'objectNormal=vec3(0.,1.,0.);', project: IPROJ, fpars: IFP + ' vec3 iNo;',
    color: `{ float ig=vIGN(gl_FragCoord.xy); if(ig<=1.-smoothstep(uLod.y-uLod.z*1.5,uLod.y+uLod.z*1.5,vI1.w)) discard; bool two=vI1.w<420.; float bw=two?vI1.x:step(.5,vI1.x); vec4 A=texture2D(tImp,bw>.5&&!two?vI0.zw:vI0.xy),t=A; if(two) t=mix(A,texture2D(tImp,vI0.zw),bw); if(iCut(t.a,vI0.xy)<.48) discard; vec4 n=texture2D(tImpN,bw>.5?vI0.zw:vI0.xy); if(two) n=mix(texture2D(tImpN,vI0.xy),texture2D(tImpN,vI0.zw),bw); vec3 m=n.xyz*2.-1.; iNo=vec3(vI2.x*m.x+vI2.y*m.z,m.y,-vI2.y*m.x+vI2.x*m.z);
      diffuseColor.rgb=folTint(t.rgb*t.rgb,vI1.y,step(.965,vI1.z)*.5); folAO=mix(n.a,1.,.12); folTrans=.75*vI2.z*n.a*n.a; folTransCol=diffuseColor.rgb*vec3(1.5,1.65,.55)+vec3(.012,.018,.0); }`,
    normalF: `normal=normalize(mat3(viewMatrix)*iNo);` });
  const idm = foliageDepth(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }), 'imp', { ...IU, uSunDir: ctx.uniforms.uSunDir }, { pars: IPARS(true), position: 'transformed=impPos();', fpars: IFP, cut: 'if(iCut(texture2D(tImp,vI1.x<.5?vI0.xy:vI0.zw).a,vI0.xy)<.45) discard;' });
  const SEC = 640, secs = new Map(); for (let i = 0; i < N; i++) { if (vari[i] >= NV) continue; const k = Math.floor(data[i * 8] / SEC) * 65537 + Math.floor(data[i * 8 + 2] / SEC); (secs.get(k) ?? secs.set(k, []).get(k)).push(i); }
  IU.uSunDir = ctx.uniforms.uSunDir; let impCount = 0; const impPre = [];
  const mkImp = (idx, name) => { const g = new THREE.InstancedBufferGeometry(); g.index = quad.index; for (const a of ['position', 'normal', 'uv']) g.setAttribute(a, quad.attributes[a]); const n = idx.length, A = new Float32Array(n * 8), vv = new Float32Array(n); const bb = new THREE.Box3(); idx.forEach((i, j) => { A.set(data.subarray(i * 8, i * 8 + 8), j * 8); vv[j] = vari[i]; bb.expandByPoint(nTmp.set(data[i * 8], data[i * 8 + 1], data[i * 8 + 2])); }); bb.max.y += 30; bb.min.y -= 2; const ib = new THREE.InstancedInterleavedBuffer(A, 8); g.setAttribute('iA', new THREE.InterleavedBufferAttribute(ib, 4, 0)); g.setAttribute('iB', new THREE.InterleavedBufferAttribute(ib, 4, 4)); g.setAttribute('iV', new THREE.InstancedBufferAttribute(vv, 1)); g.instanceCount = n; g.boundingSphere = bb.getBoundingSphere(new THREE.Sphere()); g.boundingSphere.radius += 6; g.boundingBox = bb; const m = new THREE.Mesh(g, im); m.name = name; m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(m); const p = twin(m, ipre, -7); if (p) impPre.push([p, g.boundingSphere]); impCount += n; return m; };
  for (const [k, a] of secs) mkImp(a, 'imp' + k);
  // sun cards (shadow only)
  const SC = 9000, sg2 = new THREE.InstancedBufferGeometry(); sg2.index = quad.index; for (const a of ['position', 'normal', 'uv']) sg2.setAttribute(a, quad.attributes[a]); const sib = new THREE.InstancedInterleavedBuffer(new Float32Array(SC * 8), 8), siv = new THREE.InstancedBufferAttribute(new Float32Array(SC), 1); sg2.setAttribute('iA', new THREE.InterleavedBufferAttribute(sib, 4, 0)); sg2.setAttribute('iB', new THREE.InterleavedBufferAttribute(sib, 4, 4)); sg2.setAttribute('iV', siv); sg2.instanceCount = 0;
  const sm = new THREE.Mesh(sg2, im); sm.name = 'treeShadowCards'; sm.frustumCulled = false; sm.matrixAutoUpdate = false; sm.customDepthMaterial = idm; group.add(sm); const sb = { m: sm, g: sg2, ib: sib, a: sib.array, n: 0, cap: SC }; shadowOnly(sb);

  // ---------- per frame selection
  const frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), sph = new THREE.Sphere(); let scx = 1e9, scz = 1e9;
  const add = (b, i) => { if (b.n >= b.cap) return; const o = b.n++ * 8, s = i * 8, a = b.a; a[o] = data[s]; a[o + 1] = data[s + 1]; a[o + 2] = data[s + 2]; a[o + 3] = data[s + 3]; a[o + 4] = data[s + 4]; a[o + 5] = data[s + 5]; a[o + 6] = data[s + 6]; a[o + 7] = data[s + 7]; };
  const nearD = NEAR + FADE, midD = MID + FADE * 1.6, midIn = NEAR - FADE;
  function update(cam) { const cx = cam.position.x, cz = cam.position.z; pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); frustum.setFromProjectionMatrix(pm);
    for (const [p, q] of impPre) p.visible = Math.hypot(q.center.x - cx, q.center.z - cz) - q.radius < 350; // far cards barely overlap: not worth a second vertex pass
    for (let v = 0; v < NV + 2; v++) nearB[v].n = midB[v].n = 0; const r = Math.ceil(midD / CELL), ix = Math.floor(cx / CELL), iz = Math.floor(cz / CELL);
    for (let ring = 0; ring <= r; ring++) for (let a = -ring; a <= ring; a++) for (let b = -ring; b <= ring; b += (a === -ring || a === ring) ? 1 : Math.max(1, 2 * ring)) { const c = C.get((ix + a) * 65537 + iz + b); if (!c) continue; const mx = (c.x + .5) * CELL, mz = (c.z + .5) * CELL, dx = mx - cx, dz = mz - cz, dd = Math.sqrt(dx * dx + dz * dz); if (dd > midD + 23) continue; sph.center.set(mx, (c.y0 + c.y1) * .5, mz); sph.radius = 28 + (c.y1 - c.y0) * .5; if (!frustum.intersectsSphere(sph)) continue;
      for (let i = c.a; i < c.b; i++) { const ex = data[i * 8] - cx, ez = data[i * 8 + 2] - cz, d = Math.sqrt(ex * ex + ez * ez), v = vari[i]; if (d < nearD) add(nearB[v], i); if (d > midIn && d < midD) add(midB[v], i); } }
    for (let v = 0; v < NV + 2; v++) { flush(nearB[v]); flush(midB[v]); }
    if ((cx - scx) ** 2 + (cz - scz) ** 2 > 36) { scx = cx; scz = cz; for (const b of shB) b.n = 0; sb.n = 0; const RS = 380, q2 = Math.ceil(RS / CELL); // rings outward so the cap drops the farthest
      for (let ring = 0; ring <= q2; ring++) for (let a = -ring; a <= ring; a++) for (let b = -ring; b <= ring; b += (a === -ring || a === ring) ? 1 : Math.max(1, 2 * ring)) { const c = C.get((ix + a) * 65537 + iz + b); if (!c) continue; for (let i = c.a; i < c.b; i++) { const ex = data[i * 8] - cx, ez = data[i * 8 + 2] - cz, d = Math.sqrt(ex * ex + ez * ez); if (d < SHADOW_NEAR + 7) add(shB[vari[i]], i); if (d > SHADOW_NEAR - 7 && vari[i] < NV && sb.n < SC) { siv.array[sb.n] = vari[i]; add(sb, i); } } }
      for (const b of shB) flush(b); flush(sb); siv.clearUpdateRanges(); siv.addUpdateRange(0, sb.n); siv.needsUpdate = true; } }
  return { update, group, colliders, count: N, impCount, tris: geos.map(g => g.map(x => x.index.count / 3)), imp, mats, reset() { scx = 1e9; } };
}
