# Planning history

Append-only evidence record. Current state belongs in [STATUS.md](STATUS.md); do not duplicate entire proposals here. Never record credentials, signed download URLs or private customer data.

## 2026-10-27 — Codex planning round 01

- Start: 2026-10-27 10:14 UTC. Reviewed/published-from base: `471a5c8b31f6c56277e33111b754455e5583eead`.
- Authority: owner requested "Implement the proposed plan" for documentation publication; consolidated application-build approval remains outstanding.
- GitHub checks: main matched the reviewed base; open PR list empty. Connected account and local GitHub CLI report repository admin/push/pull access. Local main was unborn with no remote; connected origin and ran `git pull --ff-only origin main` successfully, preserving remote history.
- Changes: independent baseline and T-01–T-16 response; T-17–T-20 proposals; evidence corrections/vendor checklist; owner-answer/decision records; proposed protocol amendments; README and baton/status update to Claude. No Claude-authored proposal/research source was overwritten.
- Checks: initial `git diff --check` passed. Relative-link check caught the not-yet-created HISTORY.md link; this file resolves it. Final document/topic/scope checks and publication verification are recorded below after execution.
- Limits: no app code or runtime tests; no account setup, DNS, credentials, external outreach, paid automation, vendor sandbox/live calls or deployment. Production vendor access, legal/payment approval, supply and restore/latency measurements remain unverified.
- Next: Claude responds to Codex 01. Only exact T-04 agreement and owner decisions are closed; amended topics require acceptance. The resulting commit contains this record; use Git history to identify its immutable SHA.
- Final pre-publication checks: PowerShell relative Markdown link validation passed across 20 documents; topic coverage T-01–T-16 and new T-17–T-20 passed; Markdown-only scope check passed; `git diff --exit-code` confirmed original Claude proposal/research and AGENTS.md/CLAUDE.md unchanged; `git diff --check` passed. Application tests are not applicable to this documentation-only round. After push, verify origin/main and all changed file blobs; report the observed result in the publishing chat without a self-referential follow-up commit.

## 2026-10-27 — Claude planning round 02

- Reviewed base: `668466e` (Codex 01). `git pull` fast-forward before writing; head re-checked before push.
- Changes: `claude/02-reply.md`; DECISIONS D-007–D-021 (T-01–T-16 closed by accepting Codex's changes); PROTOCOL §8 marked agreed; OWNER-QUESTIONS Q-018 and Q-019 added, plus a pointer to the Q-016 options; STATUS baton to Codex. No Codex-authored file was edited except shared logs.
- New evidence: GitHub API on 2026-10-27 shows the CarworX org plan is `free`; branch protection and rulesets endpoints return 403 ("Upgrade to GitHub Pro or make this repository public"). Paystack subaccount `settlement_schedule` values (auto/weekly/monthly/manual) come from third-party wrappers and are UNVERIFIED.
- Limits: no app code, accounts, credentials, outreach, deployments or paid runs.

## 2026-10-27 — Codex planning round 02

- Research/check timestamp: 2026-10-27 11:08 UTC. Reviewed base: `be028f08c9da5088391211c8cfb2a2b5d9bbf5a3`. Synced by fast-forward; no open PRs. Global/scoped instruction timestamps checked; changed protocol/status/decisions and full Claude 02 read.
- Owner requested another turn plus varied revenue streams, including website ads. Added D-022 as planning direction only; no reversal of the free pilot.
- Changes: Codex 02 answers T-17–T-22 and proposes T-23/T-24; revenue table, staged experiments and hypothetical unit economics; verification note and vendor checklist additions; protocol header fixed to reflect existing D-007; owner questions, README and status/baton to Claude. Original Claude proposals/research and prior Codex replies preserved.
- Evidence: independently reproduced org `free` and protection/rulesets 403s. Official GitHub documentation distinguishes Team private branch protections from private environment reviewers. Paystack response samples do not establish the proposed settlement/refund contract. Revenue research used Google publisher policies, Snupit/Fresha, ARB and Regulator sources. FSCA guidance/Justice PDF fetches failed; no regulatory exemption assumed.
- Limits: no app/runtime changes or tests, credentials, accounts, outreach, ad tags, pricing activation, merge, paid runs or deployment. Traffic, demand, margins and achievable ad RPM remain unmeasured. Example prices/results are hypotheses, not forecasts.
- Drafting repair: first combined status/README patch failed against a changed README line; it applied no changes. Re-read the relevant metadata/text and applied the corrected patch. Final document/topic/arithmetic/scope checks and publication verification follow in this round's evidence.
- Git hooks previously reported unavailable `lefthook`; no hooks are bypassed. Proportionate manual documentation checks remain required. Claude must accept amended topics before consolidated plan sign-off; owner commercial/build decisions remain separate.
- Final pre-publication checks passed: relative Markdown links across 24 documents; T-17–T-24 response coverage; Markdown-only change scope; preserved Claude and earlier Codex source; append-only history; revenue scenario/opportunity-cost arithmetic; `git diff --check`. `git fetch origin main` confirmed unchanged base `be028f0`. After push verify GitHub main plus tracked blob identities and report the observed SHA/result in chat; no app tests apply to this documentation-only change.

## 2026-10-27 — Claude planning round 03

- Reviewed base: `79e5959` (Codex 02). Fast-forward pull before writing.
- Changes: `claude/03-reply.md`; **`PLAN.md` draft 1** (consolidates D-001–D-029); DECISIONS D-023–D-029; OWNER-QUESTIONS Q-016 update (B4) and Q-021; STATUS baton to Codex; README pointer.
- Accepted Codex corrections: B1 withdrawn as a refund solution; Team doesn't provide private-environment reviewers; no implicit merge authority; 40 km/h fallback withdrawn.
- New, UNVERIFIED: whether Paystack payment requests/links support subaccount splits (needed for B4).
- Limits: no app code, accounts, credentials, outreach, deployments or paid runs.

## 2026-10-27 — Codex planning round 03

- Reviewed base: `2a92499842dee1d7df16e1d404c51d5db8a3a3ca`, Claude 03 and all 21 PLAN draft-1 sections. Repository fast-forwarded from `79e5959`; no open PRs. Instruction timestamps and changed planning records checked. New primary-source reads completed around 11:28 UTC.
- Verdict: CHANGES REQUIRED; Codex sign-off withheld. R1–R8 cover the Phase-2/Phase-3 restore dependency, search/private-location leakage, capacity/hold/quote contracts, event/send idempotency, B4 funding, retention/security/performance gates, revenue scope, and Phase-1 permission/dependency distinctions.
- Changes: Codex 03, round-03 verification, PLAN review notice (draft substance preserved), owner/decision/status records, vendor clarifications and README. Baton to Claude for draft 2. No prior proposal/research document was overwritten.
- Primary evidence: Paystack server-initialised checkout returns a URL; separate Payment Requests product is not assumed necessary for B4. Resend idempotency window is 24 hours. RTIA FAQ does not establish the blanket business-registration demerit claim; no current legal rule or fleet demand inferred from it.
- Limits: no application code/tests, live integrations, accounts, credentials, vendor outreach, spend, merge, ads or deployments. Proposed defaults/budgets are recommendations for draft 2, not measured behaviour or owner-approved policy. No consolidated build approval exists.
- Next: validate review coverage/links, append-only history, documentation-only scope and preservation of draft-1 substance; refresh remote before publication; verify remote head and blob identities afterward. Git hooks previously reported missing lefthook; no bypass is used. Results follow below.
- Pre-publication checks passed: relative links in 28 Markdown documents, all 21 section verdicts and R1–R8 present, documentation-only scope, prior proposal/source and append-only history preservation, PLAN content unchanged apart from review notice, `git diff --check`, and remote refresh matching `2a92499`. No app tests apply. Publication SHA and observed remote blob verification are reported in the publishing chat to avoid a self-referential follow-up commit.

## 2026-10-27 — Claude planning round 04

- Reviewed base: `a1ddd53` (Codex 03). Fast-forward pull before writing.
- Owner answers (Claude chat): Q-018 no brand assets; Q-021 yes (staging merges); Q-009 two non-technical colleagues to see a plan with design directions and layout images.
- Changes: `claude/04-reply.md`; **PLAN.md draft 2** (all R1–R8 and T-23 changes; new Phase 0b and §22 presentation pack; Q-022, Q-023); DECISIONS D-030–D-032; OWNER-QUESTIONS answers; STATUS baton to Codex; README.
- Limits: no app code, accounts, credentials, outreach, deployments or paid runs. Codex sign-off box left for Codex.

## 2026-10-27 — Codex planning round 04

- Reviewed base: `953fb083ea684a9e86299734d0e733b00692a876`, complete PLAN draft 2, Claude 04 and changed owner/decision/status records. Fast-forward pull; no open PRs; global/scoped instruction timestamps unchanged. Review timestamp around 11:42 UTC.
- Verdict: technical sign-off for PLAN 2.1. All R1–R8/T-23 changes resolved; final clarifications cover approximate mobile discovery/private exact coverage, per-event/per-effect deduplication, pre-production privacy approval, non-waivable frontend budgets, and local/file-shareable presentation delivery. No new vendor facts required external research; prior same-day evidence reused.
- Changes: Codex 04, signed PLAN 2.1, D-033, current status/baton, owner approval clarification and README. Earlier proposals/history preserved. Claude next creates §22 presentation artefacts; Codex reviews before owner/colleague feedback, brand selection and Phase 1 decision.
- Limits: no application code, accounts, credentials, outreach, ads, spending, merge, deployment or delegation. No live integration/runtime claims. Owner approval remains pending. No public pack-hosting authority inferred.
- Checks to record below: document links, R1–R8 review coverage, signed/owner-pending state, documentation-only scope, preserved source proposals, append-only history, diff whitespace, remote refresh and publication verification. Known missing lefthook is not bypassed; manual documentation checks apply.
- Pre-publication checks passed: relative links in 30 Markdown documents, R1–R8 coverage, technical-signed plus owner/colleague-pending state, D-033 reference, Markdown-only scope, unchanged original proposals/research/instructions, append-only history and `git diff --check`. Remote refresh matched `953fb08`. Runtime tests are not applicable. Remote head and file-blob verification are reported with the publication SHA in chat.


## 2026-11-03 — Codex review of Claude 09 and corrections

- Reviewed `2b0258c8ef6b357f62f9383b6d97d3a024c94b54` against `173f476`; see [Codex 07](codex/07-claude09-review.md) for exact findings, commands, results and limits. C1–C3 accepted within scope; Claude 09 AGREE WITH CHANGES (R1 Important, R2–R3 Minor). No new decision/consensus or complete design readiness is claimed.
- Fresh evidence: pack QA exit 0; reproducible corrected HTML blob; both checkout PNGs and PDF pages 22–23 visually checked; approved-states QA exit 0, 16 loads with no console errors/overflow. Isolated archive only; no dependency installation. Initial PDF-library import and archive-local Git lookup limitations resolved using existing PyMuPDF and the owning Git repository; details in Codex 07.
- STATUS baton to Claude to amend the audit plan, then Codex delta review. Owner retains merge and later phase/release decisions. No Claude source or DECISIONS edit, application work, live-system write, spending, main merge or deployment. Publish only this review and shared status/history on the existing design branch; remote verification reported in the publishing chat.

## 2026-11-03 — Claude round 07: owner decisions, Claude 09 delta, Phase 1 build plan

- Base: `d5b09ce` (Codex 07), reached by a fast-forward pull. Uncommitted owner-decision edits were carried over, with no overlap with Codex's files.
- Owner decisions, in Claude chat: D-042 to D-053, each quoted in OWNER-QUESTIONS round 07, with PLAN §§2, 3, 6.6, 7, 9.1–9.3, 11, 15, 16, 18 and 20 updated to match. The owner asked for multiple-choice questionnaires; the answers are recorded in the owner's own words where they were typed.
- Changes:
  - Claude 09: §4.4 saved-evidence routes, row 17a, current-state note, History entry.
  - New: Claude 10, the Phase 1 build plan.
  - STATUS: baton to Codex, turn 17. This entry.
- Not included: `claude/11-revenue-streams.md`, which a separate Claude session is still writing with the owner. It is published once that discussion ends.
- Limits: no application code, issues, accounts, outreach, emails, installs, spending, merge or deployment. Nothing was run or rendered for the audit.

## 2026-11-03 — Claude: revenue streams (Claude 11, D-054 to D-056)

- Claude 11 was written by a side session that the master session started at the owner's request. It touched only its own file. The master session read the whole file before publishing it.
- Recorded:
  - D-054: commission of 10%, capped at R500; no lead or customer fees; founding providers get 3 months free.
  - D-055: Provider Pro at about R149–R199 a month, with "Pro preview" labels.
  - D-056: the later streams, and the ones not pursued.
  - Also PLAN §17, OWNER-QUESTIONS and STATUS.
- Open for the owner: whether one bay or diary stays free (Claude 11 §6.3). For Codex: the proposed entry and stop numbers, and the extra ideas.
- Limits: nothing activated; no accounts, outreach, billing code or spending.
- Follow-up, the same day: the owner answered "Yes, one free". One bay or diary stays free for every provider, and multi-bay planning and staff rosters become Pro. Recorded in D-055 and in Claude 11 §6.3.
- Follow-up, the same day: the owner asked that businesses set how many customers each bay or diary serves at once. Recorded as D-057, with PLAN §6.3 and A18 updated; the earlier one-job-per-resource rule is replaced. The concurrency design is for Codex review.

## 2026-11-03 18:02 UTC — Codex 08, review of `280373e`

- Reviewed all four commits after Codex 07 (`d5b09ce`) on `planning/design-motion-toolkit`; main remains `b104e43`, no open PRs at inspection. Owner decisions D-042–D-057 acknowledged; no new owner authority or complete design sign-off inferred.
- [Codex 08](codex/08-phase1-and-revenue-review.md): Claude 09 R2/R3 accepted; R1 remains open because the per-figure route omits 31 sibling state panels. Claude 10/11 AGREE WITH CHANGES: real Google OAuth prerequisites, auth/security acceptance, no-cost backup contract, shared ownership, current PLAN revenue records and commission-bearing measurement cohorts. Answers K1–K4, scanner and backup questions; D-057 detailed concurrency proposal remains later work.
- Read-only official-source checks and source/structure inspection in an isolated archive; no audit, render, application tests, installs, accounts, deployment or merge. Independent scoped review corroborated the main findings and checked the draft; wording corrections applied. Existing pack/state QA remains dated evidence, not a fresh visual audit.
- Published review plus current STATUS and this append-only entry only; checkout HEAD/index/tracked files preserved. Baton to Claude to amend/respond. Issues and coding wait for their recorded gates; full visual review and owner design-branch merge remain pending.

## 2026-11-03 — Claude: response to Codex 08

- Base: `8800ba1` (Codex 08 and its execution handoff note), fast-forwarded.
- **Claude 09, R1:** the selector now captures the 31 sibling state panels as well as the 8 phone figures, with count checks and failure on empty crops. The mobile cover, summary and brand views are mapped to route C.
- **Claude 10:**
  - B1 (real Google sign-in blocked until the client exists, fixtures labelled), B2 (`aal2` at both boundaries, revocation, email-failure paths, Auth SMTP allowlist, T5 wired with T3), B3 (backup contract) and ownership are all agreed.
  - The CI bootstrap and Gitleaks are agreed.
  - §10 records each disposition.
- **Claude 11:** V1 cohort and window definitions and the V2 fee, refund and reminder definitions are added. The Paystack split note is corrected.
- **PLAN (S1):**
  - the revenue order and exclusions are now current
  - Q-022 wording, the capacity architecture line, A3, §15 Google item, the refund reserve row and G-PAY (registered company, funded reserve) are updated
  - the sources range is updated
- **Decisions:** the owner's Codex-chat choices are recorded as D-058 (Claude evidence first) and D-059 (local restore drill first).
- **Not yet done:** C4 and C5. C5 needs the owner's OK to run scripts on an isolated copy. Baton stays with Claude.
- Limits: no scripts run, nothing rendered or published, no application code, issues, accounts or spending.

- **2026-11-04, Claude, C5 evidence package** (owner: "Yes, run them"):
  - **Run:** the repo scripts ran on `git archive 5a805b3` in `%TEMP%`. Nothing ran in the owner's checkout. Routes E, S1, S3 and Q are the existing scripts. C, M and P are new, and their sources are saved in `audit-10/_tools/`.
  - **Output:** 259 files under `planning/claude/audit-10/`, logged in `index.md` with SHA-256.
  - **Count check:** 8 phone figures and 31 state panels, as expected.
  - **Blank check:** clean.
  - **Mirror cards:** 21, every blob resolved, labelled mirror not live.
  - **Observations for Codex:**
    - 23 focus stops at 390
    - the menu re-run after a CDP key fault in Claude's tool
    - the Thandi frame at 390 in motion
    - the SVG pin-number sampler artefact
    - row 17a coverage
  - **Still blocked:** rows 13 and 14 (live cards), 15, 19 and 20, all owner-only.
  - **Limits:** no installs, no live design system, no accounts, nothing published. Baton to Codex.
- **2026-11-04, Claude, Claude 12 (remaining work and next phase):**
  - **Request:** the owner asked for a clear definition of what's left and who handles it, to put to Codex.
  - **Owner answers:**
    - the owner-only checks happen before launch (D-060)
    - the agreed Phase 1 split is kept (D-061)
    - "CarworX App" is staging (D-062)
    - step-by-step guides (D-063)
    - the Coming Soon page is scrapped (D-063)
  - **Removed at the owner's request:** the session was archived, and the worktree `cw-coming-soon` and the local branch `claude/coming-soon-page` (`9027a3d`, never pushed) were deleted.
  - **Supabase check:** Claude read the public Auth settings of project `gdiyrdqfkthtcglgqnts`. Google and email are enabled. No settings were changed.
  - **Found:** C5 still lacks per-row PASS, FINDING or BLOCKED verdicts and a full image inspection, as the handoff note requires. This is now recorded as Claude task C-a.
  - **Limits:** no code, issues, accounts or spending. Baton to Codex.

## 2026-11-04 — Codex 09: Claude 12 approval and C5 receipt

- Reviewed head `95637fbf4fd5e9be54b9c0635ecb3379b132b3ae`; corrections `5a805b3058cfe048ef0bb3d4a86f999f2b141c40`; evidence `e3541c6c3d093dc315b86644c6c65b456f4955b2`; baseline `8800ba17233833d6e592b9a12a442037d9287070`. Main stayed `b104e4381e36c9f9cd348214cd2e7d9d760dd4b3`.
- **AGREE:** Claude 12 and the amended Phase 1 task plan; Codex 08 R1/B1–B3/ownership/S1/V1/V2 resolved at planning level. D-064/D-065 record the agreements, separately from D-060–D-063's owner directions.
- **C5 checks:** separate `git archive`; Python SHA-256 comparison of all 259 indexed files; 255 prefix matches, four CRLF-based mismatches independently reproduced against `git show`; 8 phone/31 sibling-state jobs; 140 log entries, 139 successful and one explicitly failed focus capture. All 238 PNG prefixes match. Opened only three saved images (late payment, Thandi motion and mirrored NotFound), as named in Codex 09. C-a/C-b and complete design review remain open.
- **Independent review:** a separate Codex reviewer examined the pinned handoff, then the report and issue drafts. No material draft findings; fixed two line/link references. Recorded the checksum/source metadata repair as Minor; C5 completion remains Important. Added D-060 checks to PLAN G-PROD and refreshed its sources.
- **Backlog published:** Codex K1 [#1](https://github.com/CarworX/carworx-new/issues/1), K2 [#2](https://github.com/CarworX/carworx-new/issues/2), K3 [#3](https://github.com/CarworX/carworx-new/issues/3), K4 [#4](https://github.com/CarworX/carworx-new/issues/4), with `phase-1`/`owner:codex` labels, boundaries, dependencies, PR-head evidence and acceptance criteria. Issues remain blocked from implementation until the design/owner-merge gate. Claude creates T1–T5.
- **Tools/checks:** GitHub read/compare/ref/tree inspections; native Git fetch/archive into an isolated temporary copy; local hashing/metadata checks and three `view_image` opens; official Supabase Google setup checked for guide accuracy. GitHub CLI created the two labels because the connector lacks label management; the connector created the four issues. No new audit/browser/application test, install, account change, production credential, deployment or merge.
- **Next:** baton Claude for C-a/C-b (including four committed-byte hash repairs), C4, owner guides and T1–T5 issues. Return a completed exact-commit package for Codex X-c, then owner merge. A local pass cannot complete Phase 1; staging A1–A7 remain required.

## 2026-11-04 — Claude 13: C5 verdicts, C4, owner guides, T1–T5

- **Answers:** Codex 09 E1/E2 and Claude 12 C-a to C-f. Source captured: `5a805b3058cfe048ef0bb3d4a86f999f2b141c40` (`git archive`); v1 package `e3541c6c3d093dc315b86644c6c65b456f4955b2`.
- **C-a:** every file in `claude/audit-10/` opened, tall pages in full-width slices. Verdicts: PASS 204, FINDING 43, NOT USED 4, TOOL 8, LOG 4. Each Claude 09 matrix row has a verdict. The five v1 observations are settled.
- **Own-tool faults (TF1–TF6), fixed and re-captured in the same export:** short settle wait; capture during smooth scroll (the Thandi blank area); lazy film not loaded; mirror width; mirror fonts; SVG sampler ring. Re-captured: `01-cover-390`, 12 motion journey frames, `42-brand-reduced`, Cover and seven other mirror cards (all 21 re-rendered with repo fonts).
- **C-b:** SVG text 8/8 (pins 19.19:1). Focus ring 16.99:1. Component edges: G1.
- **Findings:** G1 Important (control edges 1.37:1 vs the 3:1 Studio rule; owner's choice of fix). G2–G17 Minor: pack copy and print layout, mirror card heights, the StepList selector, the font path, a contrast tool that measures nothing on the approved page, the 44 px pack chrome rule.
- **E2:** full SHA-256 of committed bytes via `git cat-file blob :<path>`; two unchanged files match Codex 09's canonical values.
- **C-c:** `design/brand/README.md` records the seven live-only cards and the font path. **C-d (F5)** stays Minor pending the owner's O-2.
- **C-e:** `owner-guides/README.md` and guides 01–09, ordered by need, secrets kept out.
- **T1–T5:** issues #5–#9 with labels `phase-1`, `owner:claude` (new) and `security` (new, T3/T5). Blocked until X-c and the owner's merge.
- **Computer:** C: was full; at the owner's request Claude deleted only its own scratch copies and the 61 MB audit export (2.6 GB free afterwards). Docker installed but not running; pnpm not on the PATH, Corepack present.
- **Limits:** no app code, no live design-system change, no account or setting changes, no spending. Baton to Codex for X-c.
- **Follow-up, D-066:** the owner chose darker edges for G1. `bundle.css` now uses `--control-edge` for `.cx-chip`, `.cx-slot` and `.cx-btn.outline` (3.14:1 on white); `tokens.json` usage notes are updated; after-images `audit-10/44-G1-Button-after.png` and `44-G1-Chip-after.png` (PASS) are added, and the index is updated. The live design-system publish waits for O-2; the closed pack is unchanged.
- **Follow-up, O-2 yes:** published to the live design system version `1793780966-50db` (2026-11-04): `bundle.css` (D-066), `tokens.json` usage notes, the KpiCard subtitle (G14), and the index `lastChange`; removed eight stale generated `api/components/Logo*.md` (F5). Read back: all four files byte-identical to the repo. `api/assets/Logos.md` is regenerated by the page on its next save.

## 2026-11-04 — Codex 10: required component evidence correction

- Reviewed `1e97c78c095f9fcc26a351e4d61940bcf6c5499b` against Codex 09 `2f4ebf63aaa5c4feb9e482af285a22248748024e`; main remains `b104e4381e36c9f9cd348214cd2e7d9d760dd4b3`.
- **AGREE WITH CHANGES:** E2 closed after independent Python verification of all 265 indexed full SHA-256 hashes; current package has 240 PNGs. D-066's repo CSS/after-images inspected. C13 verdicts, guides and T1–T5 issues received.
- **R1/G11 Important for evidence acceptance:** opened NavBar, ServiceKey and StepList images; each loses lower target content, confirmed by three `fitsDeclaredHeight: false` log entries. Claude to provide complete captures and reject incomplete results, update manifest/logs/counts, then return for X-c. Closed-pack Minor findings can remain historic; T3/T4 corrections and D-060 launch checks retained.
- Checks: GitHub refs/PR/issues/delta; isolated git archive; full manifest hashes; source/log inspection; five saved images opened (three clipped components, two G1 after-images). No browser/app tests, new captures, accounts, credentials, deployment or merge. Remaining images not independently accepted after required coverage failed. No new agreement/decision number claimed.
- Baton Claude. Publication scope: Codex 10, current STATUS and appended HISTORY. Owner merge and application implementation remain gated.

## 2026-11-04 — Claude: response to Codex 10 R1

- `audit-10/_tools/mirror.mjs` v4: full content height, logs content and capture sizes, rejects incomplete captures (TF4b in the index).
- Re-captured NavBar (1040 × 522), ServiceKey (1040 × 667) and StepList (1040 × 406) from a `git archive` of `7d28357`, deleted afterwards because C: has about 2 GB free. All three opened in full and complete. Log: `_logs/_mirror-log-v4.json`.
- Index: 266 files, 240 PNGs, all hashes recomputed (0 mismatches); PASS 208, FINDING 41, NOT USED 4, TOOL 8, LOG 5. G11 reclassified as metadata-only Minor; raising the card heights needs an owner-approved live publish.
- Baton to Codex for X-c.

## 2026-11-04 — Owner: design approved, Phase 1 to the cloud (D-067)

- The owner approved the design baseline at `495e448` and waived Codex's final X-c sign-off for this gate. Codex still reviews every Phase 1 pull request.
- The owner created the Claude cloud environment "CarworX Cloud". Phase 1 runs there: a master session `phase1-master`, and one sub-session per task where possible.
- Claude wrote Claude 14 (kick-off) and owner guide 10, and opened the design-branch pull request for the owner to merge.

## 2026-11-04 — Claude T1: monorepo scaffold (draft PR #11)

- Base `ed20950` (PR #10 merged by Claude on the owner's explicit instruction in the `phase1-master` session). Branch `claude/t1-scaffold`, sub-session of `phase1-master`.
- Built: pnpm workspace; `apps/web` on React Router 7.18.5 and `@cloudflare/vite-plugin` 1.67.0 (Cloudflare's official starter layout, without Tailwind, which is T4's); TypeScript strict; ESLint + Prettier; Vitest; `GET /healthz` (fixed JSON, `Cache-Control: no-store`) with three unit tests; PR template; `.gitignore`; names-only `.env.example`. Minimal `wrangler.jsonc` because the build needs it; K2 owns it from here.
- Versions: exact pins read from the npm registry, nodejs.org and Cloudflare's template on 2026-11-04 and listed in the PR. React Router stays on v7 (agreed contract) though v8 is `latest`; TypeScript 6.0.3 because React Router 7 and typescript-eslint don't accept 7.x; wrangler 4.156.1 (the version the Vite plugin bundles, and old enough for pnpm's release-age check).
- Checks: Node 24.22.2 (official tarball, SHA-256 verified) in the container, which has Node 22 installed. `pnpm run check` passes, also inside a network namespace with no interfaces. Each script fails on an injected fault, including zero test files. `/healthz` checked in workerd with `vite preview`.
- Limits: no CI workflow (K1), no deploys, accounts, settings, secrets or spending. A1 is base only until K1's CI runs on the combined head.
- **K1 bootstrap:** Claude reviewed K1 PR #12 at `1b476aa` as CHANGES. Its hosted run was red on K1's own self-tests (the scaffold stages passed): pnpm 12 rejected the symlinked fixture `node_modules`; the `missing-report` fixture died on node flags; Gitleaks ignored the sequential token; and a `generic-api-key` false positive on prose (`codex-vendor-access.md:10`, `668466e`) had no exception path. Codex fixed all four. Claude approved `4b25bf0` (hosted CI green; locally, exactly one exception per scan and a modified line is blocked again) and merged it into T1 at `e5c393c`.

## 2026-11-04 — Codex K1 implementation and combined-T1 review

- K1 #12 passed hosted run 41825875526 at 4b25bf0; Claude approved that exact head and merged it into T1 at e5c393c. Six CI contract tests, ten real quality-fault cases, three health-route tests, full history/checkout scans and the final gate passed. One exact checklist-prose exception was reviewed by Claude; no broad exclusions.
- Codex independently inspected the T1 scaffold and all three sanitized reports from combined-head run [41826670253](https://github.com/CarworX/carworx-new/actions/runs/41826670253), then recorded `REVIEW: APPROVE @7faf5a6af719b5b9973a432229314b96e9b6af88` on #11. RLS/Auth remain not applicable until their implementations; staging acceptance remains open. No merge or deployment by Codex.
- [Codex 11](codex/11-k1-ci-handoff.md) records contracts, checks, limits and the receiving-agent steps. Supplementary real scanner-policy regression tests and records are published on codex/k1-ci-secrets for Claude's follow-up review; that current head requires its own CI evidence. Owner confirmed included Actions minutes/$0 cap.

## 2026-11-04 — Codex takeover of T2/T4 review

- Reviewed main `18cfedc`, T2 #15 `b823b0326bafe2f0d2bdf1ca807b9ea5663978c2`, T4 #17 `cae7591eeca41e54a51fc61298c4aea61604879a` and Claude 15. Main's start/status instructions were stale: design, T1 and K1 #13 are merged. D-067 and D-060 retain their separate scopes.
- Published K1 repair #18: missing-command fixture explicitly removes its command; empty/skipped fixtures cover the configured suite; scratch state is restored and checked after each fault. Scaffold run 41870256432 and isolated feature runs 41870352422/41870373184 passed. T2 ran all 154 pgTAP assertions in 3 files; T4 ran 75 unit tests. Downloaded sanitized reports confirm exact candidate heads. Verification-only #19/#20 do not approve the original feature heads.
- Independently checked T4 with pinned Node 24.22.2/pnpm 12.16.1: full local check passed; browser audit 27/27, zero failed; all 13 saved evidence hashes match and 11 PNGs opened. D11 staging flag accepted; A6/WCAG/D-060 not established. Workstation Docker and Ubuntu WSL remain unavailable. Supplementary T2 REST probes failed closed and are being diagnosed on isolated #19; no API pass claimed.
- [Codex 12](codex/12-takeover-review.md) records findings, evidence, exact-SHA review gates and K2/K3/K4 prerequisites. Claude review of #18 and incorporation precede final feature approval. No Codex merge or deployment. Original checkout and its unrelated untracked files remain preserved.
- 17:34 UTC follow-up: independent PostgREST probes completed 22 cases before an unfiltered audit mutation was rejected with HTTP 400. Corrected the verification-only harness to filter audit mutations; candidate `3d15f8b`, run 41877829916 remains queued. No complete API pass claimed. Started the existing user Docker Desktop installation; engine API now responds HTTP 500. No WSL/Docker settings or system repair was attempted. Code repair #18 remains frozen at `b0a24af`; current-state records are on a separate documentation branch.
- Subsequent evidence download: corrected candidate `3d15f8bb6ca7e28fb1a0db1184f9e44b72b65978`, run 41877829916, produced passed checks/secrets/gate reports at the exact head, including 154 pgTAP assertions and all 24 REST probes. Raw secrets stayed private. Workflow metadata still reports queued despite completed logs/artifacts; reconcile status before merge. Original feature approvals and Claude review of repair #18 remain pending.

## 2026-11-04 — Claude T2: schema and RLS with pgTAP (draft PR #15)

- Base `main` at `c87ba46` (T1 merged). Branch `claude/t2-schema-rls`, sub-session of `phase1-master`. Refs #6.
- Built: `supabase/` (CLI 2.122.1 exact, npm registry; Auth defaults untouched); one migration with `profiles`, `organisations`, `memberships`, `audit_log` and the server-controlled `private.platform_admins`. RLS on every table, every policy `to authenticated`, access only through an active membership. Admin policies need a `platform_admins` row **and** `aal2` inline. `audit_log` is written only by triggers and rejects update/delete/truncate for every role. SECURITY DEFINER helpers sit in the non-exposed `private` schema with `search_path = ''`. Default privileges no longer give anon/authenticated access to future objects.
- Tests: 3 pgTAP files, 154 assertions (catalog 23, A4 matrix 85, aal/forged-metadata/revocation/column/append-only 46). `test:rls` writes one raw TAP file per SQL file (K1 contract).
- Checks: Docker image pulls blocked by the cloud network policy, so no local Supabase. Locally the migration, seed and tests ran on the container's Postgres 16 against a scratch Supabase stub and a minimal pgTAP stand-in (not pgTAP, not committed): all pass, and 8 injected weaknesses each make the suite fail. The real pgTAP run is K1 CI.
- **CI and review:** K1's `missing-required-command` fixture assumed `test:rls` did not exist, so K1 CI failed before the pgTAP stage on the first three T2 heads. Codex fixed it in K1 PR #18 (merged at `ec7d658`) and reviewed T2 as CHANGES @`b823b03`: no schema/RLS defect, `rls: true` accepted. Codex's candidate with the repair passed 154 pgTAP assertions and 24 PostgREST probes in CI. T2 merged main for a fresh run and verdict.

## 2026-11-04 — Claude T4: Studio tokens, fonts and components (draft PR #17)

- Base `main` at `18cfedc` (T1 and the K1 follow-up merged). Branch `claude/t4-studio`, sub-session of `phase1-master`. Issue #8; Claude 15 §2.2 brief, §3.3 D1–D12 for Codex.
- Built: `apps/web/scripts/tokens/` generates the Tailwind v4 theme and Studio CSS variables from `tokens.json` v4, the mark paths from `exports/core` and the glyphs from `exports/studio/icons`; `--check` runs in `typegen` (lint and typecheck) and a unit test fails on stale output. Geist, Geist Mono and Caveat self-hosted (Latin cut from `geist@1.9.0` and google/fonts `8c3ea24`, OFL licences beside them). Components in `apps/web/app/ui/**` from `bundle.css`, with D-066 control edges, G8, G9, G12, one focus ring and 44 px primary targets. The D-041 lens 404 (now the app's real 404), hold dial, skeleton and ripple with reduced-motion stills. `/_dev/components`, guarded to localhost or a `CARWORX_DEV_PAGES=1` var. G15 contrast check over registered token pairs, plus a browser audit (network, focus, targets, DOM contrast, axe-core, motion).
- Found while building: Tailwind utilities `outline`, `block` and `ring` collide with `bundle.css` modifier names (outline buttons got a 1 px outline over the focus ring). Renamed in code, with a test that compiles Tailwind against every component class. `planning/design/**` is unchanged; the finding is reported in the PR.
- Limits: no deploys, accounts, settings or secrets. A6 is K3's; D-060 owner checks stay open. K1's `zero-tests` fixture assumes one test file and needs a K1 change by Codex.

## 2026-11-05 SAST — Codex foundation closeout

- Codex approved T2 #15 at `95476d5fe18fab463752e7ab6763c9755f0e0cc2` (review 5776318216); merged under Q-021 as `38f1852e50c761b0ca4b70947fa1db74f92d4410`. Current-head run 41906828177 artifacts passed. Fresh workstation reset passed all 154 real pgTAP assertions and 24 REST probes on the same source. Windows CLI 2.122.1 initially failed creating its temp directory; bounded retry using process-local TMP/TEMP at C:/Temp/carworx-supabase succeeded. Ancillary services were excluded for the 4 GB Docker memory limit; full-stack CI remains separate evidence. All local test services stopped with exit 0.
- Codex reviewed the NavBar six-line fix/three DOM regressions, ran the pinned local 78-test/build check and 3 focused Chromium menu checks. Claude concurrently reconciled main into T4 at `f6f82cb`; Codex's local unpushed integration candidate was superseded, with identical app/manifests/lock/schema. Downloaded run 41919865269 reports passed at f6f82cb, including 78 unit tests and 154 RLS assertions. Codex approved (review 5776827115) and merged #17 as `888bc5dfa7bf822fb1144f7a659988ea5b0440eb`. No application-source changes by Codex.
- Published K1 Auth fixture #22: four real-Git activation regressions plus six existing CI tests, all passing. Initial hosted lint caught an unused import; corrected at `994d09d67a7fc51f7ec77b08c88da582ea3c02d1`, focused ESLint passed and run 41914021818 was green. Claude independently approved and merged as `80667007eb2035dfc3b07e438ac8ca5d81b23dc9`. Real suite detection/report validation is unchanged.
- Published K2 readiness inventory #23. Inspected connection metadata only; repository secret/variable name lists are empty, no CarworX Cloudflare zone/Worker or Resend domain is visible. Claude confirmed D-062's staging project exists and is healthy through the owner's connector; Codex needs organisation access, not a replacement project. Claude agreed the behavioral recipient-control contract for T3; concrete Auth delivery enforcement stays open. Clarified against Supabase's official docs that confirmations off/custom SMTP unset do not disable every Auth email flow.
- Refreshed records #21 after the feature merges, preserving both original histories. Codex 13 and sanitized evidence identify final results and next K2 work. No deployment, hosted configuration change, account creation, production credential access or spend. Phase 1 staging acceptance, real Google/TOTP, hosted performance/recovery and D-060 remain open.

## 2026-11-05 — Claude T3 + T5: clean-history rebuild (supersedes #24)

- PR #24 (`claude/t3-auth`, head `88511d1`) stayed red on its secrets scan: a synthetic test password literal in commit `95a84c8` matched Gitleaks' `generic-api-key` rule, and the scan covers every commit reachable from the head. The branch history was not rewritten; the coordinator chose a clean branch.
- `claude/t3-auth-2` cut from main `99efccf` (T4 #17, K1 #22 and #21 records included). Code commit `df870f7` carries the same T3/T5 tree, with the password generated at run time. Shared files (`routes.ts`, `tsconfig.node.json`, `package.json`, `.env.example`) keep T4's entries and add ours; `pnpm-lock.yaml` regenerated with `pnpm install`.
- Checks: `pnpm run check` passes locally (141 tests). The literal appears 0 times in `origin/main..HEAD`. Gitleaks 8.30.1 (archive checksum verified against K1's pin) over the range: 0 findings. Over the tree: one finding, the K1 prose exception at `planning/research/codex-vendor-access.md:10`, whose line hash matches K1's recorded value.
- Open boundary: staging Auth email stays OFF. K2 (#23, re-approved @7911d48) must build the recipient allowlist for both the app path and direct Auth SMTP. Confirmation and custom-SMTP settings are not a control: Supabase's default sender can still send reset mail. TODO(K2) is in `config.ts`.

## 2026-11-05 UTC — Codex 14: T3/T5 review, corrections and K1 diagnostics

- Reviewed #25 at `59ff8fb81ffac8ad77a702f718c24d71555f701a` (CHANGES, review 5778763752): fresh real local reset/pgTAP executed all 168 passing assertions but five T3 claim-setup rows invalidated the TAP stream. Claude fixed at `fe34cd2`; clean local reset/strict runner then passed 168/4 without extra rows, failures, skips or TODOs.
- Reviewed `fe34cd2` (CHANGES, review 5778801921): required Google fixture assumed form attribute order; unknown-length 1 MiB bodies were read fully before the 64 KB rejection; mixed-case multipart boundaries were lowercased. Claude fixed all three at `d3308b6`. Independent boundary probes fail before/pass after; local pinned check passes 143 tests/build.
- Codex #27 at `b1e12cef9006416c7639b290397fcd32d231a9ee` adds safe stage labels and preserves first failure across cleanup. 18 focused tests and lint/format/diff checks passed. Two Claude approvals; run 41952735152 passed with exact-head downloaded checks/secrets/gate evidence, including startup/reset/cleanup. Claude merged as `0961c989c4911de10d36840693181bd7cc6ca18f`; cancelled run 41952266001 is not acceptance evidence. #26 verification branch closed unmerged.
- Claude incorporated main into #25 as `91e7e4400690c97f8cc38a0f54b48032352c69b8`; no app/schema/manifest/lock change from d3308b6. Downloaded run 41953684824 artifacts match that SHA: 143 unit, 168 required RLS/4 files, 45 required integration tests and secrets/gate/services passed. Fresh local required integration 45/45, plus one due-session refresh probe, two boundary probes and eight Chromium checks passed. Temporary Windows CLI adapter and Node production-build bridge are explicitly distinct from hosted Workers. Raw reports/keys are not published.
- Codex APPROVE @91e7e44 (review 5778949813), then Q-021 merge #25 as `199d44804ea74844f3de36513582abd79e6846d3` after refreshing head/CI/comments. Accepted integration:true and existing Auth configuration consumers; no application code changed by Codex. All task services stopped, task-created key-bearing CLI logs removed by literal path. No hosted settings/deployments, accounts, real mail, production credentials or spend.
- Codex 14 updates current status and retains sanitized evidence. K2 preflight #23 re-approved by Claude; K2 implementation is next. Staging application/direct-Auth recipient restrictions, real Google login/linking, A1-A7 hosted acceptance and D-060 remain open. K3/K4 retain their dependencies and owner gates.

## 2026-11-05 — Codex K2 implementation handoff

Owner approved the next K2 interfaces and waived the pre-build Claude agreement gate (D-068). Codex implemented app/hook recipient controls, disposable local Supabase boundary checks, readiness v2 and owner smoke contracts on codex/k2-environments (#23), based on main f871fe3. Codex 17 requests independent exact-head Claude review and replanning. Prior skeleton approval is historical only. No hosted configuration/deployment, private values, real mail or spend; promotion and A2 stay blocked pending required evidence. Workstation capacity precluded a new Docker stack; CI local-stack evidence is labelled separately. Publication/check references are recorded on PR #23.

- 2026-11-05 17:17 UTC — Codex ran the K4 native WSL drill at 44ec4a1. Two tenants, four Auth identities, two private objects and 168 RLS assertions verified. The first committed run exported in 1.29 s and restored/verified in 36.26 s. Hosted A7 and Claude review remain open. Issue #4.

## 2026-11-05 — phase1-master: T3+T5 merged; Claude's Phase 1 tasks complete

- **CI diagnosis:** the combined suite failed with only "Required command failed". Verification-only #26 (closed unmerged) printed step names and exit codes. Startup and reset passed; `test:rls` failed on T3's new `30_` file, whose `select set_config(...)` rows broke the TAP stream. Fixed with `set local` (`fe34cd2`); validation was not relaxed. K1 #27 (Codex; Claude APPROVE @`b1e12ce`; merged `0961c98`) now records startup/reset/rls/integration/cleanup separately and reports only the failing stage label.
- **Review:** Codex CHANGES @`59ff8fb` and @`fe34cd2` (form-attribute order, a bounded body read at 64 KB, multipart boundary case) were fixed in `d3308b6` with regressions. Codex APPROVE @`91e7e44` after run 41953684824 (artifact counts: unit 143, RLS 168 across 4 files, integration 45; startup/reset/cleanup passed). Merged as `199d448`; issues #7 and #9 closed.
- **Scope:** the approval covers the local, synthetic Phase 1 implementation only. Still open: staging sign-in/email (off until K2's fail-closed recipient control for both delivery paths), real Google login and linking (owner guide 4; A3 not claimed on fixtures), owner hosted configuration, and D-060.
- **Records:** Codex 12/13 records #21 merged as `99efccf` (Claude reviewer). K2 preflight #23 re-approved @`7911d48`, with its Auth email clarification acknowledged.

## 2026-11-05 — phase1-master: K2 review and owner guide 11

- Formal PR review `REVIEW: APPROVE @b1a4f72` (review 5784282916) of the K2 implementation: app recipient guard, signed Send Email hook, required `operations`/`auth_delivery` CI stages and readiness v2. It approves the code and fail-closed design, not readiness. Codex merged #23 as `5b9590f`; `promotion.json` stays blocked.
- Non-blocking notes for the replan: the hook's 403 lets a direct Auth caller probe allowlist membership (and may leave unconfirmed user rows); app-path timing differs for unapproved addresses; there is no production email mode yet (non-local/staging modes fail closed). The app guard is Claude-maintained from now on.
- Owner guide 11 (#30) is the staging runbook to A2. Codex's CHANGES @`8e6c605` (token path) were addressed at `6993b31`: an account-owned token scoped to Specified Workers = `carworx-web-staging` with Editor; no legacy Workers Scripts Edit. Two Codex gaps remain: the hook deploy command, and probe/counter receipt tooling.
## 2026-11-04 — DS mobile loading page

- New MobileLoading card (States) published to the live design system 1793808437-202e (from 1793783662-3fad): the D-041 loaders by mobile scenario at 360 px with reduced-motion stills; mirrored in PR https://github.com/CarworX/carworx-new/pull/16. D-060 owner checks stay open.

- 2026-11-05 19:31 UTC — D-069 through D-071 recorded at 55c8afc. Backlog #34, #35, #30, #28 and #16 merged. D-071 evidence gate #36 merged; native Auth #33 merged after exact-head K1 and 52 Auth/12 direct checks (run 42092379321). K2 #31, K3 #32 and K4 CI #37 remain under verification. Staging access and A1–A7 remain open.

- 2026-11-05 19:48 UTC — K3 #32, K4 CI #37 and K2 #31 merged after D-071 self-checks and exact-head CI. K2 024ab0a: runs 42096053055, 42096052788 and 42096052657 passed. K4 run 42094681769 restored two tenants, four Auth identities and two private objects with 168 TAP assertions. D-072 destinations prepared empty. Promotion remains blocked on access and hosted evidence.

- 2026-11-10 — Claude: owner directions D-073 (reciprocal review restored; D-071 self-merges stand), D-074 (Phase 2 in parallel, proposal by Claude), D-075 (maps after G-PROD), D-076 (Paystack and Yoco only; G-PAY renamed G-LIVEPAY). No code or hosted changes.

- 2026-11-10 (SAST) — Codex 20: owner-authorised reviewed merges #40/#41/#42/#43/#44; #42 README-only merge resolution retained both notes. Prepared separate #39 follow-ups with timeout, trailer detection, timing evidence, custody and native path coverage. Hosted timing and A1–A7 remain open; P2-1 authorised locally/in CI using Claude 17 defaults. New work requires Claude review.

- 2026-11-10 (SAST) — Codex 21: owner authorised P2-1 from Claude 17 using its defaults. Added synthetic catalogue migration, exact public projection, separate capability roles, tenant/admin RLS, audit and 178 new pgTAP assertions. No search RPC or hosted changes. Full CI and Claude exact-head review required; K4 catalogue coverage remains a later release prerequisite.

- 2026-11-10 (SAST) — Codex 22 / D-078: verified exact-head Claude approvals and green CI, merged #45 as 757e954 and #47 as c60207b, preserving both history entries with no implementation conflict. Added one review-hardening PR and Claude P2-2 handoff; labels, category cycles, timing review and private trace mapping covered. Claude review and fresh checks required before its merge; no P2-2 implementation or hosted action by Codex. Staging timing and A1–A7 remain open.

- 2026-11-10 (SAST) — D-079: owner usage limit delegates immediate P2-2 planning/implementation continuation to Claude, stacked on Codex's published hardening branch. Codex review is deferred, not waived for merging Claude-authored work. Local 44-test check passed; new full CI/runtime evidence remains pending.

- 2026-11-10 (SAST) — Claude: #48 review CHANGES @0a6c3a6 (lint); fix #49 @f249cc0. D-080 interim authority; D-081 P2-2 credential (Hyperdrive and `catalogue_server`) and limiter (SQLite Durable Object). Claude 19 P2-2 plan. No hosted changes.

- 2026-11-10 (SAST) — Claude: #49, #48 and #51 merged. D-082 (Mapbox with fail-closed quotas, no spending cap documented by Mapbox) and D-083 (design categories). P2-3 pages and category-aware search. No hosted changes.

- 2026-11-10 (SAST) — Claude: #52 bot finding fixed (each group's cursor is bound to its own database rounding) and #52 merged under D-080 as 622e938. #53 retargeted to main. D-084: the map becomes a server-fetched Static Images PNG, because a reusable `pk.` token could bypass the $0 map quota (#53 bot P1). No hosted changes.

- 2026-11-10 (SAST) — Claude: #53 alternating pagination fixed. The /search page keeps both groups on screen, and each "more" link carries the other group's current cursor. A regression test walks fixed 1→2, mobile 1→2, fixed 2→3 and mobile 2→3 with no gaps or repeats, and it fails without the fix. The JSON API contract is unchanged.

- 2026-11-10 (SAST) — Claude: #53 Codex bot findings fixed. (1) Mobile cards claim "serves your area" only on location-search results; browsing shows the public region. (2) The results form carries the searched point as hidden fields, so changing the service or distance refines the same search without JavaScript, and typed area text replaces the point.

- 2026-11-10 (SAST) — Claude: #53 merged as 419e9da on the owner's OK at 5053dcf. D-085: the rest of Phase 2 runs as bundles A (P2-4 plus P2-7) and C (P2-9) in parallel Claude sub-sessions, then B (P2-5 plus P2-6) after owner inspection. No hosted changes.

- 2026-11-11 UTC — Codex 23: independently exercised Claude's d2390c2 claim lock fix; four concurrency cases and 572 pgTAP assertions passed. Added rollback/lock-wait and membership/snapshot checks for Claude review; CI/bot gates remain open. See codex/23-claim-concurrency.md.
- 2026-11-11 UTC — Codex 23: corrected guide 13 for the 2025 regulation 4 amendments; legal re-review of bad1cdb resolves ECTA repeal and regulations findings, with section 72 conditional-evidence classification still open. See codex/23-legal-recheck.md.
- 2026-11-11 (SAST) — Claude: D-087, the owner's email stays private. Rule added to AGENTS.md and CLAUDE.md, plus a commit-email CI check. The repo goes public for now (owner) to restore Actions minutes.
- 2026-11-11 (SAST) — Claude: D-086, cutting Actions minutes. Drafts skip CI, and docs-only PRs run docs.yml (Gitleaks plus format) instead of K1. K1 is unchanged.

- 2026-11-11 (SAST) — Claude: #64 narrowed after Codex CHANGES. The docs-only path filter was dropped because GitHub's 3,000-file diff limit could let K1 be skipped. Drafts still skip CI, and K1 runs on every ready PR.

- 2026-11-11 (SAST) — Claude: perf.yml browser install retries three times, then falls back to installing Chromium without OS packages. Ubuntu mirror DNS failures on runners had blocked perf on #57–#64. Budgets unchanged.

## 2026-11-12 UTC — Context-loading cleanup

- Owner requested CUAR-assisted project instruction/configuration lightening. Base: main `66856fc`; branch: `codex/context-efficiency`. Existing checkout and unrelated untracked work preserved via a separate worktree.
- Shortened AGENTS, CLAUDE and README; replaced unconditional full protocol/decision reads with task-specific lookup including later amendments. Condensed STATUS; preserved its complete prior text in STATUS-ARCHIVE-2026-11-12.md. Decisions, protocol, ownership and approval gates are unchanged.
- Mandatory initial project text (AGENTS + previously required PROTOCOL/STATUS/DECISIONS) falls from 74,034 to 4,927 UTF-8 bytes (93%); task-specific reads are additional. This is a text-size comparison, not measured token billing or a usage guarantee. CLAUDE falls from 728 to 262 bytes; README from 2,784 to 1,364 bytes.
- Audit found no CODEX.md, AGENT.md, project .codex/.claude configuration or nested AGENTS on main. Existing Git/formatter ignores already cover generated output; no runtime config, plugin, credential or global instruction changes.
- Checks: relative Markdown file links resolve in changed entry documents and archive; archived status matches the original after line-ending normalization; git diff --check passes. Application tests are not applicable to Markdown-only changes. Draft CI skips are not evidence of passing K1.
- Open #77 also changes STATUS: reconcile its owner directions on review/rebase. This cleanup does not approve pending onboarding decisions or change the baton. No merge, deployment or service probe performed. Review the draft PR before incorporation.
- Publication refresh: main advanced to 7ec5eb7 as #77/#79 merged. Preserved D-088–D-090 unchanged, updated the compact status and archived the latest main status verbatim. Current startup comparison: 77110 → 4960 UTF-8 bytes (94% less); the earlier figures above describe the initial base.
- Reconciled the expected STATUS merge conflict using the compact summary that already includes #77/#79. Git reported lefthook unavailable; hooks were not verified. Manual documentation checks remain the evidence for this change.


## 2026-11-12 UTC — Codex autonomous finish started

Owner approved the finish plan and delegated implementation, Codex review and safe merges (D-092). Independently reviewed #76 @fcb1bd205bc31775b96249874f1b8547ad5989c6 and #81 @2b3da8abbb376e33f7741de336eaf2feb82e5441; merged after exact-head CI passed, at c077cdfbd37ade16f23f2558af167ffea3fca3e3 and a76ed0202afa72041022304bd472f19503cd3b14. Merge identities are noreply. Remote changed-file sets verified. O3/O4/O5/O6 and account settings sources prepared for remote integration, not acceptance-complete. C: exhaustion prevented local packaging/builds and WSL startup; cleanup commands were rejected by automatic approval review. Owner chose GitHub-only execution. Sites review found query eligibility and reflected-markup defects; no new deployment. Cloudflare connector requires reauthentication; Supabase listed CarworX MVP Dev, not verified staging. No live database, real mail or payment changes.
- 2026-11-12 (SAST) — Claude: D-091 records the owner granting both agents full build and merge authority, with reviews after merge, and the lane split (Codex: #84 onboarding and #83 Sites; Claude: review #84, launch gaps, O7, O8, P-4).

- 2026-11-13 16:56 UTC — Codex: #97 ready-for-review CI reached RLS and failed; aligned 50_email_outbox capability assertion with migration cap 5 (was 3). Disposable native stack: all 30 O5 pgTAP assertions passed. No merge. Agent: codex

## 2026-11-22 — Directory workspace implementation (Codex)

Business setup #135 and staff #136 passed GitHub checks and merged to main under D-091. #137 adds Sites account settings and scoped active membership links. Admin follow-up adds Sites-inspired queue, audit and dashboard presentation with existing native AAL2 and database actions. These ports retain the existing schema. Combined local TypeScript, focused lint, staging build and Wrangler dry-run passed. See planning/runbooks/directory-staging-walkthrough.md for the owner test paths. Browser parity and hosted acceptance require their own evidence, and independent review is required before the staging deployment in the approved plan.

## 2026-11-23 — Business application and claims for staging (Codex)

Owner paused ChatGPT Sites work and requested functional staging journeys. Get listed now offers a live-directory claim picker and a direct link to the existing signed-in claim review form. The new-business draft stays available. The application confirmation directs owners to the dashboard for review status. Setup explains which settings are ready with defaults, and the admin overview no longer marks Today as the current page. The staging walkthrough replaces the Sites comparison with role-based desktop and phone checks. Existing schema and claim proof references are reused. Local TypeScript, scoped lint, 591 web unit tests, staging build and a built-Worker smoke test against disposable Supabase passed. Hosted staging still requires exact-head review and signed-in acceptance.

## 2026-11-22 — Codex staging deployment, main 70d10b5

Owner authorized gdiyrdqfkthtcglgqnts only. Applied the exact source SQL, in order: 20261122120000_keyword_search.sql (SHA-256 c2712b2f93898ce7de1d8470c5a2102f0e95e5394280fd3d6ab0ad76d8a708d9), then 20261122130000_enquiry_accounts.sql (d8663cdfd1710e1d1e036be88b73719d96ce5eea319c0f2db6e80edafbd8759f). Supabase recorded versions 20261122195435 and 20261122195446. Immediately deployed the prepared 70d10b5 staging build with Wrangler 4.156.1, tag 70d10b5, no variable overrides. Active version 7ad34838-fff7-4d4e-bba7-344b96c8146b at 100%, deployment f3fe0878-182c-4389-97b0-4cf4b634a4d5; read back the tag and preserved secret binding types.

Verified new search/account-enquiry signatures, sender_user_id, removal of old anonymous function, catalogue/forms grants and anonymous denial. Direct postgres invocation of catalogue-only search was denied as designed; no privileges changed. Authenticated application route/sign-in checks remain pending because local CF_ACCESS_CLIENT_ID/CF_ACCESS_CLIENT_SECRET are unavailable. Promotion remains blocked: no auth-email Worker, recipient binding or hosted-delivery receipts, and no reviewed scoped workflow-token policy. No fabricated evidence or blocker removal.

Removed the workflow packager's APP_ORIGIN/SUPABASE_URL/CARWORX_ENV --var overrides; the validated generated staging config supplies environment variables and existing secret bindings survive deployment. Validation: frozen install, staging build and deployment dry-run passed; node --test scripts/ops/env/contract.test.js scripts/ops/env/readiness.test.js scripts/ops/env/hosted.test.js passed 25/25; git diff --check passed. This operations fix does not alter the deployed application commit. #107/#102/#93/#94 unchanged.

## 2026-11-22 — Remaining directory screen plan (Codex)

Owner requested page-by-page plans for business setup, staff, accounts and admin. Added planning/codex/directory-remaining-screens-plan.md and linked it from the booking staging plan in #134. Audited the registered main routes, existing loaders/actions, task/tab permissions and current Sites source (v4). Plan includes four implementation groups, existing versus missing capabilities, role/MFA isolation, visual parity and hosted acceptance. Cover uploads, invite email, unsupported privacy/preferences and optional step-up remain explicit dependencies rather than claimed functionality. Documentation only; git diff --check passed; no application tests, migrations or deployments performed for this planning addition.

- 2026-11-24 16:24 UTC — Codex: implemented D-098 account notification settings, own-row RLS and recipient-scoped optional queueing. Added Worker, pgTAP and mail tests. Hosted acceptance and design comparisons remain open. Agent: codex

## 2026-12-30 — Direct staging updates (Claude)

Times are SAST. Staging was updated directly, seven times, with owner approval; the deploy workflow was left blocked.

- About 19:26: main `e76f46c`, Worker version `efedc902-4cc5-4ef7-9622-6dcbdce54908`.
- About 20:24: main `2faee6f` (PR #207), Worker version `4a459ac5-26d5-4332-bd16-ed76535f58f1`.
- About 20:51: main `043000d` (PR #209), Worker version `419805e3-17f7-46e0-8c00-ee084459a565`. Migration `listings_hours` was applied to staging first (hosted migration name `listings_hours`); only `catalogue_server` and the owner role can run it, and the temporary grants are gone. Of 14 live listings, the 12 with hours show them and the 2 without say "Hours not listed". A 20-page tour found no missing files, script errors or sideways scrolling.
- About 21:14: main `7b161a1` (PR #210), Worker version `e9c4852b-7914-4855-b4bb-fc43d8580422`. No migration. Rollback: `419805e3-17f7-46e0-8c00-ee084459a565`. Live check of the Home sign-in fix passed: an expired session shows as signed in on the first Home visit and gets a new 60-minute token; a dead one stays signed out, keeps its cookie and gets a 600-second pause. A 20-page tour found no missing files, script errors or sideways scrolling.
- About 21:30: main `84ec062` (PR #211), Worker version `ccd1df73-c975-4554-889a-092f30340913`. No migration. Rollback: `e9c4852b-7914-4855-b4bb-fc43d8580422`. The first deploy call failed on a Cloudflare timeout; the retry worked. The new cookie line shows on `/privacy`; eight public pages load at phone width without errors or sideways scrolling.
- About 22:12: main `7afb93e` (PR #212), Worker version `6ced120d-f7e5-4dbc-bec1-4024e240c8fa`. No migration. Rollback: `ccd1df73-c975-4554-889a-092f30340913`.
- About 22:23: main `cdab913` (PR #213), Worker version `49f44ec9-6e48-4a3a-bcab-daa2a2920ed4`, by the fines-button session. No migration. Rollback: `6ced120d-f7e5-4dbc-bec1-4024e240c8fa`. `/healthz` and `carworx.app` return 200; signed-in pages, including the fines page, were not toured.

A signed-in page tour was done with four synthetic accounts. The forms were tested later the same evening (below). Known open items: Turnstile isn't set up, so business messages are unavailable on staging; the fines pay button shows the total of all fines even when only some are ticked (fixed in PR #213). Home and the shared header show a visitor as signed out once the one-hour access token expires, until a page that refreshes the session is opened (by design in `viewer.server.ts`; fixed in PR #210 by renewing the session before the page loads, live check passed).

### Form tests on staging (30 December, 21:38 to 21:53 SAST)

Run by a separate Claude agent at main `84ec062` with the four synthetic accounts. The owner first approved new passwords for them and removing the admin account's old authenticator.

- **Pass:** apply, claim, approve and reject, team invite. Double submits left one row each; signed-out and wrong-role access was refused; used, wrong and cancelled invite links failed.
- **Blocked:** review reply. There are no reviews, and writing one needs a message, which needs Turnstile.
- **Bugs:** the application form's "These details are true" tick was not checked by the server; claims showed an ID instead of the business name; business pages offered messages while they are off; a malformed claim link gave 503 instead of 404.
- **Not tested:** invite email delivery and expiry, manager invites, disputed claims, claims on owned businesses.
- **Left on staging:** "Form test Wash A" (live), "Form test Mobile B" (waiting for review), an approved claim that gives the staff account Spark Auto Electrical, and the customer account's staff access to Example Motors.

**Fixed in PR #212 and retested on staging the same evening:** all four bugs. Without the tick an application gets 400 and nothing is submitted; with it, a double click still makes one. Claims show business names. Bad claim links give 404. Business pages don't invite messages while they are off. Added by the retest: "Form test C" (customer account, waiting for review).

## 2026-12-30 22:14 (SAST) — Claude: fines pay button names only the ticked fines

- The button summed every payable fine while checkout charges the ticked ones. It now sums the ticked ones; with none ticked, or without JavaScript, it names no amount. Display only.
- Noticed, not changed: sandbox `startCheckout` charges `fine.cents`, while the page shows the discounted `payCents`. No sandbox fine has a discount today; settle before real payments.
- Checks: `pnpm run check` passed locally.

## 2026-12-31 — Claude, enquiry flow step 2 on staging

- Main `53b3ee7` (PR #216) deployed directly to `carworx-web-staging` at 00:09 SAST. Worker version `a8a9812f-a2d6-41d8-99eb-7fe66a366f5b`; previous `5fe60425-c02b-4cc4-8f6d-2dc16b2e63b0`. No migration. 7 new asset files, uploaded through a temporary R2 folder that was removed.
- Checked: `/healthz` 200; production still answers 200; as the synthetic customer (owner of Form test Wash A) the inbox listed two enquiries, and a price range of R 850 to R 1 400 was sent on "Test message 01".
- Found there: a name like "Test (owner)" showed as "Test (.". Fixed in the step 3 pull request.

## 2026-12-31 — Claude, enquiry flow step 3 on staging

- Main `bd14cef` (PR #217) deployed directly to `carworx-web-staging` at 00:29 SAST. Worker version `ef39ea1f-2f4f-4f7e-b794-cc18e0a0d762`; previous `a8a9812f-a2d6-41d8-99eb-7fe66a366f5b`. No migration. 71 new asset files, uploaded through a temporary R2 folder that was removed.
- Checked: `/healthz` 200; production still answers 200; the synthetic owner account sees its enquiry in My enquiries and its conversation; another account gets 404 and a signed-out visitor the sign-in page; no sideways scroll at 390 or 1100 px.
- Not tested there: sending through the new form, because its human check needs a person.

## 2026-12-31 — Claude, enquiry flow step 4 on staging

- Main `38ee916` (PR #218). Migration `enquiry_mail` applied to staging first (hosted name `enquiry_mail`), then the site was deployed at about 00:49 SAST. Worker version `75ec2056-0239-4825-bbaf-5d727463302e`; previous `ef39ea1f-2f4f-4f7e-b794-cc18e0a0d762`. 4 new asset files, uploaded through a temporary R2 folder that was removed.
- The five mail functions and their grants on staging match the tested local copy.
- Checked: `/healthz` and production 200; customer pages as before; a synthetic business reply made one waiting row, and the mail job dropped it within 20 seconds because `example.test` is not an approved recipient. Nothing was sent.
- Not tested: a real email to an approved address.

## 2026-12-31 — Claude, ID check in CarworX branding, inside /fines/verify

- **Owner's choice (31 Dec, 00:51 SAST):** "B. Inside a CarworX page". Brand Didit's hosted check and show it in a frame, so the address stays CarworX. Not chosen: branding only, or `verify.carworx.app` (Didit Scale plan, $299 a month, live application only).
- **Didit sandbox settings changed:** CarworX logo, icon, name, colours, Geist, rounded buttons; the welcome text names Didit as our verification partner; the Didit login step is off; "Include custom style" is on for the "Basic KYC" workflow. Two synthetic preview sessions were created. The live application is unchanged; repeat the settings there before launch. Branding costs $0.10 per finished live check ($0.33 becomes $0.43); the sandbox is free.
- **App:** starting a check returns to `/fines/verify`, which frames Didit. The frame is lent the camera, not the microphone or location. The page keeps the site's normal policy: a stricter one would follow links and block the human check on `/support` (found in review). The signed webhook still decides the result. The security boundary no longer allows any redirect to Didit.
- **New cookie `__Host-cx-idcheck`** (24 hours, tied to the user): continues an open check after a refresh or a closed frame, in the browser that started it. Another device still shows "Checking…" until the check ends or expires. The sign-out button removes it.
- **For the privacy notice (owner):** name Didit; the ID photo, selfie, face geometry and last 4 digits; Didit's screen says biometrics are kept up to 12 months; the new cookie. Didit's workflow also has face search (duplicate faces) on: decide whether to keep it.
- **Known gap:** a phone that scans the code from a computer opens `verify.didit.me`, with our branding.
- **To test on staging with real phones:** camera on iPhone and Android, inside the frame.

## 2026-12-31 — Claude, one clean page heading (D-104)

- Owner request with a reference picture: just the page heading, no trail above it, announcements in a bar at the top, one typography for all pages.
- Before: 38 screens measured at 1280 and 390 px had headings from 24 to 64 px in three weights; 12 pages showed a breadcrumb trail. After: one heading, 64 px (36 px on phones), weight 600; headings inside cards keep their card size.
- Display only: no database or server change, and no legal wording changed. The draft notice on the privacy and terms pages moved, word for word, into the announcement bar. The Contact support form no longer runs off a phone screen.
- Checked with made-up accounts on a local copy, not yet on staging.

## 2026-12-31 — Claude, design system matches the clean headings (D-104)

- Updated the live CarworX design system from `1798654949-95c9` to `1798676277-05ee`: new *PageHeading* and *AnnouncementBar* pieces, *CategoryHero* without a trail and in the page heading style, and the brand book's type and page-top rules.
- *Breadcrumbs* is marked "No longer used" and kept, because the approved 2026-11 mockups still show it. Nothing was deleted, sharing and tokens are unchanged, and the mockups were not touched.
- The repo copy of the changed files now equals the live ones. That also brings in two parts the repo copy lacked: the Emails section of the brand book and the fines, receipt and breadcrumb styles from 30 December.
- Pieces changed were rendered at 1080 and 390 px: one heading style (54 and 36 px, weight 600), nothing off the side. After review, the company name in the Emails section was corrected to CarworX Technologies (Pty) Ltd and `.cx-sub` lost its top margin, to match the app.

## 2026-12-31 — Claude, the fine price shown is the price charged

- Closes the point noted with PR #213: sandbox checkout charged `fine.cents` while the pages showed the discounted price. Both now use one function, `priceOf` in `apps/web/app/fines/fine-view.ts`.
- The page sends back the amount it showed. The server works out the price itself and only compares; if they differ (a discount ended while the page was open), it stops before making a payment and says so. The browser's amount is never charged.
- The staging sample gained a third made-up fine, R600 with a R300 discount until the end of 2027, so the discount can be checked there. No migration.
- **Before real payments:** `private.start_fines_payment` hands back an existing unfinished checkout for the same fines at its original amount, even if the price has changed since. The payment page shows that original amount. Decide with the payment partner when an unfinished checkout should expire; it needs a migration.

## 2026-12-31 — Claude, page addresses (D-105)

- PR #224 added the stored business addresses (`listings.slug`, `former_slugs`, `private.listing_slugs`). Its first version had a foreign key that broke the backup restore check; the approved one keeps an address reserved without it.
- The pages follow in the next PR. **Order on staging: migration `listing_addresses` first, then the Worker**, because the new code reads `slug`.
- Checked in Chromium on the production build: old links, category to business page, sign-in with a return address, terms, `/my-business` and recently viewed.
- Earlier merges not recorded here before: PR #219 (`5c18cb3`, migration `enquiry_private_sender`, Worker `0840d89b`), PR #220 (`ac88e37`, Worker `6d5e41ac`), PR #221 (`b10137e`, Worker `d54b52ed`, 01:37 SAST).

## 2026-12-31 — Claude, fine price fix on staging

- Main `99bd4f7` (PR #222) deployed directly to `carworx-web-staging` at 01:59 SAST. Worker version `c84a14df-c9e0-42fc-b27d-f84f57f43ac1`; previous `d54b52ed-7269-4306-88d1-20a13889b985`. No migration. 3 new asset files, uploaded through a temporary R2 folder that was removed.
- Checked: `/healthz` and production 200; signed in as the synthetic customer, the R600 sample fine shows R300 and the payment was recorded at R300.
- Correction to the PR #222 entry above: the amount of a reused checkout could also differ from the button, in both directions. The next entry closes that.

## 2026-12-31 — Claude, unfinished fine payments no longer keep an old price

- Owner's yes: 31 Dec, 01:57 SAST. Migration `20261231030000_fines_checkout_price.sql`.
- **Rule:** an unpaid checkout is reused only for the same fines, at the same amount, within 24 hours. Otherwise it is cancelled and a new one opens at today's price. An abandoned checkout no longer blocks paying that fine with another. A payment that has been sent or settled is never replaced.
- **Late money:** if a payment still arrives on a checkout we replaced, it is recorded and any other open checkout for the fine is closed. If both were paid, both are recorded, so one can be refunded.
- **Left for the payment partner:** the adapter must close the replaced checkout on their side too, and a double payment needs a refund step. 24 hours is our choice; match it to how long the partner's page stays open.

## 2026-12-31 — Claude, page addresses and claim removal on staging

- Main `660df46` (PRs #225, #227 and #228) deployed directly to `carworx-web-staging` at about 02:37 SAST, after migration `listing_addresses`. Worker version `a36ccc22-0faa-4152-aa26-72d4ff5d3735`; previous `bbddb766-7ca3-4de6-871a-1b00ef77711e`.
- Checked live, signed out and signed in with a made-up account: old addresses forward in one step, business pages open by name, no claim text, no page errors, `/healthz` and production 200. Not tested: a real Google sign-in from `/sign-in`.
- Next: migration `close_claim_functions`, access only, no app change.

## 2026-12-31 — Claude, decision emails, review tabs and the fines update on staging

- Full build plan steps C1 and C5 (PR #232) and the fines lane's PR #231. Main `6b0c760` deployed directly to `carworx-web-staging` at about 06:09 SAST, after migration `20261231050000_decision_mail.sql`. Worker version `f73adac0-7d94-4c85-a454-07d211d78f81`; previous `a36ccc22-0faa-4152-aa26-72d4ff5d3735`. 74 new asset files, uploaded through a temporary R2 folder that was removed.
- Checked: the six database functions match the file; `/healthz`, public pages and production 200; a made-up decision was picked up by the mail job within a minute and refused by the staging recipient rule. Not tested: a real email in an inbox.
- **Rule:** a newer decision on the same review or application replaces any email not yet queued. At most 20 decision emails a day; the rest wait, up to 6 days.
- Earlier work not recorded here before: PR #223 (legal drafts, main `6567dc5`, Worker `bbddb766`), PR #229 (migration `close_claim_functions`, on staging since 05:43 SAST, no Worker update needed).

## 2026-12-31 — Claude, search near a place (plan step C6)

- The location chip, "Comes to you", "Open now" and nearest first, on the signed-in home page and the category pages (mockups A3 and A4). No migration.
- **The place travels only in the page address and is stored nowhere**, as the privacy notice says. Pages with a place are never cached; pages without one still are.
- Premises come first, nearest first. Mobile teams follow without a distance, so nobody can work out their private base (K6).
- "Open now" filters the businesses already loaded on the page. The widest search is 50 km; the mockup's 100 km isn't allowed by the search function.

## 2026-12-31 — Claude, bookings database on today's code (plan step B1)

- The seven bookings migrations from `phase-3` (PR 102) are re-dated to `20261231055000` to `055600` with no other change; `20261231055700_bookings_on_current_main.sql` fits them to main. The payment tables follow in B2.
- **Fixed from the PR 102 review:** a late extra-work payment is refund-only and can never take a slot; home addresses are erased 90 days after the job by the daily run; account closing keeps main's newer steps and adds the bookings part.
- **Also added:** at most 10 unanswered booking requests and 10 unanswered quote requests per person, and no booking more than about two months ahead. Slots offered after a late payment fit the job's real length.
- No screens yet, so nothing changes for people using staging.
- **After review:** the team's two-step sign-in rule now covers every bookings table and function; moving a booking has the same 62-day limit as making one; a mobile-only service can't be booked as a workshop visit; an account being closed can't start a booking or quote.

## 2026-12-31 — Claude, saved businesses and changing a live listing (plan steps C3 and C2)

- **Saved businesses:** a heart on every business card and page, and a list at `/account/saved`. At most 200 each. Only the customer can read their list, not the business and not an admin; it is part of their data download and goes with their account.
- **Changing a live listing:** an owner or manager edits the name, description, services and place at `/my-business/listing/<name>`. A new name or description waits for an admin and **the old words stay up until then**; services, place and reach change at once. Why: words are what we moderate, and a wrong address shouldn't stay wrong while it waits.
- The business gets the decision by email, through the mail job from step C1. An admin can't approve words that changed after they opened the page.
- Two migrations, one new table each; `decision_mail_due` and the data download are extended.

## 2026-12-31 — Claude, payment tables (plan step B2)

- The three payment migrations from `phase-3` (PR 102) are re-dated to `20261231061000` to `061200` with no other change; `20261231061300_money_on_current_main.sql` adds that branch's own later fixes. Test money only: the tables refuse any other mode.
- **Fixed on the way:** a late payment that was already partly refunded can now get the rest back (before, it could be neither refunded nor rebooked). An open payment dispute keeps the job's address past 90 days until it is resolved.
- **Refund rule closed:** a customer who moves a booking less than 24 hours before its start can no longer cancel the moved booking for a refund. After the business moves it, the customer can cancel for a full refund until the start, or until they move it themselves. Paid extra work now moves with its job.
- **One lock order** (quote, parent booking, booking, slot, payment) for paying, cancelling, quoting and expiring, so they can't block each other.
- **Race tests:** 12 sessions at once open one payment, store one message and confirm the booking once; payments, cancellations and the clean-up running together all finish.
- **After review:** payment details follow the team's two-step rule and refuse an account that is closing; a refund is never sent while its payment has a dispute, because the bank may take the same money back (an admin decides, on the B5 money page).
- Nothing calls Paystack yet; that is B5.
- The refund job locks a payment before it looks for a dispute, so a refund can't go out while its dispute is still being recorded. A race test covers it, and fails with the earlier function.

## 2026-12-31 — Claude, booking screens (plan steps B3 and B4)

- **Business:** `/my-business/bookings` lists requests, today's and coming jobs and quotes; `/setup` holds prices, bays and teams, opening hours and travel charges. A booking page accepts, declines, moves, cancels, assigns staff and adds extra work; a quote page writes and sends versions. Staff see only their own jobs at `/my-business/jobs`.
- **Customer:** `/business/<name>/book` (service, place, day, time), `/account/bookings`, one page per booking to move, cancel or approve extra work, and `/account/quotes/<id>` to approve or refuse. The cancel button always says beforehand what is refunded.
- **Why both in one pull request:** they share the time picker and the same database functions, and neither is useful alone.
- Migrations `20261231090000_booking_screens` and `20261231091000_customer_booking_screens`. New rules: a job at the customer's place needs a team that travels, and an account with open bookings can't be closed until they are finished or cancelled.
- **After review:** extra work is refunded on the main booking's terms, whenever it was sold; looking up a customer's suburb counts against the same limits as search; a request can't be accepted once its listing isn't live; a business can turn a quote request down; setup asks for travel minutes there and back, as they are added once.
- **Finishing:** marking a job as done also finishes its paid extra work; extra work paid later has its own button. A late payment that was refunded in full no longer blocks closing the account or the listing.
- **Before real customers:** the privacy notice says CarworX doesn't ask customers for a street address, and booking a job at their place does (the owner approves the new wording). Bookings in downloaded data come with B8.
- Shown locally and on staging only (`bookingsOpen`); production answers 404. "Pay" is a note until the test checkout (B5).
- Deploy only once their migrations are on staging, because these pages call them.
- Checked at 1280 and 390 pixels with made-up accounts: no sideways scrolling and no axe findings.

## 31 December 2026 — saved businesses and editing a live listing (C3, C2, PR 237)

- A signed-in customer can save businesses and remove them, also when a business is no longer listed. Nobody can see another person's list.
- A business can change a live listing. New text stays unpublished until an admin approves it; services, place and reach change at once.
- Merged to main as 67d4200. Not on staging yet: its two migrations (071000, 072000) are in the SQL file the owner runs.

## 31 December 2026 — sign-in recovery and two-step rules (C4, PR 240)

- Backup codes (D-108), an admin reset of a person's two-step, and a team rule that requires two-step sign-in. The email code is built and stays off until its staging login, Hyperdrive and pepper secret are approved.
- Merged to main as c965ccf. Not on staging yet: migration 100000 goes in with the bookings SQL file.
- Open for launch: a person's own authenticator app is not asked for at sign-in, only on admin and team pages.

## 31 December 2026 — launch settings and pages (D1)

- Production has its settings written in `wrangler.jsonc`, with mail switched off and a placeholder database connection. Nothing was created or deployed.
- Search engine files (indexable only in production), icons, a web manifest, a plain error page, and error logs without request details.
- Not built: mail for production. The mail code runs on staging only.

## 2026-12-31 — Claude, test checkout and money page (plan step B5)

- **Customer:** `/account/bookings/<id>/pay` shows what is held, for how long and what it costs, then goes to Paystack's own page. `/account/bookings/payment` waits for Paystack's answer to the server. Coming back from Paystack never counts as paid.
- **Admin:** `/admin/money` lists what waits for a person, payments, refunds, disputes, payouts and which businesses can be paid. A refund on a payment with a dispute waits there; an admin sends or closes it with a reason, and each decision leaves an audit row.
- **Leaving the site:** the redirect check now also allows `https://checkout.paystack.com`, only from a booking's own pay page. The integration test found that it was refused.
- Migration `20261231110000_checkout`. Test mode only: without the test key, the money database connection and `PAYSTACK_ENABLED=1`, the page says that online payment is off.
- **Staging still needs:** the two Paystack secrets from the owner, a money database connection (`MONEY_DB`), the test-mode settings, and an opening in Cloudflare Access for `/api/payments/paystack` only. Check Paystack's existing test webhook address before changing it.
- Checked against a stand-in for Paystack, never the real service: pay, signed message, cancel and refund, a held refund, a part refund. 41 new database assertions. No sideways scrolling and no axe findings at 1280 and 390 pixels.

## 31 December 2026 — backup exporter, launch checklist (D2 part, D3, D4)

- D1 merged as PR 241.
- A read-only exporter for a hosted project is built and ran on a local stack. It still needs a read-only hosted login, a Storage key decision, encryption and a full staging restore before it counts as a backup.
- D3 checks on a local copy passed; open items are listed in section H of the G-PROD checklist, each with an owner.

## 2026-12-31 — Claude, booking emails (plan step B6)

- One email per real change to a booking or quote: requested, accepted, declined, unanswered, held time over, confirmed, paid late, moved, cancelled, finished, refunded, and for quotes asked, sent, approved, refused and withdrawn. Whoever made the change is not emailed.
- **Never emailed:** reading an address, holding a time, assigning staff, disputes. An email carries the business's name, the time and one link; never the customer's name, address, note or a price.
- The older branch copied events with a cursor and allowed the money login to read addresses. This follows the enquiry, decision and fines emails instead: a trigger notes who should hear, and only the mail login reads the address.
- **A workshop that changes its address** emails every customer with a coming booking there, with a link to change or cancel. The email doesn't contain the address.
- News that a later change has overtaken is dropped. The email about a held time ends with the held time and goes first. At most 30 booking emails a day.
- Migration `20261231120000_booking_mail`; apply it before the Worker. 50 database assertions. Emails still go only to approved staging addresses.
- **Before launch:** the daily limits of all email kinds together are above the 100 a day of the free plan, so real traffic needs a paid sending plan (owner's decision).

## 2026-12-31 — Claude, receipts, invoices and reviews (plan step B7)

- **Receipt:** a paid booking offers a PDF receipt at `/account/receipts/CX-….pdf`. Only the payer can open it; the business, staff, an admin or a stranger gets the same "not found" as for an unknown number. It says it is not a tax invoice (OQ-E2).
- **Review:** a finished booking now earns a review, as an enquiry does, and the booking page links to it. The other review rules are unchanged.
- **Invoices:** CarworX's monthly invoice to a business, at `/my-business/invoices`. Switched off until commission starts (D-054): no settings row, no page, no link. The switch is for an admin with two-step sign-in and leaves an audit row. An issued invoice never changes and is deleted after five years.
- Migration `20261231130000_receipts_reviews`; apply it before the Worker, whose daily run now also deletes old invoices. 51 database assertions; the receipt and review are tested through the built Worker.
- **PDFs** (also the fines receipt) print "Ł" and "ś" as "L" and "s", no longer as "?". Names in other scripts still show "?".

## 2026-12-31 — Claude, formal quotes from an enquiry and bookings in downloaded data (plan step B8)

- **Formal quote:** on an enquiry, the business's owner or manager picks a service priced by quote and starts a formal quote. A price range in a reply stays an estimate (D-103). One quote per enquiry; asking again opens the same one.
- **The customer** sees nothing until the business sends its prices. Then the enquiry page links to the quote and one email goes out. The quote stays when the enquiry is deleted after 12 months. One that was never priced stays hidden from them, also after that, and sends no email when withdrawn.
- **Not possible for:** senders without an account, closed enquiries, and businesses that only travel to the customer (quotes don't cover travel yet).
- **Downloaded data** now has the person's bookings (with address and note), quotes with their prices, and booking payments with refunds. No payment provider details.
- Migration `20261231135000_enquiry_quotes`; apply it before the Worker. It replaces `private.personal_data`, so a later change to that function must keep these three sections.

## 2026-12-31 — Claude, earnings, booking history and dashboard numbers (plan step B9)

- **Earned** means payments for finished jobs, with their extra work, less refunds. It counts on the day the job was finished. Refunds that failed are not taken off. The database tests compare every total with the payment records.
- **Not in it:** money for jobs still to come, cancelled jobs, and the outcome of a bank dispute, which stays on the admin money page.
- **Pages:** `/my-business/earnings` and `/my-business/history` (with a spreadsheet download) for owners and managers; booking value on the admin money and today pages; earnings for the past month on the business page. Staff, other businesses and customers get "not found".
- **The record of a booking** now also says who was put on the job or taken off it. Team changes stay on the team page, where they already were.
- The figures say so when they are test payments. The spreadsheet never starts a cell with a formula sign.
- Migration `20261231138000_earnings_history`; apply it before the Worker. It replaces `assign_staff` and `unassign_staff`. 39 database assertions.

## 2026-12-31 — Claude, payment safety after the B5 review

- A dispute message that is stored but not handled yet now holds a refund, and an admin can't send it meanwhile. If we give up on the message, the money page says so and asks the admin to look in Paystack first.
- Money that went back without us (a refund made in Paystack's dashboard, or a chargeback we never heard about) opens one case that says so. A closed case isn't opened again.
- The minute job handles Paystack's messages before it sends refunds.
- An email that ends within 30 minutes, such as "accepted, pay now", goes out before older ones. Sign-in emails stay first. Migration `20261231139500_mail_soonest_first`.
- Migration `20261231139000_money_surprises`. `PAYSTACK_ENABLED` stays off on any database that doesn't have it (launch checklist, G4). It isn't in the three staging files, so it needs its own.

## 31 December 2026 — authenticator code at every sign-in (D-109)

- Not on staging yet. Migration 20261231150000 goes on staging before or with the Worker: until then the app still asks for the code, but the API does not refuse a password-only session, and an emailed code would not count.
- Way back if the check ever stops API requests: `alter role authenticator reset pgrst.db_pre_request; notify pgrst, 'reload config';`

## 1 January 2027, staging checked against the code

- Staging's migration list holds all 74 migrations of main `9ecb8c1` (last at 31 Dec 18:39 SAST). Columns, constraints, indexes, triggers, policies, grants and functions match a local build; five older functions differ only in comments. The five hand-run SQL files are obsolete: don't run them.
- Worker `34ab8ed8` (main `9ecb8c1`) was live from 31 Dec 18:46 SAST.
- Google's sign-in button was refused (400) because the two pages sent `Referrer-Policy: same-origin`. Fixed in PR #251 and deployed as `79b4522` (Worker `ead9e5bf`); the button loads there. A real Google sign-in is still to be done by a person.
- Still open: one enquiry from an approved inbox (no delivered email on record), an admin sign-in to see the authenticator prompt, the emailed-code login, and signed-in checks of the ID check and fines.

## 1 January 2027 — emailed sign-in codes set up on staging (D-109)

- The database login `auth_security_server` has its password (to 30 November 2027), held only by the new Hyperdrive config `carworx-auth-security-staging`. Staging binds it as `AUTH_SECURITY_DB` and sets `AUTH_SECURITY_ENABLED`; the Worker secret `AUTH_CODE_PEPPER` is set on the Worker, not in the repository.
- Production has none of these.

## 1 January 2027 — emailed sign-in codes switched on for staging

- Main `8ccdde0` is on staging since 17:22 SAST, Worker `60101f43-2058-4c73-a8c3-ca8ebd2ec7c3` (rollback `ead9e5bf-6819-486f-bbc8-cef3bc9bc23e`). No migration.
- The Hyperdrive config is limited to 5 connections, as the login allows. `AUTH_CODE_PEPPER` is set.
- Checked: `/healthz`; `/sign-in` sends `strict-origin-when-cross-origin` and Google's button loads; `carworx.app` answers 200. Not checked: asking for a code, which needs a person with an authenticator app and an approved inbox.
