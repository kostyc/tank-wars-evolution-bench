# Tank Wars Evolution: AI Model Benchmark

## Download and play

| Model | 1990s | Present day (2027) |
|-------|-------|--------------------|
| Composer 2.5 | [Download 1990s](https://github.com/kostyc/tank-wars-evolution-bench/raw/main/composer-2.5/era-1-1990s/dist-mac/TankWarsEvolution-1990s-mac-arm64.zip) (95 MB) | [Download Present day](https://github.com/kostyc/tank-wars-evolution-bench/raw/main/composer-2.5/era-2027-modern/dist-mac/TankWarsEvolution-2027-modern-mac-arm64.zip) (97 MB) |
| Grok 4.7 | [Download 1990s](https://github.com/kostyc/tank-wars-evolution-bench/raw/main/grok-4.7/era-1-1990s/dist-mac/TankWarsEvolution-1990s-mac-arm64.zip) (81 MB) | [Download Present day](https://github.com/kostyc/tank-wars-evolution-bench/raw/main/grok-4.7/era-2027-modern/dist-mac/TankWarsEvolution-2027-mac-arm64.zip) (81 MB) |
| Gemini Neon | [Download 1990s](https://github.com/kostyc/tank-wars-evolution-bench/raw/main/gemini-neon/era-1-1990s/dist-mac/TankWarsEvolution-1990s-mac-arm64.zip) (84 MB) | [Download Present day](https://github.com/kostyc/tank-wars-evolution-bench/raw/main/gemini-neon/era-2027-modern/dist-mac/TankWarsEvolution-2027-mac-arm64.zip) (84 MB) |
| Grok 5 (grok-5-beta) | [Download 1990s](https://github.com/kostyc/tank-wars-evolution-bench/raw/main/grok-5-beta/era-1-1990s/dist-mac/TankWarsEvolution-1990s-mac-arm64.zip) (57 KB) | Coming soon ([PR #10](https://github.com/kostyc/tank-wars-evolution-bench/pull/10)) |

These builds are unsigned and run on **Apple Silicon Macs only**. To open one for the first time:

1. Download the zip and double-click it to unzip.
2. In Finder, right-click (or Control-click) the app and choose **Open**.
3. Click **Open** again to confirm.

A side-by-side test of AI coding models (Composer 2.5, Grok 4.7, Gemini Neon, and Grok 5 (grok-5-beta)). Each one builds the same game from the same prompt, with no human code edits, and we compare the results.

## The game
**Tank Wars Evolution** is an original turn-based artillery game in the spirit of early-1990s DOS classics like Tank Wars and Scorched Earth:
- 2 to 8 players, humans (hot-seat) and computer opponents, with adjustable intelligence, skill and aggression
- Destructible terrain, wind, gravity and walls
- 14 weapons (from a basic shell to nukes, splitters, napalm, a railgun, homing missiles and earthquakes) plus shields, deflectors, parachutes, fuel and repair kits
- A shop after every round, where you spend the money you earned in battle
- Simple, always-visible keyboard controls, with no login and no internet
- Delivered as a **standalone macOS app** that runs by double-click on a MacBook Air (Apple M4)

## The evolution
Each model builds the game **twice, once per era**. The gameplay stays exactly the same, and only the presentation evolves:

| Stage | Era | Look |
|-------|-----|------|
| Stage 1 | 1990s (`era-1-1990s/`) | Low-res pixel art, limited palette, square-wave beeps |
| Stage 2027 | Present day (`era-2027-modern/`) | Full 3D, physically based materials, spatial audio, gamepad |

This tests more than one-shot coding. It also tests whether a model can keep evolving its own codebase from the 1990s era to the present day without breaking the rules it built in Stage 1.

## The contestants
| Folder | Model |
|--------|-------|
| [`composer-2.5/`](composer-2.5/) | Composer 2.5 |
| [`grok-4.7/`](grok-4.7/) | Grok 4.7 |
| [`gemini-neon/`](gemini-neon/) | Gemini Neon |
| [`grok-5-beta/`](grok-5-beta/) | Grok 5 (grok-5-beta) |

## How the test is run
- Every model gets **exactly the same prompt**: [PROMPT.md](PROMPT.md).
- The present-day era (Stage 2027) starts from the model's own 1990s build (Stage 1).
- Each stage allows at most **2 fix prompts**, and those may only paste errors or failed checks. There are **no design hints and no human code edits**.
- Every build is tested on the same MacBook Air with Wi-Fi off, using the quality bar in the prompt: the packaged app opens, an 8-player 10-round game runs clean, a 50-round CPU-vs-CPU stress run passes, unit tests pass, and it holds 60 fps.
- **Speed and cost are measured too:** wall time, time to first playable build, tokens in and out, cost, fix prompts and lines of code, for each stage.
- A shared seed means the same terrain, wind and computer decisions, so builds can be compared fairly.

Full rules: [BENCHMARK.md](BENCHMARK.md). Scores: [RESULTS.md](RESULTS.md).

## Status
| Model | 1990s | Present day (2027) |
|-------|-------|--------------------|
| Composer 2.5 | Complete (PR #2) | Complete (PR #4) |
| Grok 4.7 | Complete (PR #3) | Complete (PRs #5 and #6) |
| Gemini Neon | Complete (PR #1) | Complete (PR #7) |
| Grok 5 (grok-5-beta) | Running | Running |

## License
MIT. The game concept is an homage; no code, names, art or sound from the original games are used.