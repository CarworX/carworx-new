# Retention schedule (PLAN §9.3, D-053)

> **Draft for owner approval.** 2026-11-10 (SAST). Not legal advice (D-045). Fills PLAN §9.3's TBD periods from South African law, with citations. The owner's accountant colleague reviews the financial row (D-047, D-053). The owner approves before G-PROD.

## 1. The rules the periods come from

| Rule | Text | Effect here |
|---|---|---|
| POPIA s14(1) | Records "must not be retained any longer than is necessary for achieving the purpose", unless (a) required or authorised by law, (b) "the responsible party reasonably requires the record for lawful purposes related to its functions or activities", (c) a contract requires it, or (d) the person consents | The default is **short**. Every longer period below names its exception |
| POPIA s14(3) | A record used "to make a decision about the data subject" is kept as law prescribes or, if none, long enough to give a "reasonable opportunity … to request access" | Application and claim decisions |
| POPIA s14(4), (5) | Destroy, delete or de-identify "as soon as reasonably practicable", in a way "that prevents its reconstruction" | Deletion jobs, and backups ageing out |
| POPIA s14(6)(b) | Restrict processing if no longer needed "but it has to be maintained for purposes of proof" | Legal hold |
| POPIA s11(2)(a) | The responsible party "bears the burden of proof" for consent | Consent records outlive the consent |
| CPA s116(1) | A complaint "may not be referred … more than three years after" the act or omission | 3 years covers consumer complaints |
| Prescription Act s11(d) | "three years in respect of any other debt", from when the debt is due (s12(1)) | 3 years covers ordinary civil claims |
| TAA s29(3)(a) | Tax records "need not be retained … after a period of five years from the date of the submission of the return" | Financial records, once money moves |

**The 3-year anchor.** Where a record is kept "for proof" (s14(1)(b), s14(6)(b)), the period is **3 years**, because CPA s116(1) and Prescription Act s11(d) both close the usual claims after 3 years. Longer periods need a specific law.

## 2. The schedule

**Legend:** PLAN = the period was already proposed in PLAN §9.3 and is confirmed here. NEW = a row PLAN didn't have. Phase = when the data first exists.

| Data | Phase | Purpose | Access | Trigger → period | Basis |
|---|---|---|---|---|---|
| Profiles (name, email, avatar) and Auth records (sign-in identities, sessions, MFA factors) | 1 | Account | Self, admin | Account closure (self-service, D-098) → **disabled at once, kept 14 days so the person can reinstate it, then deleted by the next daily run** (owner, 2026-11-24). Backups age out within 5 weeks | s14(1): purpose ends at closure; the 14 days let the person change their mind. **Owner approved 2026-11-25 (PR 4b)** |
| Team memberships of a closed account | 2 | Access | Business owners and managers | Account closure → **ended at once**; not restored on reinstatement | s14(1). **Owner approved 2026-11-25 (PR 4b)** |
| Enquiries a closed account sent | 2 | Service | The business, admin | Account deletion → **name and email replaced** ("Deleted account"); the message stays with the business until its own 12-month rule | s14(4) de-identify; the business keeps its own record of the request. **Owner approved 2026-11-25 (PR 4b)** |
| Address for the final "account deleted" email | 2 | Tell the person it's done | System | Copied, encrypted, into the mail outbox at deletion → **the encrypted address is dropped when the email is sent** (or when it expires, at most 7 days); only a one-way hash stays, for bounce/complaint suppression. If mail is down, the deletion waits, but never more than 7 days past the due date | s14(1). **Owner approved 2026-11-25 (PR 4b)** |
| Decision emails still to be sent (who, and the admin's reason) | 2 | Tell people about application and review decisions | System | Decision → **deleted once queued, at most 6 days**. The queued email follows the outbox rule above | s14(1). Built 2026-12-31 (plan step C1) |
| Backup codes (one-way hashes only) | 2 | Get back into an account when the authenticator app is gone | Nobody can read them; the holder sees only how many are left | Made → **deleted when one is used, when they're replaced, on an admin reset, or when the account is deleted** | s14(1). Built 2026-12-31 (plan step C4) |
| Two-step notices waiting to be emailed (who and what happened) | 2 | Warn the holder about changes to their sign-in | System | **Deleted once queued, at most 1 day**. The queued email follows the outbox rule above | s14(1). Built 2026-12-31 (plan step C4) |
| "Download my data" files | 2 | Right of access (s23) | The person | Request → **one-time link, kept 7 days**, deleted after download or at 7 days by the daily run | s14(1). Built in PR 4a |
| Listing cover photos | 2 | Listing | Public (live listings), business, admin | While shown; **replaced or removed files deleted within 1 day** by the daily run | s14(1). Built in PR 3 |
| Profile photo | 2 | Profile | The person only | While on the profile; **replaced or removed files deleted within 1 day** by the daily run; deleted with the account | s14(1). Built in PR 6 |
| Mobile number (optional) | 2 | Contact | The person, admin | While on the profile; the person can clear it at any time; **deleted with the account** | s14(1). Built in PR 6 |
| Customer addresses and access notes | 3 | Fulfilment | Customer, assigned staff (7 days), admin (audited) | Job completion → **90 days**, longer only while a dispute is open | s14(1): needed only to do the job and handle early complaints; the booking keeps the suburb for proof. Built (B1): the daily run erases them 90 days after the job, or 90 days after a request ended without one; the final deletion of a closed account (14 days after closing) erases them. An open payment dispute keeps the address until it is resolved. **Owner approval pending** |
| Bookings and quotes | 3 | Service, proof | The parties, admin | Account deletion → **the person's link, note, suburb and distance are removed**; the booking or quote stays with the business. How long the rest is kept is not decided | s14(4) de-identify. **Owner approval pending** |
| Booking payments, refunds and receipts | 2 | Pay for the job, proof | The payer, the business (amounts), admin | How long they are kept is not decided. The payer's receipt is made from the record each time, not stored | s14(1)(b): tax and dispute records. In the person's downloaded data since plan step B8. **Owner approval pending** |
| CarworX's invoices to businesses | 1 | Tax record | The business's owners and managers, admin | Issued → **5 years**, then deleted by the daily run | Tax Administration Act s29. Built (B7), switched off until commission starts. **Owner approval pending** |
| Booking emails still to be sent (which booking or quote, and what changed) | 2 | Tell people about real changes | System | Dropped when out of date or queued; deleted with the booking or quote. The queued email follows the outbox rule | s14(1). Built (B6) |
| Mobile base location and radius | 2 | Matching | Provider owner, admin | Listing removal → **30 days** (PLAN) | s14(1) |
| Enquiries, demand requests | 2 | Service, recruitment | Parties, admin | Enquiry: sent → **12 months**, replies included (as built, D-103). Demand request: last activity → **12 months** (PLAN) | s14(1)(b): one year shows seasonal demand |
| ID check result emails still to be sent (who and approved or declined, never why) | 2 | Tell people their ID check is done | System | Dropped after 24 hours if not sent; the note that it was handled goes with the account. The queued email follows the outbox rule | s14(1). Built 2026-12-31 (plan step A4) |
| Verification evidence (raw) | 2 | Trust labels | Admin | Decision → **raw evidence deleted ≤ 30 days** (PLAN) | s10 (minimality), s14(1) |
| Verification method record (who checked what, how, when) | 2 | Proof of a label | Admin | Label removed → **3 years** NEW | s14(3) (decision record), s14(1)(b) |
| Claims and transfer-of-control records | 2 | Prevent hijacks | Admin | Decision → **3 years** NEW | s14(3), CPA s116(1) |
| Consent records | 2 | Prove consent | Admin | Consent withdrawn, or the processing ends → **3 years** NEW. Closing an account does not shorten this: the email stays in consent records for 3 years (owner approved 2026-11-25, PR 4b) | s11(2)(a) burden of proof; CPA s116(1) |
| Support cases | 2 | Service | Per RLS | Case closed → **3 years** | s14(1)(b); CPA s116(1); Prescription Act s11(d) |
| Audit log | 1 | Accountability | Admin | Entry created → **3 years**, then delete or de-identify NEW | s14(1)(b), s19(2)(c) (verify safeguards) |
| Search place text and geocodes | 2 | One search | Nobody | **Never stored** (A17, D-082) | s10 |
| Search and form limiter counters (keyed by a salted hash of IP or of a random cookie) | 2 | Abuse control | System | **Deleted at window end** by a Durable Object alarm: 1 min (IP search), 10 min (search cookie, each form). Global Mapbox quotas (no personal data): 24 h. R-1 fixed | s14(1); an IP is "personal information" ("online identifier", s1) |
| Search cookie `__Host-cx-search` | 2 | Abuse control | Browser | **24 hours** (cookie lifetime) | Already 86,400 s in `handler.ts` |
| Sign-in renewal pause cookie `__Host-cx-renew-pause` (holds only `1`) | 1 | Stops repeated renewal attempts | Browser | **Up to 10 minutes** (cookie lifetime) | 600 s if refused, 60 s if Auth was unavailable, in `renew-session.server.ts` |
| Logs (redacted) | 1 | Operations | Operators | **30 days** (PLAN) | s14(1) |
| Outbox, notifications | 3 | Delivery | System, admin | **90 days** (PLAN) | s14(1) |
| Integration events (raw) | 3 | Reconciliation | System, admin | Reconciled → **90 days** (PLAN) | s14(1) |
| Reviews | 3 | Trust | Public (text), admin | While the listing is live; on account closure the author's name is removed and the text kept **de-identified** | s14(4) de-identify; confirm before Phase 3 |
| Saved businesses (which listing, and when) | 2 | Show a customer their own list | Subject only; no business or admin access | Until the customer removes it, the listing is deleted or the account closes. At most 200 | s14(1). Built 2026-12-31 (plan step C3) |
| A new business name or description waiting for a check (C2) | 2 | Listing | The business's owner and managers, admin | Approved or taken back → **deleted at once**; sent back → kept with the admin's reason until the business changes it, takes it back, or the listing stops being live | s14(1) |
| Business reviews | K5 (proposed) | Customer feedback | Public when visible; subject and AAL2 platform admin can read hidden reviews | Keep review text for the life of the listing. On final account closure, replace the author label with Former customer and clear the account link. | D-099, K5; owner approval pending |
| Didit identity outcome | K2 (proposed) | Verify access to fines | Subject, AAL2 review admin | While the account is active, delete at final closure. Includes an admin's reason and any unlock. The admin page reads the name, document type and scores from Didit while it is open and stores none of them. Hosted biometric evidence stays in Didit and uses the shortest supported retention setting, pending owner approval and verification. Didit's shortest is 1 month. Final closure also deletes the person at Didit, with their checks; the queue row (`didit_user_deletions`) holds only our account id and Didit's check ids, and goes once Didit confirms. | D-099, K4 erasure hook |
| Fines payment records | K3 (proposed) | Receipts and reconciliation | Subject, AAL2 platform admin | Keep five years under D-096. Final account erasure removes the user link and keeps the payment record. It also removes what each fine was for (the offence is about a person); the notice number, amount and receipt number stay. Financial holds take precedence. | D-099, K3; owner approval pending |
| Financial records | G-LIVEPAY | Tax and accounting | Admin | Return submitted → **at least 5 years**, plus while any audit, objection or appeal is open | TAA s29(3)(a). **None exist in Phase 2.** Accountant review (D-047). OQ-R2 |
| Backups | 2 | Recovery | Owner | **7 daily + 4 weekly sets (about 5 weeks)**, then overwritten | s14(4)–(5); deleted data leaves backups within 5 weeks. [backup-and-pause.md](../runbooks/backup-and-pause.md) |

**Legal hold.** If a complaint, claim or Regulator request is open, records it needs are kept and **restricted** until it ends (s14(6)(b), (7)). The hold, its reason, who set it and when it ends are recorded in the audit log.

## 3. Gaps the schedule exposes

| ID | Gap | Fix | Owner of the fix |
|---|---|---|---|
| **R-1** | ~~The `SearchLimiter` Durable Object keeps its counter with **no expiry**~~ **Fixed 2026-11-12.** Each object stores its window length with the counter, arms an alarm for the window end, and the alarm deletes all its storage (`limiter.ts`; `limiter.test.ts` covers every window, early and late alarms and legacy rows). Rows written on staging before this fix have no alarm; they are synthetic and are dropped the next time their key is used | Done | Agent PR (search owner) |
| **R-2** | ~~No deletion jobs exist for any row in section 2~~ **Built 2026-11-12** (runs once the owner binds `RETENTION_DB`). A daily Worker cron (`17 1 * * *` UTC, 03:17 SAST) calls `public.run_retention()` as the scoped `retention_server` login; it returns counts only. Covered: enquiries (12 months), demand (12 months from last activity), support cases (3 years after closing), consent records (3 years after processing ends), claims and transfer records (3 years after the last decision or dispute resolution; never while a dispute is open), verification method records (3 years after the label is revoked). Tests: `supabase/tests/database/50_retention.test.sql`, `apps/web/app/server/retention/run.test.ts`, `apps/web/integration/retention.test.ts` | **Still open, no table or trigger yet:** mobile base location after listing removal (no removal timestamp), raw verification evidence (only a typed reference is stored, no upload), outbox and notifications (Phase 3; #84's mail outbox once it merges), logs (Cloudflare-side). The audit log is R-3. `listing_decisions` is append-only by design and is handled with R-3 | Agents, before G-PROD for Phase 2 rows |
| **R-3** | The audit log is append-only by design (T2) | A narrow, audited purge of entries older than 3 years, run by the system only | Agents, before the first entry turns 3 |

## 4. Owner questions

- **OQ-R1.** Approve the 3-year anchor for proof records (section 1)?
- **OQ-R2.** For the accountant colleague: is 5 years from return submission (TAA s29(3)(a)) the right floor for CarworX's financial records? The Companies Act 71 of 2008 wasn't read for this draft; please check whether it sets a longer period once the company exists (D-049).
