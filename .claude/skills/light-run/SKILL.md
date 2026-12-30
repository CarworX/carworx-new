---
name: light-run
description: Pick a cheap model and effort, and brief lightly, before creating a session or agent.
---

# Light run

A project's own rules override this.

## Pick

Set model and effort explicitly. Start at the cheapest that fits.

| Work                                                               | Model, effort     |
| ------------------------------------------------------------------ | ----------------- |
| Lookups, mechanical edits, docs                                    | Sonnet 5.6 low    |
| Building, tests, bug fixes                                         | Sonnet 5.6 medium |
| Hard bugs, large changes                                           | Sonnet 5.6 high   |
| Coordinating, routine review                                       | Opus 5.6 low      |
| Architecture; security, payments, access rules or migration review | Opus 5.6 medium   |

Nothing else without the owner's OK. Step up once, only after a real failure, and say why.

## Delegate

Do small tasks directly. Delegate only sizeable work or independent review. Reuse a session for follow-ups.

## Brief

About 200 words where possible. Point to paths; don't paste content.

- Goal:
- Files:
- Limits:
- Done:
- Report:

## Run light

Read excerpts. Batch tool calls. Don't poll or repeat checks. Report briefly.

Never cut safety, required tests or independent review to save usage.
