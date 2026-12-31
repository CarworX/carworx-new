/** What /admin/money reads from money_operations and settlement_operations. */
export interface MoneyCase {
  id: string;
  kind: string;
  created_at: string;
  booking_id: string;
  amount_minor: number;
  business: string;
}
export interface MoneyRefund {
  id: string;
  booking_id: string;
  amount_minor: number;
  reason: string;
  created_at: string;
  business: string;
  state: string;
  /** What a held refund waits for; null when nothing holds it. */
  waits_for: "dispute" | "message" | "unread" | "decision" | null;
}
export interface MoneyDispute {
  provider_id: string;
  booking_id: string;
  amount_minor: number;
  state: string;
  updated_at: string;
  business: string;
}
export interface MoneyPayment {
  reference: string;
  booking_id: string;
  amount_minor: number;
  created_at: string;
  business: string;
  state: string;
  refundable_minor: number;
}
export interface MoneyBusiness {
  id: string;
  name: string;
  subaccount: string | null;
}
export interface MoneyOperations {
  cases: MoneyCase[];
  refunds: MoneyRefund[];
  disputes: MoneyDispute[];
  payments: MoneyPayment[];
  businesses: MoneyBusiness[];
}
export interface MoneySettlement {
  provider_id: string;
  gross_minor: number;
  fees_minor: number;
  net_minor: number;
  state: string;
}

/** What an admin is told about a held refund, and whether it may be sent. */
export function heldText(waitsFor: MoneyRefund["waits_for"]): {
  text: string;
  canSend: boolean;
} {
  switch (waitsFor) {
    case "decision":
      return {
        text: "The bank has decided the dispute on this payment. Send the refund only if the bank did not pay the customer back.",
        canSend: true,
      };
    case "unread":
      return {
        text: "Paystack told us about a dispute, but we couldn't read it. Look the payment up in Paystack first. Send the refund only if the bank did not pay the customer back.",
        canSend: true,
      };
    case "dispute":
      return {
        text: "The customer also asked their bank for this money. Wait for the bank's decision, or close the refund if the bank already paid it back.",
        canSend: false,
      };
    default:
      return {
        text: "Paystack told us about a dispute on this payment and we're still reading it. Come back in a few minutes, or close the refund if the bank already paid it back.",
        canSend: false,
      };
  }
}

type Tone = "ok" | "warn" | "err" | "info" | "plain";
interface Label {
  label: string;
  tone: Tone;
}
const word =
  (known: Record<string, Label>) =>
  (state: string): Label =>
    Object.hasOwn(known, state)
      ? (known[state] ?? { label: state, tone: "plain" })
      : { label: state, tone: "plain" };

export const refundLabel = word({
  held: { label: "Waiting for you", tone: "warn" },
  requested: { label: "Goes out within minutes", tone: "info" },
  submitting: { label: "Being sent", tone: "info" },
  pending: { label: "With the bank", tone: "info" },
  processed: { label: "Paid back", tone: "ok" },
  failed: { label: "Failed", tone: "err" },
  closed: { label: "Closed by us", tone: "plain" },
  reconcile: { label: "Being checked", tone: "warn" },
});
export const paymentLabel = word({
  paid: { label: "Paid", tone: "ok" },
  partially_refunded: { label: "Part refunded", tone: "info" },
  refunded: { label: "Refunded", tone: "plain" },
  disputed: { label: "In dispute", tone: "err" },
});
export const settlementLabel = word({
  scanning: { label: "Being checked", tone: "info" },
  matched: { label: "Adds up", tone: "ok" },
  mismatch: { label: "Doesn't add up", tone: "err" },
});

const CASES: Record<string, { title: string; text: string }> = {
  late_payment: {
    title: "Paid after the hold ran out",
    text: "The customer picks a new time or a refund on their booking. You can close this once they have.",
  },
  initialise_unknown: {
    title: "The payment page may not have opened",
    text: "Look the booking up in Paystack before you close this.",
  },
  verification_mismatch: {
    title: "Paystack's amount differs from ours",
    text: "Compare the two before you close this.",
  },
  provider_unavailable: {
    title: "Paystack didn't answer",
    text: "We keep trying. Close it once the payment shows the right state.",
  },
  refund_unknown: {
    title: "We don't know if a refund went out",
    text: "Look it up in Paystack. We never send it a second time by ourselves.",
  },
  returned_elsewhere: {
    title: "Money went back, but not through us",
    text: "Paystack shows a refund or chargeback we have no record of. Look the payment up there, and check what the customer still gets here.",
  },
  settlement_mismatch: {
    title: "A payout doesn't match this payment",
    text: "Compare the payout in Paystack with the payment here.",
  },
};
export function caseText(kind: string) {
  return Object.hasOwn(CASES, kind)
    ? (CASES[kind] ?? { title: kind, text: "" })
    : { title: kind, text: "" };
}
