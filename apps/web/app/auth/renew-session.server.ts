import type { ServerConfig } from "../server/security/config";
import {
  COOKIE_PREFIX,
  readCookie,
  readCookies,
  serializeAppCookie,
  SESSION_COOKIE,
} from "../server/security/cookies";
import { accessTokenFrom } from "../ui/site/viewer.server";
import { createRequestSupabase } from "./supabase.server";

/** Renew this long before expiry; inside supabase-js's own 90-second margin. */
const EXPIRY_MARGIN_SECONDS = 60;
/** A slow Auth server must not hold up a page that can render signed out. */
export const RENEW_TIMEOUT_MS = 3000;
/**
 * Set after a failed renewal, so a dead session doesn't call the Auth server on
 * every page: Supabase limits token calls by address, and visitors share ours.
 * The session cookie itself stays, as a late reply could wipe a newer one.
 */
export const PAUSE_COOKIE = `${COOKIE_PREFIX}renew-pause`;
const PAUSE_REFUSED_SECONDS = 600;
const PAUSE_UNAVAILABLE_SECONDS = 60;
/** Auth pages manage the session themselves; API routes show no viewer. */
const SKIPPED_PATHS = /^\/(?:sign-in|sign-up|sign-out|auth|api)(?:[/.]|$)/;

/** A document or a React Router data request; never an image or other file. */
function isPageView(request: Request): boolean {
  const { pathname } = new URL(request.url);
  if (request.method !== "GET" || SKIPPED_PATHS.test(pathname)) return false;
  return (
    pathname.endsWith(".data") ||
    (request.headers.get("Accept") ?? "").includes("text/html")
  );
}

/** The token's own expiry, unverified: only decides whether to try a renewal. */
function expiresSoon(token: string, now: number): boolean {
  try {
    const part = (token.split(".")[1] ?? "")
      .replace(/-/g, "+")
      .replace(/_/g, "/");
    const { exp } = JSON.parse(atob(part)) as { exp?: unknown };
    return typeof exp === "number" && exp - now / 1000 < EXPIRY_MARGIN_SECONDS;
  } catch {
    return false;
  }
}

/** The request's Cookie header after the browser applies `setCookies`. */
function applySetCookies(header: string, setCookies: string[]): string {
  const jar = new Map<string, string>();
  for (const pair of header.split(";").map((p) => p.trim())) {
    const name = pair.split("=", 1)[0] ?? "";
    // First match wins, as in readCookie.
    if (name !== "" && !jar.has(name)) jar.set(name, pair);
  }
  for (const setCookie of setCookies) {
    const pair = (setCookie.split(";")[0] ?? "").trim();
    const name = pair.split("=", 1)[0] ?? "";
    if (/;\s*max-age=0(?:;|$)/i.test(setCookie)) jar.delete(name);
    else jar.set(name, pair);
  }
  return [...jar.values()].join("; ");
}

type Renewal =
  { renewed: true; cookies: string[] } | { renewed: false; pause: number };

async function renew(request: Request, config: ServerConfig): Promise<Renewal> {
  const unavailable: Renewal = {
    renewed: false,
    pause: PAUSE_UNAVAILABLE_SECONDS,
  };
  const { supabase, headers } = createRequestSupabase(request, config);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      supabase.auth.getSession(),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => {
          resolve(null);
        }, RENEW_TIMEOUT_MS);
      }),
    ]);
    // On failure supabase-js clears the session cookies. Drop that: a page
    // that needs a sign-in decides for itself (requireSignedIn).
    if (!result?.data.session) {
      const status = result?.error?.status ?? 0;
      return status >= 400 && status < 500 && status !== 429
        ? { renewed: false, pause: PAUSE_REFUSED_SECONDS }
        : unavailable;
    }
    return { renewed: true, cookies: headers.getSetCookie() };
  } catch {
    return unavailable;
  } finally {
    clearTimeout(timer);
  }
}

/** The response with `first` ahead of its own cookies, so the page's win. */
function withCookies(response: Response, first: string[]): Response {
  const headers = new Headers(response.headers);
  const own = headers.getSetCookie();
  headers.delete("Set-Cookie");
  for (const cookie of [...first, ...own]) headers.append("Set-Cookie", cookie);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/**
 * Renews an expired session once per page view, before any loader runs, so
 * the root and page loaders (which only read the access token, in parallel)
 * all see the same fresh one. Without this, a returning visitor looks signed
 * out after an hour until they open a page that checks the session.
 *
 * It decides nothing: a page still makes its own checks, and if the renewal
 * fails or is slow the request goes on exactly as it came.
 */
export async function withFreshSession(
  request: Request,
  config: ServerConfig | undefined,
  handle: (request: Request) => Promise<Response>,
): Promise<Response> {
  if (
    config === undefined ||
    !isPageView(request) ||
    readCookie(request, PAUSE_COOKIE) !== undefined
  )
    return handle(request);
  const token = accessTokenFrom(
    readCookies(request).filter((c) => c.name.startsWith(SESSION_COOKIE)),
  );
  if (token === null || !expiresSoon(token, Date.now())) return handle(request);
  const renewal = await renew(request, config);
  if (!renewal.renewed)
    return withCookies(await handle(request), [
      serializeAppCookie(PAUSE_COOKIE, "1", { maxAge: renewal.pause }),
    ]);

  const forwarded = new Headers(request.headers);
  forwarded.set(
    "Cookie",
    applySetCookies(request.headers.get("Cookie") ?? "", renewal.cookies),
  );
  return withCookies(
    await handle(new Request(request, { headers: forwarded })),
    renewal.cookies,
  );
}
