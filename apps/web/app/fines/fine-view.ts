/**
 * What the fines screens show, from the adapter's lookup (K3) and a payment's
 * status. Pure: routes read the data, this decides the screen and the words.
 * Money is in cents everywhere until it is formatted for display.
 */
import type { Fine } from "../server/fines/adapter";

export type LookupResult =
  { checkedAt: string; coverage: string[]; fines: Fine[] } | "unavailable";

/** One fine as a row on the list or detail. */
export interface FineRow {
  id: string;
  issuer: string;
  offence: string;
  issued: string;
  amountCents: number;
  /** The amount to pay: the discounted one while the discount runs. */
  payCents: number;
  discounted: boolean;
  payable: boolean;
  reasonNotPayable: string | null;
  kind: NonNullable<Fine["kind"]>;
  notice: string | null;
  location: string | null;
  vehicle: string | null;
  speed: string | null;
  demeritPoints: number | null;
  due: string | null;
  discountUntil: string | null;
  issuerContact: string | null;
  court: { name: string; on: string } | null;
  /** Our payment for it, when it is paid or waits for the issuer. */
  settled: { payment: string; paid: boolean } | null;
}

/** Paid and waiting notices, by notice number. */
export type Settled = ReadonlyMap<string, { payment: string; paid: boolean }>;
const NOTHING_SETTLED: Settled = new Map();

export type FinesView =
  | { kind: "unavailable" }
  | { kind: "none" }
  | {
      kind: "list";
      payable: FineRow[];
      notPayable: FineRow[];
      /** Paid here already, or waiting for the issuer: never payable again. */
      settled: FineRow[];
      /** Every payable fine, paid at once. */
      totalCents: number;
      checkedAt: string;
      /** Only fines that cannot be paid here: a different path, not a checkout. */
      onlyNotPayable: boolean;
    };

const SAST_DATE = new Intl.DateTimeFormat("en-ZA", {
  day: "numeric",
  month: "short",
  timeZone: "Africa/Johannesburg",
});

const SAST_LONG_DATE = new Intl.DateTimeFormat("en-ZA", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Africa/Johannesburg",
});

function format(iso: string, how: Intl.DateTimeFormat): string {
  const time = Date.parse(iso.length === 10 ? `${iso}T00:00:00+02:00` : iso);
  // en-ZA writes "02 Dec"; the designs say "2 Dec".
  return Number.isNaN(time)
    ? iso
    : how.format(new Date(time)).replace(/^0/, "");
}

/** "2026-11-15" → "15 Nov" (the notice date, in SAST). */
export function shortDate(iso: string): string {
  return format(iso, SAST_DATE);
}

/** "15 Nov 2026", in SAST. */
export function longDate(iso: string): string {
  return format(iso, SAST_LONG_DATE);
}

/** "15 Nov 2026, 07:48 SAST", or only the date when no time is known. */
export function dateAndTime(iso: string): string {
  return iso.length === 10
    ? longDate(iso)
    : `${longDate(iso)}, ${sastTime(iso)} SAST`;
}

/** A deadline names its year only when that isn't the current one. */
export function deadline(iso: string, now = new Date()): string {
  const year = (d: Date) => SAST_LONG_DATE.format(d).slice(-4);
  return longDate(iso).endsWith(year(now)) ? shortDate(iso) : longDate(iso);
}

const SAST_TIME = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: "Africa/Johannesburg",
});

/** "HH:mm" in SAST, for "Last checked today, 08:15 SAST". */
export function sastTime(iso: string): string {
  const time = Date.parse(iso);
  return Number.isNaN(time) ? "" : SAST_TIME.format(new Date(time));
}

/** Rand from cents, en-ZA, as on the spec: "R 450,00". */
export function rand(cents: number): string {
  const whole = (cents / 100).toLocaleString("en-ZA", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `R ${whole}`;
}

/**
 * What a fine costs right now. The pages show this and the checkout charges it,
 * so the two can't drift apart.
 */
export function priceOf(fine: Fine): { cents: number; discounted: boolean } {
  if (
    fine.discountedCents !== undefined &&
    fine.discountUntil !== undefined &&
    Date.parse(fine.discountUntil) > Date.now()
  )
    return { cents: fine.discountedCents, discounted: true };
  return { cents: fine.cents, discounted: false };
}

/** An amount a page sent back; anything that isn't whole cents matches no price. */
export function shownCents(value: FormDataEntryValue | null): number {
  return typeof value === "string" && /^\d{1,9}$/.test(value)
    ? Number(value)
    : Number.NaN;
}

export const PRICE_CHANGED_TEXT =
  "The amount changed after you opened this page. Nothing was charged. Check the new amount and try again.";

export const ALREADY_PAID_TEXT =
  "You've already paid one of these fines here. Nothing was charged again.";

/** "50% off", from the full and the discounted amount. */
export function percentOff(fine: FineRow): string {
  return `${String(Math.round((1 - fine.payCents / fine.amountCents) * 100))}% off`;
}

/** What paying now, or later, means for this fine. */
export function plainWords(fine: FineRow): string {
  const start =
    fine.discounted && fine.discountUntil !== null
      ? `Pay by ${deadline(fine.discountUntil)} and you pay ${rand(fine.payCents)}. After that it's ${rand(fine.amountCents)}. `
      : fine.due !== null
        ? `Pay by ${deadline(fine.due)}. `
        : "";
  return `${start}If you think it's wrong, you can make a representation to the issuer instead of paying.`;
}

function rowOf(fine: Fine, settled: Settled): FineRow {
  const price = priceOf(fine);
  return {
    id: fine.id,
    issuer: fine.issuer,
    offence: fine.offence,
    issued: fine.issuedAt,
    amountCents: fine.cents,
    payCents: price.cents,
    discounted: price.discounted,
    payable: fine.payable,
    reasonNotPayable: fine.reasonNotPayable ?? null,
    kind: fine.kind ?? "other",
    notice: fine.notice ?? null,
    location: fine.location ?? null,
    vehicle: fine.vehicle ?? null,
    speed: fine.speed ?? null,
    demeritPoints: fine.demeritPoints ?? null,
    due: fine.dueAt ?? null,
    discountUntil: fine.discountUntil ?? null,
    issuerContact: fine.issuerContact ?? null,
    court: fine.court ?? null,
    settled: settled.get(fine.id) ?? null,
  };
}

/** The screen for a lookup result. */
export function finesView(
  result: LookupResult,
  settled: Settled = NOTHING_SETTLED,
): FinesView {
  if (result === "unavailable") return { kind: "unavailable" };
  if (result.fines.length === 0) return { kind: "none" };
  const rows = result.fines.map((fine) => rowOf(fine, settled));
  const open = rows.filter((r) => r.settled === null);
  const payable = open.filter((r) => r.payable);
  const notPayable = open.filter((r) => !r.payable);
  return {
    kind: "list",
    payable,
    notPayable,
    settled: rows.filter((r) => r.settled !== null),
    totalCents: payable.reduce((sum, r) => sum + r.payCents, 0),
    checkedAt: result.checkedAt,
    onlyNotPayable: payable.length === 0 && notPayable.length > 0,
  };
}

/** One fine by id, from the lookup, or null if it is not on this person's ID. */
export function fineById(
  result: LookupResult,
  id: string,
  settled: Settled = NOTHING_SETTLED,
): FineRow | null {
  if (result === "unavailable") return null;
  const fine = result.fines.find((f) => f.id === id);
  return fine ? rowOf(fine, settled) : null;
}

/** What a payment's status says to show. */
export type PaymentView =
  /** The checkout was started; no payment outcome has come back yet. */
  | { kind: "checkout" }
  /** Payment outcome received; the issuer has not confirmed settlement. */
  | { kind: "awaiting" }
  | { kind: "paid"; receipt: string }
  | { kind: "stopped"; text: string };

/**
 * Only a settled payment (paid, with its receipt) is "paid". A checkout that
 * has not been confirmed by the issuer waits; the browser never marks it paid.
 */
export function paymentView(
  status: string,
  receipt: string | null,
): PaymentView {
  if (status === "paid" && receipt !== null) return { kind: "paid", receipt };
  if (status === "created") return { kind: "checkout" };
  if (status === "pending_issuer") return { kind: "awaiting" };
  if (status === "cancelled")
    return {
      kind: "stopped",
      text: "The checkout was cancelled. No payment was made.",
    };
  return { kind: "stopped", text: "No payment was confirmed." };
}
