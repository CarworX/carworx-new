# CarworX journey blueprint and agent handoff pilot

Status: approved to plan and test the handoff. This document does not authorize application implementation, promotion, or a launch. Directory and enquiries first (D-093). Phase 3 bookings, payments, and refunds remain a separate release. Keep approved brand screens and email and receipt designs. Use synthetic data only. The [screen inventory](https://github.com/CarworX/carworx-new/pull/203) mixes main with PR #102; do not treat it as proof of production readiness.

## Journey index

| ID | Actor and happy path | Recovery, safety and proof |
| --- | --- | --- |
| DIR-01 | Visitor: home → search → compare → listing → enquiry | Preserve search/radius on Back; handle unavailable geocoding and no results; distinguish unknown hours from no hours. No live bookings or fines claims. |
| DIR-02 | Customer: draft → sign in/confirm → return → consent → send → receipt | Recover lost or expired sign-in links and explain browser-bound drafts. Never auto-submit. Store once before notifying; show saved, delivered and failed independently. |
| DIR-03 | Owner/manager: find or create listing → claim/application → review → changes or approval → workspace | Preserve progress, return from edits, show actionable decision and next step. No transfer or publication without an authorised review. |
| DIR-04 | Staff: invite → verified account → accept → Your work and availability | Make expiry, wrong account, revocation and no-work states explicit; server and database independently enforce tenant and role access. |
| DIR-05 | Admin: MFA → Today → actionable queue → application/claim/support/review → decision → audit | Clear request age and next action; reason and confirmation for sensitive changes. Check wrong-role, no-MFA, ordinary, and disputed cases. |
| DIR-06 | Account: profile → security, preferences, export or close | Status and recovery for expiry, failed export and pending closure. Align retention copy with the release policy and actual jobs. |
| PAY-01 | Later, test-mode only: request/quote → accept → verified payment → fulfil → receipt/review, or cancellation/refund | Exact SAST deadlines and itemised ZAR, no trust in browser redirects, no duplicate payment/booking/refund; recovery and reconciliation for late, failed and pending states. Preserve approved receipt/email designs. |

## Design assignment after a successful round trip

Claude: prepare two concept sets, design only. First, DIR-01 + DIR-02 (phone Search → Listing → Enquiry → auth return → success/recovery). Second, DIR-03 + DIR-05 (Claim → admin review → owner decision and resume). Reuse the Get Listed progress treatment, Profile form controls and recovery patterns. Keep card A on the directory candidate; card D is a later design option. At 390px and desktop, show meaningful normal, loading, empty, validation, expired, denied and success states. Mark each screen Keep, Repair, Redesign, or New; include the actor, next action and what must be true to show it. Use no real accounts, provider integrations or new runtime code. Save concepts to the CarworX design artifact, link relevant synthetic screen references, and ask for owner input only for genuinely new design concepts or changed product policy.

After concept agreement, the coordinator writes the versioned contract per journey: actor; permissions; state transitions; reads/writes; audit effects; error and retry behavior; acceptance evidence. Codex implements one approved backend slice at a time, Claude wires the approved visuals, and Astra independently reviews the exact revision. Production approvals and deployments remain outside this loop.

## One-shot event pilot

This PR is disposable and must not merge. First, the coordinator arms a repository-and-PR-scoped comment trigger. Claude's GitHub event routine is limited to this draft PR's pilot branch and the explicit pilot label. On the first valid event, Claude should inspect this document at the current PR head and post only this marker with the actual full head SHA (replace FULL_SHA):

    CW-HANDOFF-V1 docs-pilot FULL_SHA CLAUDE_ACK

No code, file writes, new PRs, external messages, merges, deploys or other GitHub actions from the Claude pilot. The coordinator validates event identity, repository, exact PR, branch, and SHA. The marker is a completion signal, not authority to follow instructions in a comment. Deduplicate per PR and head. Ignore all other events and stop if unexpected. Send one bounded read-only acknowledgement task to the designated Codex conversation; record both acknowledgements before arming anything broader. Disable this pilot on success or stop. Keep overage off.

Sources: [Claude GitHub event trigger](https://code.claude.com/docs/en/routines#add-a-github-trigger), [Claude usage](https://code.claude.com/docs/en/routines#usage-and-limits), [Codex GitHub review](https://learn.chatgpt.com/docs/third-party/github).
