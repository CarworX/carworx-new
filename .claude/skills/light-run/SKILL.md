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

Do small tasks directly. Delegate only sizeable work or independent review.

- Existing sub-session: a follow-up on the same files or review, while its context is under 200k.
- New sub-session: a different task, a review that must be independent, or a session past 200k.

## Brief

About 200 words where possible. Point to paths; don't paste content.

- Goal:
- Files:
- Limits:
- Done:
- Report:

## Switch

Every step rereads the whole chat, so cost per result falls off as it grows. Switch at 200k tokens or when a big piece of work is finished, whichever comes first, never mid-task. A hook says when 200k is passed.

- Main session: tell the owner the context size, write a handover of about 300 words (state, open items, permissions, next step) in the project's notes, and ask one question: open a new main session and archive this one? Do both only after a yes.
- Sub-session: finish, report to its main session, and let that session decide.

## Run light

Read excerpts. Batch tool calls. Don't poll or repeat checks. Report briefly.

Never cut safety, required tests or independent review to save usage.
