# Breadcrumbs

Where this page sits, above the page heading.

## Anatomy
`<nav aria-label="Breadcrumb" class="cx-crumbs">`: links separated by "/", ending with the current page as plain text (`aria-current="page"`). In the app: `apps/web/app/ui/Crumbs.tsx`.

## States
two or three levels

## Tokens used
`--muted`.

## Do / Don't
- Do use it on inner pages (fines, reviews).
- Don't link the current page.
