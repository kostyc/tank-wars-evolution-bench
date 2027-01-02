# ERA-NOTES: 2027 Modern

This era was built from scratch. The 1990s build was running in parallel, so no earlier code was read or reused.

## Timing log (UTC)

| Event | Time (UTC) | Elapsed |
|-------|------------|---------|
| Stage start | 2027-01-02T14:52:43Z | 0 |
| First playable (game launched and played a round) | 2027-01-02T15:04:22Z | 11 min 39 s |
| Finish | 2027-01-02T15:26:39Z | 33 min 56 s |

## What changed from the previous era

There is no previous build in this lineage. Compared with a classic 2D artillery game, this edition adds:

- A 3D, GPU-rendered battlefield with physically based materials and a destructible terrain surface.
- Four lit environments with a procedural sky, soft shadows, fog and reflective water.
- Particle explosions, smoke, fire, debris and dynamic blast lighting.
- A dynamic camera and a slow-motion replay of the last kill.
- HDR post-processing with bloom, depth of field and ACES tone mapping.
- Synthesized spatial audio and ambient music.
- An animated, resolution-independent interface.
- Controller support, accessibility options and three graphics presets.

Gameplay follows the master spec with no added mechanics.

## Effects cut for speed

Screen-space ambient occlusion, global illumination, volumetric fog, cascaded shadows, shadows from distant scenery and planar water reflections were left out. Medium, the default preset, caps the 3D resolution at 2.4 megapixels. Details are in [DESIGN.md](DESIGN.md#rendering-and-performance).

## Checks run on Linux

| Check | Result |
|-------|--------|
| `npm run package:mac` produces an arm64 `.app` and zip | Pass. Mach-O arm64 binary, ad-hoc signed bundle, valid zip with the executable bit kept. |
| 8-player, 10-round match (`npm run e2e`) | Pass. 2 humans and 6 CPUs, 10 rounds, 10 shops, 0 console errors, 0 external requests. |
| 50-round headless sim (`npm run sim -- seed=2027 rounds=50`) | Pass. Winner Halcyon, 2,369 turns, 0.77 ms average turn time. |
| `npm test` | Pass. 27 of 27. Intelligence 5 hit 36 of 40 targets (90%). |
| README.md and DESIGN.md | Pass |
| ERA-NOTES.md with timing log | Pass |
| Native host smoke test (same Go host built for Linux with WebKitGTK) | Pass. Loaded over `app://`, rendered with post-processing, played a round, saved settings and quit through the bridge. |

## Checks that need the real Mac

- Opening the app by double-click (and right-click, Open) with Wi-Fi off.
- Holding 60 fps in an 8-player match on the M4.
- Native full screen (F and Cmd+Ctrl+F), Cmd+Q and window resizing.
- Settings persisting in `~/Library/Application Support` across launches.
- A physical game controller and audible output.
