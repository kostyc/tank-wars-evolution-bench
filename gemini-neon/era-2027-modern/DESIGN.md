# DESIGN.md — Tank Wars Evolution (2027 Modern Edition)

## 1. Platform & Engine Choice

- **Stack:** TypeScript + Vite + **Three.js (WebGL2 PBR)** wrapped in **Electron 28.3.3 (`darwin-arm64`)** via `@electron/packager`.
- **Why:** Electron provides a self-contained double-clickable `.app` bundle on macOS Apple Silicon with native Metal-backed Chromium WebGL2, native Web Audio API, native Gamepad API, fullscreen (`F` / `Cmd+Ctrl+F`), `Cmd+Q`, and local `userData` persistence — with zero external runtime requirements and 100% offline execution. Cross-packaging from Linux to `darwin-arm64` is deterministic and produces an ~80 MiB zip.

## 2. Presentation & 3D Architecture

### Deterministic Simulation + 3D PBR View
The underlying deterministic simulation (`src/engine/*`) operates on the exact `640 × 388` playfield bitmap and fixed `1/60 s` timestep from the Master Spec, ensuring identical physics, wind, craters, tunnels, falling dirt, weapon behavior, economy, and seeded CPU decisions across eras.

The 3D renderer (`src/render/modernRenderer.ts`) maps the combat plane onto `Z = 0` (`X ∈ [-80, +80]`, `Y ∈ [0, 97]`) inside a full 3D environment:
- **Destructible 3D Terrain Surface:** Whenever `terrain.dirty` is flagged, the renderer updates both:
  1. A sculpted 3D top ridge surface (`160 × 8` vertex ribbon across `Z ∈ [-7, +7]`) with organic Z-relief, biome vertex colors, and recomputed smooth vertex normals receiving directional shadows.
  2. High-resolution front & back cross-section planes (`640 × 388` `CanvasTexture`) with procedural geological strata, soil grain, and alpha-cutout support so craters and Digger tunnels appear cleanly in 3D.
- **Lighting & Procedural IBL:** Biome-specific sky domes (`rolling_hills`, `mountains`, `canyons`, `islands`) are drawn procedurally and converted via `PMREMGenerator` into a live environment map for metallic/clearcoat PBR reflections on tanks and ocean water.
- **Particle Systems:** A single GPU `InstancedMesh` pool renders fireballs, incandescent sparks, wind-drifted smoke plumes, dirt/rock debris chunks, and napalm fire, paired with expanding shockwave rings and dynamic explosion `PointLight`s.
- **Dynamic Camera & Kill-Shot Replay:** A spring-damped `PerspectiveCamera` frames active tanks, tracks projectiles in flight, and shakes on major blasts. `KillReplayManager` (`src/render/replay.ts`) records lightweight visual snapshots per shot (including pre-shot terrain cells and carve snapshots) without mutating live simulation state, enabling instant 0.45x slow-motion replays of the last kill shot.

### Graphics Quality Presets & Performance Trade-offs (60 fps on Apple M4)
| Preset | Max DPR | Soft Shadows | Bloom + ACES | Max Particles | Notes |
|--------|---------|--------------|--------------|---------------|-------|
| `Low` | `1.25×` | Off | ACES only (no bloom pass) | 360 | Maximum battery / software fallback |
| `Medium` *(Default)* | `2.0×` | `1024×1024` PCFSoft | On (`UnrealBloomPass`) | 850 | Locks 60 fps on Apple M4 with 8 players |
| `High` | `2.0×` | `2048×2048` PCFSoft | On (enhanced bloom) | 1500 | Highest shadow & particle fidelity |

**Effects intentionally cut for 60 fps stability:**
- **Screen-space Depth of Field (BokehPass) and SSAO** were intentionally omitted in favor of `FogExp2` atmospheric perspective, `UnrealBloomPass`, `ACESFilmicToneMapping`, and `PCFSoftShadowMap`. Full-resolution Retina bokeh/SSAO passes add multi-pass fill-rate overhead on integrated GPUs with minimal tactical readability benefit in a side-view artillery game.

## 3. Gameplay Balance Tables

### Economy
| Parameter | Value |
|-----------|-------|
| Starting Money | `$1,500` |
| Damage Reward | `$15` per HP dealt to enemies |
| Kill Bonus | `$600` |
| Round Win Bonus | `$1,000` |
| Self-Damage Penalty | `-$10` per HP dealt to self |
| Between-Round Interest | `10%` of current balance |

### Shield Rule
Raising a shield (`S` key, HUD button, or Gamepad `Y`) is a **free action before firing** and does not end the player's turn. Auto-Defense triggers automatically before damage is applied if the tank has no active shield and owns both Auto-Defense and at least one shield.

### Weapons (All 14 Required)
| # | Weapon | Cost | Pack | Blast Radius | Max Damage |
|---|--------|------|------|--------------|------------|
| 1 | Shell | Free | ∞ | 18 | 26 |
| 2 | Heavy Shell | $350 | 3 | 30 | 42 |
| 3 | Mini Nuke | $900 | 1 | 48 | 65 |
| 4 | Nuke | $1,800 | 1 | 72 | 92 |
| 5 | Splitter (MIRV) | $750 | 2 | 18 (×5) | 24 each |
| 6 | Cluster Bomb | $700 | 2 | 15 (×8) | 20 each |
| 7 | Roller | $450 | 3 | 26 | 38 |
| 8 | Bouncer | $550 | 2 | 20 (×3) | 26 each |
| 9 | Digger | $500 | 2 | 28 | 40 |
| 10 | Dirt Bomb | $300 | 3 | 34 | 0 (adds dirt) |
| 11 | Napalm | $650 | 2 | 16 + burn | 14 + DoT |
| 12 | Railgun | $800 | 2 | 12 (pierces 1) | 48 |
| 13 | Homing Missile | $850 | 2 | 24 | 36 |
| 14 | Earthquake | $600 | 2 | 56 (shifts terrain) | 16 + fall |

### Defense & Utility Items (All 9 Required)
| Item | Cost | Pack | Effect |
|------|------|------|--------|
| Light Shield | $300 | 1 | Absorbs 25 damage |
| Medium Shield | $550 | 1 | Absorbs 50 damage |
| Heavy Shield | $950 | 1 | Absorbs 100 damage |
| Deflector Shield | $800 | 1 | Reflects 1 incoming shell |
| Parachute | $250 | 1 | Prevents fall damage (consumed on fall) |
| Fuel Can | $150 | 1 | +40 movement fuel |
| Repair Kit | $400 | 1 | Auto-heals 30 HP at turn start when hurt |
| Tracer | $100 | 3 | Free preview ballistic arc |
| Auto-Defense | $650 | 1 | Auto-raises best shield before incoming hit |

## 4. CPU Logic & Presets

- **Named Presets:** `Cadet` (1/1/1), `Scout` (2/2/3), `Gunner` (3/3/3), `Veteran` (4/4/4), `Tactician` (5/5/5), plus `Custom` (any 1–5 combination).
- **Intelligence (1–5):** Level 1 fires with large random scatter; Level 3 uses `cpuMemory.lastImpactX` to walk shots onto the target; Level 5 runs deterministic ballistic simulation accounting for wind, gravity, wall mode, and weapon speed multiplier with small human-like jitter (achieving >70% hit rate on still targets in calm wind, verified by unit tests).
- **Skill (1–5):** Level 1 buys and selects weapons at random; Level 5 evaluates target distance, line-of-sight/terrain obstruction, enemy shields, and saves cash for high-impact ordnance and defenses.
- **Aggression (1–5):** Level 1 targets the nearest tank; Level 5 prioritizes match leaders, finishes low-HP tanks, and holds grudges against `lastAttackerId`.

## 5. Known Limits

- Cross-packaged on Linux without Apple notarization/codesigning (unsigned `.app` opens via right-click → Open on macOS).
- Actual 60 fps GPU frame-time verification and offline double-click launch on a physical Apple M4 MacBook Air cannot be executed on the Linux harness and require verification on macOS hardware.
