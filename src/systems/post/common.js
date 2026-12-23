// Shared GLSL. Everything of ours is prefixed p/pp so it can never collide with the atmosphere code of the lighting system.
export const HEAD = /* glsl */`
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow;
in vec2 vUv;
#ifndef saturate
#define saturate(a) clamp(a,0.,1.)
#endif
#ifndef PI
#define PI 3.141592653589793
#endif
`;
export const VERT = /* glsl */`in vec3 position; out vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }`;
export const COMMON = /* glsl */`
uniform vec4 pProjZ;    // P22, P32, reversed?, frame index
uniform vec4 pUnproj;   // 1/P00, 1/P11, P20, P21
uniform vec4 pProj;     // P00, P11, P20, P21
uniform vec4 pRes;      // internal w,h,1/w,1/h
uniform vec4 pHalf;     // half-res w,h,1/w,1/h
uniform vec2 pJit;      // jitter in uv
uniform mat3 pInvView;  // view -> world rotation
uniform mat3 pViewRot;  // world -> view rotation
uniform vec3 pCam;      // camera position
uniform vec3 pCamDelta; // cam - prevCam
uniform mat4 pPrevVP;   // previous unjittered projection * view rotation (camera relative)
uniform vec3 pSunV;     // sun dir in view space
#define PP_SKY 9e4
float ppLin(float d){ bool rev=pProjZ.z>.5; if(rev? d<=0. : d>=1.) return 1e5; float n=rev? d : d*2.-1.; return pProjZ.y/(n+pProjZ.x); }
vec3 ppView(vec2 uv,float z){ return vec3((uv*2.-1.+pUnproj.zw)*pUnproj.xy*z,-z); }
vec2 ppProject(vec3 v){ return ((v.xy*pProj.xy)/(-v.z)-pProj.zw)*.5+.5; }
vec2 ppPrevUv(vec3 relPrev,out float w){ vec4 c=pPrevVP*vec4(relPrev,1.); w=c.w; return c.xy/c.w*.5+.5; }
float ppLum(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
float ppIGN(vec2 p,float f){ p+=5.588238*mod(f,64.); return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
vec2 ppOct(vec3 n){ n/=abs(n.x)+abs(n.y)+abs(n.z); return n.z>=0.? n.xy : (1.-abs(n.yx))*vec2(n.x>=0.?1.:-1.,n.y>=0.?1.:-1.); }
vec3 ppUnoct(vec2 e){ vec3 v=vec3(e,1.-abs(e.x)-abs(e.y)); if(v.z<0.) v.xy=(1.-abs(v.yx))*vec2(v.x>=0.?1.:-1.,v.y>=0.?1.:-1.); return normalize(v); }
// material code packed by the patched opaque_fragment chunk: x roughness, y sun fraction, z f0, w valid
vec4 ppMat(float a){ uint c=packHalf2x16(vec2(a,0.))&0xffffu; if(c<0x3c01u||c>0x7800u) return vec4(1.,.5,.04,0.); c-=0x3c01u;
  float f=float(c>>10u)/14.; return vec4(float(c&31u)/31.,float((c>>5u)&31u)/31.,f*f,1.); }
`;
export const MAT_PACK = /* glsl */`
#if defined( OPAQUE ) && ( defined( STANDARD ) || defined( LAMBERT ) || defined( PHONG ) )
{
	vec3 ppW = vec3( .2126, .7152, .0722 ); float ppR = 1., ppF = .04;
	float ppSun = dot( reflectedLight.directDiffuse + reflectedLight.directSpecular, ppW );
	#ifdef STANDARD
		ppR = roughnessFactor; ppF = mix( .04, clamp( dot( diffuseColor.rgb, ppW ), .04, 1. ), metalnessFactor );
		#ifdef USE_CLEARCOAT
			ppR = mix( ppR, material.clearcoatRoughness, material.clearcoat ); ppF = mix( ppF, .05, material.clearcoat );
			ppSun += dot( clearcoatSpecularDirect, ppW ) * material.clearcoat;
		#endif
	#endif
	float ppL = dot( outgoingLight, ppW ), ppE = dot( totalEmissiveRadiance, ppW );
	if ( ppE < ppL * .6 ) {
		uvec3 ppQ = uvec3( clamp( vec3( ppR * 31., ppSun / max( ppL - ppE, 1e-5 ) * 31., sqrt( ppF ) * 14. ), vec3( 0. ), vec3( 31., 31., 14. ) ) + .5 );
		gl_FragColor.a = unpackHalf2x16( 0x3c01u + ppQ.x + ( ppQ.y << 5u ) + ( ppQ.z << 10u ) ).x;
	}
}
#endif
`;
export const ATMO_FALLBACK = /* glsl */`
uniform vec3 pSunW;
vec3 atmoSky(vec3 d){ float h=max(d.y,0.),s=max(dot(d,pSunW),0.); vec3 c=mix(vec3(.62,.72,.86),vec3(.14,.3,.66),pow(h,.45)); return c+vec3(1.,.72,.42)*(.25*pow(s,8.)+.9*pow(s,64.)); }
vec3 atmoApply(vec3 col,vec3 cam,vec3 wp){ vec3 v=wp-cam; float l=length(v); vec3 d=v/max(l,1e-3); float H=1400.; float k=l*exp(-max(cam.y-440.,0.)/H); float dy=v.y/H; k*=abs(dy)<1e-3?1.:(1.-exp(-dy))/dy;
  vec3 T=exp(-k*vec3(3.2e-5,5.2e-5,9.5e-5)); d.y=max(d.y,.02); return col*T+atmoSky(normalize(d))*(1.-T); }
`;
