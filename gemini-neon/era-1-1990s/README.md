# Tank Wars Evolution — Era 1 (1990s)

A standalone, 100% offline macOS turn-based artillery game in the spirit of 1990s DOS VGA tank games. Built with original code, pixel-art canvas rendering, and synthesized square-wave/noise audio.

## Building and Opening on macOS

### Build from source
```bash
cd gemini-neon/era-1-1990s
npm install
npm run package:mac
```
This builds the production bundle and outputs:
- `dist-mac/Tank Wars Evolution (1990s).app` (Apple Silicon `arm64` standalone `.app`)
- `dist-mac/TankWarsEvolution-1990s-mac-arm64.zip` (zipped copy preserving macOS symlinks)

### Opening the app the first time (macOS)
1. Unzip `dist-mac/TankWarsEvolution-1990s-mac-arm64.zip` to extract `Tank Wars Evolution (1990s).app`.
2. Because the app is unsigned (no Apple Developer account required), **right-click** (or Control-click) `Tank Wars Evolution (1990s).app` and choose **Open**, then click **Open** in the Gatekeeper dialog.
3. After the first launch, you can open it normally by double-clicking it. No terminal, dev server, browser, internet connection, or installed runtime is required.

## Developer Commands

- `npm run dev` — Start Vite dev server at `http://127.0.0.1:5173`
- `npm run build` — TypeScript type-check (`tsc --noEmit`) and production Vite build
- `npm test` — Run Vitest unit tests (physics, wind, walls, terrain destruction, economy, shields, CPU aiming)
- `npm run sim` — Run 50-round headless 8-CPU simulation (`npm run sim -- --seed=1990 --rounds=50`). Browser mode also supports `?sim=1&seed=1990&rounds=50`.
- `npm run package:mac` — Cross-package the macOS `arm64` `.app` and `.zip`

## Controls

Every action works from the keyboard alone; mouse controls (clicking HUD buttons and dragging on the playfield to aim) are optional. A collapsible key legend is always visible during play.

| Key | Action |
|-----|--------|
| `Left` / `Right` | Adjust barrel angle (`Shift` for fine 0.5° steps) |
| `Up` / `Down` | Adjust power (`Shift` for fine 0.5 steps) |
| `Space` | Fire active weapon |
| `Tab` or `Q` / `E` | Switch weapon |
| `A` / `D` | Move tank (burns Fuel) |
| `S` | Raise best owned shield (free action before firing) |
| `T` | Fire Tracer preview arc (free action, no damage) |
| `P` | Pause / Resume |
| `H` | Open / Close full Help & Field Manual |
| `F` or `Cmd+Ctrl+F` | Toggle Fullscreen |
| `Esc` | Open Menu / Close Dialog / Done Shopping |
| `Enter` | Confirm in menus and shop |
| `Cmd+Q` | Quit application (macOS) |

## Era 1 (1990s) Features

- **Crisp 640×480 VGA Pixel Canvas** scaled with nearest-neighbor (`image-rendering: pixelated`), banded dithered skies, limited <64-color palette, and a custom 5×7 pixel bitmap font.
- **Text-Mode DOS Menus & Armory Shop** with double-line cyan borders, keyboard-first navigation, and clickable buttons.
- **Synthesized 1990s Audio** via Web Audio API: square-wave PC-speaker beeps, sweeps, and LFSR noise explosions (zero external audio files).
- **Complete Core Gameplay**: 2–8 players (Human hot-seat & CPU), 5 named CPU presets + custom 1–5 Intelligence/Skill/Aggression, 14 weapons, 9 defense/utility items, 4 terrain types (+ Random) with destructible craters, Digger tunnels, falling dirt, and lethal Islands water, 4 wall modes (+ Random), deterministic seeded PRNG, optional turn timer, and local settings persistence in the app's own data folder.

## Open-Source Libraries & Licenses

| Library | Role | License |
|---------|------|---------|
| Electron (`28.3.3` macOS arm64 runtime) | Standalone desktop window & local storage IPC | MIT |
| `@electron/packager` | Cross-platform macOS `.app` bundling | BSD-2-Clause |
| Vite | Production web asset bundler & dev server | MIT |
| TypeScript | Static type checking & compilation | Apache-2.0 |
| Vitest | Unit test runner | MIT |
| `tsx` | TypeScript runner for headless CLI simulation | MIT |
