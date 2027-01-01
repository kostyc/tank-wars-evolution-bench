# Tank Wars Evolution — 2027 Modern Graphics

Turn-based artillery for macOS (Apple Silicon). Electron shell with **Three.js** 3D presentation, post-processing, particles, spatial audio, gamepad support, and accessibility options. Gameplay rules match the master benchmark spec.

## Build (macOS `.app`)

```bash
npm ci
npm run package:mac
```

Outputs:

- `dist-mac/mac-arm64/Tank Wars Evolution (2027 Modern).app`
- `dist-mac/TankWarsEvolution-2027-modern-mac-arm64.zip` (arm64, unsigned)

**First open (unsigned):** right-click the app → **Open** → confirm. **Cmd+Q** quits. **F** or **Cmd+Ctrl+F** toggles full screen.

On Linux CI we cross-package the arm64 zip; final double-click smoke test needs a real Mac with Wi‑Fi off.

## Develop on Linux / macOS

```bash
npm run dev          # Vite dev server
npm test             # Vitest (physics, terrain, economy, CPU aim)
npm run sim          # Headless 50-round CPU sim
npm run dev:match    # Headless 10-round 8-player QA
```

Browser sim: `http://localhost:5173/?sim=1&seed=bench-seed&rounds=50`

## Controls

Keyboard (legend on screen, **H** for help):

| Keys | Action |
|------|--------|
| ← / → | Barrel angle (Shift = fine) |
| ↑ / ↓ | Power (Shift = fine) |
| Space | Fire |
| A / D | Move tank |
| Q / E / Tab | Cycle weapon |
| S | Raise shield |
| T | Tracer |
| P | Pause |
| Esc | Main menu |

**Gamepad:** left stick aim, RT/LT power, **A** fire, bumpers change weapon, **X** shield, **Y** tracer.

Setup screen adds **graphics quality** (Low/Medium/High), **colorblind palette**, **UI scale**, and **reduced motion**.

## Era features (2027)

- Full **3D** battle view: destructible heightfield terrain, PBR materials, shadows
- **Bloom** + ACES tone mapping; optional heavier bloom on High
- GPU **particles** (explosions, dirt), napalm glow meshes
- **Dynamic camera** (shell follow, impact shake, kill-shot replay)
- **Spatial** procedural audio
- Polished **HTML HUD** and animated setup UI (Retina-friendly)

## Libraries

| Library | License | Use |
|---------|---------|-----|
| [Electron](https://www.electronjs.org/) | MIT | macOS `.app` shell |
| [Three.js](https://threejs.org/) | MIT | WebGL 3D rendering & post-processing |
| [Vite](https://vitejs.dev/) | MIT | Dev/build |
| [Vitest](https://vitest.dev/) | MIT | Unit tests |
| [TypeScript](https://www.typescriptlang.org/) | Apache-2.0 | Language |

See `DESIGN.md` for balance tables and CPU logic.