# CarworX screens and journeys

Every screen in the app, grouped by who sees it, with the system architecture and one journey per user type.

> **Made-up data only.** Captured on 15 Dec 2026 from a private local copy (main at `2a8ee23` plus PR #102) running against a local Supabase loaded with the repo's synthetic seed data (`supabase/seed.sql`, `supabase/seed-staging.sql`). Nothing was taken from staging or live. The two-step sign-in key on the admin set-up screen is blurred.

**82** screens captured · **12** from PR #102 (marked 🟧 PR 102) · **14** described only · **5** kinds of user

Jump to: [Visitor](#visitor) · [Customer](#customer) · [Business owner](#business-owner) · [Staff](#staff) · [Admin](#admin) · [Developer only](#developer-only) · [Not captured](#screens-described-not-captured) · [Worth knowing](#worth-knowing)

## Architecture

```mermaid
flowchart LR
  U["Browser or phone<br/>visitor · customer · owner/manager · staff · admin"]
  subgraph W["Cloudflare Worker · carworx-web"]
    direction TB
    P["React Router pages<br/>(server rendered)"]
    S["Security gate<br/>origin check · CSRF cookie · headers"]
    L["Search limiter<br/>(Durable Object)"]
    R2["R2: cover photos"]
    T["Turnstile human check"]
    C["Timed jobs<br/>every minute: mail, payments, payouts, booking alerts<br/>daily: invoices, clean-up"]
  end
  subgraph SB["Supabase"]
    DB[("Postgres + RLS<br/>listings, bookings, payments,<br/>reviews, audit log")]
    AU["Auth<br/>email + password · Google · TOTP for admins"]
  end
  U -->|every page and form| W
  W -->|Hyperdrive, one DB login per job| DB
  W --> AU
  W -->|send| RE[Resend: email]
  W -->|geocode, maps| MB[Mapbox]
  W -->|checkout · PR 102| PS[Paystack]
  W -->|ID session| DI[Didit]
  W -->|lookups| FP[Fines provider sandbox]
  RE -.->|webhook /api/mail/events| W
  PS -.->|webhook /api/payments/paystack| W
  DI -.->|webhook /api/identity/didit| W
  FP -.->|callback /api/fines/callback| W
```

Solid arrows: the Worker calls the service. Dotted arrows: the service reports back by webhook.

- **One Worker:** pages, forms, webhooks and timed jobs share one security gate and one deploy.
- **Separate database logins:** each job (search, forms, money, mail) can only touch its own tables.
- **Webhooks:** payments, emails and ID checks finish elsewhere; the webhook is the trusted "it's done" signal.
- **Two-step for admins:** admins approve listings and see money, so a password alone isn't enough.

## Journeys

### Visitor

```mermaid
flowchart LR
  v0["1. Lands on home"] --> v1
  v1["2. Searches or picks a category"] --> v2
  v2["3. Compares listings"] --> v3
  v3["4. Opens a listing"] --> v4
  v4["5. Sends an enquiry or signs up to book"] --> v5
  v5["6. Or: checks fines, asks for a missing service"]
```

### Customer

```mermaid
flowchart LR
  c0["1. Signs up, confirms email"] --> c1
  c1["2. Accepts terms once"] --> c2
  c2["3. Picks service, day and time"] --> c3
  c3["4. Business accepts within 2 business hours"] --> c4
  c4["5. Pays on Paystack within 15 minutes"] --> c5
  c5["6. Booking confirmed, receipt emailed"] --> c6
  c6["7. Leaves a review after the job"]
```

### Business owner

```mermaid
flowchart LR
  b0["1. Get listed or claim a listing"] --> b1
  b1["2. Admin approves it"] --> b2
  b2["3. Setup tasks: team, who gets bookings, services, cover photo"] --> b3
  b3["4. Adds bays, hours and prices"] --> b4
  b4["5. Accepts booking requests"] --> b5
  b5["6. Assigns staff, marks jobs done"] --> b6
  b6["7. Gets paid via Paystack split"]
```

### Staff

```mermaid
flowchart LR
  s0["1. Gets an invite link from the owner"] --> s1
  s1["2. Signs up and accepts terms"] --> s2
  s2["3. Joins the business as staff"] --> s3
  s3["4. Sees assigned jobs"] --> s4
  s4["5. Updates own services and days"]
```

### Admin

```mermaid
flowchart LR
  a0["1. Signs in"] --> a1
  a1["2. Two-step code every time"] --> a2
  a2["3. Today: what needs attention"] --> a3
  a3["4. Approves listings and claims"] --> a4
  a4["5. Handles reports, ID checks, support"] --> a5
  a5["6. Watches money, emails and audit log"]
```

## Visitor

Anyone, not signed in · 28 screens

<table>
<tr>
<td valign="top" width="50%"><a href="shots/v-intro.webp"><img src="shots/v-intro.webp" width="420" alt="First visit: a short brand intro plays once, then home."></a><br>First visit: a short brand intro plays once, then home.</td>
<td valign="top" width="50%"><a href="shots/v-home.webp"><img src="shots/v-home.webp" width="420" alt="Home: search, categories, the fines check and a link for businesses."></a><br>Home: search, categories, the fines check and a link for businesses.</td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/v-search.webp"><img src="shots/v-search.webp" width="420" alt="Search before anything is typed."></a><br>Search before anything is typed.</td>
<td valign="top" width="50%"><a href="shots/v-search-location.webp"><img src="shots/v-search-location.webp" width="420" alt="Choose the area to search near."></a><br>Choose the area to search near.</td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/v-search-results.webp"><img src="shots/v-search-results.webp" width="420" alt="Results near Rosebank, nearest first."></a><br>Results near Rosebank, nearest first.</td>
<td valign="top" width="50%"><a href="shots/v-category.webp"><img src="shots/v-category.webp" width="420" alt="A category page, here wash and detailing."></a><br>A category page, here wash and detailing.</td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/v-listing.webp"><img src="shots/v-listing.webp" width="420" alt="A listing: services, hours, map, reviews and the enquiry form."></a><br>A listing: services, hours, map, reviews and the enquiry form.</td>
<td valign="top" width="50%"><a href="shots/v-review-signedout.webp"><img src="shots/v-review-signedout.webp" width="420" alt="Reviewing while signed out sends you to sign in first."></a><br>Reviewing while signed out sends you to sign in first.</td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/v-fines.webp"><img src="shots/v-fines.webp" width="420" alt="The Fines link jumps to the fines section on home."></a><br>The Fines link jumps to the fines section on home.</td>
<td valign="top" width="50%"><a href="shots/v-demand.webp"><img src="shots/v-demand.webp" width="420" alt="Ask for a service that isn't listed in your area yet."></a><br>Ask for a service that isn't listed in your area yet.</td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/v-support.webp"><img src="shots/v-support.webp" width="420" alt="Contact support form."></a><br>Contact support form.</td>
<td valign="top" width="50%"><a href="shots/v-privacy.webp"><img src="shots/v-privacy.webp" width="420" alt="Privacy notice, still with its draft banner."></a><br>Privacy notice, still with its draft banner.</td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/v-terms.webp"><img src="shots/v-terms.webp" width="420" alt="Terms, still with its draft banner."></a><br>Terms, still with its draft banner.</td>
<td valign="top" width="50%"><a href="shots/v-get-listed-claim.webp"><img src="shots/v-get-listed-claim.webp" width="420" alt="Businesses start here: find yours or add a new one."></a><br>Businesses start here: find yours or add a new one.</td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/v-join.webp"><img src="shots/v-join.webp" width="420" alt="Team invite page, shown without an invite link."></a><br>Team invite page, shown without an invite link.</td>
<td valign="top" width="50%"><a href="shots/v-sign-up.webp"><img src="shots/v-sign-up.webp" width="420" alt="Create an account: email and password or Google."></a><br>Create an account: email and password or Google.</td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/v-sign-in.webp"><img src="shots/v-sign-in.webp" width="420" alt="Sign in."></a><br>Sign in.</td>
<td valign="top" width="50%"><a href="shots/v-check-email.webp"><img src="shots/v-check-email.webp" width="420" alt="After sign-up: check your email to confirm."></a><br>After sign-up: check your email to confirm.</td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/v-forgot.webp"><img src="shots/v-forgot.webp" width="420" alt="Forgot password."></a><br>Forgot password.</td>
<td valign="top" width="50%"><a href="shots/v-reset.webp"><img src="shots/v-reset.webp" width="420" alt="Reset password, opened without a valid link."></a><br>Reset password, opened without a valid link.</td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/v-confirm.webp"><img src="shots/v-confirm.webp" width="420" alt="Email confirm, opened without a valid link."></a><br>Email confirm, opened without a valid link.</td>
<td valign="top" width="50%"><a href="shots/v-account-closed.webp"><img src="shots/v-account-closed.webp" width="420" alt="Shown after an account is closed."></a><br>Shown after an account is closed.</td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/v-provider-signedout.webp"><img src="shots/v-provider-signedout.webp" width="420" alt="Business area while signed out: sends you to sign in."></a><br>Business area while signed out: sends you to sign in.</td>
<td valign="top" width="50%"><a href="shots/v-admin-signedout.webp"><img src="shots/v-admin-signedout.webp" width="420" alt="Admin area while signed out: sends you to sign in."></a><br>Admin area while signed out: sends you to sign in.</td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/v-404.webp"><img src="shots/v-404.webp" width="420" alt="The not-found page."></a><br>The not-found page.</td>
<td valign="top" width="50%"><a href="shots/m-home.webp"><img src="shots/m-home.webp" width="220" alt="Phone: home."></a><br>Phone: home.</td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/m-search.webp"><img src="shots/m-search.webp" width="220" alt="Phone: search results."></a><br>Phone: search results.</td>
<td valign="top" width="50%"><a href="shots/m-listing.webp"><img src="shots/m-listing.webp" width="220" alt="Phone: a listing."></a><br>Phone: a listing.</td>
</tr>
</table>

## Customer

Signed in to find, enquire, book and pay · 14 screens

<table>
<tr>
<td valign="top" width="50%"><a href="shots/c-terms-consent.webp"><img src="shots/c-terms-consent.webp" width="420" alt="Everyone accepts the terms once, right after first sign-in."></a><br>Everyone accepts the terms once, right after first sign-in.</td>
<td valign="top" width="50%"><a href="shots/c-account.webp"><img src="shots/c-account.webp" width="420" alt="Your account home."></a><br>Your account home.</td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/c-account-profile.webp"><img src="shots/c-account-profile.webp" width="420" alt="Profile: name, photo and contact."></a><br>Profile: name, photo and contact.</td>
<td valign="top" width="50%"><a href="shots/c-account-security.webp"><img src="shots/c-account-security.webp" width="420" alt="Security: password, Google link, two-step."></a><br>Security: password, Google link, two-step.</td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/c-account-notifications.webp"><img src="shots/c-account-notifications.webp" width="420" alt="Which emails you get."></a><br>Which emails you get.</td>
<td valign="top" width="50%"><a href="shots/c-account-privacy.webp"><img src="shots/c-account-privacy.webp" width="420" alt="Download your data or close the account."></a><br>Download your data or close the account.</td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/c-review-signedin.webp"><img src="shots/c-review-signedin.webp" width="420" alt="Reviews are only open to people who messaged the business first."></a><br>Reviews are only open to people who messaged the business first.</td>
<td valign="top" width="50%"><a href="shots/c-fines-verify.webp"><img src="shots/c-fines-verify.webp" width="420" alt="Fines: confirm your ID with Didit before fines show."></a><br>Fines: confirm your ID with Didit before fines show.</td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/c-book.webp"><img src="shots/c-book.webp" width="420" alt="Book: pick a service, a day and a time."></a><br>Book: pick a service, a day and a time. 🟧 <b>PR 102</b></td>
<td valign="top" width="50%"><a href="shots/c-booking-requested.webp"><img src="shots/c-booking-requested.webp" width="420" alt="Request sent: the business has 2 business hours to accept."></a><br>Request sent: the business has 2 business hours to accept. 🟧 <b>PR 102</b></td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/c-bookings.webp"><img src="shots/c-bookings.webp" width="420" alt="My bookings list."></a><br>My bookings list. 🟧 <b>PR 102</b></td>
<td valign="top" width="50%"><a href="shots/c-booking-detail.webp"><img src="shots/c-booking-detail.webp" width="420" alt="Accepted: pay within about 15 minutes to keep the time."></a><br>Accepted: pay within about 15 minutes to keep the time. 🟧 <b>PR 102</b></td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/c-checkout.webp"><img src="shots/c-checkout.webp" width="420" alt="Paystack test checkout hand-off (not set up on this copy)."></a><br>Paystack test checkout hand-off (not set up on this copy). 🟧 <b>PR 102</b></td>
<td valign="top" width="50%"><a href="shots/c-payments-result.webp"><img src="shots/c-payments-result.webp" width="420" alt="Where Paystack sends you back after paying."></a><br>Where Paystack sends you back after paying. 🟧 <b>PR 102</b></td>
</tr>
</table>

## Business owner

Lists, sets up and runs a business · 21 screens

<table>
<tr>
<td valign="top" width="50%"><a href="shots/b-get-listed-business.webp"><img src="shots/b-get-listed-business.webp" width="420" alt="Get listed, step 1 of 5: your business."></a><br>Get listed, step 1 of 5: your business.</td>
<td valign="top" width="50%"><a href="shots/b-claim.webp"><img src="shots/b-claim.webp" width="420" alt="Claim an existing listing that is yours."></a><br>Claim an existing listing that is yours.</td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/b-provider.webp"><img src="shots/b-provider.webp" width="420" alt="Business dashboard: setup tasks and what needs you."></a><br>Business dashboard: setup tasks and what needs you.</td>
<td valign="top" width="50%"><a href="shots/b-setup-team-start.webp"><img src="shots/b-setup-team-start.webp" width="420" alt="Setup: your team members."></a><br>Setup: your team members.</td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/b-setup-team-role.webp"><img src="shots/b-setup-team-role.webp" width="420" alt="Setup: pick the person's role."></a><br>Setup: pick the person's role.</td>
<td valign="top" width="50%"><a href="shots/b-setup-team-share.webp"><img src="shots/b-setup-team-share.webp" width="420" alt="Setup: share the invite link."></a><br>Setup: share the invite link.</td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/b-setup-assign-start.webp"><img src="shots/b-setup-assign-start.webp" width="420" alt="Setup: who gets each booking, the customer's pick or yours."></a><br>Setup: who gets each booking, the customer's pick or yours.</td>
<td valign="top" width="50%"><a href="shots/b-setup-contact-start.webp"><img src="shots/b-setup-contact-start.webp" width="420" alt="Setup: which customer details staff can see (owners only)."></a><br>Setup: which customer details staff can see (owners only).</td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/b-setup-profile-start.webp"><img src="shots/b-setup-profile-start.webp" width="420" alt="Setup: your services and days."></a><br>Setup: your services and days.</td>
<td valign="top" width="50%"><a href="shots/b-setup-cover-start.webp"><img src="shots/b-setup-cover-start.webp" width="420" alt="Setup: add a cover photo."></a><br>Setup: add a cover photo.</td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/b-setup-history-start.webp"><img src="shots/b-setup-history-start.webp" width="420" alt="Setup: log of recent team and settings changes."></a><br>Setup: log of recent team and settings changes.</td>
<td valign="top" width="50%"><a href="shots/b-hours.webp"><img src="shots/b-hours.webp" width="420" alt="Opening hours for one listing."></a><br>Opening hours for one listing.</td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/b-reviews.webp"><img src="shots/b-reviews.webp" width="420" alt="Reviews of your business, with replies."></a><br>Reviews of your business, with replies.</td>
<td valign="top" width="50%"><a href="shots/b-account.webp"><img src="shots/b-account.webp" width="420" alt="Owner's account home."></a><br>Owner's account home.</td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/b-account-business.webp"><img src="shots/b-account-business.webp" width="420" alt="Business tab: your organisations and roles."></a><br>Business tab: your organisations and roles.</td>
<td valign="top" width="50%"><a href="shots/b-account-work.webp"><img src="shots/b-account-work.webp" width="420" alt="Work tab: where you work and your role."></a><br>Work tab: where you work and your role.</td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/b-org.webp"><img src="shots/b-org.webp" width="420" alt="Organisation page for its members."></a><br>Organisation page for its members.</td>
<td valign="top" width="50%"><a href="shots/b-resources.webp"><img src="shots/b-resources.webp" width="420" alt="Bays, hours and prices that bookings run on."></a><br>Bays, hours and prices that bookings run on. 🟧 <b>PR 102</b></td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/b-bookings-request.webp"><img src="shots/b-bookings-request.webp" width="420" alt="A new booking request with Accept and Decline."></a><br>A new booking request with Accept and Decline. 🟧 <b>PR 102</b></td>
<td valign="top" width="50%"><a href="shots/b-bookings-accepted.webp"><img src="shots/b-bookings-accepted.webp" width="420" alt="After accepting: it waits for the customer to pay."></a><br>After accepting: it waits for the customer to pay. 🟧 <b>PR 102</b></td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/b-jobs-owner.webp"><img src="shots/b-jobs-owner.webp" width="420" alt="Jobs view, as the owner sees it."></a><br>Jobs view, as the owner sees it. 🟧 <b>PR 102</b></td>
<td></td>
</tr>
</table>

## Staff

Works shifts for a business · 4 screens

<table>
<tr>
<td valign="top" width="50%"><a href="shots/s-provider.webp"><img src="shots/s-provider.webp" width="420" alt="Staff dashboard: 'Your work' only, no owner tools."></a><br>Staff dashboard: 'Your work' only, no owner tools.</td>
<td valign="top" width="50%"><a href="shots/s-jobs.webp"><img src="shots/s-jobs.webp" width="420" alt="My jobs: bookings assigned to me."></a><br>My jobs: bookings assigned to me. 🟧 <b>PR 102</b></td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/s-setup-profile.webp"><img src="shots/s-setup-profile.webp" width="420" alt="Staff can only edit services and days."></a><br>Staff can only edit services and days.</td>
<td valign="top" width="50%"><a href="shots/s-account-work.webp"><img src="shots/s-account-work.webp" width="420" alt="Work tab for a staff member."></a><br>Work tab for a staff member.</td>
</tr>
</table>

## Admin

CarworX team, with two-step sign-in · 14 screens

<table>
<tr>
<td valign="top" width="50%"><a href="shots/a-mfa-start.webp"><img src="shots/a-mfa-start.webp" width="420" alt="Admins must turn on two-step sign-in first."></a><br>Admins must turn on two-step sign-in first.</td>
<td valign="top" width="50%"><a href="shots/a-mfa-enrol.webp"><img src="shots/a-mfa-enrol.webp" width="420" alt="Scan the code in an authenticator app (blurred here)."></a><br>Scan the code in an authenticator app (blurred here).</td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/a-admin.webp"><img src="shots/a-admin.webp" width="420" alt="Admin overview with the queues."></a><br>Admin overview with the queues.</td>
<td valign="top" width="50%"><a href="shots/a-today.webp"><img src="shots/a-today.webp" width="420" alt="Today: what needs attention now."></a><br>Today: what needs attention now.</td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/a-listings.webp"><img src="shots/a-listings.webp" width="420" alt="Listing applications."></a><br>Listing applications.</td>
<td valign="top" width="50%"><a href="shots/a-listings-submitted.webp"><img src="shots/a-listings-submitted.webp" width="420" alt="One application waiting for approval."></a><br>One application waiting for approval.</td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/a-listing-detail.webp"><img src="shots/a-listing-detail.webp" width="420" alt="A live listing's admin page."></a><br>A live listing's admin page.</td>
<td valign="top" width="50%"><a href="shots/a-claims.webp"><img src="shots/a-claims.webp" width="420" alt="Claims and disputes."></a><br>Claims and disputes.</td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/a-reviews.webp"><img src="shots/a-reviews.webp" width="420" alt="Reported reviews."></a><br>Reported reviews.</td>
<td valign="top" width="50%"><a href="shots/a-id-checks.webp"><img src="shots/a-id-checks.webp" width="420" alt="ID checks for fines."></a><br>ID checks for fines.</td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/a-support.webp"><img src="shots/a-support.webp" width="420" alt="Support cases."></a><br>Support cases.</td>
<td valign="top" width="50%"><a href="shots/a-demand.webp"><img src="shots/a-demand.webp" width="420" alt="Demand requests from visitors."></a><br>Demand requests from visitors.</td>
</tr>
<tr>
<td valign="top" width="50%"><a href="shots/a-audit.webp"><img src="shots/a-audit.webp" width="420" alt="Audit log of every admin action."></a><br>Audit log of every admin action.</td>
<td valign="top" width="50%"><a href="shots/a-money.webp"><img src="shots/a-money.webp" width="420" alt="Money and delivery: payments, payouts, emails."></a><br>Money and delivery: payments, payouts, emails. 🟧 <b>PR 102</b></td>
</tr>
</table>

## Developer only

Local and staging, never live · 1 screens

<table>
<tr>
<td valign="top" width="50%"><a href="shots/v-dev-components.webp"><img src="shots/v-dev-components.webp" width="420" alt="Component gallery for building screens."></a><br>Component gallery for building screens.</td>
<td></td>
</tr>
</table>

## Screens described, not captured

Each needs real activity first, or is a file rather than a screen.

| Who | Screen | Why not captured |
| --- | --- | --- |
| Business | Get listed steps 2 to 5 (service, location, about, check) and Submitted | Each step opens only after the one before is filled in, so the page sends you back to step 1. |
| Business | Quote request detail (/provider/quotes/:id) 🟧 PR 102 | Needs a 'quote first' enquiry. The enquiry form's human check can't run on an offline copy. |
| Customer | Quote detail (/quotes/:id) 🟧 PR 102 | Same reason: needs a quote from a real enquiry. |
| Customer | Review after a booking (/bookings/:id/review) 🟧 PR 102 | Opens only after the job is marked done, which can't happen before the booked time. |
| Customer | My fines and fine detail (/fines/mine, /fines/:id) | Only on staging's fines sandbox, after a passed Didit ID check. |
| Business | Invoices (/provider/invoices) 🟧 PR 102 | Switched off on purpose until commission starts, so it shows not found. |
| Customer | Receipt PDF (/receipts/:file) 🟧 PR 102 | A file, made after a real paid booking. |
| Admin | Claim, review, ID check and support case detail pages | The fake data has no cases in those queues yet. |
| Visitor | Report a review (/p/:id/reviews/:rid/report) | There are no reviews in the fake data. |
| Customer | Closing account (/account/closing) | Shown only while a close request is in progress. |
| Customer | Data download and photo files | Files, not screens. |
| Admin | Two-step code on later sign-ins | Same card as set-up, asking only for the 6-digit code. |
| Visitor | Sign-in callback and sign-out | Pass-through steps with no screen of their own. |
| Business | Old apply page (/provider/apply) | Retired; it forwards to Get listed. |

## Worth knowing

- **Checkout and payment result pages look plain.** They lack the card layout every other page has (PR #102).
- **Privacy and terms still show the draft banner.** That needs to come off before launch.
- **Setup links only work with the business attached** (`?org=`). Without it the page shows not found; the dashboard's own links include it.
- **Bookings need a bay, hours and a priced service first.** A new business sees "no times" until those are set.
- **Area search needs the Mapbox key.** The local copy had none, so the search screenshots use a map position instead.
- **Staging is behind Cloudflare Access,** so nothing here was taken from staging.
