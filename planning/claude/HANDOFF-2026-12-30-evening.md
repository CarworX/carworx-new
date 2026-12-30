# Handover, 30 December 2026, evening (SAST)

For the next main session. Replaces the open list in `HANDOFF-2026-12-30.md`. Rules: `AGENTS.md`, `CLAUDE.md`, D-101, D-102.

## State

- Staging runs main `7afb93e` (PR #212), Worker version `6ced120d-f7e5-4dbc-bec1-4024e240c8fa`. Production untouched.
- Apply, claim, approve and team invite work on staging. The four bugs found there are fixed and retested. Details: end of `planning/HISTORY.md`.
- Staging updates: follow `scripts/ops/deploy/README.md`.

## Open, in suggested order

1. **Turnstile** (needs the owner's OK). It turns on messages, and lets review replies be tested. Until then the review page still links to "Send a message", and the "Send … a message" heading sits above the unavailable notice.
2. **Fines pay button** shows the total of all fines even when only some are ticked. Already being fixed in #213, from a separate project thread (branch `claude/project-thread-x6e5uz`). Don't redo it; check with the owner which session lands it. It also edits HISTORY, so expect a small merge conflict.
3. **Owner's decisions:**
   - Should resubmitting a rejected listing ask for the "These details are true" tick again?
   - Should that tick be stored? It is only enforced now.
   - Remove the "Form test" data and the test accounts' extra access? Listed in HISTORY. Ask before deleting.
   - An unfinished staging application comes from an account that isn't one of the synthetic ones. The owner was asked whether it is theirs.
   - #102, #204, the stray Worker `carworx-web-staging-staging` and the scheduled task "CarworX docs handoff pilot".
4. **Not tested:** invite email delivery and expiry, manager invites, disputed claims, claims on owned businesses.

## Synthetic accounts

The four passwords and the admin's authenticator secret exist only in the old session's scratchpad and are lost with it. Resetting them again needs the owner's OK: the last one covered that evening's tests.
