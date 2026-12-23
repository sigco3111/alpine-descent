# ALPINE DESCENT — engineering contract
Browser downhill-skateboarding game on a two-lane Swiss pass. Goal: the best-looking, best-feeling thing ever shipped in a browser tab.
Art direction: **photoreal-leaning late-summer golden afternoon in the high Alps** (reference: Furka/Grimsel pass; Forza Horizon colour, Alto's serenity). Crisp thin air, warm low sun, cool sky-filled shadows, saturated green alpine meadow, grey-violet granite, brilliant snowfields, turquoise lake. Natural, never neon; albedos physically plausible (grass ~.08-.2 linear, asphalt ~.06-.12, snow ~.85, rock ~.25).
Everything is made from scratch: NO downloaded/remote assets, models, fonts, textures or audio. Procedural geometry, canvas/GPU-generated textures, synthesized audio. Only runtime dependency: `three` 0.187 (+ its `three/addons`). WebGL2, GLSL. Do not install packages.

## Units & axes
Metres, seconds, radians. Y up. Three.js right-handed. **Every model's local forward is +Z, up +Y, so its RIGHT is -X.** Heading 0 = world -Z, + = turning right.
Road coords (s,d): s = metres from the summit, d = lateral metres, + = right of travel. `src/core/track.js` is the single source of truth: READ IT. Player's lane d∈(0,3.5) centre 1.75; oncoming d∈(-3.5,0) centre -1.75 (Swiss: drive on right). Road ends at halfWidth(s) (3.5, up to 4.6 in hairpins) + SHOULDER .9, barriers sit there. `track.barriers`, `track.ramps`, `track.sections` (gallery, bridge, village, finish), `track.zones` are shared data: road builds their visuals, physics collides with them.
Route: 8264 m, y 975→440, spans x ±1782, z ±1470. Sun direction (towards sun) `ctx.uniforms.uSunDir` = normalize(-.55,.42,-.25), fixed (~35° high; the first half of the run heads -Z with sun front-left, the second half heads -X almost into the sun: beautiful backlight, rim light, god rays, long shadows).

## Files & ownership
You edit ONLY `src/systems/<yours>/**` (index.js required, split into sensible files). src/core and main.js are owned by the lead: need a change → say so in your final report (or work around it). Others are editing their own systems at the same time; never touch or "fix" them, use `?only=`/`?skip=` to isolate.
`export async function create(ctx)` returns `{ update(dt, t, rawDt), ready?(ctx), resize?(w,h,dpr), ...public API }`. READ `src/main.js` for ctx, creation order, update order, player fields, URL params, and fallbacks. create() must yield (await a macrotask) if > 100 ms, and target < 2.5 s total.
Any public API another system uses goes both on your return value and, where listed below, on ctx.

| system | provides |
|---|---|
| lighting | sun DirectionalLight(s), cascaded shadows, sky dome, volumetric-look clouds, IBL (`scene.environment` generated from own sky), `ctx.atmo = { glsl, uniforms }` (GLSL string with `vec3 atmoSky(vec3 dir)`, `vec3 atmoApply(vec3 col, vec3 camPos, vec3 worldPos)`), `ctx.sun`, terrain heightfield ray-traced sun shadow / sky occlusion |
| terrain | `ctx.terrain = { heightAt(x,z), normalAt(x,z,out), slopeAt(x,z), biomeAt(x,z)->{grass,rock,snow,forest,scree} 0..1, heightTex, bounds:{minX,minZ,sizeX,sizeZ}, waterY, isWater(x,z) }` + terrain mesh, distant peaks, lake |
| road | asphalt, markings, barriers, kickers, gallery, bridge, signs, posts, finish gate |
| props | chalets, village, church, barns, fences, cable car, train, cows, boats, spectators, power lines, tarns, wayside shrines … pushes to `ctx.exclusions` |
| vegetation | grass, flowers, conifers, shrubs, scattered rocks |
| traffic | car/bus/truck/motorbike models + AI. `ctx.traffic = { vehicles: [{id,type,pos,quat,vel,speed,s,d,dir,half:{x,y,z}, center:Vector3, mesh, honking}], reset(), blast(vehicle) }` |
| physics | input + player physics + tricks + collision + scoring + game state/countdown/respawn/finish. `ctx.autopilot` support. |
| character | skater + board + procedural animation + ragdoll bail |
| camera | chase/cinematic camera, `ctx.cameraShake(amount)` |
| vfx | dust, sparks, smoke, skid marks, speed lines, leaves, butterflies, birds, pollen, snow glints |
| audio | everything synthesized: wheels, wind, cars w/ doppler, tricks, ambience, cowbells, music. `ctx.audio={setVolume,muted}` |
| ui | loader, menu, HUD, pause, settings, results |
| post | HDR pipeline, AO, SSR, GI, volumetric light, TAA, bloom, motion blur, DOF, grade, tonemap |

## Materials/rendering rules
- Opaque things use MeshStandardMaterial / MeshPhysicalMaterial, customised via `patchMaterial(mat, uniqueKey, fn)` from `src/core/patch.js` (never assign onBeforeCompile), keep three's standard chunks intact so cascaded shadows & lighting patches work. Custom ShaderMaterials only for unlit/sky/particles.
- **No per-material fog.** Aerial perspective is applied once in post from depth via ctx.atmo. Transparent/particle materials: `depthWrite:false`; output linear HDR.
- All shading linear HDR; sun light intensity ≈ 4–5 with warm tint, sky ambient via environment; `post` exposes and tonemaps. Emissive for sunlit-visible lights ≥ 5.
- Shadows: set castShadow/receiveShadow. For vertex-animated or alpha-tested casters give customDepthMaterial. Merge/instance aggressively. Shared budget at quality high: ≤ 900 draw calls main pass, ≤ 6M tris; 60 fps on an Apple M-series at ~1600x1000 @1.5 dpr. Your update() ≤ 1 ms JS (no per-frame allocations).
- Animate shaders with ctx.uniforms.uTime / uWind (share the uniform object by reference).
- Alpha-tested foliage: mips must preserve coverage. Texture anisotropy 8+.
- Read ctx.quality for scaling. Deterministic generation through src/core/rng.js.

## player (written by physics; read-only for others)
pos = point on ground under board centre (in the air: board centre minus wheel height), quat = board frame orientation (forward +Z) incl. slope/lean-free, vel, speed m/s (typical 12–25, max ~33 = 120 km/h), steer/lean −1..1 (+ right), crouch, tuck, braking, pushing (0..1 push-cycle phase when >0), slideAngle (rad, board yaw relative to travel), boardLocal/boardOffset = extra trick transform of the board relative to pos/quat, bodyYaw = rider spin beyond board, manual −1..1, trick {id,name,progress,...}, bail {t, cause, impulse:Vector3, point}.

## Bus events (ctx.bus.on/emit)
load{name,i,n} ready start countdown{n} go pause resume restart respawn{s} finish{time,score} | push ollie{power} land{impact,clean} trick:start{id,name} trick:land{id,name,points,mult,quality} trick:fail | slide:start slide:end{points} grind:start{type} grind:end{points} | nearmiss{dist,points,vehicle,side} corner{points,angle,name} combo{mult,pot,items} combo:bank{total} combo:lost score{total} | wallhit{impact,pos} bail{cause,impact,pos,vel} | honk{vehicle} zone{id,name} ramp{height} setting{key,value}

## Controls
W push / tuck (hold) · S brake/footbrake · A/D carve · Space hold=crouch, release=ollie · Shift = powerslide · Q / E = flip tricks (Q kickflip, E heelflip, with A/D/W/S modifiers for variants), hold in air for grabs · R respawn · C camera · P/Esc pause · M mute. Gamepad too.

## Testing (mandatory — look at your work!)
The dev server is ALREADY running on http://127.0.0.1:5173 (HMR off; don't start another, don't kill it). Use `node tools/shot.mjs` (usage at top of file) then Read the PNG. Save to `shots/<system>/`. Useful params: `auto=1` start & self-drive, `s=2500` start position, `roadview=s,d,h,ds,dd,dh` or `view=x,y,z,tx,ty,tz` fixed camera, `only=a,b`, `skip=x`, `q=high`, `freeze`. Many agents share the GPU: FPS numbers are noisy; measure cost relatively, don't run more than one browser at once, always let shot.mjs close it.
Iterate visually like an art director: several rounds from several angles, be brutally self-critical ("does this look like a 2024 console game or like a three.js demo?"), then fix. Zero console errors/warnings from your code. Don't stop at first working version.
Final report: ≤ 200 words: what exists, public API, known gaps, requests to other systems/lead.
