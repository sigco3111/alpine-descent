/* Shared by the global lighting chunk and by ctx.lighting.glsl (post). All identifiers prefixed lgt.
   lgtP[0] = lightmap bounds minX,minZ,1/sizeX,1/sizeZ     lgtP[1] = sun dir xyz, w = 1 when the ray-traced lightmap is ready
   lgtP[2] = cloud-shadow offset xy (m), 1/scale, strength lgtP[3] = x temporal noise phase, y filter scale, z spare, w spare
   lgtP[4] = radiance-like irradiance of terrain that blocks the sky (rgb) */
export const LGT_COMMON = /* glsl */`
uniform highp sampler2D lgtMap[ 1 ]; uniform highp vec4 lgtP[ 5 ];
vec4 lgtMapAt( const in vec3 wp, out float inside ) { vec2 uv = ( wp.xz - lgtP[ 0 ].xy ) * lgtP[ 0 ].zw; vec2 e = min( uv, 1. - uv ); inside = lgtP[ 1 ].w * smoothstep( 0., .015, min( e.x, e.y ) ); return textureLod( lgtMap[ 0 ], uv, 0. ); }
/* ray-traced terrain shadow: r+g is the height of the mountain's shadow volume above this column, b its penumbra half-width */
float lgtTerrainOf( const in vec4 t, const in float k, const in float y ) { float w = max( t.b, .6 ); return mix( 1., smoothstep( - w, w, y - t.r - t.g + .35 ), k ); }
float lgtTerrainSun( const in vec3 wp ) { float k; vec4 t = lgtMapAt( wp, k ); return lgtTerrainOf( t, k, wp.y ); }
float lgtSkyVis( const in vec3 wp ) { float k; vec4 t = lgtMapAt( wp, k ); return mix( 1., t.a, k ); }
float lgtCloudShadow( const in vec3 wp ) { // domain-warped sines: soft blobs without hashing, ~6 sin
	vec2 q = ( wp.xz - lgtP[ 1 ].xz / lgtP[ 1 ].y * ( wp.y - 700. ) + lgtP[ 2 ].xy ) * lgtP[ 2 ].z * vec2( 2.9, 3.4 ); q += 1.25 * sin( q.yx * .61 + vec2( 1.7, 4.1 ) );
	vec2 a = sin( q ), b = sin( q.yx * 2.7 + a * 1.4 ); return 1. - lgtP[ 2 ].w * smoothstep( .3, .95, ( a.x + a.y ) * .5 + ( b.x + b.y ) * .09 ); }
`;
