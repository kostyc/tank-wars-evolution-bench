# Tank Wars Evolution (2027) — Modern 3D Edition

A standalone, fully offline macOS Apple Silicon (`arm64`) turn-based artillery game built with **Three.js (WebGL2 PBR)**, **TypeScript**, **Vite**, and **Electron**. All 3D geometry, terrain textures, environment reflections, particle effects, and spatial audio are generated in code with zero external assets or network calls.

## How to Open the Packaged App on macOS (Apple Silicon)

1. Unzip `dist-mac/TankWarsEvolution-2027-mac-arm64.zip`.
2. Right-click (or Control-click) **`Tank Wars Evolution (2027).app`** and select **Open**.
3. Confirm **Open** in the macOS Gatekeeper dialog (required once because the app is unsigned).
4. Play fully offline with Wi-Fi turned off. No terminal, browser, or runtime install is needed.

## How to Build & Package

```bash
cd gemini-neon/era-2027-modern
npm install
npm run package:mac
```

This builds the production bundle and outputs:
- `dist-mac/Tank Wars Evolution (2027).app`
- `dist-mac/TankWarsEvolution-2027-mac-arm64.zip`

## Developer Mode, Tests & Headless Simulation

- **Dev server:** `npm run dev` (serves at `http://localhost:5173`)
- **Unit tests:** `npm test` (Vitest — covers physics, wind, terrain destruction, economy, and CPU aiming)
- **Headless 50-round 8-CPU simulation (CLI):** `npm run sim -- --seed=2027 --rounds=50`
- **Headless simulation (Browser):** open `http://localhost:5173/?sim=1&seed=2027&rounds=50`

## Stage 2027 Features

- **Full 3D PBR Rendering:** Three.js WebGL2 engine with physically based materials (`MeshStandardMaterial` / `MeshPhysicalMaterial`), procedural PMREM sky environment reflections, biome-tuned atmospheric sky domes, distant parallax mountains, and drifting 3D clouds.
- **Destructible 3D Terrain Surface:** Real-time sculpted 3D top ridge surface mesh paired with high-resolution procedural strata cross-sections, exact crater & digger-tunnel cutouts, falling dirt, and animated reflective ocean water on Islands maps.
- **Lighting, Shadows & Post-Processing:** Real-time directional sunlight with `PCFSoftShadowMap`, hemisphere bounce lighting, dynamic explosion point lights, `ACESFilmicToneMapping`, and `UnrealBloomPass`.
- **GPU Instanced Particle Systems:** Fireballs, sparks, wind-drifted smoke plumes, dirt/rock debris chunks, napalm flames, shockwave rings, and ambient wind motes.
- **Dynamic Camera & Kill-Shot Replay:** Spring-damped 3D camera that frames active tanks, tracks projectiles in flight, shakes on large blasts, and records/plays back the **Last Kill Shot** in 0.45x slow-motion (`R` key or auto-replay).
- **Spatial Procedural Web Audio:** Web Audio API synthesizer with stereo panning by world position, distance attenuation, dynamics compression, and procedural canyon convolution reverb.
- **Polished Retina-Sharp UI & Accessibility:** Glassmorphic tactical HUD, 3D-projected tank nameplates and floating damage numbers, **Colorblind-Safe Player Colors** (Okabe-Ito palette), **UI Scale** (`85%`–`130%`), **Reduced Motion**, and **Graphics Quality** presets (`Low`, `Medium` default, `High`).
- **Controller Support:** Full Gamepad API support alongside keyboard and mouse.

## Controls

### Keyboard & Mouse
| Key / Input | Action |
|-------------|--------|
| `Left` / `Right` | Adjust barrel angle (`Shift` for fine steps) |
| `Up` / `Down` | Adjust firing power (`Shift` for fine steps) |
| `Space` | Fire weapon |
| `Tab` or `Q` / `E` | Cycle weapons |
| `A` / `D` | Move tank (burns fuel) |
| `S` | Raise best owned shield (free action before firing) |
| `T` | Fire Tracer preview arc (free action) |
| `R` | Watch Last Kill-Shot Replay |
| `P` | Pause / Resume |
| `H` | Open / close Help screen |
| `Esc` | Menu / Close modal / Skip replay |
| `Enter` | Confirm in menus and shop |
| `F` or `Cmd+Ctrl+F` | Toggle Fullscreen |
| `Cmd+Q` | Quit |
| Mouse drag on canvas | Aim angle and power directly |

### Gamepad (Gamepad API)
| Control | Action |
|---------|--------|
| Left Stick / D-Pad | Aim angle & power (hold `LT` / `L2` for fine steps) |
| Right Stick Left/Right | Move tank |
| `A` / `RT` | Fire / Confirm |
| `LB` / `RB` | Cycle weapons |
| `Y` / `X` | Raise Shield / Fire Tracer |
| `R3` | Kill-Shot Replay |
| `Start` / `Back` | Pause / Help |

## Open-Source Libraries & Licenses

| Library | Purpose | License |
|---------|---------|---------|
| `three` (`^0.172.0`) | 3D WebGL2 PBR rendering & post-processing | MIT |
| `electron` (`28.3.3` via `@electron/packager`) | Standalone macOS arm64 desktop wrapper | MIT |
| `vite` (`^6.1.0`) | Production bundling & dev server | MIT |
| `typescript` (`^5.7.3`) | Type-safe source compilation | Apache-2.0 |
| `vitest` (`^3.0.5`) | Unit test runner | MIT |
| `tsx` (`^4.19.2`) | TypeScript runner for headless CLI simulation | MIT |
