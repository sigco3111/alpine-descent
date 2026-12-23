// PBR materials for the rider: all detail (weave, wrinkles, seams, panels) is evaluated per pixel in bind space, so it is razor sharp and sticks to the cloth.
import * as THREE from 'three';
import { patchMaterial } from '../../core/patch.js';
import { rng } from '../../core/rng.js';
// ── tileable noise + textures
function tileNoise(n, seed) { const r = rng(seed), g = new Float32Array(n * n).map(() => r() * 2 - 1); return (x, y) => { x = (x % 1 + 1) % 1 * n; y = (y % 1 + 1) % 1 * n; const a = x | 0, b = y | 0; let u = x - a, v = y - b; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const a1 = (a + 1) % n, b1 = (b + 1) % n; const p = g[b * n + a], q = g[b * n + a1], s = g[b1 * n + a], t = g[b1 * n + a1]; return p + (q - p) * u + (s + (t - s) * u - p - (q - p) * u) * v; }; }
function normalTex(H, S, amp, extra) { const d = new Uint8Array(S * S * 4), at = (x, y) => H[((y + S) % S) * S + (x + S) % S]; for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const gx = (at(x + 1, y) - at(x - 1, y)) * amp, gy = (at(x, y + 1) - at(x, y - 1)) * amp, l = Math.hypot(gx, gy, 1), i = (y * S + x) * 4; d[i] = 127.5 - gx / l * 127.5; d[i + 1] = 127.5 - gy / l * 127.5; d[i + 2] = Math.max(0, Math.min(255, at(x, y) * 255)); d[i + 3] = extra ? extra(x, y) * 255 : 255; }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t; }
function wrinkleTex(S = 384) { const n4 = tileNoise(4, 3), n5 = tileNoise(5, 9), n8 = tileNoise(9, 4), n16 = tileNoise(17, 5), n32 = tileNoise(37, 6), H = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = x / S, v = y / S, wx = n4(u, v) * .11, wy = n5(u, v) * .11; const a = 1 - Math.abs(n8(u + wx, v + wy)), b = 1 - Math.abs(n16(u - wy, v + wx)), c = 1 - Math.abs(n32(u + wx, v)); const sm = q => { const k = Math.sqrt(q * q + .012); return 1 - k; }; H[y * S + x] = sm(n8(u + wx, v + wy)) * .60 + sm(n16(u - wy, v + wx)) * .22 + n32(u + wx, v) * .035 + .1; }
  return normalTex(H, S, S / 34, (x, y) => .5 + .5 * (n16(x / S, y / S) * .5 + n32(x / S, y / S) * .5)); }
function weaveTex(S = 128) { const H = new Float32Array(S * S), T = 32; const r = tileNoise(64, 12); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = x / S * T, v = y / S * T, cu = Math.floor(u), cv = Math.floor(v), fu = u - cu - .5, fv = v - cv - .5, over = (cu + cv) % 4 < 2; const h = over ? 1 - fu * fu * 3 : 1 - fv * fv * 3; H[y * S + x] = .3 + h * .45 + r(x / S, y / S) * .1; } return normalTex(H, S, 1.1); }

const VERT_PARS = `attribute vec4 aData; attribute vec2 aM; varying vec3 vB, vBN, vAx, vAy, vAz; varying vec4 vL; varying vec2 vM; uniform float uTime; uniform vec4 uFlut;\n`;
const FLUTTER = `{ float fw = aData.w * uFlut.x; if (fw > 0.0) { vec3 q = position; float ph = uTime * 1.0; float w1 = sin(ph * 33. + q.y * 46. + q.x * 31.), w2 = sin(ph * 51. - q.y * 71. + q.z * 57. + 1.7), w3 = sin(ph * 19. + q.x * 23. - q.z * 37.); transformed += normal * fw * (.0042 * w1 + .0026 * w2 + .0030 * w3) + uFlut.yzw * fw * fw * (.7 + .3 * w3) * .02; } }`;
const FRAG_PARS = `varying vec3 vB, vBN, vAx, vAy, vAz; varying vec4 vL; varying vec2 vM; uniform sampler2D tWr, tWv; uniform float uFade;
vec3 gAlb, gDn, gBn; float gRo, gMe, gOcc, gH, gSpec, gSh;
vec4 tri4(sampler2D t, vec3 p, float s, out vec3 dn){ vec3 w = abs(gBn); w *= w; w *= w; w /= w.x + w.y + w.z; vec4 a = texture2D(t, p.zy * s), b = texture2D(t, p.xz * s + .37), c = texture2D(t, p.xy * s + .71); vec2 A = a.xy * 2. - 1., B = b.xy * 2. - 1., C = c.xy * 2. - 1.; dn = w.x * vec3(0., A.y, A.x) + w.y * vec3(B.x, 0., B.y) + w.z * vec3(C.x, C.y, 0.); return a * w.x + b * w.y + c * w.z; }
float ln(float d, float w){ float f = fwidth(d); return (1. - smoothstep(w - f * .5, w + f, abs(d))) * min(1., w * 2.5 / max(f, 1e-6)); }
float sg(float d){ float f = fwidth(d) * .75 + 1e-6; return smoothstep(-f, f, d); }
void seam(float d, float along){ float g = ln(d, .0011); gH -= g * .0009; gOcc *= 1. - .5 * g; float st = ln(abs(d) - .0050, .00055) * smoothstep(.25, .4, abs(fract(along * 210.) - .5) * 2.); gAlb = mix(gAlb, gAlb * 1.7 + .02, st * .55); gH -= .0006 * exp(-pow(abs(d) / .006, 2.)); }
vec3 bumpN(vec3 p, vec3 n, float h){ vec3 sx = dFdx(p), sy = dFdy(p); vec3 r1 = cross(sy, n), r2 = cross(n, sx); float det = dot(sx, r1); vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); return normalize(abs(det) * n - g); }
float h11(float n){ return fract(sin(n * 127.1) * 43758.5453); }
`;
const COLORS = `const vec3 ORANGE = vec3(.56, .074, .021), CREAM = vec3(.66, .60, .49), COAL = vec3(.030, .0295, .031), TEAL = vec3(.018, .10, .115), WHITE = vec3(.74, .72, .67), GUM = vec3(.36, .17, .065);\n`;
export function createMaterials(ctx) {
  const wr = wrinkleTex(), wv = weaveTex(), U = { uFlut: { value: new THREE.Vector4(0, 0, 0, 0) } };
  function garment(name, params, code) { const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 1, metalness: 0, ...params }); m.name = 'rider-' + name;
    patchMaterial(m, 'rider-' + name, sh => { Object.assign(sh.uniforms, U, { tWr: { value: wr }, tWv: { value: wv }, uTime: ctx.uniforms.uTime, uFade: { value: 1 } });
      sh.vertexShader = VERT_PARS + sh.vertexShader.replace('#include <skinnormal_vertex>', `#include <skinnormal_vertex>\n vB = position; vBN = normal; vL = aData; vM = aM; vAx = normalMatrix * (skinMatrix * vec4(1.,0.,0.,0.)).xyz; vAy = normalMatrix * (skinMatrix * vec4(0.,1.,0.,0.)).xyz; vAz = normalMatrix * (skinMatrix * vec4(0.,0.,1.,0.)).xyz;`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${FLUTTER}`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${FRAG_PARS}${COLORS}`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n gBn = normalize(vBN); gAlb = vec3(.5); gDn = vec3(0.); gRo = .8; gMe = 0.; gOcc = vM.x; gH = 0.; gSpec = 1.; gSh = 1.; { vec3 P = vB, dn; vec4 L = vL; float mid = floor(vM.y + .5), ax = abs(P.x); ${code} } diffuseColor.rgb = gAlb;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(gRo, .03, 1.);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gMe;')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n normal = normalize(normal + (mat3(vAx, vAy, vAz) * gDn) * faceDirection); normal = bumpN(-vViewPosition, normal, gH);`)
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_SHEEN\n material.sheenColor *= gSh * gOcc;\n#endif\n')
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n reflectedLight.indirectDiffuse *= gOcc; reflectedLight.indirectSpecular *= gOcc * gOcc; reflectedLight.directDiffuse *= mix(1., gOcc, .35); reflectedLight.directSpecular *= gOcc;`); });
    return m; }
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); patchMaterial(depth, 'rider-depth', sh => { Object.assign(sh.uniforms, U, { uTime: ctx.uniforms.uTime }); sh.vertexShader = 'attribute vec4 aData; uniform float uTime; uniform vec4 uFlut;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${FLUTTER}`); });
  const FAB = (w, v) => `vec4 wr = tri4(tWr, P, 3.1, dn); gDn += dn * ${w}; vec4 wv = tri4(tWv, P, 34., dn); gDn += dn * ${v}; float mott = tri4(tWr, P + .3, 1.3, dn).a;`;
  const mats = {};
  mats.jacket = garment('jacket', { sheen: .55, sheenRoughness: .42, sheenColor: new THREE.Color(1, .55, .38) }, `
    if (mid < .5) { ${FAB('.26', '.14')}
      float aw = smoothstep(.165, .215, ax - .018 * (1. - smoothstep(1.02, 1.14, P.y))), arm = step(.5, aw), th = atan(P.x, P.z);
      float yk = P.z > 0. ? P.y - (1.300 + .20 * ax) : P.y - (1.285 + .16 * ax); yk = mix(yk, (.36 + .05 * L.y - L.x) * .28, aw);
      float hl = length(vec2(P.x, P.z + .045)); float hood = (length((P - vec3(0., 1.392, -.142)) / vec3(.118, .088, .046)) < 1.16 && P.z < -.10) || (P.y > 1.36 && P.z < -.075 && ax < .10) || (hl < .129 && P.y > 1.412 && (P.z < -.02 || hl > .092)) || (length(vec2(P.x, P.z + .01)) < .092 && P.y > 1.432) ? 1. : 0.; if (arm < .5 && hood > .5) yk = -.05;
      float yo = sg(yk); vec3 base = mix(ORANGE, CREAM, yo); gRo = .62;
      float cuff = max(sg((L.x - 1.875) * .25) * arm, (1. - arm) * 0.); 
      float pip = (1. - hood) * ln(yk + .0035, .0032) * (1. - cuff); base = mix(base, COAL, pip); gH += pip * .0009;
      float st = arm * sg(.010 - abs(L.y * .06 + .004)) * sg(L.z) * sg((L.x - .36 - .05 * L.y) * .28) * (1. - cuff); base = mix(base, CREAM, st);
      gAlb = base * (.86 + .28 * mott) * (.93 + .14 * wv.b); float rib = sin((arm > .5 ? atan(L.z, L.y) * .046 : th * .15) * 1500.);
      if (cuff > .01) { gAlb = mix(gAlb, COAL * 1.25, cuff); gH += cuff * rib * .0004; gRo = mix(gRo, .85, cuff); }
      if (arm < .5) { seam(P.y - .8825, th * .15); { float li = smoothstep(-.45, -.8, gBn.y) * step(P.y, .885); gAlb = mix(gAlb, vec3(.020, .018, .018), li); gOcc *= 1. - .6 * li; gSh = 1. - li; } if (hood < .5) seam(yk, th * .15); if (P.z < 0. && hood < .5) seam(yk < 0. ? ax - .088 - (1.29 - P.y) * .06 : 1., P.y); else if (hood > .5) { seam(P.z < -.02 ? ax - .040 : 1., P.z * 1.3 + P.y); }
        if (P.z > 0.) { float zp = P.x + .002; float z0 = ln(zp, .0062) * step(P.y, 1.485) * step(-.4, gBn.y); gAlb = mix(gAlb, COAL, z0); float tt = sin(P.y * 1900. + sign(zp) * 1.57); float tk = ln(zp, .0026) * step(-.4, gBn.y); gAlb = mix(gAlb, vec3(.55), tk * step(P.y, 1.485) * (.55 + .45 * tt)); gRo = mix(gRo, .35, tk); gMe = tk * .8; gH += tk * tt * .0004;
          vec2 pk = vec2(ax - .105, P.y - 1.03); float ps = pk.x * .45 + pk.y * .0; float slit = ln((pk.x + pk.y * .32), .0032) * sg(.062 - abs(pk.y)); gAlb = mix(gAlb, COAL * .7, slit); gH -= slit * .0012; seam(abs(pk.y) < .066 ? (abs(pk.x + pk.y * .32) - .007) : 1., pk.y);
          vec2 lg = vec2(P.x - .098, P.y - 1.262); float m1 = max(abs(lg.x) * 1.5 + lg.y - .011, -lg.y - .009), m2 = max(abs(lg.x + .006) * 1.5 + lg.y - .003, -lg.y - .009); float lo = sg(-m1) * (1. - ln(m2, .0008)); gAlb = mix(gAlb, COAL, lo * step(0., P.x)); } }
      else { seam((L.x - .02) * .28 + .05 * L.y * 0. + .008, atan(L.z, L.y) * .07); seam((L.x - 1.02) * .26 - .010 * L.y, L.z * .06); }
      gOcc *= .90 + .10 * smoothstep(.2, .7, wr.b); }
    else if (mid < 1.5) { vec4 wv = tri4(tWv, P, 26., dn); gDn = dn * .5; gAlb = COAL * (.9 + .8 * wv.b); gRo = .78; }
    else if (mid < 2.5) { gAlb = CREAM * .9; gRo = .8; gH += sin((P.x + P.y * 1.5) * 2600.) * .0002; }
    else { gAlb = vec3(.035); gRo = .32; }`);
  mats.pants = garment('pants', { sheen: .15, sheenRoughness: .6, sheenColor: new THREE.Color(.5, .55, .65) }, `
    ${FAB('.24', '.28')} float leg = step(P.y, .80); vec3 base = vec3(.074, .076, .084); float fade = exp(-pow((L.x - .98) / .22, 2.)) * smoothstep(.2, .9, L.y) + .6 * exp(-pow((L.x - .45) / .3, 2.)) * smoothstep(.4, 1., L.y); base *= 1. + fade * .75; 
    gAlb = base * (.72 + .55 * mott) * (.72 + .5 * wv.b); gRo = .86; 
    if (leg > .5) { seam(L.y * .07 + .004, L.x * .42); if (L.z > 0.) { float a = (L.x - .415) * .42, b = (.815 - L.x) * .42, w = .034 - abs(L.y * .07) ; float r = min(min(a, b), w); if (L.x < 1.) { seam(r, a + w); float fl = (L.x - .515) * .42; seam(r > 0. ? fl : 1., L.y * .07); gH += sg(r) * sg(-fl) * .0012; float bt = length(vec2(fl + .012, abs(L.y * .07) - .020)); float bb = sg(.0048 - bt); gAlb = mix(gAlb, vec3(.09), bb); gMe = bb * .8; gRo = mix(gRo, .4, bb); gH += bb * .0008; } }
      seam((L.x - 1.93) * .41 + L.y * .066, L.z * .07); seam(L.z < 0. ? 1. : (L.x - .93) * .42 - .012 * L.z, L.y * .07); if (L.y > 0. && L.x > 1.) seam((L.x - 1.18) * .41, L.z * .07); }
    else { seam(P.z < 0. ? P.x : 1., P.y); if (P.z < 0.) { float b = max(abs(ax - .072) - .040, abs(P.y - .858) - .048); seam(b, P.x + P.y); } }
    gOcc *= .90 + .10 * smoothstep(.2, .7, wr.b);`);
  mats.shoes = garment('shoes', { sheen: .2, sheenRoughness: .5, sheenColor: new THREE.Color(.5, .5, .6) }, `
    vec3 q = L.xyz; float qx = abs(q.x); if (mid < .5) { vec4 gr = tri4(tWr, P, 9., dn); vec3 dw = dn; float sole = sg(-.0555 - q.y);
      vec3 up = COAL * 1.5 * (.75 + .5 * gr.a); gRo = .88; gDn = dw * .16; float cap = sg(q.z + qx * .25 - .1295); up = mix(up, vec3(.05,.052,.058) * (.8 + .4 * gr.a), cap);
      float str = q.y + .040 - (q.z - .02) * .42 + .012 * sin(q.z * 34.); float band = sg(.0065 - abs(str)) * sg(q.z + .045) * sg(.092 - q.z) * sg(qx - .022); up = mix(up, ORANGE * .95, band); gH += band * .0008;
      float heel = sg(-.052 - q.z) * sg(q.y + .035); up = mix(up, ORANGE * .9, heel);
      float tongue = sg(.024 - qx) * sg(q.z - .012) * sg(q.y + .02) * sg(.12 - q.z); up = mix(up, COAL * 1.9, tongue);
      float lining = sg(q.y - .021) * sg(.028 - q.z); up = mix(up, CREAM * .5, lining); seam(q.z + qx * .25 - .1295, q.x); seam(abs(str) - .0075, q.z); seam(q.z > .01 ? qx - .0285 : 1., q.z);
      vec3 so = CREAM * 1.02 * (.9 + .16 * gr.a); float fox = ln(q.y + .066, .0016); so = mix(so, ORANGE, fox); so = mix(so, GUM * .8, sg(-.0800 - q.y)); so *= 1. - .35 * smoothstep(.45, .8, gr.b) * smoothstep(-.058, -.085, q.y); if (sole > .5) { gDn = vec3(0.); gH += sg(-.0755 - q.y) * sin(q.z * 900.) * .0003; } gAlb = mix(up, so, sole); gRo = mix(gRo, .58, sole); }
    else { gAlb = CREAM * 1.05; gRo = .85; gH += sin((q.x + q.z) * 2400.) * .0002; }`);
  mats.gloves = garment('gloves', { sheen: .25, sheenRoughness: .5, sheenColor: new THREE.Color(.5, .5, .55) }, `
    vec3 q = L.xyz; vec4 gr = tri4(tWr, P, 11., dn); gDn = dn * .30; vec4 wv = tri4(tWv, P, 40., dn); float palm = sg(-q.x - .006); gAlb = mix(COAL * 1.15, vec3(.075, .070, .066), palm * .8) * (.7 + .6 * gr.a); gRo = .74; gDn += dn * .2 * (1. - palm);
    float kn = sg(.0105 - abs(q.y + .090)) * sg(q.x - .006) * sg(.038 - abs(q.z)); gAlb = mix(gAlb, ORANGE, kn); gRo = mix(gRo, .5, kn); float st = sg(.0165 - abs(q.y + .003)); gAlb = mix(gAlb, vec3(.020), st); float tab = st * sg(q.x - .004) * sg(.017 - abs(q.z - .004)); gAlb = mix(gAlb, CREAM * .9, tab); seam(abs(q.y + .003) - .0165, q.z);
    seam(q.y < -.02 && q.y > -.088 ? q.x - .004 : 1., q.y); seam(palm < .5 && q.y > -.085 ? abs(q.z) - .020 : 1., q.y);
    float pk = sg(-.0225 - q.x) * sg(.0335 - length(vec2(q.y + .052, q.z - .001))); vec3 pc = vec3(.72, .30, .03); float sc = texture2D(tWr, q.yz * vec2(22., 5.)).b; pc *= .55 + .7 * smoothstep(.1, .5, sc); gAlb = mix(gAlb, pc, pk); gRo = mix(gRo, .42, pk);`);
  mats.head = garment('skin', { sheen: .15, sheenRoughness: .4, sheenColor: new THREE.Color(1, .6, .45) }, `
    vec3 q = L.xyz; vec4 g1 = tri4(tWr, P, 22., dn); gDn = dn * .055; vec4 g2 = tri4(tWr, P, 5., dn); vec3 sk = vec3(.50, .265, .170); sk *= .92 + .16 * g2.a; float bl = exp(-dot(vec2(ax2, 0.), vec2(1.))) * 0.; 
    float ch = exp(-(pow((abs(q.x) - .046) / .020, 2.) + pow((q.y - .048) / .020, 2.))) + .8 * exp(-(pow(q.x / .012, 2.) + pow((q.y - .044) / .012, 2.))) * step(.09, q.z) + .7 * step(.07, abs(q.x)) * smoothstep(.02, .06, q.y); sk = mix(sk, sk * vec3(1.15, .72, .66), clamp(ch, 0., 1.) * .7);
    float jaw = smoothstep(.030, .010, q.y) * smoothstep(-.055, -.025, q.y) * smoothstep(-.035, .015, q.z) + exp(-pow((q.y - .0275) / .005, 2.)) * step(.08, q.z) * smoothstep(.03, .022, abs(q.x)) * .8; float stub = texture2D(tWr, q.xy * 26.).a * .5 + texture2D(tWr, q.zy * 31.).a * .5; sk = mix(sk, vec3(.115, .072, .052), clamp(jaw, 0., 1.) * (.28 + .34 * stub));
    float cur = .0148 + q.x * q.x * 3.2; float lp = smoothstep(.0115, .0090, abs(q.y - cur + .0008)) * smoothstep(.0245, .0195, abs(q.x)) * step(.075, q.z); sk = mix(sk, vec3(.42, .150, .115), lp * .8); float mo = exp(-pow((q.y - cur) / .0013, 2.)) * smoothstep(.0255, .022, abs(q.x)) * step(.075, q.z); sk *= 1. - .75 * mo; gOcc *= 1. - .5 * mo;
    gAlb = sk; gRo = mix(.52, .36, lp) + .1 * g1.a;`.replace('float bl = exp(-dot(vec2(ax2, 0.), vec2(1.))) * 0.; ', ''));
  mats.hair = garment('hair', { sheen: .6, sheenRoughness: .35, sheenColor: new THREE.Color(.55, .32, .16) }, `
    vec3 q = L.xyz; float a = atan(q.x, q.z + .01); float s1 = texture2D(tWr, vec2(a * 2.3 + q.y * 1.5, q.y * .9)).a, s2 = texture2D(tWr, vec2(a * 6.1 - q.y * 2., q.y * 1.7)).a, s3 = texture2D(tWr, vec2(a * 13., q.y * 2.6)).a; float s = s1 * .35 + s2 * .35 + s3 * .3; gAlb = mix(vec3(.030, .013, .006), vec3(.21, .098, .036), smoothstep(.32, .72, s)); gRo = .48; gH += (s2 * .6 + s3 * .5) * .0016; gOcc *= .45 + .75 * smoothstep(.3, .6, s);`);
  mats.helmet = garment('helmet', { clearcoat: 1, clearcoatRoughness: .06 }, `
    vec3 q = L.xyz; if (mid < .5) { float rim = q.z < -.1 ? .034 : mix(mix(.034, .066, smoothstep(-.1, -.02, q.z)), .122, smoothstep(-.02, .09, q.z)); float th = atan(abs(q.x), q.z + .01); vec4 g1 = tri4(tWr, P, 6., dn);
      vec3 b = WHITE; float s = abs(q.x); float sw = .0125 + .004 * smoothstep(-.12, .1, q.z); float stripe = sg(sw - s); float pin = sg(.0022 - abs(s - sw - .0055)); b = mix(b, ORANGE, stripe); b = mix(b, COAL, pin); gRo = .34;
      float side = sg(q.y - .066 - .5 * (q.z + .09)) ; float cr = length((q - vec3(sign(q.x) * .1, .150, -.032)).yz); float em = sg(.0135 - cr) - sg(.0095 - cr) + sg(.0085 - cr) * sg((q.y - .150) * .8 + .002 - abs(q.z + .032) * .9); b = mix(b, COAL, clamp(em, 0., 1.) * step(.05, s));
      float cav = 1. - smoothstep(.45, .8, vM.x); float vent = 0.; if (q.y > .1) for (int i = 0; i < 2; i++) { float cx = i == 0 ? .030 : .060, w = i == 0 ? .0085 : .0075, zc = q.z + .01; float vx = (s - cx * (1. - zc * zc * 22.)) / w; float r1 = max(max(.045 - q.z, q.z - .078), 0.), r2 = max(max(-.030 - q.z, q.z - .018), 0.), r3 = max(max(-.092 - q.z, q.z + .052), 0.); float vz = min(r1, min(r2, r3)) / w; vent = max(vent, sg((1.02 - length(vec2(vx, vz))) * w)); } b = mix(b, vec3(.012), vent); gRo = mix(gRo, .9, vent);
      float bk = step(.93, th); float strap = bk * sg(.0125 - abs(q.y - (.094 + .006 * cos(th)))); if (strap > .5) { vec4 wv = tri4(tWv, P, 34., dn); gDn = dn * .4; b = mix(COAL, ORANGE, sg(.0042 - abs(abs(q.y - (.094 + .006 * cos(th))) - .0045) - .0028)) * (.8 + .4 * wv.b); gRo = .8; gSpec = 0.; }
      float under = smoothstep(-.35, -.7, gBn.y) ; float tr = max(under, sg(.0085 - (q.y - rim)) * (1. - strap)); b = mix(b, COAL * .8, clamp(tr, 0., 1.)); gRo = mix(gRo, .8, tr); gSpec *= 1. - tr; gSpec *= 1. - vent;
      gAlb = b * (.97 + .06 * g1.a); }
    else if (mid < 1.5) { float r = length(max(abs(vec2(L.x / 1.06, L.y / .80)) - vec2(.70, .45), 0.) / vec2(.30, .55)) ; float lens = sg((1. - r) * .02); vec3 vd = normalize(vViewPosition); float f = 1. - abs(dot(normalize(vNormal), vd)); vec3 ir = mix(vec3(1., .34, .04), vec3(.95, .08, .16), smoothstep(.05, .45, f)); ir = mix(ir, vec3(.10, .25, .85), smoothstep(.45, .9, f)); ir = mix(ir, vec3(1., .62, .12), smoothstep(-.2, .8, L.y) * .35); gAlb = mix(COAL * .9, ir, lens); gMe = lens * .96; gRo = mix(.55, .05, lens); gH -= .0011 * (1. - lens) * 0. + ln((1. - r) * .02, .0010) * .0007; gOcc = mix(gOcc, 1., lens); gSpec = lens * .5; }
    else { vec4 wv = tri4(tWv, P, 34., dn); gDn = dn * .4; gAlb = COAL * (.8 + .5 * wv.b); gRo = .8; gSpec = 0.; }`);
  patchMaterial(mats.helmet, 'rider-cc', sh => { sh.fragmentShader = sh.fragmentShader.replace('#ifdef USE_SHEEN\n material.sheenColor', 'material.clearcoat *= gSpec;\n#ifdef USE_SHEEN\n material.sheenColor'); });
  mats.pack = garment('pack', { sheen: .3, sheenRoughness: .5, sheenColor: new THREE.Color(.4, .7, .75) }, `
    if (mid < .5) { ${FAB('.30', '.34')} vec3 c = TEAL * 1.15; float fp = -.224 - P.z; float low = sg(1.052 - P.y); c = mix(c, COAL * 1.2, low); gRo = .74; float web = sg(.0115 - abs(ax - .088)); 
      float bz = max(abs(P.x) - .090, abs(P.y - 1.088) - .074); if (P.z < -.215) { float zz = ln(P.y - 1.235, .0042) * sg(.100 - ax); c = mix(c, COAL * .8, zz); float tk = ln(P.y - 1.235, .0016) * sg(.100 - ax); c = mix(c, vec3(.4) * (.6 + .4 * sin(P.x * 2200.)), tk); float z2 = ln(P.y - 1.158, .0036) * sg(.082 - ax); c = mix(c, COAL * .8, z2); gH -= z2 * .001; }
      gAlb = c * (.72 + .5 * mott) * (.8 + .4 * wv.b); if (P.z < -.2) seam(abs(P.y - 1.235) - .010, P.x); seam(P.y - 1.052, P.x + P.z); seam(P.z + .168, P.x + P.y);
      if (web > .01 && P.z < -.17) { gAlb = mix(gAlb, COAL * (.8 + .5 * wv.b), web); gRo = .7; gH += web * .0012; }
      vec2 lb = vec2(ax, P.y - 1.115); float refl = sg(.0055 - abs(P.y - 1.182)) * step(P.z, -.2) * (1. - web); gAlb = mix(gAlb, vec3(.62), refl); gRo = mix(gRo, .30, refl); gMe = max(gMe, refl * .75);
      if (P.z < -.24) { float m1 = max(abs(P.x) * 1.35 + (P.y - 1.108) - .024, -(P.y - 1.108) - .018), m2 = max(abs(P.x + .012) * 1.35 + (P.y - 1.108) - .006, -(P.y - 1.108) - .018); float lo = sg(-m1) * (1. - ln(m2, .0014)); gAlb = mix(gAlb, ORANGE, lo); gRo = mix(gRo, .5, lo); } }
    else if (mid < 1.5) { vec4 wv = tri4(tWv, P, 26., dn); gDn = dn * .35; gAlb = COAL * (.9 + .4 * wv.b); gRo = .72; } else { gAlb = ORANGE; gRo = .5; }`);
  return { mats, depth, U, tex: { wr, wv } };
}
