/** The fines pages' own addresses, in one place (A6). */
export const FINES_HOME = "/fines/mine";
export const VERIFY = "/fines/confirm-id";

/** The detail page for one notice on this person's ID. */
export function fineHref(id: string): string {
  return `/fines/mine/${encodeURIComponent(id)}`;
}
