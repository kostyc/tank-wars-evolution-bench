# Design — Tank Wars Evolution (2027)

## Choices

- **Presentation:** Full 3D side-battlefield. The 1990s simulation stays 2D (x, y) so seeds, physics, and CPU decisions stay comparable. The renderer lifts that world into a 3D heightfield with depth, PBR materials, lights, shadows, particles, and a cinematic camera.
- **Why not a new physics engine:** The master spec requires the same weapon, wind, dirt, and CPU behavior as earlier eras. Keeping the proven Stage 1 sim and evolving only presentation avoids rule drift.
- **Engine:** ES modules + Three.js 0.170 on WebGL. Simulation modules have no DOM dependency, so Node can run tests and the headless sim.
- **Packaging:** Electron 33, darwin-arm64. One `npm run package:mac` command downloads the official runtime and writes the `.app` plus zip. Electron cross-builds from Linux and needs no extra Mac runtime on the Air.
- **Offline:** No network calls. Saves go to Electron `userData` (or `localStorage` in the optional browser dev mode).
- **Default quality:** Medium. Low drops shadows, bloom, and pixel ratio. High adds denser terrain, more particles, 2048 shadows, and depth of field. Medium is the 60 fps target for 8 players on a MacBook Air M4.
- **Cuts for speed:** No real-time global illumination, no GPU fluid napalm, no tessellated voxel terrain. Destruction is a rebuilt heightfield plus dirt skirts driven by the 2D bitmap. Depth of field is High-only.

## Shield rule

Raising a shield is a **free action**. It does not end the turn. The player may still move, aim, change weapon, and fire. `S` cycles owned shields (Light → Medium → Heavy → Deflector). Auto-Defense raises the best owned shield when a shell is about to hit, including off-turn.

Repair kits apply automatically at the start of the owner's turn if HP is below 100.

A Parachute is consumed when it prevents fall damage.

## World and physics

- World: 640×400 playfield, gravity 140 px/s², wind acceleration 18 px/s² per wind unit.
- Power 0–100 maps linearly to launch speed (`power * 3.15`).
- Angle 0° fires right, 90° fires up, 180° fires left.
- Wind is chosen each round in `[-4.5, 4.5]` and drifts by up to `±0.45` each turn, clamped to `[-6, 6]`.
- Terrain is a solid bitmap. Explosions carve circles. Unsupported dirt falls straight down. Islands use a waterline; tanks that end in water are destroyed.
- The 3D surface samples that bitmap every few columns and rebuilds when the dirt changes, so craters and fallen dirt show up as a deformed landscape.
- Walls: Open, Wrap, Bounce, Concrete, or Random each round.
- Terrain types: Rolling hills, Mountains, Canyons, Islands, or Random.
- Same seed rebuilds the same terrain, wind sequence, and CPU decisions.

## Damage table

| Source | Radius | Max damage |
|--------|--------|------------|
| Shell | 14 | 38 |
| Heavy Shell | 22 | 54 |
| Mini Nuke | 36 | 74 |
| Nuke | 56 | 98 + screen flash |
| Splitter warhead | 14 | 36 |
| Cluster bomblet | 12 | 30 |
| Roller | 16 | 44 |
| Bouncer (each bounce) | 14 | 32 |
| Digger | 18 | 42 |
| Dirt Bomb | 22 | 0 (adds dirt) |
| Napalm tick | 10 | 12 over time |
| Railgun hit | 5 | 62, pierces 1 tank, range 190 |
| Homing Missile | 18 | 50 |
| Earthquake | 44 | 18 + slide/fall |
| Death blast | 14 | 22 |
| Fall | — | 0 if drop ≤ 8 px, else `(drop-8)*1.35` |

Blast damage falls off linearly: `max(1, round(maxDamage * (1 - dist/radius)))` inside the radius.

Shields soak 25 / 50 / 100, then break. Deflector reflects the first incoming shell and breaks.

## Money table

| Event | Amount |
|-------|--------|
| Damage dealt | $12 per HP |
| Kill | $600 |
| Round win | $2500 |
| Interest between rounds | 5% of current cash |
| Self-damage | −$18 per HP |
| Ally damage | −$18 per HP (reserved; this build has no teams) |

Cash cannot go below 0. Match rank is round wins, then total earnings.

## Shop

The shop opens after every round, including the last. Order is winner first, then the other players by seat. Items carry over until used. Starting kit: unlimited Shells, 2 Heavy Shells, 40 fuel.

| Item | Price | Pack |
|------|-------|------|
| Heavy Shell | 800 | 3 |
| Mini Nuke | 2200 | 1 |
| Nuke | 5500 | 1 |
| Splitter | 2800 | 1 |
| Cluster Bomb | 2400 | 1 |
| Roller | 1600 | 2 |
| Bouncer | 1800 | 2 |
| Digger | 1500 | 2 |
| Dirt Bomb | 600 | 3 |
| Napalm | 2000 | 1 |
| Railgun | 3200 | 1 |
| Homing Missile | 3000 | 1 |
| Earthquake | 2600 | 1 |
| Light / Medium / Heavy Shield | 700 / 1400 / 2600 | 1 |
| Deflector | 3000 | 1 |
| Parachute | 500 | 2 |
| Fuel can | 400 | +50 fuel |
| Repair Kit | 900 | 1 |
| Tracer | 200 | 3 |
| Auto-Defense | 1800 | 1 |

## CPU logic

Presets (original names):

| Preset | I / S / A |
|--------|-----------|
| GREEN CREW | 1/1/1 |
| SPOTTER | 2/2/3 |
| REGULAR | 3/3/3 |
| VETERAN | 4/4/4 |
| ACE GUNNER | 5/5/5 |

**Intelligence (aim)**  
1: nearly random angle and power.  
2: faces the target with a wide random spread.  
3: adjusts from its own last miss, blended with a coarse ballistic search.  
4: searches angle/power and refines, with moderate error.  
5: fine search that accounts for gravity, wind, walls, and terrain, plus a small human-like error (±0.45°, ±0.7 power). In calm wind this hits a still target at least 70% of the time.

**Skill (shop and weapon)**  
1: buys random affordable items and picks a random owned weapon.  
3: prefers Heavy Shells, light shields, repair, fuel.  
5: saves toward a Nuke when cash is mid-range, then buys heavy shields, repair, Auto-Defense, and weapons that fit range and the target's shield.

**Aggression (target)**  
1: nearest enemy.  
3: nearest, sometimes a weak tank.  
5: grudge against whoever hit last, then weak tanks, then the match leader.

A round ends when one tank remains, or after 240 turns. If the turn cap hits, the living tank with the most HP wins.

## Camera, audio, and accessibility

- Overview camera frames the living tanks. During flight it follows the shell. Impacts pull in. Nukes and large blasts shake the view unless Reduced motion is on.
- After a kill, the last recorded shell path is replayed unless Reduced motion is on.
- Audio is synthesized in Web Audio and placed with HRTF panners from the camera listener.
- Colorblind mode swaps player colors to a high-separation palette. UI scale ranges from 0.8 to 1.6.

## Known limits

- Gameplay physics remain 2D; the 3D mesh is a presentation of that bitmap.
- This build has no team mode; the ally-damage penalty is implemented for completeness.
- The packaged `.app` is unsigned.
- Linux can run tests, the headless sim, the browser/Electron dev window, and cross-package the Mac app. Double-click launch, Gatekeeper Open, Retina scaling, and 60 fps on the M4 Air still need the real Mac.
- Tracer previews use the Shell arc.
- Napalm is a surface fire line, not a full fluid sim.
- Visual flight is stepped in the UI; the headless sim resolves shots instantly.
- Kill-shot replay is cinematic only; it does not change the match state.
