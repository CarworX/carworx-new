# Status

Updated 2026-11-13 (SAST) by Claude. **Launch order (D-093): the directory goes live first; Phase 3 (bookings, quotes, payments, messaging) is a second release.** Both agents keep full build and merge authority, with reviews after merge (D-091). The launch plan is the [G-PROD checklist](runbooks/g-prod-checklist.md).

**2026-12-30 (SAST): Codex is paused and Claude works alone (D-101).** Tasks below that name Codex now belong to Claude.

## Current work

- **2026-12-31 11:10 (SAST), Claude:** the payment tables (PR #235, plan step B2) are merged as main `f5659cd`, not on staging yet. Order there: the B1 migrations (`055000` to `055700`), B2's (`061000` to `061300`), then the booking screens' (`070000`, `071000`), then the Worker. The booking screens (B3 and B4) are in review and merge only once B1 and B2 are on staging.
- **2026-12-31 (SAST), Claude:** the bookings database (PR #230, plan step B1) is merged as main `20d715d` but not on staging yet: Supabase wants the owner to confirm the update first. A Worker built from this main needs those migrations for the last step of its daily clean-up, so apply them first. Migration `close_claim_functions` (PR #229) has been on staging since 05:43.
- **2026-12-31 06:09 (SAST), Claude:** main `6b0c760` (PRs #231 and #232) is on staging (Worker version `f73adac0-7d94-4c85-a454-07d211d78f81`, rollback `a36ccc22-0faa-4152-aa26-72d4ff5d3735`), migration `decision_mail` applied first. Application and review decisions are emailed once; admins can find hidden and kept reviews; a fine can't be paid twice. The mail job handled a made-up decision; no real email has reached an inbox yet.
- **2026-12-31 02:37 (SAST), Claude:** main `660df46` is on staging (Worker version `a36ccc22-0faa-4152-aa26-72d4ff5d3735`). Pages have readable, nested addresses and old ones forward (D-105); "claim a business" is removed (D-106). Still to test: a real Google sign-in there.
- **2026-12-31 01:37 (SAST), Claude:** main `b10137e` (PR #221, one clean page heading, D-104) is on staging (Worker version `d54b52ed-7269-4306-88d1-20a13889b985`, rollback `6d5e41ac-217e-413a-835c-0a39ebab9e90`), no migration. Nine public pages were checked there on computer and phone widths; signed-in pages were checked on a local copy with made-up accounts. The design system now matches (live version `1798676277-05ee`).
- **2026-12-31 01:15 (SAST), Claude:** main `ac88e37` (PR #220, branded ID check) is on staging (Worker version `6d5e41ac-217e-413a-835c-0a39ebab9e90`, rollback `0840d89b-84a2-4a73-9f73-b10645287ee2`), no migration. The owner's camera test on a real iPhone and Android phone is still to be done.
- **2026-12-31 00:51 (SAST), Claude:** main `38ee916` (PR #218, enquiry flow step 4) is on staging (Worker version `75ec2056-0239-4825-bbaf-5d727463302e`), migration `enquiry_mail` applied first. The mail job picks enquiry emails up within a minute and drops made-up addresses, as staging should; a real email to an approved address is still to be tested. Next: the migration that hides the customer's address from businesses (in review), then the full staging test. Before production: tie the 60-a-day enquiry mail cap to `MAIL_DAILY_LIMIT` and cap it per business.
- **2026-12-31 00:32 (SAST), Claude:** main `bd14cef` (PR #217, enquiry flow step 3) is on staging (Worker version `ef39ea1f-2f4f-4f7e-b794-cc18e0a0d762`), no migration. The customer form, My enquiries and conversation pages were checked there with made-up accounts. Step 4, the emails, is in review; its migration `enquiry_mail` goes to staging before the code.
- **2026-12-31 00:20 (SAST), Claude:** main `53b3ee7` (PR #216, enquiry flow step 2) is on staging (Worker version `a8a9812f-a2d6-41d8-99eb-7fe66a366f5b`), no migration. The business inbox and a price-range reply were tested there with a made-up account. Step 3, the customer screens, is in review. Don't release step 2 to production before steps 3 and 4.
- **2026-12-30 23:58 (SAST), Claude:** main `e8f211a` (PR #215, enquiry flow step 1) is merged and its migration `enquiry_conversations` is applied to staging only; functions, policies, constraints and grants match the tested local copy. The staging Worker is unchanged (`5fe60425`), which the migration supports. Step 2, the business inbox, is in review.
- **2026-12-30 23:40 (SAST), Claude:** Turnstile is set up on staging (widget `carworx-staging-forms`, `staging.carworx.app` only; Worker version `5fe60425-c02b-4cc4-8f6d-2dc16b2e63b0`, same code as `49f44ec9`). The message form shows, a send without the check is refused, and a review and its reply were tested. A person sent one real message through the form at 23:26. The enquiry flow (D-103) is being built in five steps: database, business inbox, customer screens, emails, staging test.
- **2026-12-30 22:23 (SAST), Claude:** main `cdab913` (PR #213) is on staging (Worker version `49f44ec9-6e48-4a3a-bcab-daa2a2920ed4`), no migration. The fines pay button shows only the ticked fines' total; not yet checked signed in on staging.
- **2026-12-30 22:20 (SAST), Claude:** main `7afb93e` (PR #212) is on staging (Worker version `6ced120d-f7e5-4dbc-bec1-4024e240c8fa`). The four form bugs are fixed and retested. Next: Turnstile, with the owner's OK. See the [evening handover](claude/HANDOFF-2026-12-30-evening.md).
- **2026-12-30 21:53 (SAST), Claude:** main `84ec062` (PR #211) is on staging (Worker version `ccd1df73-c975-4554-889a-092f30340913`). Apply, claim, approve and team invite were tested there and work. Review reply is blocked until Turnstile is set up. Four small bugs were found; details in HISTORY.
- **2026-12-30 21:14 (SAST), Claude:** main `7b161a1` (PR #210) is on staging (Worker version `e9c4852b-7914-4855-b4bb-fc43d8580422`), no migration. Returning visitors stay signed in on Home after the one-hour token expires; checked live. The direct update steps are in [scripts/ops/deploy](../scripts/ops/deploy/README.md).
- **2026-12-30 20:51 (SAST), Claude:** main `043000d` (PR #209) is on staging (Worker version `419805e3-17f7-46e0-8c00-ee084459a565`), with migration `listings_hours` applied to staging only. Listing cards show real opening hours. Approved changes now merge and reach staging without asking the owner (D-102); production still needs the owner.
- **2026-12-30 20:24 (SAST), Claude:** main `2faee6f` (PR #207) is on staging (Worker version `4a459ac5-26d5-4332-bd16-ed76535f58f1`), updated directly with owner approval; the deploy workflow is still blocked. Signed-in pages were toured with four synthetic accounts; forms are not tested yet. Open: Turnstile isn't set up, so business messages are unavailable on staging; the fines pay button shows the total of all fines even when only some are ticked.

- **2026-11-25 23:10 (SAST), Claude:** main `fe6a955` is on staging (Worker v21); search works again (#161, #162). The owner's fix list for visual direction, navigation, sign-in, copy and in-app fines is confirmed and ordered in the [backlog](claude/BACKLOG.md). In-app fines with an ID check changes D-013 and D-052 and needs a new decision (D-099) before building.

- Directory notification settings implementation is in review. The account form stores an optional-email preference, and optional producers can use the recipient-scoped mail gate. Team-invite delivery and hosted acceptance follow separately.

- **main** (`7550b1a`) has Phases 1–2, onboarding (#84), the launch gaps (P-1 to P-3, R-1, R-2, BK-1, the no-JS forms) and the first O7 slice (#100, #101, #103: listing and removing authenticators).
- **Staging Supabase** `gdiyrdqfkthtcglgqnts` has all 12 migrations on main plus the synthetic seed. The `catalogue_server`, `forms_server` and `retention_server` logins are set. The three Hyperdrive configs are made, with caching off over a direct connection (#96). Backups (D2) and retention (E4) are only partly done.
- **Phase 3** is on the shared `phase-3` branch (draft #102 into main). Claude's bookings C1–C7 are merged there (#99), along with Codex's checkout and messaging. The bookings test round is running in its own Claude sub-session.
- **Codex drafts:** #93, #94 and #97 (the mail pipeline, which is needed for the launch Auth emails), #95 (the sign-in security backend, not a launch blocker) and #83 (Sites).

## Sites port: not wired yet

The Sites preview (#83 @ `b88a8ca`) is being ported screen by screen, exactly, onto the real backend. Where the preview shows something the backend can't do yet, the look is kept and the screen says it is unavailable; nothing pretends to work. Updated 2026-11-23 (SAST).

- **Home (#122):** the booking timeline, quote card, phone carousel and business dashboard are illustrations, not live data. Their real screens belong to `phase-3`.
- **Search, listing, category (#123, #125):** per-service prices have no backend in the directory launch, so they read "Free to enquire" / "Ask for a price". "Request a booking" is on `phase-3`; the listing's side card is the real enquiry form.
- **Business application (get-listed):** the preview's claim path is not built, because businesses only list themselves (D-106). Different hours per day are set after approval on the hours page.
- **Ported since (#135–#138):** business setup, staff, account and admin. What those screens still can't do (preview #83 @ `b88a8ca` vs main `09a08bb`, 2026-11-23, SAST), and the [finish-build plan](claude/finish-build-plan.md) PR that makes it real (D-098):
  - Team list shows "Team member {id}" and only Remove works (`provider.tsx:324`); team sign-in security is missing → Claude PR 1.
  - Notification switches are inert (`account.$tab.tsx:332`) → PR 2.
  - Cover photo upload is inert; the Hub shows "Later" (`provider.setup.$task.$step.tsx:505`) → PR 3.
  - Download my data and close account say "contact support" (`account.$tab.tsx:344`) → PR 4a, 4b.
  - The account Business tab (transfer ownership, close listing) is missing → PR 5.
  - The profile has only the display name (no email change, mobile or photo) → PR 6.
  - Email invites: the team invite now also emails the link to the address typed, through the mail outbox and its approved-recipient rule (PR 8, 25 Nov); the link is still shown on the page.
- **On `phase-3` (Codex builds, Claude reviews):** booking, quote, checkout, the booking dashboard numbers, earnings, booking history and the prices and travel setup tasks.

## External blockers and gates

- The owner's staging deploy and the hosted A1–A7 checks.
- Real Auth email: a verified sending domain and Codex's mail PRs.
- The production project, Hyperdrive and secrets (runbook).
- The legal approvals: E1–E3 and E5–E6, plus the owner questions OQ-L1, L2 and L4 to L7.
- Information Officer registration, and the D-060 device and accessibility checks.
- G-LIVEPAY for Phase 3. Payments are test mode only.

## Next

1. The owner deploys staging. Then the Claude smoke and A1–A7 checks run.
2. Claude: build the `/privacy` and `/terms` pages from `planning/legal/`, marked as drafts until the owner approves them.
3. Codex: the mail pipeline first (#97, then #93 and #94), then Phase 3.
4. The owner works through the G-PROD checklist in order; Claude guides each step.
