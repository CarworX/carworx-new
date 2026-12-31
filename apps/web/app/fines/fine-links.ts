/** The fines pages' own addresses, in one place (A6). */
export const FINES_HOME = "/fines/mine";
export const VERIFY = "/fines/confirm-id";

/** The detail page for one notice on this person's ID. */
export function fineHref(id: string): string {
  return `/fines/mine/${encodeURIComponent(id)}`;
}

/** One payment: its progress, and its receipt once the issuer confirms. */
export function paymentHref(id: string): string {
  return `${FINES_HOME}?payment=${encodeURIComponent(id)}`;
}
