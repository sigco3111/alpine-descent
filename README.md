# Alpine Descent

**[▶ Play it in your browser](https://parik36.github.io/alpine-descent/)** (desktop with a keyboard or gamepad; a decent GPU helps)

> **This game was 100% vibe coded.** One prompt went into Claude Code, a swarm of AI agents built it, and no human wrote or edited a line of the code. The prompt is in [PROMPT.md](PROMPT.md).

Downhill skateboarding on a two-lane Swiss mountain pass: 8.1 km from the summit through hairpins, a cliffside gallery, a stone viaduct, forest, meadows and a village, down to a turquoise lake. Dodge oncoming traffic, take steep turns fast, land tricks and bank the combo before you crash.

![Passing a bus in the forest](docs/bus.jpg)

| | |
|---|---|
| ![Summit](docs/summit.jpg) | ![Village](docs/village.jpg) |
| ![Wet forest road](docs/forest.jpg) | ![Cliff gallery](docs/gallery.jpg) |

## Controls

| Key | Action |
|---|---|
| W / S | Push and tuck / brake |
| A / D | Carve; spin in the air |
| Space | Hold, then release to ollie |
| Q / E | Kickflip / heelflip. Add a direction for variants, hold in the air for grabs |
| Shift + A/D | Powerslide |
| R / C / P / M | Respawn / camera / pause / mute |

If it runs slowly, lower the quality in Settings.

## How it was vibe coded

1. The [initial prompt](PROMPT.md) went to Claude Opus 5.6 in Claude Code.
2. It designed the route, wrote a shared [engineering contract](CONTRACT.md), and launched 12 subagents in parallel: lighting, post-processing, terrain, road, vegetation, props, traffic, physics, character, camera and effects, audio, and UI.
3. The agents checked their own work with screenshots and simulations. Two more did a gameplay pass and a GPU performance pass.

Everything is generated in code: no downloaded models, textures, fonts or audio files. The only runtime dependency is [three.js](https://threejs.org).

About the "ray tracing": browsers don't expose ray-tracing hardware. Mountain shadows, wet-road reflections and contact shadows trace rays in shaders, and bounce light is a screen-space approximation.

## Run it locally

```sh
npm install
npm run dev     # http://127.0.0.1:5173
npm run build   # static site in dist/
```

Handy URL parameters: `?auto=1` lets the autopilot ride, `&s=3800` starts further down the road (metres), `?fps` shows a frame counter.

## License

[MIT](LICENSE)
