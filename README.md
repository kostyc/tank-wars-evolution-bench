# Tank Wars Evolution: AI Model Benchmark

A side-by-side test of AI coding models (Composer 2.5, Grok 4.7, Gemini Neon, and Grok 5 Beta when available). Each one builds the same game from the same prompt, with no human code edits, and we compare the results.

## The game
**Tank Wars Evolution** is an original turn-based artillery game in the spirit of early-1990s DOS classics like Tank Wars and Scorched Earth:
- 2 to 8 players, humans (hot-seat) and computer opponents, with adjustable intelligence, skill and aggression
- Destructible terrain, wind, gravity and walls
- 14 weapons (from a basic shell to nukes, splitters, napalm, a railgun, homing missiles and earthquakes) plus shields, deflectors, parachutes, fuel and repair kits
- A shop after every round, where you spend the money you earned in battle
- Simple, always-visible keyboard controls, with no login and no internet
- Delivered as a **standalone macOS app** that runs by double-click on a MacBook Air (Apple M4)

## The evolution
Each model builds the game **five times, once per era**. The gameplay stays exactly the same, and only the presentation evolves:

| Stage | Era | Look |
|-------|-----|------|
| 1 | 1990s | Low-res pixel art, limited palette, square-wave beeps |
| 2 | 2000s | Smooth Flash-style vector 2D, particles |
| 3 | 2010s | HD indie 2D, parallax, dynamic lighting, shell camera |
| 4 | 2020s | GPU shaders, 2.5D or 3D, post-processing, accessibility |
| 5 | Present day | Full 3D, physically based materials, spatial audio, gamepad |

This tests more than one-shot coding. It also tests whether a model can keep evolving its own codebase across five big iterations without breaking the rules it built in Stage 1.

## The contestants
| Folder | Model |
|--------|-------|
| [`composer-2.5/`](composer-2.5/) | Composer 2.5 |
| [`grok-4.7/`](grok-4.7/) | Grok 4.7 |
| [`gemini-neon/`](gemini-neon/) | Gemini Neon |
| [`grok-5/`](grok-5/) | Grok 5 Beta (when access is available) |

## How the test is run
- Every model gets **exactly the same prompt**: [PROMPT.md](PROMPT.md).
- The stages are sent one at a time, and each era starts from the model's own previous era.
- Each stage allows at most **2 fix prompts**, and those may only paste errors or failed checks. There are **no design hints and no human code edits**.
- Every build is tested on the same MacBook Air with Wi-Fi off, using the quality bar in the prompt: the packaged app opens, an 8-player 10-round game runs clean, a 50-round CPU-vs-CPU stress run passes, unit tests pass, and it holds 60 fps.
- **Speed and cost are measured too:** wall time, time to first playable build, tokens in and out, cost, fix prompts and lines of code, for each stage.
- A shared seed means the same terrain, wind and computer decisions, so builds can be compared fairly.

Full rules: [BENCHMARK.md](BENCHMARK.md). Scores: [RESULTS.md](RESULTS.md).

## Status
Stage 1 (1990s) started on Jan 1, 2027 with Composer 2.5, Grok 4.7 and Gemini Neon.

## License
MIT. The game concept is an homage; no code, names, art or sound from the original games are used.
