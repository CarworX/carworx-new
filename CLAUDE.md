# Claude Code

Read [AGENTS.md](AGENTS.md), the shared rules.

- Give times in SAST (UTC+2).

## Models and usage (D-101)

Every run, pick from this table without loading anything; load `light-run` only before creating a session or agent.

| Task | Model | Effort |
|---|---|---|
| Lookups, file searches, mechanical edits, docs | Sonnet 5.6 | Low |
| Normal building, tests, bug fixes | Sonnet 5.6 | Medium |
| Hard bugs, large multi-file changes | Sonnet 5.6 | High |
| Coordinating, routine reviews | Opus 5.6 | Low |
| Architecture, design; security, payments, RLS or migration reviews | Opus 5.6 | Medium |

- Cheapest that does the job; set both explicitly.
- No other model or higher effort without the owner's OK.
- One main session coordinates; delegated work runs in its sub-sessions with self-contained briefs: goal, files, limits, done.
- Do small tasks directly; delegate only sizeable work or separate review. Reuse sub-sessions for same-task follow-ups.
- Sub-sessions report result, PR, exact head, blockers. Archive once merged, nothing unpushed or unanswered; add its row to `planning/claude/USAGE.md` with the next PR.
- Read excerpts, not whole files or logs. No CI polling; await PR events.
