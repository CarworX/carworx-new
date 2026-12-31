# PageHeading

The one way a page opens: its heading, with nothing above it, and one quiet line under it.

## Anatomy
1. `<h1 class="cx-h1">`: weight 600, 64px on computers down to 36px on phones, tight tracking. A second line can use `<span class="grey">`.
2. `<p class="cx-sub">` (optional): one sentence in muted text. On a deep page it holds the one link back, for example "2019 Toyota Corolla · All my enquiries".
3. Space above: 40 to 72px, so the heading stands alone.

## States
heading only · heading and line · deep page with a link back

## Tokens used
`--font-sans`, `--ink`, `--muted`.

## Do / Don't
- Do use one per page, in sentence case, naming the page.
- Do keep headings inside a card (Sign in, for example) at the card's size, in weight 600.
- Don't put a trail, small label or back link above it (D-104).
- Exception: the 404 page keeps "Error 404 · page not found".

## In the app
`apps/web/app/styles/headings.css`.
