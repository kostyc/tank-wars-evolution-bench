# Era 1 (1990s) — Build & Timing Notes

## Timing Log (UTC)

- **Stage Start:** `2027-01-01T00:37:54Z`
- **First Playable (game launched & played a round):** `2027-01-01T00:52:40Z` (~14m 46s from stage start)
- **Stage Finish:** `2027-01-01T00:55:16Z` (~17m 22s total)

## Changes from Previous Era

Initial era (Stage 1: 1990s DOS Edition). Implements the complete Tank Wars Evolution core gameplay specification in a 1990s DOS VGA presentation:
- 640×480 crisp-pixel canvas (`image-rendering: pixelated`), banded dithered VGA skies, <64-color palette, and custom 5×7 pixel bitmap font.
- DOS text-mode menus, setup screen, round summary, armory shop, help manual, and final scoreboard.
- Pure Web Audio API square-wave/noise PC-speaker & SoundBlaster-style synthesizer.
- Complete 2–8 player Human/CPU match loop, 5 named CPU presets (`Cadet`, `Scout`, `Gunner`, `Veteran`, `Tactician`) + custom 1–5 Intelligence/Skill/Aggression, all 14 weapons, all 9 defense/utility items, 4 destructible terrain types (+ Random) with craters, Digger tunnels, falling dirt, and lethal Islands water, 4 wall modes (+ Random), deterministic seeded PRNG, optional turn timer, and local settings persistence.
- Cross-packaged standalone macOS `arm64` `.app` (`Tank Wars Evolution (1990s).app`) and zipped archive (`dist-mac/TankWarsEvolution-1990s-mac-arm64.zip`).

## Quality Bar Verification (Linux Host)

| Check | Status | Notes |
|-------|--------|-------|
| 0. `npm run package:mac` produces arm64 `.app` & `.zip` | **PASS (cross-packaged; Mac open check pending real Mac)** | Built `Tank Wars Evolution (1990s).app` (`Mach-O 64-bit arm64 executable`) and `dist-mac/TankWarsEvolution-1990s-mac-arm64.zip` (`84,070,809 bytes` / `80.18 MiB`, under 95 MB and committed). Real Mac needed to verify double-click/right-click Open, Wi-Fi-off launch, 60 fps on M4 Air, and native macOS fullscreen/Cmd+Q. |
| 1. 8-player (mixed Human & CPU) 10-round game with shop after each round, 0 console errors | **PASS** | Verified via headless Google Chrome CDP against live Vite dev server (`8` players, `10` rounds completed, armory shop visited after each round, Final Scoreboard reached, `0` console errors / `0` exceptions). |
| 2. Headless 50-round 8-CPU simulation (`npm run sim` & `?sim=1`) | **PASS** | `npm run sim -- --seed=1990 --rounds=50`: 50 rounds, 4,346 turns, `0.325 ms` avg CPU turn time, `2099.0 ms` wall time, 0 crashes/soft-locks. Champion: `Tactician-F` (13 wins, `$183,344`). Also verified `?sim=1` in Chrome (`HEADLESS SIMULATION COMPLETE`). |
| 3. Unit tests (`npm test`) | **PASS** | 4 test files, 19/19 tests passed (ballistics, wind, 4 wall modes, Splitter/Cluster/Bouncer/Dirt Bomb/Railgun/Nuke, deterministic terrain, crater & falling dirt, parachute vs fall damage, Islands water lethality, economy & shield/deflector/auto-defense, CPU Intelligence-5 >= 70% hit rate in calm wind, Aggression & Skill). |
| 4. `README.md` & `DESIGN.md` | **PASS** | Complete build/open instructions, controls, era features, libraries/licenses, design choices, balance tables, CPU logic, and known limits. |
| 5. `ERA-NOTES.md` | **PASS** | Timing log in UTC and full verification summary recorded. |
