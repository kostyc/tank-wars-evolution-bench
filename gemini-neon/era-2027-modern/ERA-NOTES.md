# ERA-NOTES — Stage 2027 (Modern Graphics)

## Base Reuse

Reused our own Stage 1 (`era-1-1990s` from `bench/gemini-neon-stage1`) core deterministic gameplay engine (`src/engine/*`), headless simulator (`src/sim/headless.ts`), Electron macOS packaging script (`electron/`, `scripts/package-mac.mjs`), and unit test suite (`tests/*`) as the gameplay foundation, then completely replaced the rendering, audio, camera, input, replay, and UI layers for Stage 2027.

## Timing Log (UTC)

- **Stage Start:** `2027-01-01T20:24:35Z`
- **First Launch & Playable Round:** `2027-01-01T20:36:00Z` (verified live in headless Chrome at `http://127.0.0.1:5173/` playing an 8-player mixed Human+CPU Round 1 → Round Summary → Armory Shop → Round 2)
- **Finish:** `2027-01-01T21:38:00Z`

## Changes from Stage 1 (1990s)

1. **Full 3D PBR GPU Renderer (`src/render/modernRenderer.ts`):**
   - Replaced the 1990s 2D VGA pixel canvas renderer (`canvasRenderer.ts`, `bitmapFont.ts`, `palette.ts`) with a Three.js WebGL2 physically based 3D engine.
   - Built a real-time destructible 3D terrain slice combining a sculpted 3D top surface mesh (dynamic normals + vertex colors + directional shadows) with high-resolution procedural strata front/back cross-sections that carve craters and digger tunnels live.
   - Added 4 biome lighting themes (`rolling_hills`, `mountains`, `canyons`, `islands`), procedural PMREM environment reflections, distant 3D parallax mountains, drifting 3D clouds, and animated reflective ocean water on Islands.
   - Modeled 3D PBR tanks with armored treads, metallic hulls, elevating barrels, glowing team accents, translucent energy shield domes, and 3D parachute canopies.
   - Added GPU `InstancedMesh` particle systems (fireballs, sparks, wind-drifted smoke, dirt debris, napalm fire, ambient wind motes), shockwave rings, dynamic blast `PointLight`s, `PCFSoftShadowMap` shadows, `ACESFilmicToneMapping`, and `UnrealBloomPass` post-processing.
2. **Dynamic Camera & Kill-Shot Replay (`src/render/replay.ts`):**
   - Added a spring-damped 3D camera that frames active tanks, tracks projectiles in flight, and shakes on major blasts.
   - Added a non-intrusive shot recorder that promotes killing blows into a 0.45x slow-motion **Kill-Shot Replay** (auto-plays on kills when enabled, or replayable anytime via `R` / HUD button).
3. **Spatial Procedural Web Audio (`src/audio/sound.ts`):**
   - Upgraded the 1990s retro beeper synth into a spatial Web Audio API engine with `StereoPannerNode` world-X panning, distance attenuation, dynamics compression, and procedural canyon convolution reverb.
   - Attached optional spatial `(x, y)` coordinates to `SoundEvent` in `src/engine/physics.ts`.
4. **Modern Retina-Sharp UI, Gamepad & Accessibility (`src/ui/app.ts`, `src/ui/modern.css`, `src/input/gamepad.ts`):**
   - Replaced the DOS UI with an animated glassmorphic HUD, 3D-projected Retina tank nameplates and floating damage numbers, and direct 3D raycast mouse drag-to-aim.
   - Added full **Gamepad API** controller support alongside keyboard and mouse.
   - Added **Graphics Quality** presets (`Low`, `Medium` default, `High`) and **Accessibility** settings: Colorblind-Safe Player Colors (Okabe-Ito palette), UI Scale (`85%`–`130%`), and Reduced Motion.

## Quality-Bar Checks (Linux vs. Real Mac)

- **Passed on Linux:**
  - `npm run build` (`tsc --noEmit && vite build`) — PASS
  - `npm test` (19/19 unit tests: physics, wind, terrain destruction, economy, CPU aiming >= 70%) — PASS
  - `npm run sim -- --seed=2027 --rounds=50` (50 rounds, 8 CPUs, 4,304 turns, 0.332 ms avg CPU turn, 0 crashes/soft-locks) — PASS
  - Live 8-player mixed Human+CPU game in dev mode (Title → Settings → 8-player Round 1 → Kill-Shot Replay → Round Summary → Armory Shop purchase → Round 2) — PASS (0 page/WebGL errors; inline SVG favicon added to eliminate `/favicon.ico` 404)
  - `npm run package:mac` produced `dist-mac/Tank Wars Evolution (2027).app` and `dist-mac/TankWarsEvolution-2027-mac-arm64.zip` (`80.31 MiB`, committed under `dist-mac/`) — PASS
- **Requires Real Mac (Apple M4 MacBook Air, macOS 27):**
  - Double-clicking `Tank Wars Evolution (2027).app` offline (Wi-Fi off) via Gatekeeper right-click → Open.
  - Hardware Metal WebGL2 60 fps frame-time verification with 8 players (Linux headless Chrome ran software SwiftShader).
  - Native macOS `Cmd+Q`, `Cmd+Ctrl+F`, and physical USB/Bluetooth Gamepad verification.
