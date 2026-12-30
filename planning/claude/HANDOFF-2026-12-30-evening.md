# Handover, 30 December 2026, evening (SAST)

For the next main session. Replaces the open list in `HANDOFF-2026-12-30.md`. Rules: `AGENTS.md`, `CLAUDE.md`, D-101, D-102.

## State

- Staging runs main `cdab913` (PR #213), Worker version `49f44ec9-6e48-4a3a-bcab-daa2a2920ed4`, since 22:23. Production untouched.
- Apply, claim, approve and team invite work on staging. The four bugs found there are fixed and retested. Details: end of `planning/HISTORY.md`.
- Staging updates: follow `scripts/ops/deploy/README.md`.

## Open, in suggested order

1. **Turnstile** (needs the owner's OK). It turns on messages, and lets review replies be tested. Until then the review page still links to "Send a message", and the "Send … a message" heading sits above the unavailable notice.
2. **Fines pay button:** fixed and merged in #213. It is on staging but not yet checked there signed in. Before real payments, settle the open point in its HISTORY entry: sandbox checkout charges the full amount, the page shows the discounted one.
3. **Owner's decisions:**
   - Should resubmitting a rejected listing ask for the "These details are true" tick again?
   - Should that tick be stored? It is only enforced now.
   - Remove the "Form test" data and the test accounts' extra access? Listed in HISTORY. Ask before deleting.
   - An unfinished staging application comes from an account that isn't one of the synthetic ones. The owner was asked whether it is theirs.
   - #102, #204, the stray Worker `carworx-web-staging-staging` and the scheduled task "CarworX docs handoff pilot".
4. **Not tested:** invite email delivery and expiry, manager invites, disputed claims, claims on owned businesses.

## Synthetic accounts

The four passwords and the admin's authenticator secret exist only in the old session's scratchpad and are lost with it. Resetting them again needs the owner's OK: the last one covered that evening's tests.
