# AnnouncementBar

A slim bar across the very top of the page, above the site header, for news that matters to everyone on that page.

## Anatomy
`<aside aria-label="Announcement" class="cx-announce">` with one short sentence and, if needed, one link.

## States
shown · hidden (no news: the bar is left out, with no empty space)

## Tokens used
`--canvas-2`, `--ink`, `--blue-ink`.

## Do / Don't
- Do keep it to one sentence and one link.
- Do show one at a time.
- Don't use it for errors or for something only one person needs to know; use *StatusNote*.
- Don't use it for fake urgency or promotions we can't stand behind.

## In the app
`apps/web/app/ui/site/AnnouncementBar.tsx`. The Terms and Privacy pages use it for their draft notice.
