import type { HeadersArgs } from "react-router";

/** Loader headers and any refreshed session cookie, never cached. */
export function privateNoStore({ loaderHeaders, actionHeaders }: HeadersArgs) {
  const headers = new Headers(loaderHeaders);
  for (const cookie of actionHeaders.getSetCookie())
    headers.append("Set-Cookie", cookie);
  headers.set("Cache-Control", "private, no-store");
  headers.set("Referrer-Policy", "no-referrer");
  return headers;
}
