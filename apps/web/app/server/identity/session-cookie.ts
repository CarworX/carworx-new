import {
  COOKIE_PREFIX,
  readCookie,
  serializeAppCookie,
} from "../security/cookies";
import { isHostedDiditSession } from "./hosted-url";

/**
 * The person's own open ID check, so a refresh or a closed frame can continue
 * it instead of losing one of three tries. Bound to the user id, so the next
 * person to sign in on a shared browser never gets it.
 */
export const IDENTITY_COOKIE = `${COOKIE_PREFIX}idcheck`;
/** my_identity_status stops calling an unfinished check "checking" after 24 h. */
const MAX_AGE = 86_400;

export function identityCookie(userId: string, sessionUrl: string): string {
  return serializeAppCookie(IDENTITY_COOKIE, `${userId} ${sessionUrl}`, {
    maxAge: MAX_AGE,
  });
}

export function clearIdentityCookie(): string {
  return serializeAppCookie(IDENTITY_COOKIE, "", { maxAge: 0 });
}

export function hasIdentityCookie(request: Request): boolean {
  return Boolean(readCookie(request, IDENTITY_COOKIE));
}

/** The session address for this user, or null when absent, foreign or malformed. */
export function readIdentityCookie(
  request: Request,
  userId: string,
): string | null {
  const [owner, address, ...rest] = (
    readCookie(request, IDENTITY_COOKIE) ?? ""
  ).split(" ");
  if (owner !== userId || address === undefined || rest.length > 0) return null;
  try {
    const url = new URL(address);
    return isHostedDiditSession(url) ? url.href : null;
  } catch {
    return null;
  }
}
