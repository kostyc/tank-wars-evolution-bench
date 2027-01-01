# Era 2027 (Modern) — composer-2.5

## Base reuse

Gameplay core (`src/core/*`, `src/ai/*`, tests) copied from **bench/composer-2.5-stage1** (`era-1-1990s/`) and evolved with a new Three.js presentation layer.

## Changes from Stage 1 (1990s)

- **Rendering:** WebGL / Three.js full 3D terrain mesh, PBR materials, dynamic shadows, GPU particles (explosions, smoke, dirt, napalm), bloom + ACES tone mapping post-processing; optional depth-of-field on High.
- **Camera:** Follows active shell, smooth zoom, impact shake on large blasts, optional kill-shot replay (last destroying hit).
- **Audio:** Spatial Web Audio (PannerNode) explosions and weapons; procedural mix (no external assets).
- **UI:** HTML/CSS overlay HUD and menus (Retina-sharp), animated transitions, collapsible key legend.
- **Input:** Gamepad API (sticks aim/move, triggers fire) alongside keyboard; mouse aim buttons preserved where applicable.
- **Accessibility:** Colorblind-safe player palette option, UI scale 0.85–1.35, reduced motion (less camera shake / particles).
- **Graphics quality:** Low / Medium / High preset; default **Medium** for 8-player 60 fps target on M4 Air.

## Timing log (UTC)

| Milestone | Time |
|-----------|------|
| Stage start | 2027-01-01T20:24:43Z |
| First playable (game launch + round) | 2027-01-01T20:29:14Z |
| Finish | 2027-01-01T20:30:30Z |