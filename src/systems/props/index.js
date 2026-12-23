import * as THREE from 'three';
import { rng, clamp, lerp, noise2 } from '../../core/rng.js';
import { Builder, L } from './geo.js';
import { makeTextures } from './textures.js';
import { makeMaterial } from './material.js';
import { LodSet, mover } from './instances.js';
import { VARIANTS, GASTHAUS, HOSPIZ, chalet, stadel, church, sign, flowers, flowerBox, bench, woodpile } from './buildings.js';
import { cow, sheep, person } from './organic.js';
import { railway, cableCar, sky } from './transport.js';
import * as F from './furniture.js';
const yieldMain = () => new Promise(r => setTimeout(r));

export async function create(ctx) {
  const { scene, track, quality } = ctx, terrain = ctx.terrain, r = rng(20260), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const H = (x, z) => terrain?.heightAt ? terrain.heightAt(x, z) : (track.nearest(x, z)?.y ?? 440), isWater = (x, z) => terrain?.isWater?.(x, z) ?? false;
  const slope = (x, z, e = 6) => { const a = H(x + e, z) - H(x - e, z), b = H(x, z + e) - H(x, z - e); return Math.hypot(a, b) / (2 * e); };
  const T0 = performance.now(), marks = [], mark = n => marks.push(n + ':' + (performance.now() - T0 | 0));
  const tex = makeTextures(ctx.renderer, 512); mark('tex');
  // ---- materials
  const wave = `{ float wl = position.x; float sp = uTime*6.2 + sd*17.; float am = smoothstep(0.,.6,wl)*.085*(.7+.3*sin(uTime*.7+sd*6.)); float yk = position.y*1.4; transformed.z += am*(sin(wl*7.-sp+yk)+.45*sin(wl*12.5-sp*1.6-yk)); transformed.y -= wl*wl*.07; float dz = am*(7.*cos(wl*7.-sp+yk)+5.6*cos(wl*12.5-sp*1.6-yk)); objectNormal = normalize(vec3(-dz,0.,1.))*sign(objectNormal.z);
#ifdef USE_INSTANCING
 vUL.xy += aAcc.xy;
#endif
 }`;
  const graze = `{ float g = sin(uTime*.13+sd*40.)*.5+.5; float up = smoothstep(.62,.80,g); float a = -up*.80 + (1.-up)*(.05*sin(uTime*1.7+sd*20.)) + up*.06*sin(uTime*2.6+sd*9.); float w = aRig.x; vec2 pv = vec2(1.12,.60); vec2 yz = transformed.yz-pv; mat2 R = r2(a*w); yz = R*yz; transformed.yz = yz+pv; objectNormal.yz = R*objectNormal.yz; transformed.x += w*up*.10*sin(uTime*.4+sd*30.); transformed.x += aRig.y*aRig.y*(.13*sin(uTime*2.1+sd*50.)+.07*sin(uTime*.6+sd*11.)); }`;
  const cheer = `{ float near = 1.-smoothstep(12.,75.,distance(instanceMatrix[3].xyz,uPlayerPos)); float ph = uTime*(6.+sd*3.)+sd*40.; float ex = .25+.75*near; float hop = max(0.,sin(ph))*.13*near*step(.35,sd); vec3 piv = vec3(0.,1.41,0.);
    for(int k=0;k<2;k++){ float s = k==0?1.:-1.; float w = k==0?aRig.x:aRig.y; vec3 p = transformed-vec3(.2*s,piv.y,0.); float a = w*(.30*sin(ph*1.0+s*.6))*ex; mat2 R=r2(a*s); p.xy = R*p.xy; objectNormal.xy = R*objectNormal.xy; float b = w*.16*sin(ph*2.)*ex; mat2 Q=r2(b); p.yz=Q*p.yz; transformed = p+vec3(.2*s,piv.y,0.); }
    float tw = aRig.z*.14*sin(ph*.5)*ex; transformed.x += aRig.z*.035*sin(ph*.5)*ex; mat2 R3=r2(tw); transformed.xz = R3*transformed.xz; objectNormal.xz=R3*objectNormal.xz; transformed.y += hop - (1.-hop/.13)*.0; }`;
  const hide = `{ float sd2 = vAccA; vec3 o = vObjP; float fur = texture(uArr, vec3(o.zy*vec2(1.3,.5)+o.x*.4,16.)).r; float fine = fract(sin(dot(floor(o*vec3(160.,60.,160.)),vec3(12.9,78.2,37.7)))*4375.5);
   if (sd2 > .5 && vUL.w > .5) { vec3 q = o*vec3(2.3,2.0,2.1)+sd2*13.7+fur*.10; float n = sin(q.x+1.7*sin(q.y*1.3+q.z))*sin(q.y*1.1+1.3*sin(q.z*1.7+q.x))+.55*sin(q.z*1.9+q.x*1.4)+.18*sin(q.x*6.+q.z*5.); float m = smoothstep(-.08,-.03,n); m *= smoothstep(.45,.55,o.y+.05*fur); m *= 1.-smoothstep(1.0,1.1,o.z)*step(abs(o.x),.075+.03*fur); diffuseColor.rgb = mix(vec3(.60,.545,.45),vec3(.235,.088,.035),m); diffuseColor.rgb *= mix(vec3(.62,.57,.50),vec3(1.),smoothstep(.1,.95,o.y+.2*fur)); }
   else if (vUL.w > .5) { float dorsal = smoothstep(.75,1.4,o.y); diffuseColor.rgb *= mix(vec3(1.7,1.6,1.45),vec3(.78,.74,.70),dorsal); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*.55, smoothstep(.55,1.0,o.z)*step(o.z,1.33)); }
   diffuseColor.rgb *= (.80+.32*fur)*(.93+.14*fine); }`;
  const cloth = `{ vec3 o = vObjP; float s1 = vAccA; float torso = smoothstep(.30,.24,abs(o.x)); bool jacket = vUL.w > .5; if (jacket) { float hem = .965+.012*sin(o.x*22.+s1*9.); { float k = fract(s1*7.3); if (k < .33) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62,.60,.55), step(1.20,o.y)*step(o.y,1.27)*torso); else if (k < .6) diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*.32, step(1.33,o.y)); if (o.z > .0) { diffuseColor.rgb *= 1.-.75*smoothstep(.009,.004,abs(o.x))*step(o.y,1.47); diffuseColor.rgb *= 1.-.45*smoothstep(.006,.002,abs(abs(o.x)-.10-.25*max(0.,1.12-o.y)))*step(1.02,o.y)*step(o.y,1.14); } diffuseColor.rgb *= 1.-.5*smoothstep(.012,.004,abs(o.y-hem-.03)); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*.4, smoothstep(1.455,1.475,o.y)*step(abs(o.x),.1)); }
   float fo = sin(o.y*46.+sin(o.x*31.+s1*20.)*2.4+o.z*17.); diffuseColor.rgb *= .84+.16*fo*smoothstep(.0,1.,abs(sin(o.y*9.+s1*5.))); } if (o.y > .115 && o.y < .965+.012*sin(o.x*22.+s1*9.) && abs(o.x) < .235 && o.z < .19) { float k2 = fract(s1*5.7); vec3 pc = k2 < .4 ? vec3(.028,.045,.095) : k2 < .7 ? vec3(.05,.045,.04) : vec3(.17,.135,.09); diffuseColor.rgb = pc*(.85+.2*sin(o.y*38.+3.*sin(o.x*30.+s1*8.))*smoothstep(.2,.0,abs(o.y-.52))); }
   if (!jacket && o.z > .045 && o.y > 1.56 && o.y < 1.735) { vec2 e = vec2(abs(o.x)-.032, o.y-1.668); float wh = smoothstep(1.,.75,length(e/vec2(.0145,.0055))); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.34,.31,.28), wh); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.03,.02,.015), smoothstep(.0068,.005,length(e))*step(abs(e.y),.0055)); diffuseColor.rgb *= 1.-.65*smoothstep(.005,.002,abs(e.y-.021+abs(e.x)*.25))*step(abs(e.x),.02); diffuseColor.rgb *= 1.-.55*smoothstep(.004,.0015,abs(o.y-1.6035+o.x*o.x*-6.))*step(abs(o.x),.026); diffuseColor.rgb *= mix(vec3(1.),vec3(1.05,.82,.78),smoothstep(.03,.0,length(vec2(abs(o.x)-.045,o.y-1.632)))); }
   diffuseColor.rgb *= .9+.12*gA.r; }`;
  const weather = `{ float lf = (texture(uArr, vec3(vObjP.xz*.043+vObjP.yy*vec2(.051,.037), 2.)).a-.1)*3.6; float mf = (texture(uArr, vec3(vObjP.xz*.21+vObjP.y*.17, 2.)).a-.1)*3.6; float w = gLy==17. || gLy==9. ? .0 : 1.; diffuseColor.rgb *= mix(1., (.72+.36*lf)*(.88+.18*mf), w); }`;
  const mats = { arch: makeMaterial(ctx, tex, 'arch', { frag: weather }), two: makeMaterial(ctx, tex, 'two', { side: THREE.DoubleSide }), flag: makeMaterial(ctx, tex, 'flag', { anim: wave }), cow: makeMaterial(ctx, tex, 'cow', { anim: graze, frag: hide, acc: 1 }), people: makeMaterial(ctx, tex, 'people', { anim: cheer, frag: cloth }), wire: null };
  mats.wire = makeMaterial(ctx, tex, 'wire', { widen: 1 });
  // ---- static geometry in spatial chunks; 'near' chunks vanish early
  const CATS = { near: { size: 160, dist: 170, cast: true }, mid: { size: 220, dist: 520, cast: true }, far: { size: 420, dist: 5000, cast: true } }, chunks = new Map();
  const chunk = (x, z, cat = 'mid') => { const s = CATS[cat].size, k = cat + Math.floor(x / s) + ',' + Math.floor(z / s); let c = chunks.get(k); if (!c) { c = { b: new Builder(chunks.size + 11), cat }; chunks.set(k, c); } return c.b; };
  const wires = new Map(); const wire = (a, b, sag = 0, rad = .012, far = 0) => { const k = far + ':' + Math.floor(a[0] / 600) + ',' + Math.floor(a[2] / 600); const g = wires.get(k) ?? wires.set(k, new Builder(2)).get(k); const n = sag > .02 ? 8 : 1; let p = a; for (let i = 1; i <= n; i++) { const t = i / n, q = [lerp(a[0], b[0], t), lerp(a[1], b[1], t) - sag * 4 * t * (1 - t), lerp(a[2], b[2], t)]; g.tube(p, q, rad, rad, 3, L.SMOOTH, [.03, .03, .032]); p = q; } };
  // ---- placement registries
  const occ = [], colliders = [], chimneys = [], cows = [];
  const exclude = (x, z, rad) => { ctx.exclusions.push({ x, z, r: rad }); occ.push([x, z, rad]); };
  const roadDist = (x, z, m = 60) => { const n = track.nearest(x, z, undefined, m); return n ? Math.abs(n.d) - track.halfWidth(n.s) : 1e3; };
  const free = (x, z, rad) => { for (const o of occ) if ((o[0] - x) ** 2 + (o[1] - z) ** 2 < (o[2] + rad) ** 2) return false; return true; };
  const collide = { box(x, z, hx, hz, yaw, h) { if (roadDist(x, z) - Math.hypot(hx, hz) < 14) colliders.push({ x, z, hx, hz, yaw, h, y: H(x, z) }); }, circle(x, z, rad, h = 3) { if (roadDist(x, z) < 14) colliders.push({ x, z, r: rad, h, y: H(x, z) }); } };
  const w = { ctx, mats, H, chunk, wire, exclude, free, roadDist, collide, isWater, slope, r };
  const f = track.makeFrame(), side = (s, d, o = V()) => track.point(s, d, 0, o), yawTo = (s, sd) => { track.frame(s, f); return Math.atan2(-sd * Math.cos(f.heading), -sd * Math.sin(f.heading)); }; // model +Z looks at the road
  const M = (x, y, z, yaw, sc = 1) => new THREE.Matrix4().makeRotationY(yaw).scale(V(sc, sc, sc)).setPosition(x, y, z);

  // ---- buildings (instanced, 3 LODs)
  const NEAR = quality.name === 'low' ? 30 : 41, sets = {}; let i = 0;
  const mkSet = (name, fn, meta) => { const lv = [0, 1, 2, 3].map(l => fn(l)); sets[name] = Object.assign(new LodSet(scene, [{ geo: lv[0].build(), mat: mats.arch, dist: NEAR }, { geo: lv[1].build(), mat: mats.arch, dist: 135 }, { geo: lv[2].build(), mat: mats.arch, dist: 800 }, { geo: lv[3].build(), mat: mats.arch, dist: 4200 }], { radius: 14, cull: 70 }), { meta: lv[0].meta, P: meta }); };
  for (const k in VARIANTS) { mkSet(k, l => chalet(VARIANTS[k], l, 100 + i++), VARIANTS[k]); await yieldMain(); }
  mkSet('stadel', l => stadel(l, 5), { W: 5.2, D: 5.8, r: 5 }); mkSet('barn', l => stadel(l, 6, { W: 7.5, D: 9.5, up: .4, H: 3.2, roofL: L.SLAB }), { W: 7.5, D: 9.5, r: 7 }); mark('chalets');
  const ACC = [[.05, .16, .085], [.36, .035, .025], [.20, .10, .05], [.10, .20, .24], [.05, .16, .085], [.42, .30, .16]];
  const house = (name, x, y, z, yaw, acc) => { const S = sets[name], P = S.P; S.add(M(x, y, z, yaw), acc ?? ACC[r() * ACC.length | 0]); const c = Math.cos(yaw), s = Math.sin(yaw); for (const q of S.meta.chimneys) chimneys.push(V(x + q[0] * c + q[2] * s, y + q[1], z - q[0] * s + q[2] * c)); exclude(x, z, P.r ?? 8); collide.box(x, z, P.W / 2 + .1, P.D / 2 + .1, yaw, 9); };
  /** sit a building of depth D on the slope: floor level follows the front edge, never buried by more than `bury` */
  const seat = (x, z, yaw, W, D, bury = 1.0) => { const s = Math.sin(yaw), c = Math.cos(yaw); let lo = 1e9, hi = -1e9; for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) { const h = H(x + c * a * W / 2 + s * b * D / 2, z - s * a * W / 2 + c * b * D / 2); lo = Math.min(lo, h); hi = Math.max(hi, h); } return { y: Math.max(hi - bury, H(x + s * (D / 2 + .5), z + c * (D / 2 + .5)) + .02), drop: hi - lo, lo }; };
  w.house = house; w.seat = seat;
  // ---- line infrastructure first (it is least flexible)
  const rail = railway(w); mark('rail'); await yieldMain(); const cable = cableCar(w); mark('cable'); await yieldMain();

  // ---- Seedorf
  const vil = track.sections.find(q => q.type === 'village') ?? { s0: 6534, s1: 7304 }, S0 = vil.s0, S1 = vil.s1, chS = 6908, gaS = 6842, foS = 6868;
  const special = (P, seed, s, sd, set) => { const y0 = yawTo(s, sd), d = sd * (track.halfWidth(s) + set + P.D / 2), p = side(s, d); const st = seat(p.x, p.z, y0, P.W, P.D, .6), b0 = chalet(P, 0, seed), b1 = chalet(P, 1, seed), b2 = chalet(P, 2, seed); const L0 = new LodSet(scene, [{ geo: b0.build(), mat: mats.arch, dist: 48 }, { geo: b1.build(), mat: mats.arch, dist: 260 }, { geo: b2.build(), mat: mats.arch, dist: 4000 }]); L0.add(M(p.x, st.y, p.z, y0), P.accent); L0.finish(); sets['sp' + seed] = L0; const c = Math.cos(y0), q = Math.sin(y0); for (const k of b0.meta.chimneys) chimneys.push(V(p.x + k[0] * c + k[2] * q, st.y + k[1], p.z - k[0] * q + k[2] * c)); exclude(p.x, p.z, Math.hypot(P.W, P.D) / 2 + 1); collide.box(p.x, p.z, P.W / 2, P.D / 2, y0, 10); return { p, y: st.y, yaw: y0 }; };
  { // church, on the outside of the bend so it closes the view down the main street
    const yaw = yawTo(chS, 1), p = side(chS, track.halfWidth(chS) + 13 + 9.5), y = Math.max(H(p.x, p.z) - .8, H(p.x + Math.sin(yaw) * 10, p.z + Math.cos(yaw) * 10)); const m = new THREE.Mesh(church(0).build(), mats.arch); m.castShadow = m.receiveShadow = true; m.position.set(p.x, y, p.z); m.rotation.y = yaw; scene.add(m); m.updateMatrixWorld(); m.matrixAutoUpdate = false; exclude(p.x, p.z, 13); collide.box(p.x, p.z, 4.8, 9.5, yaw, 14); const tw = V(6.65, 0, 7.45).applyMatrix4(m.matrixWorld); exclude(tw.x, tw.z, 5); collide.box(tw.x, tw.z, 2.5, 2.5, yaw, 26); w.church = { x: p.x, y, z: p.z, yaw, bell: V(6.65, 15.5, 7.45).applyMatrix4(m.matrixWorld) }; }
  const gast = special({ ...GASTHAUS, accent: [.05, .18, .09] }, 501, gaS, -1, 8.5); F.terrace(w, gast, GASTHAUS); mark('special'); await yieldMain();
  { const y = yawTo(foS + 14, 1), p = side(foS + 12, track.halfWidth(foS) + 7.5); F.fountain(w, p.x, H(p.x, p.z), p.z, y); }
  const shops = ['post', 'baeckerei', 'sport', 'kaese']; let shop = 0;
  for (const sd of [1, -1]) { let s = S0 + (sd > 0 ? 14 : 22), n = 0; const seq = sd > 0 ? ['oberland', 'dorf', 'valais', 'bauern', 'dorf', 'oberland'] : ['bauern', 'dorf', 'oberland', 'valais', 'dorf']; while (s < S1 - 6) { const name = seq[n++ % seq.length], P = sets[name].P, turn = r() < .22 && name !== 'bauern', W = turn ? P.D + (P.gable ?? 1.5) * 2 : P.W + (P.eave ?? 1.35) * 2, D = turn ? P.W + 1 : P.D, over = turn ? (P.eave ?? 1.35) : (P.gable ?? 1.5); const sc = s + W / 2; s += W + 1.2 + r() * 4.5; const set = 2.7 + over + r() * 2.6 + (n % 4 === 0 ? 2 : 0); const p = side(sc, sd * (track.halfWidth(sc) + set + D / 2)); const yaw = yawTo(sc, sd) + (turn ? (r() < .5 ? 1 : -1) * Math.PI / 2 : 0) + (r() - .5) * .07;
      if (!free(p.x, p.z, Math.max(W, D) * .42) || slope(p.x, p.z) > .5 || isWater(p.x, p.z)) { s -= W * .75; continue; } const st = seat(p.x, p.z, yaw, P.W, P.D, .55); const fr = side(sc, sd * (track.halfWidth(sc) + set)); const y = Math.min(st.y, H(fr.x, fr.z) + 1.1); house(name, p.x, y, p.z, yaw); occ.at(-1)[2] = Math.max(W, D) * .42; ctx.exclusions.at(-1).r = Math.hypot(W, D) * .5;
      if (!turn && name === 'dorf' && shop < 4) { const b = chunk(p.x, p.z); b.push(p.x, y, p.z, yaw); sign(b, shops[shop], -P.W * .5 + 2.3, (P.H0 ?? 2.6) + .02, P.D / 2 + .13, 2.4, .6); b.pop(); shop++; }
      const g0 = sc - W / 2 + .8, g1 = sc + W / 2 - .8, gd = track.halfWidth(sc) + 2.7; if (set > 5.0) F.garden(w, track, g0, g1, sd, gd, set - 2.7 - .6); } }
  // second & third rows
  for (let k = 0; k < 90; k++) { const s = S0 - 60 + r() * (S1 - S0 + 120), sd = r() < .55 ? 1 : -1, d = sd * (34 + r() * 85), p = side(s, d), nm = ['oberland', 'dorf', 'valais', 'maiensaess', 'bauern', 'stadel', 'valais'][r() * 7 | 0], P = sets[nm].P; if (!free(p.x, p.z, P.r + 3) || roadDist(p.x, p.z) < P.r + 4 || slope(p.x, p.z) > .42 || isWater(p.x, p.z)) continue; const e = 5, gx = H(p.x + e, p.z) - H(p.x - e, p.z), gz = H(p.x, p.z + e) - H(p.x, p.z - e); const yaw = Math.hypot(gx, gz) > .6 ? Math.atan2(-gx, -gz) + (r() - .5) * .25 : yawTo(s, sd); house(nm, p.x, seat(p.x, p.z, yaw, P.W, P.D, 1.3).y, p.z, yaw); }
  F.street(w, track, S0, S1); mark('village'); await yieldMain();

  // ---- summit
  const summitSide = (() => { let b = 1, bs = 1e9; for (const sd of [1, -1]) { let q = 0; for (const s of [40, 60, 80]) for (const d of [14, 26, 38]) { const p = side(s, sd * d); q += Math.abs(H(p.x, p.z) - p.y) + slope(p.x, p.z) * 8; } if (q < bs) { bs = q; b = sd; } } return b; })();
  const hosp = special({ ...HOSPIZ, W: 12, D: 15, accent: [.45, .02, .02] }, 502, 62, summitSide, 14); F.summit(w, track, hosp, summitSide, HOSPIZ); mark('summit'); await yieldMain();
  // ---- meadow life
  const cowSet = new LodSet(scene, [{ geo: cow(.045, true).build(), mat: mats.cow, dist: 28 }, { geo: cow(.085, false).build(), mat: mats.cow, dist: 260 }, { geo: cow(.15, false).build(), mat: mats.cow, dist: 900, cast: false }], { radius: 2, cull: 40 }); await yieldMain();
  const sheepSet = new LodSet(scene, [{ geo: sheep(.045).build(), mat: mats.cow, dist: 60 }, { geo: sheep(.1).build(), mat: mats.cow, dist: 500 }], { radius: 1.5, cull: 30 }); mark('animals'); await yieldMain();
  const COAT = [[.215, .15, .098], [.17, .115, .075], [.27, .20, .14], [.12, .078, .05]];
  F.pastures(w, track, { cowSet, sheepSet, COAT, cows, house, sets, M, rnd: r }); mark('pastures'); await yieldMain();
  for (const q of w.reserve ?? []) occ.push(q);
  F.poles(w, track, 5310, 6500, 1); F.poles(w, track, 7345, 8110, 1); F.poles(w, track, 1090, 1010, 1);
  // ---- chalets & barns sprinkled over the hillsides
  { let n = 0, near = 0; const b = track.bounds; for (let k = 0; k < 9000 && n < 250; k++) { const x = b.minX - 1500 + r() * (b.maxX - b.minX + 3000), z = b.minZ - 1300 + r() * (b.maxZ - b.minZ + 3000), cl = noise2(x / 330, z / 330) + .5 * noise2(x / 110 + 9, z / 110); if (cl < .02 + r() * .3) continue; const y = H(x, z); if (y > 1180 || y < 434 || isWater(x, z) || slope(x, z, 9) > .46) continue; const rd = roadDist(x, z, 90); if (rd < 17) continue; if (rd < 60 && ++near > 60) continue; const hi = y > 780, nm = hi ? ['maiensaess', 'stadel', 'barn', 'maiensaess', 'valais'][r() * 5 | 0] : ['oberland', 'valais', 'maiensaess', 'stadel', 'barn', 'bauern', 'oberland'][r() * 7 | 0], P = sets[nm].P; if (!free(x, z, P.r + 4)) continue; const gx = H(x + 8, z) - H(x - 8, z), gz = H(x, z + 8) - H(x, z - 8), yaw = Math.atan2(-gx, -gz) + (r() - .5) * .5, st = seat(x, z, yaw, P.W, P.D, 1.6); if (st.drop > 5.5 || st.y - st.lo > 5) continue; house(nm, x, st.y, z, yaw); n++; } w.scattered = n; }
  mark('scatter');
  // ---- people, flags, sky, lake
  const people = []; for (let p = 0; p < 4; p++) { people.push(new LodSet(scene, [{ geo: person(.03, p, p === 1 || p === 0).build(), mat: mats.people, dist: 26 }, { geo: person(.06, p, p === 1 || p === 0).build(), mat: mats.people, dist: 200 }], { radius: 2, cull: 20 })); } mark('people'); await yieldMain();
  F.crowd(w, track, people, S0, S1, M, r); const flags = F.flags(w, mats.flag, M); F.lakeside(w, track, M); const air = sky(w); mark('sky'); await yieldMain();

  // ---- finalise
  const statics = []; for (const c of chunks.values()) { if (!c.b.i.length) continue; const g = c.b.build(), m = new THREE.Mesh(g, mats.arch); m.castShadow = CATS[c.cat].cast; m.receiveShadow = true; m.matrixAutoUpdate = false; m.name = 'props-static-' + c.cat; scene.add(m); statics.push({ m, c: g.boundingSphere.center, d: CATS[c.cat].dist + g.boundingSphere.radius }); c.b = null; }
  for (const b of wires.values()) { const m = new THREE.Mesh(b.build(), mats.wire); m.castShadow = false; m.matrixAutoUpdate = false; m.name = 'props-wire'; scene.add(m); statics.push({ m, c: m.geometry.boundingSphere.center, d: 1600 + m.geometry.boundingSphere.radius }); }
  const lods = [...Object.values(sets), cowSet, sheepSet, ...people]; for (const s of lods) if (!s.levels[0].mesh) s.finish(); const live = lods.filter(s => s.items.length); mark('build');
  { const near = [], rest = []; for (const c of chimneys) (roadDist(c.x, c.z, 40) < 26 ? near : rest).push(c); const st = Math.max(1, near.length / 10), o = []; for (let q = 0; q < near.length; q += st) o.push(near[q | 0]); const set = new Set(o); chimneys.length = 0; chimneys.push(...o, ...near.filter(c => !set.has(c)), ...rest); } // consumers may only read the first few: spread them along the road
  const api = ctx.props = { cableCar: cable.pos, chimneys, cows, colliders, train: rail.train, steamer: air.ship, church: w.church, flags, stats: { marks: marks.join(' '), viaducts: rail.viaducts, cableClear: cable.minClear, scattered: w.scattered, cows: cows.length, sheep: sheepSet.items.length, pens: (w.penSpots ?? []).map(p => p.kind + '@' + (p.s0 | 0) + (p.sd > 0 ? 'R' : 'L')).join(' '), sites: Object.entries(sets).map(([k, v]) => k + v.items.length).join(' '), coll: colliders.length, chim: chimneys.length, people: people.map(p => p.items.length), sails: air.sails, occ: occ.length }, railSetU: rail.setU };
  const last = V(1e9, 0, 0), lf = V(), fw = V(); let acc = 1, lastS = 1e9; const dbg = ctx.Q.has('propsdebug'); if (dbg) console.warn('[props]', JSON.stringify(api.stats));
  function update(dt, t) { const cam = ctx.camera, p = cam.matrixWorld.elements; fw.set(-p[8], -p[9], -p[10]); const cx = p[12], cy = p[13], cz = p[14]; acc += ctx.rawDt ?? .016;
    if (acc > .12 && ((cx - last.x) ** 2 + (cy - last.y) ** 2 + (cz - last.z) ** 2 > 4 || fw.dot(lf) < .996) || acc > 1.5) { acc = 0; last.set(cx, cy, cz); lf.copy(fw); for (const s of live) s.update(cx, cy, cz, fw.x, fw.y, fw.z); for (const s of statics) s.m.visible = (s.c.x - cx) ** 2 + (s.c.y - cy) ** 2 + (s.c.z - cz) ** 2 < s.d * s.d; }
    const ps = ctx.player.s; if (lastS < 4950 && ps >= 4950 && ps < 5200) rail.meet((6150 - ps) / 18); lastS = ps; rail.update(dt); cable.update(dt, t); air.update(dt, t); }
  return { update, ...api };
}
