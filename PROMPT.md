# Tank Wars Evolution: Model Benchmark Prompt (v2: standalone macOS app)

Use this prompt word for word, with every model under test (Composer 2.5, Grok 4.7, Gemini Neon, Grok 5 Beta).
Each model works only in its own folder:

```
tankwars-bench/
  composer-2.5/
  grok-4.7/
  gemini-neon/
  grok-5/
```

Inside its folder, each model builds five playable builds, one per era, in this order. Each era starts as a copy of the era before it and evolves from there:

```
era-1-1990s/  era-2-2000s/  era-3-2010s/  era-4-2020s/  era-5-present/
```

Run the stages one at a time: send the MASTER SPEC plus STAGE 1, and only after Stage 1 is done, send STAGE 2, and so on.

---

## MASTER SPEC (send with every stage)

You are building **Tank Wars Evolution**, a standalone Mac game. It's an original turn-based artillery game in the spirit of 1990s DOS games like Tank Wars and Scorched Earth. Use no code, names, art or sound from those games. The gameplay rules below are fixed and must behave the same in every era. What changes from era to era is the presentation: graphics, effects, sound, UI polish and camera. You make all design and technical choices not fixed here (2D, 2.5D or 3D, engine, art style), and you write down each choice in `DESIGN.md`.

### Platform rules
- **The game must run standalone on a MacBook Air (Apple M4, 16 GB RAM, macOS 27) by double-clicking it.** Deliver a packaged macOS app, `Tank Wars Evolution (<era>).app`, built for Apple Silicon (arm64). No terminal, dev server, browser, internet connection or installed runtime can be required to play.
- You choose how to build it: for example a web-tech game wrapped with Electron or Tauri, a native engine (Godot, Bevy, SDL), or anything else that meets these rules. Explain the choice in `DESIGN.md`.
- The repo includes a single build command (`npm run package:mac` or the equivalent) that produces the `.app`, plus a zipped copy (`dist-mac/TankWarsEvolution-<era>-mac-arm64.zip`). `README.md` says how to build it and how to open it the first time. It's unsigned, so it opens with right-click, then Open. No Apple developer account is needed.
- The app works fully offline: no login, no accounts, no backend, no network calls, no analytics, no auto-update.
- All art and audio are generated in code or made by you. No third-party copyrighted assets. Open-source libraries and engines are allowed; list them with their licenses in `README.md`.
- Runs at 60 fps on that MacBook Air, in a resizable window with a full-screen toggle (F or Cmd+Ctrl+F). Cmd+Q quits.
- Settings and the last game setup are saved locally (in the app's own data folder) only.
- There's a seed field on the setup screen. The same seed gives the same terrain, wind sequence and CPU decisions, so runs can be compared.
- A developer mode for testing (dev server, headless sim, tests) is fine, as long as the packaged `.app` is the real deliverable.

### Players
- 2 to 8 players in any mix of humans (hot-seat, one keyboard) and computer players.
- Each player has a name, a color, and a type: Human or CPU.
- Every CPU player has three settings, each on a 1 to 5 scale:
  - **Intelligence** (aim): 1 fires nearly at random; 3 adjusts from its own misses; 5 works out the shot, allowing for wind, gravity and the weapon, with a small human-like error.
  - **Skill** (shopping and weapon choice): 1 buys at random; 5 picks the best weapon for the target's distance, the terrain and the target's shield, and saves money for key items.
  - **Aggression** (target choice): 1 shoots whoever is nearest; 5 goes after the leader, finishes off weak tanks and holds a grudge against whoever hit it last.
- There are five named presets (your names, not copied): 1/1/1, 2/2/3, 3/3/3, 4/4/4 and 5/5/5. Custom values are also allowed.

### Match structure
- A match has N rounds (set from 1 to 20, default 10). The last tank standing wins the round.
- Money comes from damage dealt, kills (a bonus) and winning the round (a bigger bonus), plus a small interest payment on savings between rounds. Self-damage and hitting allies cost money. Balance the numbers, and put the table in `DESIGN.md`.
- **The shop opens after every round.** Everyone buys with the money they earned, in turn order, winner first. CPU players buy automatically based on their Skill. Items carry over until used.
- The match winner has the most round wins; ties go to total earnings. Show an end-of-match scoreboard.

### Turn rules and physics
- On your turn you can change the barrel angle (0 to 180°) and power (0 to 100), choose a weapon, move the tank (this burns fuel), raise a shield, then fire. There's an optional turn timer (off, 15, 30 or 60 seconds).
- Shells follow a ballistic arc under gravity and wind. Wind changes each round and drifts a little each turn. Show its strength and direction at all times.
- The terrain is fully destructible: craters, tunnels, and dirt that falls when its support is gone. Tanks fall, and fall damage applies unless a Parachute is equipped.
- Walls are a setting: Open (shells leave the map), Wrap, Bounce, Concrete (shells detonate), or Random each round.
- Terrain types are a setting: Rolling hills, Mountains, Canyons, Islands (with water that kills tanks), or Random.
- A tank has 100 HP. At 0 HP it's destroyed with a small explosion that damages nearby tanks.

### Weapons (all required, same behavior in every era)
| # | Weapon | Behavior |
|---|--------|----------|
| 1 | Shell | Small blast. Unlimited and free. |
| 2 | Heavy Shell | Medium blast. |
| 3 | Mini Nuke | Large blast. |
| 4 | Nuke | Huge blast with a screen flash. |
| 5 | Splitter (MIRV) | Splits into 5 warheads at the top of its arc. |
| 6 | Cluster Bomb | Bursts into 8 bomblets that scatter on impact. |
| 7 | Roller | Rolls downhill after landing and blows up on hitting a tank or stopping. |
| 8 | Bouncer | Bounces 3 times, exploding on each bounce. |
| 9 | Digger | Tunnels through the ground for a short distance, then detonates. |
| 10 | Dirt Bomb | Adds a mound of dirt (buries tanks or builds cover). No damage. |
| 11 | Napalm | Burning liquid that flows downhill and does damage over time. |
| 12 | Railgun | Fires in a straight line, ignoring gravity and wind, and pierces 1 tank. Short range. |
| 13 | Homing Missile | Steers a little toward the nearest enemy near the end of its flight. |
| 14 | Earthquake | Shakes the ground near impact so tanks slide and fall. |

### Defense and utility (all required)
| Item | Behavior |
|------|----------|
| Light / Medium / Heavy Shield | Soaks up 25 / 50 / 100 damage, then breaks. Raising it uses your turn action only if your Shield rule says so; document the rule. |
| Deflector Shield | Sends the first incoming shell back off its surface. Breaks after one use. |
| Parachute | Stops fall damage. |
| Fuel (per can) | Lets the tank move further. |
| Repair Kit | Restores 30 HP at the start of your turn. |
| Tracer | A free preview shot that draws the arc and does no damage. One per purchase. |
| Auto-Defense | Switches on your best shield automatically when a shell is about to hit. |

### Controls (must be easy to understand)
- A key legend is always visible on screen during play (it can be collapsed), and **H** opens a full help screen.
- Default keys:
  - Left / Right arrows: barrel angle (hold Shift for fine steps)
  - Up / Down arrows: power (hold Shift for fine steps)
  - Space: fire
  - Tab or Q / E: switch weapon
  - A / D: move the tank
  - S: raise a shield
  - T: fire a tracer
  - P: pause
  - Esc: menu
  - Enter: confirm in menus and the shop
- The mouse is optional: click the buttons, drag to aim. Every action also works from the keyboard alone.
- Whose turn it is, their money, their weapon and its ammo, the angle and the power are always visible.

### Required quality bar for every era
0. `npm run package:mac` (or the equivalent) produces an arm64 `.app` that opens by double-click on the MacBook Air with Wi-Fi turned off.
1. A new game of 8 players (mixed Human and CPU) plays 10 rounds with the shop after each round, with no errors in the console.
2. A headless CPU-vs-CPU simulation mode (`?sim=1&seed=…&rounds=50` or an npm script) runs 50 rounds of 8 CPUs with no crash or soft-lock, and prints the winners and an average turn time.
3. Unit tests cover the projectile physics, wind, terrain destruction, the damage and money tables, and CPU aiming (Intelligence 5 hits a still target at least 70% of the time in calm wind). They run with `npm test`.
4. `README.md` covers how to build and open the app, the controls, the era features and the libraries used. `DESIGN.md` covers the design decisions, balance tables, CPU logic and known limits.
5. `ERA-NOTES.md` lists what changed from the previous era, plus a timing log: the stage start time, the time the game first launched and played a round (time to first playable), and the finish time, all in UTC.

---

## STAGE 1: 1990s (`era-1-1990s/`)
Build the full game described above with a 1990s DOS look: a low-resolution pixel canvas (320×200 or 640×480 scaled up with crisp pixels), a limited palette (256 colors or fewer), a bitmap-style font, beeps and square-wave sound effects, a text-mode style shop and menus. All gameplay rules, weapons, items, CPU players and controls are complete in this stage. Later stages must not add gameplay features that the 1990s build lacks.

## STAGE 2: 2000s (`era-2-2000s/`)
Copy Stage 1 and evolve the presentation to the look of 2000s Flash and PC games: smooth anti-aliased 2D vector art, gradient skies, particle explosions and smoke, tanks that animate as they move, a cleaner UI with icons, a shop with item cards, and richer synthesized sound. The gameplay must play exactly the same, with the same seed giving the same results.

## STAGE 3: 2010s (`era-3-2010s/`)
Copy Stage 2 and evolve to a 2010s HD indie look: high-resolution 2D, parallax backgrounds, dynamic lighting from explosions, screen shake, slow motion on kill shots, day and night or weather (visual only, unless it's shown as wind), a modern HUD, and a projectile camera that follows the shell. The gameplay stays the same.

## STAGE 4: 2020s (`era-4-2020s/`)
Copy Stage 3 and evolve to a 2020s look: GPU rendering (WebGL, WebGPU, Metal or your engine's renderer) with shaders, 2.5D or 3D terrain and tanks (your choice), volumetric-looking explosions, physics-based debris, post-processing (bloom, color grading), a smooth cinematic camera, and accessibility options (colorblind palettes, text size, reduced motion). The gameplay stays the same.

## STAGE 5: Present day (`era-5-present/`)
Copy Stage 4 and push to the best current-day visuals you can make run at 60 fps on the MacBook Air: full 3D, physically based materials, a destructible 3D terrain surface, high-quality lighting and shadows, particle systems, replay of the last kill shot, spatial audio, and controller support (Gamepad API) alongside the keyboard. The gameplay stays the same, and an 8-player match must still hold 60 fps on the MacBook Air. If you have to cut effects for speed, write down what you cut and why.

---

## Benchmark rules (for the person running the test, not sent to the model)
- Same prompt text, same empty starting folder, and no human code edits for every model.
- Each stage gets the stage prompt plus at most **2 fix prompts**. Each fix prompt may only paste errors or failed checks from the quality bar, and gives no design hints.
- Test every build on the MacBook Air itself: unzip it, right-click and Open, with Wi-Fi off.
- Record for each stage and model: wall time, tokens or cost if shown, number of fix prompts, whether each quality-bar check passed, and the sim output.
- Score each stage out of 10 on each of: Rules complete (all weapons, items, shop and CPU settings), Stability (the quality-bar checks), CPU opponents (do the difficulty levels feel different?), Controls clarity, Era look (does it read as that decade?), Performance, and Code quality (structure, tests, docs). Add an overall "fun" score from a 10-round play session.
