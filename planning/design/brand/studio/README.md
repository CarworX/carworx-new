**Status:** the **Turbine** logo is locked and final (D-034). The **Studio** UI language below is the owner-approved direction for the product (D-036) and is **concept, not final** until it has been reviewed and built in code in Phase 1. Logo rules are fixed; UI rules may still change.

# Part 1 · Turbine, the logo

## The name

Always **CarworX**: capital **C**, capital **X**, with *arwor* in lowercase between them. Never "Carworx", "CARWORX" or "CarWorx".

In running text it is set in the surrounding typeface (Geist in the product). The wordmark artwork is only for logos.

## The mark

The mark is five impeller blades around an open hub: a turbo spooling up. The drawing is generated, not hand-traced, by `motion/shape.mjs`. Every file and every video frame comes from that one geometry.

**Blades**
- Each blade grows from a **logarithmic spiral**: the curve air follows through an impeller, crossing every radius at the same angle.
- The thickness follows a skewed curve: full near the root, a needle at the tip.
- The trailing edge sits on the same side as the leading edge, so each blade is a scythe rather than a leaf.
- The spiral sweeps 110° from hub (radius 21) to tip (radius 100).

**Two optical sizes**
- **Full**, for 48 px and up.
- **Small**, for 16–47 px, embroidery and stamps. Heavier blades and a bigger hub keep the gaps open at tiny sizes.

**The X is part of the rotor**
- The wordmark's X is drawn as two straight strokes, and its rising stroke leans at **38°**.
- The mark rests at the angle where one blade tip runs exactly parallel to that stroke.

## The wordmark

- Drawn from Sora SemiBold (SIL Open Font Licence) as outlined artwork, with hand-set letter spacing and a custom X.
- It looks the same everywhere, needs no font installed, and is ready to cut in vinyl.
- Never retype it. Use the files in *Logos*.

## Lockups

| Lockup | Use |
|---|---|
| Horizontal | Primary: headers, the product nav, signs, documents |
| Stacked | Square and tall spaces: posts, stories, splash screens |
| Mark only | App icon, profile picture, favicon, small spaces |
| Wordmark only | Only where the mark already appears nearby |

**Clear space** on every side equals the height of the X. **Minimum sizes:** 24 px for the mark (small version) and 96 px wide for the horizontal lockup. In the product nav the lockup is 116–128 px wide.

## Logo colour

| Pair | Contrast | Use |
|---|---|---|
| `white` on `ink` | 19.2:1 | Primary |
| `ink` on `paper` | 16.8:1 | Light; `ink` on `canvas` (17.0:1) in the product |
| `white` on `graphite` | 16.2:1 | Secondary dark |
| `black` on `white` | 21:1 | One-colour print, receipts, vinyl |

`signal` is the app's UI accent. It is **never** part of the mark. Don't stretch, rotate, recolour, add effects to or rearrange the logo (see *Usage*).

## Logo motion

The hero animation is an 8-second sequence in eight beats, all driven by one timeline (`motion/timeline.mjs`): ignition, intake, forge, spool (turbo lag, surge, braking, real motion blur), boost, the X strokes crossing, lock (a 1.8° overshoot settling on a damped spring) and a glint. The last frame equals the static logo.

- Mechanical, not bouncy. Build, hold, release. The static frame *is* the logo.
- With reduced motion switched on, show the static logo instead.
- Cut-downs: loop (8.6 s), app splash (1.6 s), loader (one blade, 72°, every 1.2 s), hover (0.6 s). Films are in *Motion*.

# Part 2 · Studio, the UI language

**Idea:** a calm, light desk where the objects of a booking float in soft depth: a sticky note, a confirmed tile, a hold timer, a written quote. Every screen says what happens next.

## Content

- **Voice:** plain, honest and calm, in South African English. Say what happens next and what it costs. Never promise what can't be checked.
- **Say:** "Request sent. Gleamline has until 11:40 to reply. You haven't paid anything." **Not:** "Booked instantly!"
- **Say:** "No wash businesses within 25 km yet. Tell us what you need and we'll let you know." **Not:** "Hundreds of providers near you."
- **Say:** "No results here doesn't mean you have no fines. Check the official channels." **Not:** "You're all clear!"
- Sentence case everywhere. "You" for the driver or business; "we" for CarworX. Buttons are verbs that say what happens ("Approve version 2 and pay").
- Money: `R2 430` (space as thousands separator, no decimals unless needed). Times: `14:32`, `Sat 31 Oct, 09:00`. Distances say "straight-line".
- No emoji. No fake urgency, no invented counts, no real logos or endorsements. Concepts and demos say "Concept, not final" and mark businesses DEMO.

## Colour

- **Ground:** every page sits on `canvas` with the 24 px `dot` grid. Cards, keys and inputs are `surface`. Frosted layers (nav, sheets, phones) use `frost` with `blur-frost`.
- **Text:** `ink` for headlines and body; `muted` for secondary text and captions (5.3:1 on `canvas`, 6.0:1 on `surface`); `quiet` only for the grey second line of a display headline at 24 px and up (3.8:1).
- **Blue** means confirmed or informational: `blue` for ticks and fills, `blue-ink` for blue text (5.3:1 on `sky`).
- **Signal** means counting down: the hold ring, live dots, the fold line. It is never small text and never the logo. `apricot` and `peach` are its soft partners in gradients and tints.
- **Status:** `ok` / `ok-bg`, `warn` / `warn-bg`, `err` / `err-bg`, each 5.6:1 or better. A status is always a word or an icon as well as a colour.
- One primary action per view, in `ink`. Never use signal or blue for a primary button.

## Type

- **Geist** (`sans`) for everything you read: `display-xl` for the one hero line, `display-lg` for section headlines (second line in `quiet`), `heading`, `title`, `lede`, `body`, `body-sm`, `label`, `caption`. Headlines inside a page are weight 500 with tight tracking; dashboard numbers use `kpi` (weight 200).
- **Page heading** (`.cx-h1`, see *PageHeading*): every page opens with its heading alone, weight 600, 64 px on computers and 36 px on phones. No trail, small label or back link above it (D-104). Headings inside a card keep the card's size, in weight 600.
- **Geist Mono** (`mono`) for data: `eyebrow` (uppercase, tracked), `price`, references like `CX-2048` and the `timer`.
- **Caveat** (`hand`) only on sticky notes (`note`). Never for UI text.
- Nothing below 12 px. Headings `text-wrap: balance`; paragraphs `text-wrap: pretty`; keep "&" with the word before it.

## Space, shape and depth

- **8 px rhythm:** `space-2` (8) is the base step; `space-4` (16) card padding and phone gutter; `space-6` (24) desktop card padding; `space-12` (48) above a key row; `space-24` (96) between sections. `space-1` and `space-3` are for tight insides only.
- **Radii:** `radius-pill` for buttons, chips and the nav; `radius-lg` for keys and cards; `radius-md` for notes and cards inside phones; `radius-sm` for inputs; `radius-xl` for the dashboard; `radius-phone` for the phone shell.
- **One shadow scale:** `sh-1` resting, `sh-2` floating objects and primary buttons, `sh-3` lifted (hover, sheets, phones). Key-caps use `sh-key` (with a `key-side` edge). To lift something, move it up and fade the next shadow in on a layer; never animate `box-shadow`.
- **Tactile objects:** the five service objects (*Objects*), the sticky note, booking tile, hold dial and receipt. They float in the hero with a slow drift and pointer parallax, and appear in the product where they explain a state.

## Iconography

- **Glyphs:** a 24-unit line set, 1.8 stroke, round caps and joins (*Glyphs*). In code they take `currentColor` (the bundle draws them as CSS masks: `cx-ic search`). The files are in `ink`.
- **Service objects:** soft-3D, one per service, used only on the five shortcuts and their pages (*Objects*).
- **Illustrations:** hand-drawn line drawings in `ink` with one pastel fill, for empty, error, expired and paused states (*Illustrations*). Always decorative (`alt=""`), always beside words that say the same thing.
- No emoji as icons.

## Motion

- **Mechanical for the logo, springy for objects:** objects spring in and lift on hover (`cubic-bezier(.34,1.56,.64,1)`); everything else eases out (`cubic-bezier(.16,1,.3,1)`), 0.3 to 0.9 s.
- **Scroll-linked, never scroll-jacked:** scroll may move a booking along a timeline; the browser's own scroll is never taken over.
- Animate only `transform`, `opacity` and `filter`. Pause loops off screen.
- **Reduced motion:** the intro becomes the still logo, nothing drifts, hover changes shadow only, countdown digits update without animating the ring.

## Accessibility

- Text meets 4.5:1 (3:1 at 24 px and up) on the grounds its token note names; control edges, icons and the focus ring meet 3:1.
- **Focus:** a 2 px `ink` outline with a 2 px offset on every interactive element.
- Touch targets at least 44 px. Mockup buttons in decks are pictures, not controls.
- Five shortcuts: equal, in order, all visible on a 360 × 640 phone without scrolling.

# Emails

**Status:** the owner chose a mix (2026-11-13): A's ink band header, B's paper letter body and mono ticket, and C's signal chip for deadlines only. The full set is on the *Emails*, *EmailsBooking*, *EmailsReceipt* and *EmailsWelcome* cards, generated from the production renderers, with the A4 receipt and invoice on *DocumentsPdf*. Awaiting the owner's review.

- **Sender:** every email comes from `CarworX <no-reply@carworx.app>`, with replies going to `support@carworx.app`. The footer says so, names CarworX Technologies (Pty) Ltd with its registration and address (OQ-L2) and links Privacy.
- **The set:** sign-up verification, password reset, team invite, enquiry received, booking request, booking confirmed, reschedule, cancellation and refund, payment receipt, and a welcome per kind of user (customer, business on applying and on approval, team member, admin). Verify and reset go out through Supabase Auth; the rest through the app's mail outbox. Receipts carry a Download PDF link.
- **One primary action** per email: the ink pill button, at least 44 px tall, with the raw link written out under it. Never signal or blue on a button.
- **Colour carries the same meaning as in the product:** `signal` only for a countdown (a link that expires, a request to accept by 11:40); `blue` / `sky` only for confirmed; status words always beside the colour.
- **Type:** Geist for text; Geist Mono for money (`R2 430`), references (`CX-2048`) and eyebrows. Times in SAST as `14:32` and `Sat 31 Oct, 09:00`. Where a client blocks web fonts, the system sans takes over.
- **Built for email clients:** 600 px wide; table layout and inline styles in production; logos as hosted 2x PNG, never SVG; dark mode checked; a plain-text part with the same facts; no tracking pixels and no click tracking.
- **No marketing unsubscribe:** these are messages about an account or booking the person asked for. Marketing, if it ever exists, is a separate stream with its own consent.
- Synthetic data in every preview; demo businesses carry DEMO. The plan is `planning/claude/25-email-design-plan.md` in the repo.

# Site shell and journeys (2026-11)

The owner approved the redesign mockups A1–A8 on 25 Nov 2026 (repo: `planning/design/redesign-2026-11/`, one folder per journey with PNGs at 1280 and 390). These components came out of it and follow every Studio rule above:

- **Shell:** *SiteHeader* (the landing pill on every public page, aware of sign-in, account menu with My fines · Account · My business · Sign out, pinned state, phone sheet) and *SiteFooter* (one footer everywhere).
- **Page top:** *AnnouncementBar* (a slim bar above the header, only when there is news) and *PageHeading* (the heading and one line under it). *Breadcrumbs* is no longer used (D-104).
- **Discovery:** *LocationChip*, *CategoryHero* (key-cap object, title, filter bar), *ListingCard* (tinted cover, Verified, distance, rating or New), *HomeRow* (service keys and sideways rails for the signed-in home).
- **Fines:** *FinesCard* (count, total, nearest deadline) and *IdCheckStatus* (the Didit ID check: checking, verified, declined with the 3-try meter, no tries left, in review).
- **Admin:** *AdminReview* (queue rows, Didit check bars, a decision that always needs a reason).
- **Reviews:** *Rating*, *ReviewSummary*, *ReviewItem* (with the owner's single public reply) and *ReportDialog*.
- **Forms:** *ConsentGate*, the disabled-until-consent state for *Create account* and the Google button.

Rules these add:
- **One shell.** Every public page uses SiteHeader and SiteFooter; nobody signed in is ever offered Sign in or Sign up.
- **One clean heading.** Nothing sits above the page heading. A deep page keeps one link back in the line under it. The only exception is the 404 page's "Error 404 · page not found". The A1–A8 mockups still show trails; D-104 replaces that part of them.
- **Status labels** (`.cx-badge`) use the existing `ok`, `warn`, `err` pairs and `sky`/`blue-ink` for information; always a word, never colour alone.
- **Ratings** use one new colour, `rating` (#f5a524), **proposed** and not yet in tokens.json (the bundle declares it until the frontend change adds it). It is decorative: the number is always beside it in ink. A business with no reviews shows *New*, never empty stars.
- **People's data:** first name and initial in reviews; ID numbers only as the last 4 digits; ID photos and selfies never appear in CarworX (they stay with Didit).
- **Money and time:** "R 2 250" with a space; times always in SAST.

# Files

All logo, motion and print files are in this system (*Logos*, *Icons*, *Social*, *Print*, *Motion*, *Guidelines*) and in the repo at `planning/design/brand/exports/`. Studio's objects, illustrations and glyphs are in *Objects*, *Illustrations* and *Glyphs*, and in the repo at `planning/design/brand/exports/studio/`. Component styles are `components/bundle.css` (class prefix `cx-`). `MANIFEST.md` in the repo lists each brand file with its sources and checksums.

**Regenerating the logo files:** in the repo, in `planning/design/brand/motion/`, run `npm install`, then `node export.mjs`, `node build-motion.mjs`, `node build-web-motion.mjs`, `node build-preview.mjs` and `node verify.mjs`. These are brand-asset scripts, not application code.
