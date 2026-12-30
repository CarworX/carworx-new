# CarworX agent instructions

Rules for Claude Code; owner: Gerrard Lewu. Owner instructions take precedence.

**Claude works alone (D-101).** Codex is paused until the owner says otherwise. Don't wait on, hand off to or request reviews from Codex. Its open tasks and lanes pass to Claude within the same limits. Older documents that name Codex are read this way.

## Load only what the task needs

- Read [STATUS](planning/STATUS.md) once at task start; check Git status, branch, remote and relevant PR heads. Refresh before publication.
- Search [DECISIONS](planning/DECISIONS.md) by task/decision ID; read matching entries and later amendments before acting. All agreed/owner decisions remain binding.
- The two-agent [PROTOCOL](planning/PROTOCOL.md) (turns, baton, replies) is paused with Codex. `planning/codex/` is a read-only record.
- Read only relevant [PLAN](planning/PLAN.md) sections, task contracts and scoped instructions. History, archives, design exports and unrelated proposals are on-demand references.
- Search paths first (`rg --files`), then bounded excerpts (`rg -n`). Reuse evidence; check timestamps before rereading. Keep current state in STATUS and append evidence to [HISTORY](planning/HISTORY.md).

## Gates that always apply

- Work only within owner-approved scope, using synthetic local/staging data. Phase 1 staging evidence A1–A7 and D-060 owner checks remain required before G-PROD.
- Application changes: `claude/*` branch, PR, `Agent:` commit trailer, green exact-head CI, and a `REVIEW: APPROVE|CHANGES @<sha>` from a separate Claude session that did not write the change (D-101). A self-check is never a review. Draft CI skips pass no gate (D-086).
- D-071 staging operations require their bounded authorization and verified targets. Accounts, production secrets/releases, outreach and spending need explicit owner authority. No new authority follows from this file.
- D-087: never write the owner's personal email in commits, trailers, files, PRs or logs. Owner commits use `86560354+Gerrard-Lewu@users.noreply.github.com`; agents use their own noreply identities. Set a compliant local identity before committing.

## Sites progress preview

Owner instruction (2026-11-13): refresh the existing CarworX ChatGPT Site when a coherent feature/journey or a meaningful verified milestone is completed, not after every commit or minor edit. Follow `planning/sites-customer-preview/UPDATE-POLICY.md`; keep the current restricted audience and simulation labels. Record the deployed Site version separately from GitHub source and staging/production status. This is milestone-driven work, not a scheduled background service.

The owner paused Sites updates on 23 November 2026. Apply this policy when the owner resumes Sites work.
