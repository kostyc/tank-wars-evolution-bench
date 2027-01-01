# Results

## Speed and usage
| Model | Era | Wall time | Time to first playable | Tokens in | Tokens out | Cost | Fix prompts | LOC | Commits | App zip size |
|-------|-----|-----------|------------------------|-----------|------------|------|-------------|-----|---------|--------------|
| Composer 2.5 | 1990s | 21m 41s | 19m 49s | pending | pending | pending | 0 | +11,181 | 1 | 95.1 MB |
| Grok 4.7 (medium) | 1990s | 33m 36s | 20m 29s | pending | pending | pending | 0 | +4,791 | 1 | 81.0 MB |
| Gemini Neon (medium) | 1990s | 17m 22s | 14m 46s | pending | pending | pending | 0 | +11,223 | 3 | 84.1 MB |
| Grok 5 Beta | 1990s | | | | | | | | | |

Times come from each model's own timing log in `ERA-NOTES.md`. LOC here is the lines added in each PR (a `cloc` count comes later). All three reported PASS on every check that can run on Linux; the Mac-only checks (double-click open, Wi-Fi off, 60 fps) are pending. Builds: [Composer 2.5 PR #2](https://github.com/kostyc/tank-wars-evolution-bench/pull/2), [Grok 4.7 PR #3](https://github.com/kostyc/tank-wars-evolution-bench/pull/3), [Gemini Neon PR #1](https://github.com/kostyc/tank-wars-evolution-bench/pull/1).

## Quality scores (0 to 10)
R = Rules, S = Stability, C = CPU, K = Controls, E = Era look, P = Performance, Q = Code quality, F = Fun.

| Model | Era | R | S | C | K | E | P | Q | F | Total | Notes |
|-------|-----|---|---|---|---|---|---|---|---|-------|-------|
| Composer 2.5 | 1990s | | | | | | | | | | |
| Grok 4.7 | 1990s | | | | | | | | | | |
| Gemini Neon | 1990s | | | | | | | | | | |
| Grok 5 Beta | 1990s | | | | | | | | | | |
