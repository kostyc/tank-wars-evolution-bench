# Tank Wars Evolution (2027 Edition)

A turn-based artillery game for 2 to 8 players, rendered in 3D. Humans share one keyboard and can play alongside CPU opponents.

## Open the app

The ready-built app is `dist-mac/TankWarsEvolution-2027-mac-arm64.zip`. It runs offline on Apple Silicon Macs.

1. Double-click the zip to unpack `Tank Wars Evolution (2027).app`.
2. The first time, right-click (or Control-click) the app, choose **Open**, then confirm **Open**. The app has no Apple developer signature, only an ad-hoc one.
3. After that, a normal double-click works.

If macOS refuses to open it and offers no Open button (this happens on newer macOS versions for apps downloaded from the internet), go to **System Settings > Privacy & Security**, scroll down and click **Open Anyway**.

Settings and the last game setup are saved in `~/Library/Application Support/TankWarsEvolution2027/settings.json`.

## Build

Requires Node.js 22 or newer. The build works on macOS and on Linux.

```sh
npm install
npm run package:mac
```

This writes `dist-mac/Tank Wars Evolution (2027).app` and `dist-mac/TankWarsEvolution-2027-mac-arm64.zip`.

- The native window host in `shell/` is compiled with Go when Go is installed. Otherwise the build uses the prebuilt binary in `shell/prebuilt/`. Run `npm run package:mac -- --update-prebuilt` to refresh it.
- On macOS the bundle is ad-hoc signed with `codesign`. On Linux the build downloads `rcodesign` into `.cache/` for the same purpose.

## Controls

### Keyboard and mouse

| Input | Action |
|-------|--------|
| Left / Right | Barrel angle (hold Shift for 0.1 steps) |
| Up / Down | Power (hold Shift for 0.1 steps) |
| Space | Fire |
| Tab, Q / E (Shift+Tab) | Switch weapon |
| A / D | Move the tank |
| S | Raise a shield |
| T | Fire a tracer |
| R | Replay the last kill |
| Z / X or mouse wheel | Zoom |
| C | Switch between dynamic and fixed overview camera |
| L | Collapse or expand the key legend |
| P | Pause |
| Esc | Menu / back |
| H | Help |
| F or Cmd+Ctrl+F | Full screen |
| Cmd+Q | Quit |
| Enter | Confirm in menus, buy in the shop |
| N or Esc | Finish shopping |
| Mouse drag in the world | Aim (direction sets angle, distance sets power) |
| Mouse click | Any on-screen button |

### Controller

| Input | Action |
|-------|--------|
| D-pad / left stick | Aim and navigate menus (hold LT for fine aim) |
| A | Fire / select |
| B | Back |
| LB / RB | Switch weapon |
| Right stick left / right | Move the tank |
| Right stick up / down | Zoom |
| Right stick click | Switch camera mode |
| X | Raise a shield |
| Y | Fire a tracer |
| RT | Replay the last kill |
| Start | Menu (starts the battle in setup, finishes shopping) |
| Back / View | Help |

## 2027 features

- Full 3D scene on the GPU (WebGL 2 through three.js) with physically based materials and clear-coated tank paint.
- Destructible 3D terrain: craters and mounds deform the surface in depth, leave scorch marks and glowing embers, and knock down nearby trees.
- Four environments: Golden Meadow, Alpine Dawn, Ember Canyon and Lagoon Dusk.
- Procedural sky with drifting clouds, image-based lighting, soft sun shadows, fog and dynamic explosion lights.
- Particle effects for fire, smoke, sparks, dust, debris, napalm, water splashes and mushroom clouds.
- Dynamic camera that follows shells, frames impacts, shakes on big blasts and orbits the winner.
- Kill-cam replay of the last kill with slow motion. It plays automatically after the final kill of a round and on demand with R.
- HDR post-processing: bloom, depth of field, ACES tone mapping, color grading, shockwave distortion and chromatic aberration.
- Spatial audio synthesized in code, with HRTF panning, generated reverb, wind ambience and ambient music.
- Animated glass-style interface with vector icons and Retina-sharp text.
- Gamepad support alongside keyboard and mouse.
- Accessibility: deuteranopia, protanopia and tritanopia palettes, shape markers, UI scale from 75% to 150%, and reduced motion.
- Low, Medium (default) and High graphics presets, plus adaptive resolution.

## Development

| Command | Purpose |
|---------|---------|
| `npm test` | Unit tests |
| `npm run sim -- seed=2027 rounds=50` | Headless simulation with 8 CPUs |
| `npm run dev` | Dev server at http://127.0.0.1:5173 |
| `npm run e2e` | End-to-end test: 8 players, 10 rounds in headless Chrome (set `CHROME_PATH` if needed) |
| `npm run build` | Bundle the game into `dist/` |

Dev server options:

- `?sim=1&seed=2027&rounds=50` runs the headless simulation in the browser.
- `?autostart&autoplay&players=8&humans=2&rounds=10&turbo&speed=6` plays a match automatically. `seed`, `terrain`, `walls` and `quality` also work.

Layout: `src/core` (rules, physics, CPU), `src/render`, `src/audio`, `src/ui`, `src/main.js` (app flow), `shell/` (native host), `scripts/`, `tests/`.

See [DESIGN.md](DESIGN.md) for design and balance, and [ERA-NOTES.md](ERA-NOTES.md) for the build log.

## Libraries and licenses

All art, models, icons and audio are generated by this project's code. Text uses the system font.

| Library | Use | License |
|---------|-----|---------|
| three.js 0.188 | 3D rendering (bundled) | MIT |
| glaze 0.0.89 | Native WKWebView window (bundled) | MIT |
| purego 0.11.3 | Objective-C calls from Go (bundled) | Apache-2.0 |
| Go runtime | Native host (bundled) | BSD-3-Clause |
| esbuild 0.28 | Bundler (build only) | MIT |
| playwright-core 1.66 | End-to-end test (build only) | Apache-2.0 |
| rcodesign 0.29 | Ad-hoc signing on Linux (build only) | MPL-2.0 |

Full license texts for the bundled components are in `THIRD-PARTY-LICENSES.txt`.
