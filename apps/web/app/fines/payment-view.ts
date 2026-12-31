/**
 * What a fines payment shows, from our own record of it. Pure, like fine-view:
 * the routes read the row, this decides the screen and the words.
 */
export interface PaymentLine {
  id: string;
  /** Unknown for a payment made before the details were kept with it. */
  issuer: string | null;
  offence: string | null;
  cents: number | null;
}

/** The columns of public.fines_payments the pages read. */
export interface PaymentRow {
  id: string;
  notice_ids: string[];
  cents: number;
  status: string;
  provider_ref: string;
  receipt_number: string | null;
  lines:
    { id: string; issuer: string; offence: string; cents: number }[] | null;
  created_at: string;
  paid_at: string | null;
  settled_at: string | null;
}

export type PaymentState =
  /** Not sent to the checkout yet: nothing is paid. */
  | "ready"
  /** Older than a checkout stays open. Starting again takes today's price. */
  | "expired"
  /** The money went through; the issuer hasn't confirmed. */
  | "waiting"
  /** Confirmed by the issuer, with a receipt number. */
  | "paid"
  | "cancelled"
  | "failed";

export interface Payment {
  id: string;
  state: PaymentState;
  cents: number;
  lines: PaymentLine[];
  /** The one issuer, or null when there are more or it isn't known. */
  issuer: string | null;
  reference: string;
  receipt: string | null;
  paidAt: string | null;
  confirmedAt: string | null;
}

/** private.start_fines_payment opens a new checkout after this long. */
const CHECKOUT_OPEN_MS = 24 * 3_600_000;

function stateOf(row: PaymentRow, now: number): PaymentState {
  // Only a confirmed payment with its receipt is "paid".
  if (row.status === "paid" && row.receipt_number !== null) return "paid";
  if (row.status === "pending_issuer") return "waiting";
  if (row.status === "created")
    return now - Date.parse(row.created_at) < CHECKOUT_OPEN_MS
      ? "ready"
      : "expired";
  return row.status === "cancelled" ? "cancelled" : "failed";
}

export function paymentOf(row: PaymentRow, now = Date.now()): Payment {
  const lines: PaymentLine[] =
    row.lines ??
    row.notice_ids.map((id) => ({
      id,
      issuer: null,
      offence: null,
      cents: null,
    }));
  const issuers = new Set(lines.map((line) => line.issuer));
  const [issuer = null] = issuers;
  return {
    id: row.id,
    state: stateOf(row, now),
    cents: row.cents,
    lines,
    issuer: issuers.size === 1 ? issuer : null,
    // Our own prefix says which partner; people need only the partner's part.
    reference: row.provider_ref.replace(/^[a-z]+:/, ""),
    receipt: row.receipt_number,
    paidAt: row.paid_at,
    confirmedAt: row.settled_at,
  };
}

/** "Speeding", "Speeding and 1 more", or the notice number. */
export function paymentTitle(payment: Payment): string {
  const [first] = payment.lines;
  const name = first?.offence ?? first?.id ?? "Fine";
  const more = payment.lines.length - 1;
  return more > 0 ? `${name} and ${String(more)} more` : name;
}
