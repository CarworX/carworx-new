# FinesRow

The My fines list: stat tiles, one row per fine, and the receipt once the issuer confirms a payment.

## Anatomy
- **Stat tiles** (`.cx-fsum` of `.cx-stat`): To settle, Open fines, and Discount saving (only when there is one).
- **Fine row** (`.cx-fine`): checkbox, title, issuer and date, discount badge, amount (old amount struck through), *Details*. Fines that can't be paid here have no checkbox and say what to do instead.
- **Receipt** (`.cx-receipt-torn`): lockup, round PAID stamp, total paid, torn lower edge, then an ok StatusNote with the receipt number. The totals sit below the stamp, never under it.

## States
list · nothing to pay · not payable here · records unavailable · payment at checkout · waiting for the issuer · paid (receipt) · payment stopped

## Tokens used
`--surface`, `--hair`, `--sh-1`, `--muted`, `--ink`, `--ok`.

## Do / Don't
- Do say "Paid" only when the issuer confirms it.
- Do write amounts as "R 2 250,00".
- Don't show a detail the issuer's record doesn't give.

## Screens
`planning/design/redesign-2026-11/A6-fines/`.
