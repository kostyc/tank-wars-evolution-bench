# Design — 2027 Modern Era

## Technical choices

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Shell | **Electron 33** + **Vite** | Offline double-click `.app`, same TS core as headless sim/tests |
| Rendering | **Three.js** WebGL 3D | Heightfield mesh, PBR, shadows, particles, bloom/ACES post-processing at 60 fps target on M4 Air |
| UI | **HTML/CSS overlay** | Sharp text on Retina, accessibility scaling without canvas fonts |
| Audio | **Web Audio** + stereo panning | Spatial explosions by X; procedural buffers (no assets) |
| Input | Keyboard + **Gamepad API** | Spec controller support alongside mandatory keys |
| Gameplay core | **Unchanged TS engine** from Stage 1 | Identical weapons, shop, CPU, physics |

### Why full 3D (not 2.5D)

Side-view artillery maps cleanly to an X/Y heightfield extruded in depth with lit materials. True 3D enables shadowed terrain destruction, camera motion, and particle depth without faking parallax in 2D layers.

### Graphics quality presets

| Preset | Shadows | Bloom | Particles | Default |
|--------|---------|-------|-----------|---------|
| Low | Off | Off | Minimal | |
| Medium | On | Medium | Standard | **Yes** (8 players @ 60 fps) |
| High | On | Strong | Dense | M4 Air may dip with 8 + many nukes; reduce to Medium if needed |

**Reduced motion** disables camera shake, shortens kill replay, and skips extra dirt particles.

**Cut for speed (High still):** screen-space depth of field is omitted — cost on integrated GPU with post-stack; documented here instead of shipping a stuttery DoF pass.

## Shield rule

Raising a shield consumes the **turn action** (`shieldUsesTurn: true`). **Auto-Defense** raises the best stored shield when a hit would land (no turn cost).

## Economy

| Event | Amount |
|-------|--------|
| Starting money | $500 |
| Damage dealt | +$1.20 per HP |
| Self / ally damage | ×1.5 / ×1.2 penalty |
| Kill bonus | +$450 |
| Round win | +$800 |
| Savings interest | +4% before shop |

Shop prices in `src/core/constants.ts`. Shell unlimited/free.

## CPU logic

Same as Stage 1: Intelligence 1–5 (aim), Skill 1–5 (shop), Aggression 1–5 (targeting). Presets Rookie → Ace.

## Accessibility

- **Colorblind palette:** Okabe–Ito inspired tank colors
- **UI scale:** 0.85–1.35 via setup
- **Reduced motion:** less camera/particle motion

## Known limits

- Unsigned `.app`; Gatekeeper requires right-click Open
- **macOS hardware smoke** (offline `.app`, 8-player UI session) not run on Linux CI
- Kill-shot replay stores last projectile positions (approximate, not full recording)
- Mouse drag-aim buttons not implemented (keyboard + gamepad complete)

## Anti-stalemate

220 turns per combat round → random survivor takes 35 HP until one tank remains (unchanged from Stage 1).