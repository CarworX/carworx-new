# G-PROD checklist (free public site)

**Purpose:** one place to see what stands between today and the free site going live. G-PROD is in PLAN §18; who does what is in Claude 17 §4.
**State as of:** 2026-11-10 (SAST), `main` at `b899190`, with Bundle C draft PRs #56 (runbooks), #58 (legal) and #59 (owner guides) open.
**2026-11-13 (SAST) re-audit (Claude, `main` at `7550b1a`):** D-093 makes this checklist the launch plan: the directory goes live first, and Phase 3 is a later release. Re-audited rows: B2, B4, D2, E4 and E7. All other rows keep their earlier state until someone re-checks them.
**2026-11-12 (SAST) addition:** G3 records the owner-deferred support mailbox setup. Other item states retain the historical snapshot above; they were not re-audited in this update.
**2026-12-31 (SAST), Claude:** added section H, the items found while building the full plan, each with one owner. Rows in A to G keep their earlier state until someone re-checks them; read "Codex" there as Claude (D-101). The summary counts cover A to G only.
**Rule:** an item closes only on its evidence. A draft, a plan or a local run is never a pass.

**Legend:** ✅ done · 🟡 drafted, waiting on review or approval · 🔴 open · ⛔ blocked by another item

## Summary

| | Count |
|---|---|
| ✅ Done | 1 |
| 🟡 Drafted | 14 |
| 🔴 Open | 10 |
| ⛔ Blocked | 6 |
| **Total** | **31** |

```
Phase 1 closed ─► production project ─► backups (BK-1) ─► A7 on final schema ─┐
region chosen ──┘                                                              ├─► owner release ─► G-PROD
legal approved ─► IO registered ─► D-060 checks ─► repo gaps fixed ────────────┘
```

## A. Foundations

| # | Item | Source | Who | Evidence that closes it | Today |
|---|---|---|---|---|---|
| A1 | Phase 1 closed: A1–A7 passed on staging | D-074, PLAN §3 | Codex (staging, D-071), owner | STATUS records each A-test with its run link | 🔴 Staging promotion is blocked (STATUS) |
| A2 | Hosted application timing measured and reviewed | STATUS BLOCKER | Owner deploys, agents review | Timing receipt per stratum, reviewer record | 🔴 |
| A3 | Phase 2 A8–A17 pass | PLAN §3 | Agents | CI links on `main` for A8–A15 and A17; A16 manual record | 🔴 A8–A11 and A17 are in CI from P2-2/P2-3; A12 (Bundle A), A13, A14 (Bundle B) and the manual A16 are open |

## B. Production project (Claude 17 §4 row 1)

| # | Item | Source | Who | Evidence that closes it | Today |
|---|---|---|---|---|---|
| B1 | Production runbook reviewed | Claude 17 §4 | Claude drafts, coordinator and owner review | Merged runbook | 🟡 #56 |
| B2 | Repo gaps P-1 to P-5 fixed (no production Wrangler env, no `CATALOGUE_DB` binding, no production mode, no production Auth email path, Turnstile names) | Runbook §1 | Agents, reviewed | Merged PRs | 🟡 P-1 to P-3 merged (#86, #87); P-4 production Auth email path is Codex #93/#94 (drafts); P-5 Turnstile names still open |
| B3 | Supabase production project on the **free plan**, in the chosen region | D-044, PLAN §18 | Owner ([guide 14](../owner-guides/14-production-project.md)) | Receipt: project ref, region, migration count | ⛔ B2, C1, A1 |
| B4 | Hyperdrive `CATALOGUE_DB` with **caching off**; direct-or-pooler question (OQ-1) answered | D-081, runbook §6 | Owner | Receipt: config ID, "caching disabled", connection type | ⛔ B3. Staging is done: three Hyperdrive configs with caching off over a **direct** connection, which answers OQ-1 (#96) |
| B5 | Worker secrets set by name; staging-only names absent | Runbook §7 | Owner | `wrangler secret list` names in the receipt | ⛔ B3 |

## C. Latency and region (Claude 17 §4 row 3)

| # | Item | Source | Who | Evidence that closes it | Today |
|---|---|---|---|---|---|
| C1 | London vs Frankfurt measured from JNB and CPT; region recorded in DECISIONS | PLAN §4, §18 | Owner runs the script, agents read it | Two JSON receipts (`edge.colo` JNB and CPT), a D- entry with the files' SHA-256 | 🟡 Method and script in #56; not run |

## D. Backups and restore (Claude 17 §4 row 2)

| # | Item | Source | Who | Evidence that closes it | Today |
|---|---|---|---|---|---|
| D1 | Backup and pause runbook reviewed | D-044 | Claude drafts, review | Merged runbook | 🟡 #56 |
| D2 | **BK-1:** a hosted exporter that covers every table and Storage object, with a read-only login | Runbook §2 | Agents build, review | Merged PR, synthetic CI drill listing every Phase 2 table | 🟡 #92 (`6c3844a`) makes the synthetic CI drill cover every table and Storage object. The read-only login pointed at a hosted project is **not built** yet (backup runbook §2) |
| D3 | Production destinations, restore operator and encryption tool chosen (OQ-B1 to B3) | D-044, D-072 | Owner | Names (not keys) recorded | 🔴 |
| D4 | Daily backup and keep-alive running at $0; the first week passes without a pause (OQ-B4) | D-044 | Owner | Seven daily ciphertext hashes from both copies; project still active after 7 days | ⛔ B3, D2 |
| D5 | **A7 re-run on the final Phase 2 schema** passed on a staging restore | PLAN §3, §18 | Codex or Claude runs, owner holds keys | Sanitized receipt: counts, hashes, RLS TAP counts, TOTP | ⛔ D2 |

## E. Legal and privacy (Claude 17 §4 rows 4–9)

| # | Item | Source | Who | Evidence that closes it | Today |
|---|---|---|---|---|---|
| E1 | Privacy notice approved and published | D-045, PLAN §9.2 | Claude drafts, owner approves | Owner's written OK; the page live in production | 🟡 #58. Waits on OQ-L1, L2, L3 |
| E2 | Terms of use for the free site approved | D-045 | Claude drafts, owner approves | Owner's written OK; the page live | 🟡 #58 |
| E3 | Retention schedule approved; the accountant colleague has noted the financial row | D-053, PLAN §9.3 | Claude drafts, accountant reviews, owner approves | Owner's written OK | 🟡 #58 |
| E4 | Retention gaps fixed: limiter expiry (R-1), deletion jobs (R-2) | Retention schedule §3 | Agents | Merged PRs with tests | 🟡 R-1 is fixed (#88, #91). R-2's daily job is built (#89) for forms and provider records, but other rows in the retention schedule, such as account-closure deletion, are still open |
| E5 | Section 72 assessment approved, with each vendor DPA confirmed in force (OQ-L4) | PLAN §4, §18 | Claude drafts, owner approves | Signed assessment; dates each DPA was accepted | 🟡 #58 |
| E6 | Probing residual risk accepted in writing | PLAN §6.2 | Claude assesses, owner accepts | Signed acceptance in `probing-risk.md` | 🟡 #58 |
| E7 | Provider onboarding shows the probing notice (M1) and records that it was shown | PLAN §6.2 | Bundle A | Merged PR plus a test | 🟡 Onboarding shows the probing notice and stores `probing_notice_ack_at` and its version (#84); the dedicated test is still to add |
| E8 | Incident plan approved and the tabletop drill done | PLAN §9.4 | Claude drafts, owner approves and drills | Signed plan; drill timings recorded here | 🟡 #58 |
| E9 | Information Officer registered with the Information Regulator | D-043, D-100, PLAN §18 | Owner ([guide 13](../owner-guides/13-information-officer.md)) | Registration date and certificate number | ✅ Registered 2026-12-15, registration number 2026-075104. Information Officer Olanrewaju Kutu, Deputy Gerrard Lewu |
| E10 | Codex's independent cross-check of E1–E8 (D-045) | D-045 | Codex | `REVIEW:` record on the legal PR | 🔴 Codex unavailable (D-080) |

## F. Owner design checks (D-060, guide 9)

Each stays **open until evidenced**; never counted as a pass from screenshots (D-060).

| # | Item | Who | Evidence that closes it | Today |
|---|---|---|---|---|
| F1 | Live design-system screenshots (rows 13 and 14) | Owner | `13-*-live.png`, `14-*-live.png`, opened and recorded by Claude | 🔴 |
| F2 | Real 200% zoom (row 15) | Owner | `15-zoom-200-*.png` on staging pages | 🔴 |
| F3 | Phone screen reader, VoiceOver or TalkBack (row 19) | Owner | `19-notes.md` | 🔴 |
| F4 | Physical devices and browsers: iPhone Safari, Android Chrome, desktop Firefox (row 20) | Owner | `20-<device>-*.png` | 🔴 |

## G. Release

| # | Item | Source | Who | Evidence that closes it | Today |
|---|---|---|---|---|---|
| G1 | Turnstile widgets made (needed by Bundle B forms) | Claude 17 §5 | Owner ([guide 12](../owner-guides/12-turnstile.md)) | Sitekeys sent; secret set | 🟡 Guide in #59 |
| G2 | **Owner-run release** of the approved `main` commit, with smoke checks passing | PLAN §12, §18 | Owner | Version ID, SHA and smoke receipt (runbook §9–10) | ⛔ everything above |
| G3 | Create and verify planned `support@carworx.app`; configure the non-widget contact before launch | [Owner decision/backlog](../codex/support-mail-launch-backlog.md), [#74](https://github.com/CarworX/carworx-new/issues/74) | Owner; Codex assists when authorised | Domain control, monitored inbox/operator, verified inbound/reply test, `SUPPORT_CONTACT_EMAIL` set, no-JS/blocked-widget launch smoke and owner sign-off | 🔴 Planned, not created; due before G-PROD, not an immediate Bundle B implementation blocker |
| G4 | **`PAYSTACK_ENABLED` stays off everywhere** until migration 139000 is merged and on that database: a waiting dispute message holds a refund, and money that went back without us opens a case that says so | Review of B5 (PR 243), 2026-12-31 | Claude | Merged PR with tests; migration listed on that database | 🔴 |
| G5 | Before commission starts: invoices and fee totals take refunds into account, and earnings leave out a payment lost in a dispute | Review of B7 and B9, 2026-12-31 | Claude | Merged PR with tests | 🔴 |
| G6 | Before real customers get emails: a paid sending plan at Resend. The daily limits per kind of email together pass the free 100 a day | Review of B6 (PR 245), 2026-12-31 | Owner decides on the cost | Plan active on the account that sends for production | 🔴 |
| G7 | Before bookings open: the mail job sends one email a minute, so at most about 14 "accepted, pay within 15 minutes" emails can go out in time if they come together; later ones miss their hold. Send several per run before more businesses join. The booking page shows the time left either way | Review of B6 (PR 245), 2026-12-31 | Claude builds, with G6 | Merged PR with a test | 🔴 |

## H. Added 31 December 2026

| # | Item | Who | Evidence that closes it | Today |
|---|---|---|---|---|
| H1 | Staging database catches up with main (SQL files), then the Worker is updated | Owner runs the files, Claude deploys | Migration list on staging matches main; Worker version recorded | 🔴 |
| H2 | Full test of the whole app on staging (plan step E1) | Claude | E1 report | ⛔ H1 |
| H3 | Mail for production (the mail code runs on staging only) | Claude builds, owner approves the sender | Merged PR; one real email received | 🔴 |
| H4 | Email-code sign-in: staging database login, Hyperdrive and pepper secret | Owner approves, Claude sets up | Code received and accepted on staging | 🔴 Built, switched off |
| H5 | A person's own authenticator app is not asked for at sign-in | Owner decides, Claude builds | Decision recorded; if yes, merged PR | 🔴 |
| H6 | BK-1 against a hosted project: read-only database login and a way to read Storage | Owner approves, Claude builds | A staging copy restores in full | 🔴 |
| H7 | Leaked-password protection is off (Supabase security advisor; needs a paid plan) | Owner decides | Switched on, or risk accepted in writing | 🔴 |
| H8 | The repository is public | Owner decides | Made private, or recorded as intended | 🔴 |
| H9 | Privacy notice says customers aren't asked for a street address; mobile bookings ask for one | Claude drafts, owner approves | Approved wording | 🔴 Before bookings open |
| H10 | ID check and fines: Didit live settings, a South African lawyer, a fines partner | Owner | See `planning/legal/README.md` OQ-L8 to L12 | 🔴 Before My fines opens |
| H11 | Paystack: test keys on staging now; marketplace approval and live keys later (G-LIVEPAY) | Owner | Test payment on staging; approval letter | 🔴 |
| H12 | Real-world checks: Google sign-in, ID camera on iPhone and Android, one enquiry email to a real inbox | Owner | Owner's note with date | 🔴 |

**D3 checks on a local copy, 31 December (made-up data):** Lighthouse accessibility 100 on the public pages checked and on nine signed-in pages; home page largest paint about 2.4 s (limit 2.5 s, so little room); `pnpm audit --prod` found nothing; security headers are set on every page. Supabase's security advisor on staging shows no policy-less table outside `private` (intended), the public listing view running as its owner (intended, tested) and leaked-password protection off (H7). A person's own checks on real phones stay open (F2 to F4).

## How to update this file

Change an item's state only in a PR that links the evidence. Add the date in SAST.
