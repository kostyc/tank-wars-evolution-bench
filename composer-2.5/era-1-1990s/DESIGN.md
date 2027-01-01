# Design — 1990s Era

## Technical choices

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Shell | **Electron 33** + **Vite** | Single offline `.app`, familiar web rendering, `npm test` on pure TS core |
| Rendering | **Canvas 2D** 640×480 | Authentic low-res pixel look, integer scale in CSS |
| Audio | **Web Audio** oscillators | Square waves match DOS beeps without asset files |
| Simulation | **Shared TS engine** | Same rules in browser, headless `tsx` sim, and Vitest |

## Shield rule

Raising a shield consumes the **turn action** (`shieldUsesTurn: true`): after `S`, the tank cannot move or fire until the next turn. **Auto-Defense** raises the best stored shield when a hit would land (no turn cost).

## Economy (per round segment)

| Event | Amount |
|-------|--------|
| Starting money | $500 |
| Damage dealt | +$1.20 per HP (to attacker) |
| Self / ally damage | ×1.5 / ×1.2 penalty (negative) |
| Kill bonus | +$450 |
| Round win | +$800 |
| Savings interest | +4% on cash before shop |

Shop prices are listed in `SHOP_PRICES` in `src/core/constants.ts`. Shells are unlimited and free.

## CPU logic

- **Intelligence 1:** random angle/power.
- **Intelligence 3+:** bracket search on angle/power vs terrain surface; error band widens at low intelligence.
- **Intelligence 5:** ~2px aim error + wind compensation.
- **Skill 1:** random shop item; **5:** prioritizes Heavy Shield, Homing Missile, Heavy Shell by range/HP.
- **Aggression 1:** nearest target; **5:** leader bias, finish weak tanks, grudge vs last damager.

Presets: Rookie (1/1/1), Grunt (2/2/3), Regular (3/3/3), Veteran (4/4/4), Ace (5/5/5).

## Physics

- Gravity `0.12`, power maps to muzzle speed `power * 0.18`.
- Wind −8…+8, drifts slightly each turn; shown in HUD.
- Terrain column height map with crumble passes after explosions.

## Anti-stalemate rule

If a combat round exceeds **220 turns** with more than one tank alive, a random survivor takes **35 HP** environmental damage each subsequent turn until the round ends. This keeps long CPU matches and simulations from looping endlessly without changing normal short rounds.

## Known limits (Stage 1)

- Glyph font covers basic ASCII; some symbols fall back to blanks.
- Electron **notarized signing** skipped (unsigned `.app`).
- **Railgun / homing** use simplified collision (sufficient for gameplay).
- macOS `.app` smoke test requires real Apple Silicon hardware.