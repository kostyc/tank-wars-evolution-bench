# Design: Tank Wars Evolution (1990s)

## Technical choices

- **2D side view.** Artillery aiming reads best in profile, and it matches the DOS era.
- **Plain JavaScript, no engine and no dependencies.** The rules live in `src/core/` with no DOM access, so the same code runs in the app, in `npm test` and in the headless simulation. Later eras can keep `src/core/` unchanged and replace `src/ui/`.
- **Native Cocoa + WKWebView host.** A roughly 150-line C program (`mac/host.c`) opens a resizable window and loads the bundled game from memory. It uses the WebKit that ships with macOS, so the download is under 100 KB and starts instantly. Talking to the Objective-C runtime from C lets it be cross-compiled on Linux.
- **Offline by construction.** The game is one HTML file with a Content Security Policy that blocks all network access. The web view uses a non-persistent data store; the only file written is `settings.json` in Application Support.
- **Software renderer.** `src/ui/gfx.js` draws into an 8-bit indexed 640×480 buffer. Nothing can appear outside the 226-colour palette. The battlefield is 640×400, with a 44 px status bar above and a 36 px control bar below.
- **Fixed timestep.** The simulation advances at 60 steps per second regardless of display rate or game speed.

```
src/core/   rng, data tables, terrain, physics, economy, battle, ai, match, sim
src/ui/     framebuffer, font, audio, battlefield view, screens and input
src/dev/    autoplay driver for dev mode
scripts/    bundler, dev server, sim CLI, e2e test, mac packager
mac/        native host source and prebuilt arm64 binary
```

## Determinism

The seed feeds separate random streams for each round's terrain, walls, wind and weapon scatter, plus one stream for CPU decisions. Terrain and the wind sequence therefore depend only on the seed and round number. CPU decisions repeat exactly when the same inputs are given. Visual effects use their own unseeded randomness.

## Rules

- 2 to 8 players, 1 to 20 rounds (default 10). The starting player rotates each round.
- Each tank starts a round with 100 HP and 60 fuel. Inventory carries over.
- Turn timer: off, 15, 30 or 60 s. When it expires the tank fires with its current aim.
- **Sudden death:** after 15 turns per player, a storm deals 5 damage to each tank at the start of its turn, rising by 3 per cycle. This prevents endless rounds.
- If the last tanks die together the round is a draw.
- **Teams (optional):** each player can join team A to D. A round ends when one side remains, and every member of that side gets a round win and the win bonus. This gives the friendly-fire penalty a purpose. If everyone picks the same team, the match is free-for-all.
- The shop opens after every round, including the last. The winner shops first, followed by the others in turn order. Bundles can be sold back for 50%. The limit is 99 of any item.
- Ranking is by round wins, then total earnings (net of penalties, including interest).

## Physics

| Constant | Value |
|---|---|
| Gravity | 160 px/s² |
| Launch speed at power 100 | 360 px/s |
| Wind | -10 to +10, 4 px/s² per unit |
| Wind drift per turn | -2 to +2 |
| Tank hit box | 14 × 8 px |
| Safe fall / fall damage | 10 px / 0.6 HP per extra px |
| Death explosion | radius 18, 30 damage |
| Driving | 1 fuel per px, 2 when climbing; max step 4 px; 3 fuel per px when buried |

Blast damage is full within 7 px of the centre and falls linearly to 25% at the edge: `damage × (1 − 0.75 × max(0, d − 7) / radius)`.

**Terrain** is a per-pixel bitmap. Explosions carve a disc and all dirt above the hole in those columns falls in. Digger tunnels and railgun channels stay open, but any chunk of dirt cut off from the ground falls. On Islands, a tank that sinks 2 px below the water line is destroyed.

**Walls** apply to the left and right edges. The sky is open.

## Economy

| Event | Money |
|---|---|
| Starting cash | $1500 |
| Damage to an enemy | +$10 per HP |
| Kill | +$750 |
| Round win | +$2000 |
| Interest after each round | 5% of cash, max $500 |
| Self damage | −$10 per HP |
| Damage to an ally | −$10 per HP |
| Killing an ally | −$750 |

Damage absorbed by shields pays nothing. Cash never drops below $0. Starting cash is only a cushion: the first round is fought with basic shells, as the shop first opens after round one.

## Weapons

| Weapon | Radius | Damage | Price | Qty | Details |
|---|---|---|---|---|---|
| Shell | 16 | 35 | Free | ∞ | |
| Heavy Shell | 24 | 50 | $600 | 5 | |
| Mini Nuke | 42 | 80 | $1800 | 2 | |
| Nuke | 72 | 130 | $4000 | 1 | Full-screen flash |
| Splitter | 16 | 30 | $1600 | 3 | 5 warheads fanned out at the apex |
| Cluster Bomb | 15 | 24 | $1000 | 3 | 15-damage impact, then 8 bomblets |
| Roller | 20 | 50 | $800 | 4 | Accelerates downhill; explodes on a tank, an obstacle, or when it stops |
| Bouncer | 18 | 36 | $1000 | 3 | Three bouncing impacts, each an explosion; spent after the third |
| Digger | 26 | 65 | $900 | 4 | Bores 45 px forward under the surface; detonates early near a tank |
| Dirt Bomb | 34 | 0 | $400 | 4 | Mound settles on the ground and can bury tanks |
| Napalm | – | 2–6 / 0.3 s | $1400 | 3 | 40 burning droplets flow downhill for about 3 s |
| Railgun | – | 60 | $1500 | 3 | 220 px beam through terrain; damages up to 2 tanks |
| Homing Missile | 20 | 55 | $1800 | 3 | While descending within 160 px, bends its path toward the nearest enemy |
| Earthquake | 90 | 8–22 | $1200 | 2 | Slumps slopes, opens fissures, shoves tanks 8–24 px; ignores shields |

## Defense and utility

| Item | Price | Qty | Rule |
|---|---|---|---|
| Light Shield | $600 | 2 | Absorbs 25 |
| Medium Shield | $1000 | 1 | Absorbs 50 |
| Heavy Shield | $2000 | 1 | Absorbs 100 |
| Deflector Shield | $1200 | 2 | Reflects the first shell that touches it, or absorbs one railgun beam; splash damage passes through |
| Parachute | $400 | 3 | Opens automatically on a damaging fall; one use each |
| Fuel Can | $200 | 1 | +120 fuel, used automatically when the tank runs dry |
| Repair Kit | $800 | 2 | Used automatically at turn start when HP is 70 or less; +30 HP |
| Tracer | $100 | 1 | Preview shot; does not end the turn |
| Auto-Defense | $1000 | 2 | One charge raises your best shield when an enemy shell comes within 24 px or a blast reaches you unshielded |

**Shield rule:** raising a shield is a free action and does not use the turn. S raises the strongest shield owned, and replaces an active shield only with a stronger one. Overflow damage goes to HP. Fall, earthquake and storm damage bypass shields. A surviving tank keeps its remaining shield charge into the next round.

## CPU players

| Preset | Intelligence | Skill | Aggression |
|---|---|---|---|
| Tin Rookie | 1 | 1 | 1 |
| Dust Brawler | 2 | 2 | 3 |
| Field Gunner | 3 | 3 | 3 |
| Iron Captain | 4 | 4 | 4 |
| Warlord Prime | 5 | 5 | 5 |

### Intelligence (aim)
1. Random angle toward the target's side and random power; 15% of shots go anywhere.
2. Textbook ballistic estimate that ignores wind and terrain, with wide error.
3. Starts from the same estimate, then corrects power in proportion to how far its last shot at that target fell short or long. Raises its arc if blocked.
4. Searches a few arcs with the real physics, underestimating wind by 10%, with moderate error.
5. Searches six arcs (plus ten more, including bank shots, if blocked) with full wind, gravity, walls and terrain, then refines angle and power. Adds about 0.35° and 0.45 power of noise. Aims Rollers uphill of the target and Diggers short of it, and avoids blasts near itself.

Levels 2 to 4 spend tracers to correct their aim.

### Skill (shopping and weapons)
1. Buys random items and fires a random owned weapon.
2. Buys from a short list of cheap favourites; fires randomly or picks the biggest number.
3. Follows a fixed shopping list; fires its most expensive weapon that is safe at that range.
4. Uses the level 5 evaluation with some noise and a smaller cash reserve.
5. Scores each owned weapon by expected damage, capped at the target's HP plus shield, minus a cost penalty. The score accounts for distance, self-damage, allies, clustered enemies, slopes and valleys, blocking hills, water and shields. It pops deflectors with a free shell and favours earthquakes against heavy shields. When shopping it buys essentials first and holds back $800 toward a Heavy Shield or Nuke, then spends everything before the final round. Levels 3 and up also drive away from crowding enemies and shorelines.

### Aggression (target)
Level 1 always picks the nearest enemy. Higher levels blend in bonuses for the match leader, for wounded tanks and for whoever last hit this CPU, while the weight on distance shrinks.

## Known limits

- Built and tested on Linux. The packaged app has been checked structurally (arm64 Mach-O, signature, bundle layout) but was not launched on a Mac during development.
- Without an Apple developer signature, recent macOS versions may require approval in System Settings the first time.
- The bitmap font has capital letters only.
- The Railgun cannot aim below horizontal because barrel angles stop at 0° and 180°.
- A buried tank that fires will usually detonate on itself unless it digs out or uses a Digger or Railgun.
- The shop after the final round has no effect on play; it is kept because the rules call for a shop after every round.
- In very steep canyons some targets are hard to reach even for the best CPU.
- Matches in progress are not saved.
