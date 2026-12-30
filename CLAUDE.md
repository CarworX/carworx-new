# Claude Code

Read [AGENTS.md](AGENTS.md), the shared rules.

- Give times in SAST (UTC+2).

## Models and usage (D-101)

Use only these. Pick the cheapest one that can do the task well, and set the model and effort explicitly on every session or agent (the defaults can pick another model).

| Task | Model | Effort |
|---|---|---|
| Lookups, file searches, mechanical edits, docs | Sonnet 5.6 | Low |
| Normal building, tests, bug fixes | Sonnet 5.6 | Medium |
| Hard bugs, large multi-file changes | Sonnet 5.6 | High |
| Coordinating, routine reviews | Opus 5.6 | Low |
| Architecture, design, and reviews of security, payments, RLS or migrations | Opus 5.6 | Medium |

- No other model, and no higher effort, without the owner's OK.
- One main session coordinates. Delegated work runs in its own sub-session created from the main session, with a self-contained brief: goal, files, limits, what done looks like.
- Do small tasks directly. Delegate only when the work is sizeable or needs a separate reviewer. Reuse a sub-session for follow-ups on the same task.
- Sub-sessions report briefly: result, PR, exact head, blockers. Archive each one once its work is merged and nothing is unpushed or unanswered.
- Read excerpts, not whole files or logs. Don't poll CI; wait for PR events.
