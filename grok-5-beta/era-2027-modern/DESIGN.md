# Design: Tank Wars Evolution 2027

## Main decisions

| Area | Decision and reason |
|------|---------------------|
| Presentation | **Rich 2.5D in a full 3D scene.** Terrain, tanks, lighting, effects and camera are all 3D. Gameplay stays on one vertical plane because the rules fix a single 0–180° angle and a one-axis wind. Adding a third gameplay axis would change the rules. |
| Engine | **three.js on WebGL 2.** It provides PBR materials, shadows and image-based lighting, and WebGL 2 is available in every current WKWebView. WebGPU was skipped for broader, more predictable support. |
| Language | Plain JavaScript ES modules. The rules core has no dependencies, so the same code runs in the app, the unit tests and the headless sim. |
| Packaging | **A small native Go host around the system WKWebView.** The zip is about 2.5 MB. Electron would add roughly 100 MB, and Tauri is hard to cross-build from Linux. The host is pure Go, so it cross-compiles to macOS arm64. |
| Offline | Game files load from the bundle over a private `app://` scheme. The app opens no sockets and makes no network calls. |
| Storage | The web view uses an in-memory data store. Settings and the last setup go only to `~/Library/Application Support/TankWarsEvolution2027/settings.json`. |
| Art style | Stylized realism: natural lighting and materials with slightly chunky, brightly painted tanks so they stay readable from a distance. Tank bodies are drawn 30% larger than their hit area. |
| Audio | Synthesized at runtime with Web Audio. Each event is placed with an HRTF panner relative to the camera, with generated convolution reverb, a 28-voice limit and priority stealing. |
| UI | HTML and CSS over the canvas, which keeps text sharp at any scale. Menus use spatial focus navigation shared by keyboard and gamepad. |
| Controller | Gamepad API with the standard mapping. If the web view hides that API, the host reads Apple's GameController framework and supplies the same layout. |

## Architecture

`src/core/game.js` holds a deterministic `Match` that advances in fixed 1/60 s steps and emits events. The renderer, audio and HUD only consume those events and read state. `src/main.js` connects them.

**Determinism.** The seed feeds separate random streams for terrain, round setup, wind, gameplay scatter and each CPU. Terrain for round N depends only on the seed and N. The wind sequence depends only on the seed and the number of turns played. CPU movement uses fixed steps, so CPU play does not depend on frame rate.

**Replays.** The game snapshots the match before each shot. A replay re-simulates that shot from the snapshot on a separate copy.

## Rules

### World and physics

| Parameter | Value |
|-----------|-------|
| World size | 1200 × 640 units, terrain cells of 2 units |
| Gravity | 260 units/s² |
| Launch speed | power × 7.6 units/s (760 at power 100) |
| Wind | −10 to +10, 5 units/s² per point, new each round, drifts up to ±1.2 per turn |
| Tank | 100 HP, hit radius 13, moves 55 units/s, 1 fuel per unit, max step 8 |
| Shot limit | 30 s, then everything is settled |

Integration is semi-implicit Euler with sub-stepped collision. Shells above 2400 units are lost.

**Walls:** Open removes the shell. Wrap moves it to the other side. Bounce reflects it. Concrete detonates it. Random picks one per round.

**Terrain:** Rolling hills, Mountains, Canyons, Islands, or Random per round. The simulation uses an occupancy grid, so craters and tunnels are real holes. Unsupported dirt falls column by column once digging stops. On Islands, water at height 92 kills any tank that sinks into it. Most shells that hit water fizzle; Dirt Bomb, both nukes and Earthquake still take effect.

### Turns and match

- The first player rotates each round. The last tank alive wins; if none survive, the round is a draw.
- The turn timer applies to humans. When it runs out, the turn ends without a shot.
- The shop opens after every round, including the last. The winner shops first, then the others in turn order.
- Items and fuel carry over. A raised shield lasts only for the current round. Stock is capped at 99 per item.
- Standings sort by round wins, then total earnings. Total earnings count all income and ignore spending and penalties.
- Buried tanks cannot drive. Firing from inside dirt detonates at once and usually digs them out.

### Damage

Blast damage is full within 30% of the radius and falls linearly to 20% at the edge. Distance is measured to the tank center minus 7.8 units.

| Effect | Value |
|--------|-------|
| Fall damage | 0.45 per unit beyond 24, capped at 80. Shields do not absorb it. |
| Death explosion | radius 38, 30 damage, credited to the killer. No explosion for drowning. |

### Economy

| Source | Amount |
|--------|--------|
| Starting money | $3,000 |
| Damage dealt | $30 per HP |
| Damage to shields | $15 per point |
| Kill | $2,000 |
| Round win | $4,000 |
| Interest after each round | 5% of savings, capped at $1,000 |
| Self-damage | −$30 per HP |
| Self-kill | −$1,000 |

Money cannot go below zero. A typical round with a kill and a win pays for a few mid-tier bundles or one premium item. Every match is free-for-all, so the only friendly fire is self-damage.

### Weapons

| Weapon | Price | Qty | Radius | Damage | Details |
|--------|------:|----:|-------:|-------:|---------|
| Shell | free | ∞ | 30 | 35 | |
| Heavy Shell | 1,000 | 5 | 46 | 55 | |
| Mini Nuke | 2,800 | 2 | 75 | 80 | |
| Nuke | 5,000 | 1 | 125 | 120 | Full-screen flash |
| Splitter | 2,400 | 3 | 32 | 35 each | 5 warheads at the apex, spread 28 units/s apart |
| Cluster Bomb | 1,800 | 3 | 22 | 20 each | 8 bomblets plus an 8-damage burst |
| Roller | 1,000 | 4 | 36 | 55 | Explodes on contact, after 0.4 s at rest, or after 7 s |
| Bouncer | 1,600 | 3 | 30 | 35 each | 3 impacts, 3 explosions |
| Digger | 900 | 4 | 40 | 50 | Tunnels up to 90 units; detonates early near a tank |
| Dirt Bomb | 600 | 4 | 55 | 0 | Fills a disc of dirt |
| Napalm | 1,800 | 3 | 14 | up to 20/s | 36 blobs burning 3.5 s; 5/s per blob, at most 4 count |
| Railgun | 2,000 | 3 | 8 | 60 | Range 450, hits up to 2 tanks, cuts through 60 units of dirt |
| Homing Missile | 2,200 | 3 | 34 | 50 | While descending, turns up to 1.6 rad/s toward an enemy within 320 |
| Earthquake | 1,600 | 3 | 170 | 12 | 2.2 s of shaking; cracks the ground, pushes tanks, slumps slopes |

### Defense and utility

| Item | Price | Qty | Effect |
|------|------:|----:|--------|
| Light Shield | 900 | 2 | Absorbs 25 |
| Medium Shield | 1,400 | 1 | Absorbs 50 |
| Heavy Shield | 3,000 | 1 | Absorbs 100 |
| Deflector Shield | 1,500 | 1 | Throws the first shell back; also blocks one nearby blast or rail hit |
| Parachute | 500 | 2 | Opens automatically on a damaging fall; one used per fall |
| Fuel Can | 300 | 1 | +120 fuel (start 60, max 600) |
| Repair Kit | 1,200 | 1 | +30 HP at the start of your turn if damaged |
| Tracer | 150 | 1 | One harmless preview shot; does not end the turn |
| Auto-Defense | 2,000 | 1 | Armed at round start for one round; raises your best shield when a shell comes within 50 units or damage is about to land |

**Shield rule:** raising a shield is a free action that does not end the turn, limited to once per turn. It equips the strongest shield owned (Heavy, Medium, Light, then Deflector) and replaces any active one. Damage beyond the shield's remaining points carries through to HP.

## CPU opponents

| Preset | Intelligence | Skill | Aggression |
|--------|:---:|:---:|:---:|
| Cadet | 1 | 1 | 1 |
| Scrapper | 2 | 2 | 3 |
| Veteran | 3 | 3 | 3 |
| Warden | 4 | 4 | 4 |
| Overlord | 5 | 5 | 5 |

### Intelligence (aim)

| Level | Angle error (σ) | Power error (σ) | Wind accounted for | Error kept per miss | Search samples |
|:---:|---:|---:|---:|---:|---:|
| 1 | random | random | 0% | n/a | 0 |
| 2 | 9° | 8 | 40% | 75% | 10 |
| 3 | 6° | 5.5 | 70% | 65% | 24 |
| 4 | 3° | 2.6 | 90% | 60% | 48 |
| 5 | 0.6° | 0.5 | 100% | 70% | 90 |

- Level 1 fires toward the target's side at a random elevation and power.
- Levels 2–5 sweep a fan of elevations, estimate power from range, simulate each shot with the real physics and walls, then refine the best one.
- Levels 2 and 3 keep a persistent bias per target and shrink it after each miss, so they walk their shots in.
- Level 5 refines four candidates and picks the one least sensitive to small errors. It aims slightly high for the Digger and Roller and straight at the target with the Railgun.

### Aggression (target)

Level 1 always picks the nearest enemy. Above that, a weight `k = (level − 1) / 4` blends the score:

- Closeness: `(1 − k) × 2 × (1 − distance / 1200)`
- Leader: `k × (1.2 for the top-ranked living enemy + 0.15 per win)`
- Weakness: `k × 1.6 × missing HP fraction`
- Grudge: `k × 1.5` for whoever hit it last
- A little noise, which shrinks as `k` grows

### Skill (weapons and shopping)

**Weapon choice.** Level 1 picks at random. Higher levels score each owned weapon by expected damage, adjusted for distance, blocking terrain, valleys, nearby enemies, the target's HP plus shield, self-damage risk and cost. Against a Deflector they strip it with a free Shell. Noise of ±70, ±40, ±15 and ±2 is added at levels 2–5.

**Shopping.** Level 1 buys up to 4 random items with 70% of its cash. Level 2 buys up to 8 random items, skipping Dirt Bombs, with 80%. Levels 3–5 follow a priority list with stock targets (shields, Heavy Shells, Mini Nukes, Repair Kits, Splitters, Napalm and so on), with less noise at higher levels. Levels 4 and 5 save for a Heavy Shield or a Nuke when more than two rounds remain, holding back 40% or 60% of their cash. CPUs never buy Tracers.

**Other actions.** Levels 1 and 2 raise shields 15% and 40% of the time. Level 3 and up always do, except that levels 4 and 5 leave it to Auto-Defense when armed. Level 3 and up sometimes drive away from crowding.

**Results.** Over ten 30-round matches with the standard 8-CPU lineup, average wins per CPU were 1.1, 2.4, 4.4, 5.6 and 8.2 from Cadet to Overlord.

## Rendering and performance

The 3D surface matches the simulation exactly along the gameplay lane. Changes in height spread outward in depth as bowls. Only modified columns are re-uploaded. The foreground slopes away so it never hides a tank.

| Setting | Low | Medium (default) | High |
|---------|-----|-----|-----|
| Max pixel ratio | 0.75 | 1.25 | 2 |
| Pixel budget | 1.3 MP | 2.4 MP | 4.2 MP |
| Shadow map | 1024 | 2048 | 4096 |
| MSAA | off | 4× | 4× |
| Bloom, depth of field, grading | off (ACES only) | on | on |
| Particles | 40% | 75% | 100% |
| Explosion lights | 1 | 3 | 4 |
| Scenery props | 40% | 75% | 100% |
| Terrain spacing | 6 units | 4 units | 2 units |

Medium is the default because it keeps every effect while capping the 3D resolution well below native Retina. UI text stays at native resolution. Adaptive resolution lowers the internal scale, down to 60%, when the frame rate drops under 50 fps.

**Effects cut for speed:**

- No screen-space ambient occlusion, global illumination or volumetric fog. Baked sky lighting, a hemisphere fill and exponential fog stand in.
- One shadow cascade covering only the battlefield. Distant scenery casts no shadows.
- Water reflects the sky gradient analytically, with no planar reflection pass.
- A fixed pool of explosion lights, so shader programs are never recompiled mid-round.
- Depth of field is a single 16-tap pass and is skipped for in-focus pixels.
- Particles are simulated on the CPU in capped pools, and debris shadows are off at Low.
- The visible sun sits in the backdrop while the light comes from the front, so tanks stay lit.

**Reduced motion** fixes the camera, disables shake, distortion, aberration and slow motion, softens flashes and removes UI animation.

## Known limits

- The app was cross-built on Linux. Launching on macOS, native full screen, Cmd+Q, real controllers and frame rate on an M4 have not been verified on hardware.
- The 3D surface is a height field, so tunnels are hidden. A digging shell is drawn through the ground, and the surface drops when the tunnel collapses.
- There are no teams, so the ally penalty applies only to self-damage.
- Because the barrel cannot aim below horizontal, the Railgun is weak against lower targets.
- The CPU solver does not plan bank shots or wrap-around shots on purpose.
- The replay is available only for kills in the current round.
- Changing graphics quality or palette mid-round rebuilds the scene and clears existing scorch marks.
- Long 50-round simulations let CPUs stockpile far more money than a normal 20-round match allows.
- In an 8-player free-for-all, a single match can rank presets out of order.
