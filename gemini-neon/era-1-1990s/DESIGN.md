# Tank Wars Evolution (1990s) — Design Document

## 1. Architecture & Platform Choice

- **Engine:** Custom deterministic TypeScript 2D artillery engine (`src/engine/`) with zero DOM dependencies. The exact same simulation code runs in the browser/Electron renderer, Vitest unit tests (`npm test`), and the Node headless CLI simulation (`npm run sim`).
- **Presentation:** HTML5 2D Canvas rendered at a fixed internal resolution of **640×480** (44 px top HUD + 388 px destructible playfield + 48 px bottom control/legend bar) and scaled up cleanly with `image-rendering: pixelated` and `imageSmoothingEnabled = false`. Text on the canvas uses a custom 5×7 pixel bitmap font (`src/render/bitmapFont.ts`), and menus/shop use 1990s DOS text-mode boxes (`src/ui/dos.css`).
- **Audio:** Pure Web Audio API synthesizer (`src/audio/sound.ts`) generating square-wave/sawtooth pitch sweeps and 16-bit LFSR noise bursts for all 18 sound effects. No external audio or image files are used.
- **Packaging:** Wrapped in **Electron 28.3.3** (`electron/main.cjs` + `electron/preload.cjs`) and cross-packaged for `darwin` / `arm64` via `@electron/packager` (`scripts/package-mac.mjs`). Non-English `.lproj` locale bundles are stripped so the zipped `.app` stays compact (~80.2 MiB). The app loads `dist/index.html` from local disk via `loadFile`, blocks external navigation, and persists settings/last setup strictly in `app.getPath('userData')/settings.json`.
- **Determinism:** A Mulberry32 PRNG (`src/engine/prng.ts`) seeded from the setup screen's Seed field drives terrain generation, spawn slots, round wind, per-turn wind drift, and all CPU decisions.

## 2. Physics, Terrain & Shield Rules

- **Fixed Timestep:** `dt = 1/60` s with 3 sub-steps per frame to prevent fast projectiles from tunneling through thin terrain or tanks.
- **Gravity & Wind:** `G = 240 px/s²`, horizontal wind acceleration `wind * 1.45 px/s²` (`wind ∈ [-50, +50]`), max launch speed `460 px/s` at power 100. Wind resets each round and drifts by `[-5, +5]` each turn.
- **Destructible Terrain (`Uint8Array` bitmap):**
  - Normal blasts carve circular craters and settle unsupported dirt pixels vertically (`settleDirt`) within the affected X-band.
  - **Digger** carves small tunnel circles along its underground vector *without* collapsing the roof (`settle = false`), leaving visible tunnels until a subsequent blast or Earthquake collapses them.
  - **Dirt Bomb** adds a mound of dirt (`CELL_ADDED_DIRT`) settled onto existing ground and deals 0 damage.
  - **Earthquake** drops jagged terrain columns near impact, settles dirt, shakes the screen, and nudges nearby tanks downhill so they slide and fall.
  - **Tank Falls:** Falling more than 12 px deals `round((dist - 12) * 0.8)` HP damage unless a **Parachute** is owned (auto-deploys, slows descent, consumes 1 Parachute, deals 0 fall damage). On **Islands**, falling into water (`y >= waterLevel`) destroys the tank immediately.
- **Shield Raising Rule:** Raising a shield (`S` key or `[SHIELD]` button) is a **free action before firing** — it activates your best owned shield without ending your turn. Only one shield can be active at a time.
- **Auto-Defense Rule:** If a tank owns `Auto-Defense` and has no active shield when an enemy shell is about to hit or deal damage, it automatically consumes 1 `Auto-Defense` and raises the tank's best owned shield before damage/reflection is resolved.
- **Repair Kit Rule:** Automatically triggers at the start of your turn when `HP < 100`, consuming 1 Repair Kit to restore up to 30 HP.
- **Tracer Rule:** Consumes 1 Tracer and draws the simulated ballistic preview arc with no damage; it is a free action and does not end your turn.

## 3. Economy & Balance Tables

### Cash Flow
| Event | Amount |
|-------|--------|
| Starting Money | `$1,500` |
| Enemy Damage Dealt | `+$15` per HP |
| Enemy Kill Bonus | `+$600` |
| Round Win Bonus (Last Standing) | `+$1,000` |
| Self-Damage Penalty | `-$10` per HP (floored at `$0`) |
| Savings Interest (between rounds) | `+10%` of post-round cash |

### Weapons (14)
| # | Weapon | Cost | Pack | Blast Radius | Max Damage | Special Behavior |
|---|--------|------|------|--------------|------------|------------------|
| 1 | Shell | Free | ∞ | 18 px | 26 | Standard unlimited round |
| 2 | Heavy Shell | `$350` | 3 | 30 px | 42 | Medium blast |
| 3 | Mini Nuke | `$900` | 1 | 48 px | 65 | Large blast + mild shake |
| 4 | Nuke | `$1,800` | 1 | 72 px | 92 | Huge blast + screen flash & shake |
| 5 | Splitter (MIRV) | `$750` | 2 | 18 px | 24 ×5 | Splits into 5 warheads at apex (`vy >= 0`) |
| 6 | Cluster Bomb | `$700` | 2 | 15 px | 20 ×8 | Bursts into 8 scattering bomblets on impact |
| 7 | Roller | `$450` | 3 | 26 px | 38 | Rolls downhill; explodes on tank hit or stop |
| 8 | Bouncer | `$550` | 2 | 20 px | 26 ×3 | Bounces 3 times, exploding on each bounce |
| 9 | Digger | `$500` | 2 | 28 px | 40 | Tunnels 34 px through ground, then detonates |
| 10 | Dirt Bomb | `$300` | 3 | 34 px | 0 | Adds dirt mound (buries foes / builds cover) |
| 11 | Napalm | `$650` | 2 | 16 px | 14 + DoT | 14 burning droplets flow downhill (4 dmg / 0.28s) |
| 12 | Railgun | `$800` | 2 | 12 px | 48 | Straight beam (220 px), ignores wind/gravity, pierces 1 tank |
| 13 | Homing Missile | `$850` | 2 | 24 px | 36 | Steers gently toward nearest enemy late in flight |
| 14 | Earthquake | `$600` | 2 | 56 px | 16 + falls | Shifts/drops terrain near impact; nudges tanks downhill |

### Defense & Utility Items (9)
| Item | Cost | Pack | Behavior |
|------|------|------|----------|
| Light Shield | `$300` | 1 | Absorbs 25 damage before breaking |
| Medium Shield | `$550` | 1 | Absorbs 50 damage before breaking |
| Heavy Shield | `$950` | 1 | Absorbs 100 damage before breaking |
| Deflector Shield | `$800` | 1 | Reflects first incoming shell off its surface (1 use) |
| Parachute | `$250` | 1 | Prevents all fall damage on a damaging fall (1 use) |
| Fuel Can | `$150` | 1 | Adds 40 fuel units at round start |
| Repair Kit | `$400` | 1 | Auto-heals 30 HP at turn start when hurt |
| Tracer | `$100` | 3 | Free preview arc shot (no damage, does not end turn) |
| Auto-Defense | `$650` | 1 | Auto-raises best owned shield when about to be hit |

## 4. CPU AI Logic

### Named Presets
| Preset | Intelligence | Skill | Aggression |
|--------|--------------|-------|------------|
| Cadet | 1 | 1 | 1 |
| Scout | 2 | 2 | 3 |
| Gunner | 3 | 3 | 3 |
| Veteran | 4 | 4 | 4 |
| Tactician | 5 | 5 | 5 |

Custom combinations of 1–5 for each stat are also supported.

- **Intelligence (Aim):**
  - `1`: Random angle/power toward target side.
  - `2`: Ballistic solver with wide Gaussian error (`±10°`, `±12` power).
  - `3`: Stores `lastTargetId`, `lastAngle`, `lastPower`, and `lastImpactX` and iteratively adjusts power from its own previous miss against that target.
  - `4`: Ballistic solver with moderate error (`±2.0°`, `±2.6` power).
  - `5`: Full trajectory simulation (`solveBallisticShot`) searching 7+ launch angles (including high-lob mountain-clearing arcs and wrap/bounce angles) followed by 5 rounds of coordinate refinement, with tiny human-like jitter (`±0.35°`, `±0.45` power). Achieves >85% hit rate on still targets in calm wind (tested >= 70%).
- **Skill (Weapon Choice & Shopping):**
  - `1`: Random affordable purchases and random owned weapon selection.
  - `3`: Balanced shield/utility/weapon shopping and tactical weapon scoring.
  - `5`: Evaluates line-of-sight (Railgun at short clear range), target shields/HP (Heavy/Mini Nuke/Nuke), high wind/distance (Homing Missile), blocked terrain (Digger), downhill targets (Roller), avoids point-blank self-blasts, raises shields proactively, and reserves cash to save for Nuke/Heavy Shield when close.
- **Aggression (Target Selection):**
  - `1`: Strictly nearest living enemy.
  - `2–3`: Weighted blend of proximity and low HP.
  - `4–5`: Strongly prioritizes the current match leader, weak tanks (`HP <= 35`), and holds a grudge against `lastAttackerId`.

## 5. Known Limits

- **Linux Cross-Packaging:** Packaged on Linux for `darwin/arm64` via `@electron/packager`. Real macOS M4 hardware verification (double-click Gatekeeper open, Wi-Fi-off launch, live 60 fps display check, and macOS native fullscreen shortcut) must be performed on a Mac.
- **Unsigned `.app`:** Requires right-click → Open on first launch on macOS.
- **Local Hot-Seat Only:** No online multiplayer or network code (by design, 100% offline).
- **Turn Cap Failsafe:** Rounds cap at 220 turns (highest HP tank wins) to guarantee zero soft-locks even in pathological low-intelligence all-CPU stalemates.
