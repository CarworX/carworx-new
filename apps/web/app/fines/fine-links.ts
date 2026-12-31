/** The fines pages' own addresses, in one place (A6). */
export const FINES_HOME = "/fines/mine";
export const VERIFY = "/fines/confirm-id";
export const PAYMENTS = "/fines/mine/payments";

/** The detail page for one notice on this person's ID. */
export function fineHref(id: string): string {
  return `/fines/mine/${encodeURIComponent(id)}`;
}

/** One payment: before it, its progress, and its receipt once confirmed. */
export function paymentHref(id: string): string {
  return `${PAYMENTS}/${encodeURIComponent(id)}`;
}
