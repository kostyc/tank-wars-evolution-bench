# Benchmark rules

1. **Same input.** Each model gets [PROMPT.md](PROMPT.md): the MASTER SPEC plus one STAGE at a time, word for word.
2. **Same start.** Each model starts from an empty folder and works only in its own folder.
3. **Hands off.** No human code edits. Each stage allows at most 2 fix prompts, and those may only paste errors, logs or failed quality-bar checks. No design hints.
4. **Same hardware.** Every build is tested on one MacBook Air (Apple M4, 16 GB RAM, macOS 27): unzip it, right-click and Open, with Wi-Fi off.
5. **Same seed.** The quality checks and the play session use the same seed for every model.
6. **Record per stage:** wall time, tokens or cost (if shown), number of fix prompts, the result of each quality-bar check, and the headless sim output.

## Scorecard (0 to 10 each, per stage)
| Category | What we look at |
|----------|-----------------|
| Rules complete | All 14 weapons, the defense items, the shop, CPU settings, walls and terrain types |
| Stability | The quality-bar checks pass: packaged app, 8-player 10-round game, 50-round sim, tests |
| CPU opponents | The difficulty levels feel different; the CPUs aim, shop and pick targets sensibly |
| Controls clarity | The key legend, the help screen, and whether a new player can start without reading docs |
| Era look | Does it read as that decade? Is it a real step up from the previous era? |
| Performance | 60 fps on the Air in an 8-player match; load time |
| Code quality | Structure, tests and docs (README, DESIGN, ERA-NOTES) |
| Fun | From a 10-round play session |

Scores and notes go in [RESULTS.md](RESULTS.md).
