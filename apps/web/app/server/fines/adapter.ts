export interface Fine {
  id: string;
  issuer: string;
  offence: string;
  /** Picks the row's picture; "other" when the partner does not say. */
  kind?: "speed" | "parking" | "camera" | "other";
  /** The kind of notice, as the issuer names it. */
  notice?: string;
  location?: string;
  vehicle?: string;
  speed?: string;
  demeritPoints?: number;
  /** A date, or a date and time. */
  issuedAt: string;
  dueAt?: string;
  discountUntil?: string;
  cents: number;
  discountedCents?: number;
  payable: boolean;
  reasonNotPayable?: string;
  /** The issuer's office and hours, for a notice that is settled there. */
  issuerContact?: string;
  court?: { name: string; on: string };
}

export type PaymentCallback = {
  paymentId: string;
  status: "paid" | "failed" | "cancelled" | "pending_issuer";
};

/** Thrown by startCheckout when a price moved after the page was opened. */
export const PRICE_CHANGED = "fines_price_changed";

/** Thrown when a fine is already paid, or its payment waits for the issuer. */
export const ALREADY_PAID = "fines_already_paid";

export interface FinesAdapter {
  lookup(
    userId: string,
  ): Promise<
    { checkedAt: string; coverage: string[]; fines: Fine[] } | "unavailable"
  >;
  /**
   * Charges the current price of the notices. `shownCents` is the total the
   * person saw: it is only compared, never charged, and a difference throws
   * PRICE_CHANGED before a payment is made.
   */
  startCheckout(
    userId: string,
    noticeIds: string[],
    shownCents: number,
  ): Promise<{ url: string; paymentId: string }>;
  verifyCallback(request: Request): Promise<PaymentCallback | null>;
}
