import { movedPath } from "../addresses";

/**
 * Redirect allowlist for `returnTo` / `next` parameters (PLAN §4).
 *
 * Only same-origin paths under these prefixes are accepted; anything else
 * (absolute URLs, protocol-relative `//host`, backslashes, encoded slashes,
 * control characters, other schemes, auth pages) falls back to a fixed page.
 */
/**
 * Where sign-in lands when no safe returnTo was asked for: the home page for
 * customers, /my-business for business members (signedInDestination). B-14.
 */
export const DEFAULT_AFTER_SIGN_IN = "/";

const ALLOWED = [
  /^\/$/,
  /^\/account(?:[/?#]|$)/,
  /^\/admin(?:[/?#]|$)/,
  /^\/my-business(?:\/organisation\/[^/?#]+)?(?:[?#]|$)/,
  /^\/list-your-business(?:[?#]|$)/,
  // D-097: back to a business page after signing in to send an enquiry or
  // write a review.
  /^\/business\/[a-z0-9-]{1,90}(?:#enquiry|\/enquiry|\/review)?$/,
  // B4: back to the service, day and place being booked.
  /^\/business\/[a-z0-9-]{1,90}\/book(?:\?[A-Za-z0-9=&-]{0,200})?$/,
  /^\/list-your-business\/(?:details|service|location|about|check|submitted)$/,
  // Setup links carry the organisation as exactly one UUID query (setupHref).
  /^\/my-business\/setup\/[a-z-]+\/[a-z-]+(?:\?org=[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?$/,
  // Invite secrets stay in a short-lived HttpOnly cookie, never in returnTo.
  /^\/join$/,
  // Signed-in pages a visitor may be sent to sign in from: they come back to
  // the page they asked for, with its query, as /admin does.
  /^\/fines\/(?:mine(?:\/[A-Za-z0-9-]+)?|mine\/payments\/[0-9a-f-]{36}(?:\/checkout)?|confirm-id)(?:[?#]|$)/,
  /^\/my-business\/reviews(?:[?#]|$)/,
  /^\/my-business\/enquiries(?:\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?(?:[?#]|$)/,
  // B3: a business's bookings, its setup, one quote and the staff job list.
  /^\/my-business\/bookings(?:\/(?:setup|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}))?(?:[?#]|$)/,
  /^\/my-business\/quotes\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:[?#]|$)/,
  /^\/my-business\/(?:jobs|earnings|history)(?:[?#]|$)/,
  /^\/my-business\/jobs(?:[?#]|$)/,
  // A reset link for someone with an authenticator app: code first.
  /^\/sign-in\/new-password$/,
  // Only for the fresh Google sign-in a backup code needs.
  /^\/sign-in\/(?:backup-code|email-code)$/,
  // From an email about a listing's new words.
  /^\/my-business\/(?:listing|hours)\/[a-z0-9-]{1,90}(?:\/place)?$/,
  /^\/sign-up\/accept-terms(?:[?#]|$)/,
];

export function safeReturnTo(
  value: unknown,
  appOrigin: string,
  fallback: string = DEFAULT_AFTER_SIGN_IN,
): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 512) {
    return fallback;
  }
  // Reject before URL parsing normalises them away.
  if (
    !value.startsWith("/") ||
    value.startsWith("//") ||
    // eslint-disable-next-line no-control-regex -- control characters are the point
    /[\\\u0000-\u001f\u007f]/.test(value)
  ) {
    return fallback;
  }
  if (/%(?:2f|5c|00)/i.test(value)) return fallback;
  let url: URL;
  try {
    url = new URL(value, appOrigin);
  } catch {
    return fallback;
  }
  if (url.origin !== appOrigin) return fallback;
  // A sign-in link from before the addresses changed still comes back right.
  const path = `${movedPath(url.pathname)}${url.search}${url.hash}`;
  return ALLOWED.some((re) => re.test(path)) ? path : fallback;
}

/** Absolute URL on the app origin, for links Supabase puts in emails. */
export function appUrl(appOrigin: string, path: string): string {
  return new URL(path, appOrigin).toString();
}
