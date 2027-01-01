# Tank Wars Evolution — 1990s Era

Turn-based artillery for macOS (Apple Silicon), styled like a 1990s DOS game (640×480 pixel canvas, EGA palette, square-wave audio).

## Build (macOS arm64)

```bash
cd composer-2.5/era-1-1990s
npm ci
npm run package:mac
```

Output:

- `dist-mac/mac-arm64/Tank Wars Evolution (1990s).app`
- `dist-mac/TankWarsEvolution-1990s-mac-arm64.zip`

The app is **unsigned**. First launch: right-click the app → **Open** → **Open** again. No network required.

### Cross-build from Linux

`npm run package:mac` can produce the arm64 `.app` zip from Linux for CI; only opening the app on a real Mac is validated on hardware.

## Development

```bash
npm run dev          # Vite dev server — open http://localhost:5173
npm test             # Vitest unit tests
npm run sim          # Headless 50-round CPU sim (--seed= --rounds=)
npm run dev:match    # Headless 10-round 8-player QA
```

Browser sim: `http://localhost:5173/?sim=1&seed=bench-seed&rounds=50`

## Controls

| Key | Action |
|-----|--------|
| ← / → | Barrel angle (Shift = fine) |
| ↑ / ↓ | Power (Shift = fine) |
| Space | Fire |
| Q / E or Tab | Cycle weapon |
| A / D | Move tank |
| S | Raise shield |
| T | Tracer round |
| P | Pause |
| H | Help overlay |
| Esc | Menu |
| F | Full screen |
| Cmd+Ctrl+F | Full screen (Electron) |
| Cmd+Q | Quit (Electron) |

Mouse: optional buttons on HUD (keyboard covers all actions).

## Era features (1990s)

- Low-res 640×480 canvas, integer scaling, crisp pixels
- 16-color EGA-style palette
- Bitmap-style glyph font
- Web Audio square-wave bleeps
- Text-mode setup and shop menus

Gameplay includes all 14 weapons, shields/utilities, shop, CPU presets (Rookie → Ace), walls, terrain types, seeds, 2–8 players.

## Libraries

| Library | License | Use |
|---------|---------|-----|
| [Vite](https://vitejs.dev/) | MIT | Web build |
| [Electron](https://www.electronjs.org/) | MIT | macOS app shell |
| [electron-builder](https://www.electron.build/) | MIT | Packaging |
| [Vitest](https://vitest.dev/) | MIT | Tests |
| [TypeScript](https://www.typescriptlang.org/) | Apache-2.0 | Language |

Game code is original; no Scorched Earth / Tank Wars assets.