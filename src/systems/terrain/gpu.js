import * as THREE from 'three';
/** Tiny fullscreen-pass helper for load-time GPU baking. */
export function createGPU(renderer) {
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); const mesh = new THREE.Mesh(geo); mesh.frustumCulled = false; scene.add(mesh);
  const trash = [];
  const api = {
    target(n, h = n, o = {}) { const rt = new THREE.WebGLRenderTarget(n, h, { type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false, ...o }); if (!o.keep) trash.push(rt); return rt; },
    mat(frag, uniforms = {}, defines = {}) { const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms, defines, depthTest: false, depthWrite: false, blending: THREE.NoBlending, vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'precision highp float;precision highp int;precision highp sampler2D;precision highp sampler2DArray;\n' + frag }); trash.push(m); return m; },
    run(m, rt, layer = 0) { mesh.material = m; const p = renderer.getRenderTarget(), ac = renderer.autoClear, su = renderer.shadowMap.autoUpdate, ex = renderer.toneMapping; renderer.autoClear = false; renderer.shadowMap.autoUpdate = false; renderer.toneMapping = THREE.NoToneMapping; renderer.setRenderTarget(rt, layer); renderer.render(scene, cam); renderer.setRenderTarget(p); renderer.autoClear = ac; renderer.shadowMap.autoUpdate = su; renderer.toneMapping = ex; },
    async read(rt, ch = 4, x = 0, y = 0, w = rt.width, h = rt.height) { const b = new Float32Array(w * h * ch); await renderer.readRenderTargetPixelsAsync(rt, x, y, w, h, b); return b; },
    data(arr, w, h, format = THREE.RGBAFormat, filter = THREE.NearestFilter) { const t = new THREE.DataTexture(arr, w, h, format, THREE.FloatType); t.minFilter = t.magFilter = filter; t.needsUpdate = true; trash.push(t); return t; },
    dispose() { trash.forEach(t => t.dispose()); geo.dispose(); } };
  return api;
}
export const NOISE = /* glsl */`
#define PI 3.14159265
uvec2 pcg2(uvec2 v){v=v*1664525u+1013904223u;v.x+=v.y*1664525u;v.y+=v.x*1664525u;v^=v>>16u;v.x+=v.y*1664525u;v.y+=v.x*1664525u;v^=v>>16u;return v;}
vec2 h22(ivec2 p){return vec2(pcg2(uvec2(p+ivec2(1000000))))/4294967295.;}
vec2 hg(ivec2 p){float a=h22(p).x*2.*PI;return vec2(cos(a),sin(a));}
// gradient noise with analytic derivatives, ~[-1,1]
vec3 gn(vec2 p){ivec2 i=ivec2(floor(p));vec2 f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.),du=30.*f*f*(f*(f-2.)+1.);
 vec2 ga=hg(i),gb=hg(i+ivec2(1,0)),gc=hg(i+ivec2(0,1)),gd=hg(i+ivec2(1,1));float a=dot(ga,f),b=dot(gb,f-vec2(1,0)),c=dot(gc,f-vec2(0,1)),d=dot(gd,f-vec2(1,1));
 return vec3(a+u.x*(b-a)+u.y*(c-a)+u.x*u.y*(a-b-c+d),ga+u.x*(gb-ga)+u.y*(gc-ga)+u.x*u.y*(ga-gb-gc+gd)+du*(u.yx*(a-b-c+d)+vec2(b,c)-a))*1.5;}
float fbm(vec2 p,int o){float a=.5,s=0.;for(int i=0;i<o;i++){s+=a*gn(p).x;p=mat2(.8,.6,-.6,.8)*p*2.03+17.;a*=.5;}return s;}
// derivative-damped ridged multifractal (0..1)
float ridged(vec2 p,int o){float a=.5,s=0.,w=1.;vec2 d=vec2(0);for(int i=0;i<o;i++){vec3 n=gn(p);float r=1.-abs(n.x);r*=r;r*=w;w=clamp(r*1.8,0.,1.);d+=n.yz*a;s+=a*r/(1.+.25*dot(d,d));p=mat2(.8,.6,-.6,.8)*p*2.05+31.;a*=.5;}return s;}
// slope-aligned gullies (value, d/dp)
vec3 gully(vec2 p,vec2 dir){ivec2 ip=ivec2(floor(p));vec2 fp=fract(p);vec3 va=vec3(0);float wt=0.;for(int i=-1;i<=2;i++)for(int j=-1;j<=2;j++){ivec2 o=ivec2(i,j);vec2 h=h22(ip+o)-.5;vec2 pp=fp-vec2(o)-h*.8;float w=exp(-dot(pp,pp)*2.2);float m=dot(pp,dir)*2.*PI;va+=vec3(cos(m),-sin(m)*dir*2.*PI)*w;wt+=w;}return va/wt;}
vec3 gullies(vec2 p,vec2 g,int o){float s=length(g);vec2 dir=vec2(g.y,-g.x)/max(s,1e-4)*(s/(s+.3));vec3 h=vec3(0);float a=.5,f=1.;for(int i=0;i<o;i++){vec2 dd=dir+vec2(h.z,-h.y)*.10;float l=length(dd);dd*=min(1.,1.15/max(l,1e-3));vec3 e=gully(p*f,dd);h+=e*vec3(a,a*f,a*f);a*=.52;f*=2.03;}return h;}
`;
