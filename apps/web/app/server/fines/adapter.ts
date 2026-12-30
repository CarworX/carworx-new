export interface Fine {
  id: string;
  issuer: string;
  offence: string;
  location?: string;
  issuedAt: string;
  dueAt?: string;
  discountUntil?: string;
  cents: number;
  discountedCents?: number;
  payable: boolean;
  reasonNotPayable?: string;
}

export type PaymentCallback = {
  paymentId: string;
  status: "paid" | "failed" | "cancelled" | "pending_issuer";
};

/** Thrown by startCheckout when a price moved after the page was opened. */
export const PRICE_CHANGED = "fines_price_changed";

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
