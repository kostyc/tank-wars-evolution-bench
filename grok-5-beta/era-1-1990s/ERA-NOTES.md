# ERA-NOTES: Stage 1 (1990s)

Model: grok-5-beta

## Timing log (UTC)

| Event | Time | Elapsed |
|---|---|---|
| Stage start | 2027-01-02T14:42:54Z | 0 |
| First playable (game launched and played a round, commit bab5127) | 2027-01-02T14:53:56Z | 11m 02s |
| Finish | 2027-01-02T14:58:36Z | 15m 42s |

## Changes from the previous era

There is no previous era. This is the first build, written from an empty folder. It contains:

- The complete rules engine in `src/core/`: ballistics, wind, destructible terrain, 14 weapons, 9 items, economy, shop, CPU opponents and match flow.
- A 1990s DOS presentation in `src/ui/`: 640×480 indexed-colour renderer, bitmap font, text-mode menus and synthesised square-wave audio.
- A native macOS arm64 host and a one-command packager.
- Unit tests, a headless simulator and a browser end-to-end test.

## Quality checks (run on Linux x86_64)

| # | Check | Result |
|---|---|---|
| 0 | `npm run package:mac` | Pass for packaging: produces an ad-hoc signed arm64 Mach-O app bundle and zip. Launching it needs a Mac. |
| 1 | 8-player, 10-round mixed match | Pass: 3 humans and 5 CPUs driven through the dev build in headless Chrome, 10 rounds, 10 shops, 117 human shots, 43 purchases, no console errors. |
| 2 | 50-round headless simulation | Pass: no crash or soft-lock. |
| 3 | `npm test` | Pass: 51 of 51 tests. |
| 4 | README.md and DESIGN.md | Pass. |
| 5 | ERA-NOTES.md | Pass. |

Rendering held 60 fps in headless Chrome with 8 tanks.

### Checks that need the real Mac

- Unzipping and opening the app by double-click or right-click > Open with Wi-Fi off, including the Gatekeeper prompt.
- The native window: resizing, full screen with F and Cmd+Ctrl+F, Cmd+Q, and quitting when the window closes.
- Audio output and keyboard handling inside WKWebView.
- Saving settings to `~/Library/Application Support/Tank Wars Evolution 1990s/`.
- Sustained 60 fps on the MacBook Air M4.

## Simulation output

`npm run sim -- --seed=1990 --rounds=50`

```
Round  1 [mountains/bounce] winner: Dune (77 turns)
Round  2 [canyons/concrete] winner: Ember (41 turns)
Round  3 [mountains/open] winner: Havoc (52 turns)
Round  4 [canyons/wrap] winner: Ace (124 turns)
Round  5 [hills/bounce] winner: Grit (72 turns)
Round  6 [islands/wrap] winner: Bolt (75 turns)
Round  7 [hills/wrap] winner: Cinder (64 turns)
Round  8 [mountains/concrete] winner: Havoc (80 turns)
Round  9 [mountains/wrap] winner: Dune (49 turns)
Round 10 [mountains/bounce] winner: Ember (49 turns)
Round 11 [canyons/open] winner: Havoc (59 turns)
Round 12 [hills/bounce] winner: Bolt (93 turns)
Round 13 [hills/concrete] winner: Ember (52 turns)
Round 14 [mountains/open] winner: Havoc (89 turns)
Round 15 [canyons/wrap] winner: Grit (55 turns)
Round 16 [islands/bounce] winner: Bolt (39 turns)
Round 17 [hills/wrap] winner: Cinder (84 turns)
Round 18 [islands/concrete] winner: Dune (32 turns)
Round 19 [islands/concrete] winner: Cinder (47 turns)
Round 20 [mountains/open] winner: Havoc (100 turns)
Round 21 [canyons/wrap] winner: Dune (34 turns)
Round 22 [mountains/concrete] winner: Ember (78 turns)
Round 23 [canyons/wrap] winner: Flint (78 turns)
Round 24 [mountains/concrete] winner: Flint (68 turns)
Round 25 [hills/open] winner: Dune (52 turns)
Round 26 [mountains/open] winner: Dune (51 turns)
Round 27 [hills/wrap] winner: Cinder (67 turns)
Round 28 [canyons/concrete] winner: Cinder (89 turns)
Round 29 [islands/wrap] winner: Cinder (27 turns)
Round 30 [islands/concrete] winner: Ember (41 turns)
Round 31 [islands/wrap] winner: Ember (37 turns)
Round 32 [hills/wrap] winner: Cinder (37 turns)
Round 33 [mountains/concrete] winner: Grit (51 turns)
Round 34 [canyons/bounce] winner: Bolt (110 turns)
Round 35 [mountains/open] winner: Dune (65 turns)
Round 36 [hills/wrap] winner: Ember (29 turns)
Round 37 [islands/concrete] winner: Havoc (31 turns)
Round 38 [islands/wrap] winner: Havoc (38 turns)
Round 39 [hills/wrap] winner: Grit (74 turns)
Round 40 [islands/bounce] winner: Ember (40 turns)
Round 41 [mountains/wrap] winner: Havoc (74 turns)
Round 42 [islands/wrap] winner: Grit (45 turns)
Round 43 [hills/concrete] winner: Havoc (52 turns)
Round 44 [canyons/wrap] winner: Bolt (116 turns)
Round 45 [canyons/bounce] winner: Dune (59 turns)
Round 46 [islands/bounce] winner: Dune (33 turns)
Round 47 [mountains/concrete] winner: Ace (51 turns)
Round 48 [hills/concrete] winner: Cinder (56 turns)
Round 49 [hills/bounce] winner: Cinder (32 turns)
Round 50 [mountains/bounce] winner: Ember (56 turns)

Tank Wars Evolution sim: seed=1990 rounds=50 players=8

Rank Name    CPU    Wins Kills  Earned
   1 Ember   5/5/5     9    74  149630
   2 Dune    4/4/4     9    60  133297
   3 Cinder  3/3/3     9    56  117363
   4 Havoc   3/3/3     9    50  101418
   5 Grit    2/2/3     5    40   79057
   6 Bolt    2/2/3     5    28   73250
   7 Ace     1/1/1     2     6   16354
   8 Flint   1/1/1     2     3   11148

Match winner: Ember
Turns played: 3003 (longest round 124)
Average turn time: 0.63 ms (max 23.0 ms, total 1.9 s)
Weapons fired: shell=1700 heavy=719 roller=117 homing=96 cluster=82 splitter=69 mininuke=46 napalm=45 bouncer=42 digger=24 dirt=24 railgun=18 nuke=10 quake=10
```

## Build metrics

- Non-blank lines of source: 4090 (game 3050, tests 490, scripts 391, native host 159)
- Zipped app: 56,877 bytes
