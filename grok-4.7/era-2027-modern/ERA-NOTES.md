# ERA NOTES — Stage 2027 (modern)

## Reuse

Yes. The Stage 1 (1990s) gameplay from this model's own branch `bench/grok-4.7-stage1` (`grok-4.7/era-1-1990s/`) was copied into `grok-4.7/era-2027-modern/` as the simulation, tests, shop, CPU, money, and Electron packaging base. Presentation, UI, audio, camera, input, and packaging names were rewritten for 2027. No other model's branch or folder was read or copied.

## What changed from the previous era

Stage 1 was a 640×480 indexed 2D canvas with a bitmap font and square-wave beeps. This stage keeps that ruleset and replaces the presentation:

- Full 3D WebGL battlefield (Three.js) with PBR tanks, dirt, and water
- Destructible 3D terrain surface rebuilt from the live dirt bitmap
- Sun, fill, and shadow lighting
- Particle bursts for explosions, smoke, fire, and dirt
- Dynamic camera: overview, shell follow, impact zoom, blast shake
- Kill-shot replay
- Bloom, ACES tone mapping, and High-only depth of field
- Spatial synthesized audio
- Animated HTML UI, Retina-sharp system text
- Gamepad support beside the keyboard
- Accessibility: colorblind-safe colors, UI scale, reduced motion
- Graphics quality Low / Medium / High, default Medium

Gameplay, weapons, items, shop, CPU settings, and controls are unchanged. No new gameplay features were added.

Cuts for speed: no GI, no voxel terrain, no fluid napalm. Depth of field is High-only. Default Medium is the 60 fps target.

## Timing log (UTC)

| Event | Time (UTC) |
|-------|------------|
| Stage start | 2027-01-01T20:24:33Z |
| First launch and playable round | 2027-01-01T20:34:48Z |
| Finish | 2027-01-01T20:41:24Z |
| Fix 1 start | 2027-01-01T20:43:06Z |
| Fix 1 finish | 2027-01-01T20:44:36Z |

Time to first playable: 10 minutes 15 seconds from stage start to a launched match that completed turns in round 1.

## Fix 1

Quality-bar check 0 failed on the Mac because `cpSync` rewrote Electron framework symlinks to absolute Linux paths under `.pack-mac`. After unzip, `Versions/Current` and the framework binaries pointed at `/workspace/...` and `xattr` reported missing files. Packaging now copies the `.app` with `cp -a` so those links stay relative, then checks that every symlink is relative and resolves.

## Linux quality checks

- `npm test`: pass (28 tests)
- `npm run sim -- --seed=1990 --rounds=50`: pass
- `npm run playtest`: 8 mixed players, 10 rounds, shop after each: pass
- Browser `?autoplay=1&players=8&rounds=10&seed=1990`: match reached the scoreboard with no console errors
- `npm run package:mac`: produced arm64 `.app` and zip (81,201,236 bytes after fix 1)
- Unzipped framework links are relative (`Versions/Current -> A`) and resolve without the Linux pack folder

## Checks that need the real Mac

- Double-click / right-click Open of the unsigned `.app` with Wi-Fi off
- Gatekeeper first-launch prompt
- 60 fps on the MacBook Air M4
- Cmd+Q and Cmd+Ctrl+F
- Settings written to the Mac app data folder
- Gamepad hardware on the Mac
