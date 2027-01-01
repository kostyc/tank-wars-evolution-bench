# Tank Wars Evolution (2027)

Standalone Mac artillery game. This folder is the Stage 2027 modern build.

## Play on a Mac

1. Unzip `dist-mac/TankWarsEvolution-2027-mac-arm64.zip`.
2. The archive contains `Tank Wars Evolution (2027).app` (Apple Silicon / arm64).
3. The app is unsigned. First launch: right-click the app, choose **Open**, then confirm.
4. No Terminal, browser, internet, or extra runtime is required. Wi-Fi can stay off.
5. `Cmd+Q` quits. `F` or `Cmd+Ctrl+F` toggles full screen.

## Build the Mac app

From this folder, on any machine with Node 20+:

```bash
npm install
npm run package:mac
```

That writes:

- `dist-mac/Tank Wars Evolution (2027).app`
- `dist-mac/TankWarsEvolution-2027-mac-arm64.zip`

The packager downloads the official Electron darwin-arm64 runtime and wraps this game. Cross-building from Linux is supported.

## Developer mode (Linux or Mac)

```bash
npm install
npm start              # Electron window
npm test               # unit tests
npm run sim -- --seed=1990 --rounds=50
npm run playtest       # 8 mixed players, 10 rounds, shop after each
```

Browser dev server (optional):

```bash
python3 -m http.server 8765 --directory src
```

Then open `http://127.0.0.1:8765/index.html`. Add `?sim=1&seed=1990&rounds=50` for a headless sim page, or `?autoplay=1&players=8&rounds=10&seed=1990` to auto-play a mixed match.

## Controls

A key legend stays on screen during play (`` ` `` collapses it). **H** opens the full help screen.

| Key | Action |
|-----|--------|
| Left / Right | Barrel angle (hold Shift for fine steps) |
| Up / Down | Power (hold Shift for fine steps) |
| Space | Fire |
| Tab or Q / E | Switch weapon |
| A / D | Move (burns fuel) |
| S | Raise / cycle shield |
| T | Tracer preview shot |
| P | Pause |
| Esc | Menu |
| Enter | Confirm in menus and the shop |
| H | Help |
| F or Cmd+Ctrl+F | Full screen |
| Cmd+Q | Quit |

Mouse is optional: click menus, drag on the battlefield to aim. Every action also works from the keyboard.

Gamepad (optional): left stick moves, right stick aims, A fires, X fires a tracer, B cycles shield, Y or RB / LB cycle weapons, Start pauses, Back/Select opens help.

## Era features (2027)

- Full 3D battlefield with GPU rendering (Three.js / WebGL)
- Physically based tank, dirt, and water materials
- Destructible 3D terrain surface rebuilt from the live dirt bitmap
- Directional sun, hemisphere fill, and shadows
- Particle bursts for explosions, smoke, fire, and dirt
- Dynamic camera that follows the shell, zooms on impact, and shakes on big blasts
- Replay of the last kill shot
- Bloom, ACES tone mapping, and depth of field on High
- Spatial synthesized audio (HRTF panners, no samples)
- Animated HTML UI with sharp system text
- Graphics quality: Low, Medium (default), High
- Accessibility: colorblind-safe player colors, UI scale, reduced motion
- Same gameplay as Stage 1: 2–8 players, 14 weapons, shields and utility items, CPU Intelligence / Skill / Aggression, destructible terrain, wind, walls, seed

## Libraries

| Library | License | Use |
|---------|---------|-----|
| [Electron](https://www.electronjs.org/) 33 | MIT | Standalone macOS window and local save folder |
| [Three.js](https://threejs.org/) 0.170 | MIT | WebGL renderer, PBR materials, shadows, post-processing |

No third-party art or audio. Terrain, tanks, particles, and sound are generated in code.

## Settings

Last match setup, graphics quality, UI scale, colorblind colors, reduced motion, and mute are saved in the app's own data folder (`settings.json` under Electron `userData`). Nothing is sent over the network.
