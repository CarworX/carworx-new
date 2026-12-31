/**
 * Old page addresses forward to the new ones, for good: links in emails
 * already sent, bookmarks and shared pages keep working. Webhooks, /auth/callback
 * and /auth/confirm are used by outside services and never moved.
 */
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

/** First match wins; `$1` carries the rest of the path. */
const MOVED: readonly (readonly [RegExp, string])[] = [
  // Businesses list themselves; there is nothing to claim (D-106).
  [
    /^\/(?:provider\/get-listed|provider|list-your-business)\/claim(?:\/.*)?$/,
    "/list-your-business",
  ],
  [/^\/admin\/claims(?:\/.*)?$/, "/admin/today"],
  [/^\/p(\/.+)$/, "/business$1"],
  [/^\/c(\/.+)$/, "/services$1"],
  [/^\/demand$/, "/notify-me"],
  [/^\/org(\/.+)$/, "/my-business/organisation$1"],
  [/^\/provider\/get-listed\/business$/, "/list-your-business/details"],
  [/^\/provider\/get-listed(\/.+)$/, "/list-your-business$1"],
  [/^\/provider\/apply$/, "/list-your-business"],
  [/^\/provider(\/.+)?$/, "/my-business$1"],
  [/^\/auth(\/sign-(?:in|up|out))$/, "$1"],
  [/^\/auth(\/(?:forgot-password|check-email))$/, "/sign-in$1"],
  [/^\/auth\/reset-password$/, "/sign-in/new-password"],
  [/^\/auth\/mfa$/, "/sign-in/security-code"],
  [/^\/auth\/terms$/, "/sign-up/accept-terms"],
  [/^\/fines\/verify$/, "/fines/confirm-id"],
  [/^\/fines\/(?!(?:mine|confirm-id)(?:\/|$))([^/]+)$/, "/fines/mine/$1"],
];

/** The new path for an old one; any other path comes back unchanged. */
export function movedPath(pathname: string): string {
  for (const [old, to] of MOVED)
    if (old.test(pathname))
      return pathname.replace(old, (_, rest?: string) =>
        to.replace("$1", rest ?? ""),
      );
  return pathname;
}

/** Public pages whose names are all lower case, so any other case forwards. */
const LOWER_CASE =
  /^\/(?:(?:business|services|sign-in|sign-up)(?:\/|$)|(?:search|fines|fines\/mine|fines\/mine\/payments|fines\/confirm-id|support|privacy|terms|notify-me)$)/;

/** One spelling per page: no slash at the end, lower case where names are. */
function tidyPath(pathname: string): string {
  const path = pathname.replace(/(?<=[^/])\/+$/, "");
  const lower = path.toLowerCase();
  return LOWER_CASE.test(lower) ? lower : path;
}

const LISTING = new RegExp(`^(/business/)(${UUID})(/.*)?$`);

/**
 * Where a request should go instead, or null to serve it as asked. A listing
 * ID is swapped for the business's address here, so an old link takes one
 * step. When the lookup finds nothing or fails, the ID stays and the page
 * itself answers.
 */
export async function forwardTo(
  request: Request,
  slugOf: (publicId: string) => Promise<string | null>,
): Promise<string | null> {
  const url = new URL(request.url);
  // Never "//host": a Location like that would leave the site. Data requests
  // from an open page are answered by the page's own route.
  if (url.pathname.startsWith("//") || url.pathname.endsWith(".data"))
    return null;
  const reading = request.method === "GET" || request.method === "HEAD";
  // A form post follows a moved page, but is never re-spelled.
  let path = movedPath(reading ? tidyPath(url.pathname) : url.pathname);
  const listing = LISTING.exec(path);
  if (listing && reading) {
    const slug = await slugOf(listing[2] ?? "").catch(() => null);
    if (slug !== null) path = `${listing[1] ?? ""}${slug}${listing[3] ?? ""}`;
  }
  return path === url.pathname ? null : `${path}${url.search}`;
}

/**
 * 308 keeps the method and body, so a plain form post to an old address still
 * sends. A tab opened before the change has old links for in-app moves
 * (".data" requests); those aren't forwarded and need one refresh.
 */
export function forward(location: string): Response {
  return new Response(null, {
    status: 308,
    headers: { Location: location, "Cache-Control": "private, no-store" },
  });
}
