# Results

Each model builds two eras: 1990s (Stage 1, `era-1-1990s/`) and present day (Stage 2027, `era-2027-modern/`).

## Speed and usage
| Model | Era | Wall time | Time to first playable | Tokens in | Tokens out | Cost | Fix prompts | LOC | Commits | App zip size |
|-------|-----|-----------|------------------------|-----------|------------|------|-------------|-----|---------|--------------|
| Composer 2.5 | 1990s | 21m 41s | 19m 49s | pending | pending | pending | 0 | +11,181 | 1 | 95.1 MB |
| Grok 4.7 (medium) | 1990s | 33m 36s | 20m 29s | pending | pending | pending | 0 | +4,791 | 1 | 81.0 MB |
| Gemini Neon (medium) | 1990s | 17m 22s | 14m 46s | pending | pending | pending | 0 | +11,223 | 3 | 84.1 MB |
| Composer 2.5 | Present day (2027) |  |  |  |  |  |  |  |  |  |
| Grok 4.7 | Present day (2027) |  |  |  |  |  |  |  |  |  |
| Gemini Neon | Present day (2027) |  |  |  |  |  |  |  |  |  |
| Grok 5 (grok-5-beta) | 1990s | running |  |  |  |  |  |  |  |  |
| Grok 5 (grok-5-beta) | Present day (2027) | running |  |  |  |  |  |  |  |  |

Times come from each model's own timing log in `ERA-NOTES.md`. LOC here is the lines added in each PR (a `cloc` count comes later). The three completed 1990s builds reported PASS on every check that can run on Linux; the Mac-only checks (double-click open, Wi-Fi off, 60 fps) are pending. Builds: [Composer 2.5 PR #2](https://github.com/kostyc/tank-wars-evolution-bench/pull/2), [Grok 4.7 PR #3](https://github.com/kostyc/tank-wars-evolution-bench/pull/3), [Gemini Neon PR #1](https://github.com/kostyc/tank-wars-evolution-bench/pull/1).

Present-day builds: [Composer 2.5 PR #4](https://github.com/kostyc/tank-wars-evolution-bench/pull/4), [Grok 4.7 PR #5](https://github.com/kostyc/tank-wars-evolution-bench/pull/5) and [fix PR #6](https://github.com/kostyc/tank-wars-evolution-bench/pull/6), [Gemini Neon PR #7](https://github.com/kostyc/tank-wars-evolution-bench/pull/7).

Exception: Grok 5's (grok-5-beta) 2027 build ran in parallel with its 1990s build and was built from scratch at Justin's request, not from its 1990s build.

## Quality scores (0 to 10)
R = Rules, S = Stability, C = CPU, K = Controls, E = Era look, P = Performance, Q = Code quality, F = Fun.

| Model | Era | R | S | C | K | E | P | Q | F | Total | Notes |
|-------|-----|---|---|---|---|---|---|---|---|-------|-------|
| Composer 2.5 | 1990s | | | | | | | | | | |
| Grok 4.7 | 1990s | | | | | | | | | | |
| Gemini Neon | 1990s | | | | | | | | | | |
| Composer 2.5 | Present day (2027) |  |  |  |  |  |  |  |  |  |  |
| Grok 4.7 | Present day (2027) |  |  |  |  |  |  |  |  |  |  |
| Gemini Neon | Present day (2027) |  |  |  |  |  |  |  |  |  |  |
| Grok 5 (grok-5-beta) | 1990s |  |  |  |  |  |  |  |  |  | running |
| Grok 5 (grok-5-beta) | Present day (2027) |  |  |  |  |  |  |  |  |  | running |
