/**
 * D-097 "Your message is kept", without JavaScript: when a signed-out visitor
 * sends an enquiry, the server keeps what they wrote in a short-lived HttpOnly
 * cookie in their own browser, so it is back in the box after they sign in or
 * sign up and return to the business page. It is never stored on a server,
 * holds one listing's draft only, lasts an hour, and is removed once the
 * enquiry is sent. (With JavaScript the page also keeps it in localStorage.)
 */
import {
  isEmptyDraft,
  toDraft,
  type EnquiryDraft,
} from "../../enquiries/draft";
import { b64url, fromB64url } from "../search/cursor";
import {
  COOKIE_PREFIX,
  readCookie,
  serializeAppCookie,
} from "../security/cookies";

export const DRAFT_COOKIE = `${COOKIE_PREFIX}draft`;
export const DRAFT_MAX_AGE = 3600;
/** Small enough for one cookie; a longer (non-ASCII) draft stays in localStorage only. */
const MAX_ENCODED = 2048; // fromB64url reads at most 2048 characters
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const encoder = new TextEncoder();

/**
 * The Set-Cookie value keeping this draft, or null if there is nothing to
 * keep. Too big for a cookie: the extras go before the message does.
 */
export function keepDraft(listing: string, draft: EnquiryDraft): string | null {
  const d = toDraft(draft);
  if (!UUID.test(listing) || isEmptyDraft(d)) return null;
  for (const body of [d, { ...d, car: "" }, { message: d.message }]) {
    const value = b64url(
      encoder.encode(JSON.stringify({ listing, draft: body })),
    );
    if (value.length <= MAX_ENCODED)
      return serializeAppCookie(DRAFT_COOKIE, value, {
        maxAge: DRAFT_MAX_AGE,
      });
  }
  return null;
}

/** The kept enquiry for this listing, or null (another listing's is ignored). */
export function readDraft(
  request: Request,
  listing: string,
): EnquiryDraft | null {
  const raw = readCookie(request, DRAFT_COOKIE);
  if (!raw) return null;
  const bytes = fromB64url(raw);
  if (!bytes) return null;
  try {
    const kept = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    ) as { listing?: unknown; draft?: unknown };
    if (kept.listing !== listing) return null;
    const draft = toDraft(kept.draft);
    return isEmptyDraft(draft) ? null : draft;
  } catch {
    return null;
  }
}

export function forgetDraft(): string {
  return serializeAppCookie(DRAFT_COOKIE, "", { maxAge: 0 });
}
