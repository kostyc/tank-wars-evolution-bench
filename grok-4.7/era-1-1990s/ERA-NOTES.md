# ERA NOTES — Stage 1 (1990s)

This is the first era. There is no previous build. Everything in this folder is new.

## What changed from the previous era

- First playable build of Tank Wars Evolution.
- Full ruleset: 2–8 mixed Human/CPU players, 14 weapons, all defense and utility items, shop, money, CPU Intelligence/Skill/Aggression, walls, terrain types, seed, turn timer.
- 1990s DOS presentation: 640×480 indexed canvas, 256-color palette, bitmap font, square-wave audio, text-mode menus and shop.
- Dev tools: `npm test`, `npm run sim`, `npm run playtest`, browser `?sim=1` and `?autoplay=1`.
- Cross-packaged Apple Silicon `.app` and zip.

## Timing log (UTC)

| Event | Time (UTC) |
|-------|------------|
| Stage start | 2027-01-01T00:37:51Z |
| First launch and playable round | 2027-01-01T00:58:20Z |
| Finish | 2027-01-01T01:11:27Z |
| Fix 1 start | 2027-01-02T15:55:34Z |
| Fix 1 finish | 2027-01-02T15:56:28Z |

Time to first playable: 20 minutes 29 seconds from stage start to a launched match that completed a round and opened the shop.

## Linux quality checks

- `npm test`: pass (28 tests)
- `npm run sim -- --seed=1990 --rounds=50`: pass
- `npm run playtest`: 8 mixed players, 10 rounds, shop after each: pass
- Browser `?autoplay=1&players=8&rounds=10&seed=1990`: match reached the scoreboard with no console errors
- `npm run package:mac`: produced arm64 `.app` and zip (80,997,491 bytes)

## Fix 1

The first zip stored Electron framework symlinks as absolute Linux pack paths, so macOS dyld could not load `Electron Framework`. Packaging now copies the `.app` with `cp -a`, rewrites any remaining absolute links to relative ones, and refuses to zip if a link still points outside the bundle. After unzip, `Versions/Current` is `A` and `Electron Framework` is `Versions/Current/Electron Framework`.

## Checks that need the real Mac

- Double-click / right-click Open of the unsigned `.app` with Wi-Fi off
- Gatekeeper first-launch prompt
- 60 fps on the MacBook Air M4
- Cmd+Q and Cmd+Ctrl+F
- Settings written to the Mac app data folder
