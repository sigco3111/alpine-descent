import * as THREE from 'three';
import { LGT_COMMON } from './glsl.js';
/* Cascaded sun shadows in ONE atlas (1 texture unit for any material), built on three 0.187's native `isSunLight` renderer path:
   WebGLShadowMap renders getViewportCount() faces, WebGLLights uploads getMatrix(j)/_cascadeData[j]. We subclass the shadow so that only
   some cascades are redrawn each frame (their matrices stay frozen in between), and replace the receiver GLSL globally. */
const SPLITS = { 3: [11, 55, 350], 4: [9, 34, 115, 350] }, EXTRUDE = [100, 110, 180, 260];
const _v = new THREE.Vector3(), _m = new THREE.Matrix4(), _s = new THREE.Vector4();

class CascadeShadow extends THREE.LightShadow {
  constructor(n, size, renderer) { super(new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)); this.renderer = renderer; this.n = n; this.camera.layers.enableAll(); /* casters must not depend on which pass (reflection, transparents) triggers the shadow render */ this.mapSize.set(size, size); this._frameExtents.set(2, Math.ceil(n / 2)); this.autoUpdate = false; this.normalBias = 0;
    this.cams = []; this.frusta = []; this.matrices = []; this._cascadeData = []; this.faces = []; this._viewports = []; this.rad = new Float32Array(n);
    for (let i = 0; i < n; i++) { this.cams.push(new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)); this.frusta.push(new THREE.Frustum()); this.matrices.push(new THREE.Matrix4()); this._cascadeData.push(new THREE.Vector4()); this._viewports.push(new THREE.Vector4(i & 1, i >> 1, 1, 1)); }
    const W = size * 2, H = size * Math.ceil(n / 2), map = this.map = new THREE.WebGLRenderTarget(W, H, { format: THREE.RedFormat, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
    const d = map.depthTexture = new THREE.DepthTexture(W, H, THREE.UnsignedIntType); d.format = THREE.DepthFormat; d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; d.name = 'sun.cascades'; map.scissorTest = true;
    this.pend = this.matrices.map(() => new THREE.Matrix4()); this.pendData = this.matrices.map(() => new THREE.Vector4());
    const prev = renderer.getRenderTarget(); renderer.setRenderTarget(map); renderer.state.buffers.color.setClear(1, 1, 1, 1); renderer.clear(true, true, false); renderer.setRenderTarget(prev); } // allocate + clear to 'lit' now: renders that run before the first shadow pass must find a real compare-mode texture
  // needsUpdate is only true between lighting.update() and the end of the shadow pass, i.e. exactly while three asks for the faces to draw
  getViewportCount() { const m = this.renderer.shadowMap; return this.needsUpdate && m.enabled && (m.autoUpdate || m.needsUpdate) ? this.faces.length : this.n; } // nested renders with autoUpdate off never draw faces
  getViewport(f) { return this._viewports[this.faces[f]]; }
  getFrustum(f) { return this.frusta[this.faces[f]]; }
  getMatrix(i) { return this.matrices[i]; }
  getCamera(f) { const i = this.faces[f], v = this._viewports[i], S = this.mapSize.x; _s.set(v.x * S, v.y * S, S, S);
    if (f === 0) this.map.scissor.copy(_s); else { const st = this.renderer.state; st.setScissorTest(true); st.scissor(_s); this.renderer.clear(true, true, false); } // clear just this cascade's cell
    return this.cams[i]; }
  updateMatrices() { for (const i of this.faces) { this.matrices[i].copy(this.pend[i]); this._cascadeData[i].copy(this.pendData[i]); } } // runs inside the shadow pass: until then receivers (reflections) keep last frame's atlas + matching matrices
}

class SunLight extends THREE.Light { constructor(color, intensity) { super(color, intensity); this.isSunLight = true; this.type = 'SunLight'; this.target = new THREE.Object3D(); this.castShadow = true; this.layers.enableAll(); } }

const receiver = (N, hq) => /* glsl */`
#if NUM_SUN_LIGHT_SHADOWS > 0
	${LGT_COMMON}
	#define LGT_ATLAS vec2( .5, ${(1 / Math.ceil(N / 2)).toFixed(1)} )
	/* cascade data: x = texel size m, y = 1/depth range, z = 1/width m, w = usable half extent (0..0.5) */
	float lgtTap( sampler2DShadow m, vec3 lc, vec2 cell, vec2 o ) { return textureLod( m, vec3( ( clamp( lc.xy + o, .0015, .9985 ) + cell ) * LGT_ATLAS, lc.z ), 0. ); }
	/* rot = per-pixel, per-frame rotation: TAA integrates the pattern, so few taps are enough. Rings: 3 outer (r .92) + 3 inner (r .5) + centre. */
	float lgtRing( sampler2DShadow m, vec3 lc, vec2 cell, mat2 rot, float r ) { return lgtTap( m, lc, cell, rot * vec2( r, 0. ) ) + lgtTap( m, lc, cell, rot * vec2( -.5 * r, .866 * r ) ) + lgtTap( m, lc, cell, rot * vec2( -.5 * r, -.866 * r ) ); }
	float lgtCascade( sampler2DShadow m, int i, vec3 wp, vec3 n, float sn, mat2 rot ) {
		vec4 c = sunShadowCascade[ i ]; vec2 cell = vec2( i & 1, i >> 1 ); float R = c.x * ( i == 0 ? 1.3 : i == 1 ? 1.7 : 1.5 );
		#if ${hq ? 1 : 0}
		if ( i == 0 ) { // contact hardening: probe occluders at several heights along the sun ray -> mean blocker distance -> penumbra
			vec3 lp = ( sunShadowMatrix[ 0 ] * vec4( wp + n * ( .05 * sn + c.x ), 1. ) ).xyz; vec4 h; float Rs = .055 * c.z;
			h.x = lgtRing( m, lp, cell, rot, Rs * .92 ) + lgtTap( m, lp, cell, vec2( 0. ) );
			if ( h.x > 3.999 ) return 1.; // nothing near: the common case costs 4 taps
			if ( h.x < .001 ) return 0.; // everything within the search radius blocked: umbra
			vec2 o = rot * vec2( Rs * .7, 0. ), q = vec2( - o.y, o.x );
			h.y = lgtTap( m, lp - vec3( 0, 0, .35 * c.y ), cell, o ) + lgtTap( m, lp - vec3( 0, 0, .35 * c.y ), cell, - o );
			h.z = lgtTap( m, lp - vec3( 0, 0, 1.3 * c.y ), cell, q ) + lgtTap( m, lp - vec3( 0, 0, 1.3 * c.y ), cell, - q );
			h.w = lgtTap( m, lp - vec3( 0, 0, 4.5 * c.y ), cell, .7 * ( o + q ) ) + lgtTap( m, lp - vec3( 0, 0, 4.5 * c.y ), cell, -.7 * ( o + q ) );
			h = 1. - h * vec4( .25, .5, .5, .5 ); h.y = min( h.x, h.y ); h.z = min( h.y, h.z ); h.w = min( h.z, h.w );
			float D = ( .12 * ( h.x - h.y ) + .8 * ( h.y - h.z ) + 2.7 * ( h.z - h.w ) + 8. * h.w ) / max( h.x, .01 ); R = clamp( D * .0125, c.x * 1.25, .1 );
		}
		#endif
		vec3 lc = ( sunShadowMatrix[ i ] * vec4( wp + n * ( ( R + c.x ) * sn + c.x * .35 ), 1. ) ).xyz; lc.z -= c.x * .4 * c.y;
		float r = R * c.z, s = lgtRing( m, lc, cell, rot, r * .92 );
		if ( s < .001 || s > 2.999 ) return s * .33333; // outer ring agrees: umbra or fully lit
		return ( s + lgtRing( m, lc, cell, rot, r * -.5 ) + lgtTap( m, lc, cell, vec2( 0. ) ) ) / 7.;
	}
	float lgtV = 1.; // sky visibility, fetched together with the sun term
	float lgtMask() { vec3 wp = vSunShadowWorldPosition.xyz; float k, s = 1.; vec4 t = lgtMapAt( wp, k ); lgtV = mix( 1., t.a, k ); s = lgtTerrainOf( t, k, wp.y ); return s < .004 ? s : s * lgtCloudShadow( wp ); }
	float getSunShadow( sampler2DShadow m, SunLightShadow sl, int idx ) {
		vec3 wp = vSunShadowWorldPosition.xyz, n = normalize( vSunShadowWorldNormal + vec3( 0., 1e-5, 0. ) ); float nl = dot( n, lgtP[ 1 ].xyz ); if ( nl < 0. ) { n = - n; nl = - nl; }
		float sn = sqrt( max( 0., 1. - nl * nl ) ), ig = interleavedGradientNoise( gl_FragCoord.xy + lgtP[ 3 ].x * 5.588238 ), phi = ig * PI2, cp = cos( phi ), sp = sin( phi ); mat2 rot = mat2( cp, sp, - sp, cp ); ig = fract( ig * 7.137 + .31 );
		for ( int i = 0; i < ${N}; i ++ ) { vec4 c = sunShadowCascade[ i ]; vec3 lc = ( sunShadowMatrix[ i ] * vec4( wp, 1. ) ).xyz; float e = max( abs( lc.x - .5 ), abs( lc.y - .5 ) );
			if ( e < c.w - c.w * .14 * ig ) return lgtCascade( m, i, wp, n, sn, rot ); } // dithered hand-over between cascades: never pays for two filters
		return 1.;
	}
#endif`;

/** Must run before any lit material compiles. `shared` = {map:[tex], P:[Vector4 x5]}: the very same objects end up in every material. */
export function installLightingChunks(N, hq, shared) {
  const C = THREE.ShaderChunk, must = (s, a, b) => { if (!s.includes(a)) throw new Error('lighting: three shader chunk changed: ' + a.slice(0, 60)); return s.replace(a, b); };
  let f = must(C.shadowmap_pars_fragment, '#define SUN_LIGHT_CASCADES 2', '#define SUN_LIGHT_CASCADES ' + N);
  const i0 = f.lastIndexOf('#if NUM_SUN_LIGHT_SHADOWS > 0'), i1 = f.indexOf('#if NUM_POINT_LIGHT_SHADOWS > 0', i0); if (!f.slice(i0, i1).includes('float getSunShadow(')) throw new Error('lighting: getSunShadow not found');
  C.shadowmap_pars_fragment = f.slice(0, i0) + receiver(N, hq) + '\n\n' + f.slice(i1);
  // sun term: cascades only for receivers, ray-traced mountain + cloud shadow for everything
  C.lights_fragment_begin = must(C.lights_fragment_begin, 'sunLightShadow = sunLightShadows[ i ];\n\t\tdirectLight.color *= ( directLight.visible && receiveShadow ) ?', 'sunLightShadow = sunLightShadows[ i ];\n\t\tfloat lgtM = lgtMask(); directLight.color *= lgtM; if ( lgtM < .004 ) directLight.visible = false;\n\t\tdirectLight.color *= ( directLight.visible && receiveShadow ) ?');
  C.lights_fragment_maps += /* glsl */`
#if defined( USE_SHADOWMAP ) && NUM_SUN_LIGHT_SHADOWS > 0 && defined( RE_IndirectDiffuse )
	{ // ray-traced sky visibility; what blocks the sky is replaced by light bouncing off the slopes
		iblIrradiance = mix( lgtP[ 4 ].rgb, iblIrradiance, lgtV ); irradiance *= lgtV;
		#if defined( RE_IndirectSpecular )
			radiance = mix( min( radiance, lgtP[ 4 ].rgb * RECIPROCAL_PI ), radiance, lgtV ); clearcoatRadiance = mix( min( clearcoatRadiance, lgtP[ 4 ].rgb * RECIPROCAL_PI ), clearcoatRadiance, lgtV );
		#endif
	}
#endif
`;
  const self = o => { o.clone = () => o; return o; }; shared.map.forEach(self); shared.P.forEach(self); // three clones uniform defaults per material; these clone to themselves => shared by reference
  const add = u => { u.lgtMap = { value: shared.map }; u.lgtP = { value: shared.P }; };
  add(THREE.UniformsLib.lights); for (const k of ['standard', 'physical', 'lambert', 'phong', 'toon', 'shadow']) add(THREE.ShaderLib[k].uniforms);
}

export function createSun(ctx, atmo) {
  const { quality, renderer, scene } = ctx, n = quality.cascades >= 4 ? 4 : 3, size = Math.min(quality.shadow, 3072), dir = ctx.uniforms.uSunDir.value;
  const col = new THREE.Color(atmo.sunE.x, atmo.sunE.y * .965, atmo.sunE.z * .9), m = Math.max(col.r, col.g, col.b); col.multiplyScalar(1 / m); // a touch more gold than physics
  const sun = new SunLight(col, m); sun.name = 'Sun'; const sh = sun.shadow = new CascadeShadow(n, size, renderer); sun.position.copy(dir).multiplyScalar(1000); scene.add(sun);
  // fixed light basis => texel snapping is exact
  const z = dir.clone(), x = new THREE.Vector3(0, 1, 0).cross(z).normalize(), y = z.clone().cross(x), basis = new THREE.Matrix4().makeBasis(x, y, z), q = new THREE.Quaternion().setFromRotationMatrix(basis);
  const splits = SPLITS[n], fwd = new THREE.Vector3(), c = new THREE.Vector3(); let frame = 0;
  function fit(i, cam) {
    const near = i ? splits[i - 1] * .9 : Math.max(cam.near, .1), far = splits[i], t = Math.tan(cam.fov * Math.PI / 360), k2 = t * t * (1 + cam.aspect * cam.aspect); // bounding sphere of the slice
    let d = (near + far) / 2 * (1 + k2), r; if (d > far) { d = far; r = far * Math.sqrt(k2); } else r = Math.sqrt((far - d) ** 2 + far * far * k2);
    r *= 1.05; const R = sh.rad[i]; if (!(r <= R && r > R * .82)) sh.rad[i] = r * 1.06; r = sh.rad[i]; // hysteresis: FOV kicks must not rescale texels
    c.copy(cam.position).addScaledVector(fwd, d); const S = sh.mapSize.x, texel = 2 * r / S; let lx = c.dot(x), ly = c.dot(y), lz = c.dot(z); lx = Math.round(lx / texel) * texel; ly = Math.round(ly / texel) * texel; lz = Math.round(lz);
    const o = sh.cams[i], ext = i === n - 1 ? 260 : EXTRUDE[i], range = 2 * r + ext + 4; o.left = o.bottom = -r; o.right = o.top = r; o.near = 0; o.far = range; o.updateProjectionMatrix(); o.quaternion.copy(q); o.position.set(0, 0, 0).addScaledVector(x, lx).addScaledVector(y, ly).addScaledVector(z, lz + r + ext); o.updateMatrixWorld(true);
    _m.multiplyMatrices(o.projectionMatrix, o.matrixWorldInverse); sh.frusta[i].setFromProjectionMatrix(_m); sh.pend[i].set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(_m);
    sh.pendData[i].set(texel, 1 / range, 1 / (2 * r), .5 - 6 / S - (i > 1 ? .01 : 0));
  }
  function update(cam) {
    cam.matrixWorld.extractBasis(_v, _v, fwd); fwd.setFromMatrixColumn(cam.matrixWorld, 2).negate(); const F = sh.faces; F.length = 0; F.push(0, 1);
    if (frame < 2) for (let i = 2; i < n; i++) F.push(i); else if (n === 3) { if (frame & 1) F.push(2); } else if (frame % 3 === 0) F.push(3); else if (frame % 3 === 1) F.push(2);
    for (const i of F) fit(i, cam); frame++; sh.needsUpdate = true;
  }
  return { sun, shadow: sh, update, splits, count: n, invalidate() { frame = 0; } };
}
