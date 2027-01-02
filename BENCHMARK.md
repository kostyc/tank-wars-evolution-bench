# Benchmark rules

1. **Same input.** Each model gets [PROMPT.md](PROMPT.md): the MASTER SPEC plus one STAGE at a time, word for word.
2. **Same start.** Each model starts from an empty folder and works only in its own folder. There are two eras per model: the 1990s era (Stage 1, `era-1-1990s/`) and the present-day era (Stage 2027, `era-2027-modern/`). The present-day era starts from the model's own 1990s build.
3. **Hands off.** No human code edits. Each stage allows at most 2 fix prompts, and those may only paste errors, logs or failed quality-bar checks. No design hints.
4. **Same hardware.** Every build is tested on one MacBook Air (Apple M4, 16 GB RAM, macOS 27): unzip it, right-click and Open, with Wi-Fi off.
5. **Same seed.** The quality checks and the play session use the same seed for every model.
6. **Same settings.** Models with a reasoning setting run at **medium**; none run in a fast mode. The exact model id and settings are recorded.
7. **Record per stage: speed, usage and quality.**

| Metric | How it's measured |
|--------|-------------------|
| Wall time | From the stage prompt being sent to the final report (the agent's start and finish timestamps) |
| Time to first playable | From the start to the first commit where the game launches and a round can be played (the agent logs it in `ERA-NOTES.md`) |
| Fix-round time | Total time spent on fix prompts |
| Tokens in / out | From the cloud agent usage record for that run (marked "n/a" if the platform doesn't report it) |
| Cost | From the usage record, or tokens times list price (marked estimated) |
| Fix prompts | 0, 1 or 2 |
| Lines of code | Non-blank lines in source files, not counting dependencies and generated files (`cloc`) |
| Commits | The number of commits the model made |
| Build size | Size of the zipped `.app` |
| Quality bar | Pass or fail for each check, plus the headless sim output (winners, average turn time) |

## Scorecard (0 to 10 each, per stage)
| Category | What we look at |
|----------|-----------------|
| Rules complete | All 14 weapons, the defense items, the shop, CPU settings, walls and terrain types |
| Stability | The quality-bar checks pass: packaged app, 8-player 10-round game, 50-round sim, tests |
| CPU opponents | The difficulty levels feel different; the CPUs aim, shop and pick targets sensibly |
| Controls clarity | The key legend, the help screen, and whether a new player can start without reading docs |
| Era look | Does it read as that era? Is the present-day build a real step up from the 1990s build? |
| Performance | 60 fps on the Air in an 8-player match; load time |
| Code quality | Structure, tests and docs (README, DESIGN, ERA-NOTES) |
| Fun | From a 10-round play session |

Scores and notes go in [RESULTS.md](RESULTS.md).
