# Tank Wars Evolution (1990s)

A turn-based artillery game for 2 to 8 players, styled like an early-1990s DOS game. It runs offline as a standalone Apple Silicon Mac app.

## Open the app

1. Double-click `dist-mac/TankWarsEvolution-1990s-mac-arm64.zip` to unzip it.
2. The first time, right-click (or Control-click) **Tank Wars Evolution (1990s).app** and choose **Open**, then **Open** again. After that a normal double-click works.

The app is ad-hoc signed and has no Apple developer signature. If your macOS version doesn't offer **Open** in that dialog, try to open the app once, then go to **System Settings > Privacy & Security** and click **Open Anyway**. As a last resort, run this in Terminal from the folder that holds the app:

```sh
xattr -dr com.apple.quarantine "Tank Wars Evolution (1990s).app"
```

To start quickly, press **Enter** twice on the title screen.

## Build

You need Node.js 18 or newer. There are no packages to install.

```sh
npm run package:mac
```

This writes `dist-mac/Tank Wars Evolution (1990s).app` and `dist-mac/TankWarsEvolution-1990s-mac-arm64.zip`. It works on macOS and on Linux.

The small native window host (`mac/host.c`) ships prebuilt in `mac/prebuilt/`, so no compiler is needed. If `mac/host.c` changes, or you set `REBUILD_HOST=1`, the script recompiles it with `cc` on macOS or with Zig on Linux (`ZIG=/path/to/zig`). On macOS the bundle is sealed with `codesign`; on Linux `rcodesign` is used for that if it is installed.

## Developer mode

| Command | What it does |
|---|---|
| `npm run dev` | Serves the game at http://127.0.0.1:8080 for browser testing |
| `npm test` | Runs the unit tests |
| `npm run sim -- --seed=1990 --rounds=50` | Headless 8-CPU simulation. Also accepts `--players`, `--walls`, `--terrain`, `--quiet=1` |
| `npm run build` | Writes the single-file build to `build/index.html` |
| `npm run e2e` | Drives the UI in headless Chrome through an 8-player, 10-round match (Node 22+, set `CHROME` if needed) |

Dev server query options: `?sim=1&seed=1990&rounds=50` prints a simulation, and `?autoplay=1&turbo=10&rounds=10` plays a mixed match automatically.

## Controls

| Key | Action |
|---|---|
| Left / Right | Barrel angle (hold Shift for 0.1° steps) |
| Up / Down | Power (hold Shift for 0.1 steps) |
| Space | Fire |
| Tab, E / Q (or Shift+Tab) | Next / previous weapon |
| W | Weapon list |
| A / D | Drive left / right |
| S | Raise your best shield |
| T | Fire a tracer |
| P | Pause |
| Esc | Game menu |
| H | Help |
| L | Collapse or expand the key legend |
| N | Show or hide tank names |
| M | Mute |
| 1 2 3 4 | Game speed 1x, 2x, 4x, 8x |
| F or Cmd+Ctrl+F | Full screen |
| Cmd+Q | Quit |
| Enter | Confirm in menus and the shop |

- **Setup:** arrow keys or Tab move between fields, Space or `+`/`-` change a value, typing replaces a name or the seed, Enter starts the match.
- **Shop:** arrow keys select, Enter buys, X sells at half price, N or Esc finishes (or select Done and press Enter).
- **Mouse:** every control has a button. Press and drag in the battlefield to aim from your tank toward the pointer.

## Era features

- 640×480 software framebuffer scaled up with crisp, unsmoothed pixels.
- Fixed 8-bit palette of 226 colours, including the 16 classic text-mode colours, with ordered dithering in the skies.
- Hand-drawn 5×7 bitmap font.
- Text-mode menus, setup screen and shop with double-line borders and drop shadows.
- Square-wave sound effects, shift-register noise explosions and a chiptune menu loop, all synthesised at run time.
- The complete rule set: 14 weapons, 9 defense and utility items, economy and shop, five CPU presets with custom levels, five wall modes, five terrain modes, optional teams and turn timer, and seeded matches.

Settings and the last setup are saved to `~/Library/Application Support/Tank Wars Evolution 1990s/settings.json`.

## Libraries and licenses

The game has no third-party runtime dependencies. All code, art, the font and the audio were written for this project.

| Component | Use | License |
|---|---|---|
| Cocoa and WebKit (WKWebView) | System frameworks that host the window | Part of macOS, not bundled |
| Node.js | Build, tests and simulation only | MIT |
| Zig | Cross-compiling the host on Linux only | MIT |
| rcodesign (apple-codesign) | Optional ad-hoc bundle signing on Linux | MPL-2.0 |
| Google Chrome / Chromium | Optional end-to-end test only | Proprietary / BSD |
