# Stage 1 (1990s) runs

All three runs were launched at about 00:37 UTC on Jan 1, 2027, as Grok Build cloud agents starting from `main` at `8cdaefda`.

| Model | Settings | Brief sent (word for word) |
|-------|----------|----------------------------|
| Composer 2.5 | fast off | [composer-2.5-brief.md](composer-2.5-brief.md) |
| Grok 4.7 | reasoning medium, fast off | [grok-4.7-brief.md](grok-4.7-brief.md) |
| Gemini Neon | reasoning medium | [gemini-neon-brief.md](gemini-neon-brief.md) |

Each era is one shot: each model gets a single prompt and builds and tests on its own. No human edits the code. If a build fails, the model gets at most 2 fix prompts, and those pass along only the error text, with no design hints. Any fix prompts sent will be added here word for word.
