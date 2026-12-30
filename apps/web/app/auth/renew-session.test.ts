import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { withSecurityBoundary } from "../server/security/boundary";
import { readCookies, serializeAppCookie } from "../server/security/cookies";
import { accessTokenFrom } from "../ui/site/viewer.server";
import {
  PAUSE_COOKIE,
  RENEW_TIMEOUT_MS,
  withFreshSession,
} from "./renew-session.server";

// Synthetic, unsigned tokens and a stand-in Auth server.
const APP = "http://localhost:5173";
const env = {
  APP_ORIGIN: APP,
  SUPABASE_URL: "http://127.0.0.1:54321",
  SUPABASE_PUBLISHABLE_KEY: "unit-test-publishable-key-not-a-secret",
};
const b64url = (value: unknown) =>
  btoa(JSON.stringify(value))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const session = (secondsLeft: number, name: string) => {
  const exp = Math.floor(Date.now() / 1000) + secondsLeft;
  return {
    access_token: `${b64url({ alg: "none" })}.${b64url({ sub: name, exp })}.sig`,
    refresh_token: `refresh-${name}`,
    token_type: "bearer",
    expires_in: secondsLeft,
    expires_at: exp,
    user: { id: name },
  };
};
type Session = ReturnType<typeof session>;

const cookieFor = (s: Session) => `__Host-cx-auth=base64-${b64url(s)}`;
const visit = (
  cookie: string,
  path = "/",
  { method = "GET", accept = "text/html,*/*;q=0.8" } = {},
) =>
  new Request(`${APP}${path}`, {
    method,
    headers: {
      Accept: accept,
      Cookie: `${cookie}; __Host-cx-csrf=${"a".repeat(43)}`,
    },
  });

const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  fetchMock.mockReset();
});

async function open(request: Request, page = () => new Response("ok")) {
  const seen: Request[] = [];
  const response = await withSecurityBoundary(request, env, (checked, s) =>
    withFreshSession(checked, s.config, (r) => {
      seen.push(r);
      return Promise.resolve(page());
    }),
  );
  const request_ = seen[0];
  if (request_ === undefined) throw new Error("the page never ran");
  return { response, token: accessTokenFrom(readCookies(request_)), request_ };
}

describe("renewing an expired session before the page loads", () => {
  it("gives the page the new token and sends the browser the new cookie", async () => {
    const fresh = session(3600, "new");
    fetchMock.mockResolvedValue(Response.json(fresh));
    const { response, token, request_ } = await open(
      visit(cookieFor(session(-60, "old"))),
      () =>
        new Response("ok", {
          headers: { "Cache-Control": "public, max-age=300" },
        }),
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(token).toBe(fresh.access_token);
    expect(request_.headers.get("Cookie")).toContain("__Host-cx-csrf=");
    const sent = response.headers.getSetCookie();
    expect(
      sent.some((c) => c.startsWith("__Host-cx-auth=") && /HttpOnly/i.test(c)),
    ).toBe(true);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("does nothing while the token is still good, or with no session", async () => {
    const good = session(1800, "good");
    expect((await open(visit(cookieFor(good)))).token).toBe(good.access_token);
    expect((await open(visit("other=1"))).token).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ["/auth/sign-in", "GET"],
    ["/api/search", "GET"],
    ["/", "HEAD"],
  ])("leaves %s %s alone", async (path, method) => {
    const old = session(-60, "old");
    const { token } = await open(visit(cookieFor(old), path, { method }));
    expect(token).toBe(old.access_token);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ["/media/covers/a.webp", "image/avif,image/webp,*/*;q=0.8"],
    ["/search/map", "image/*,*/*;q=0.8"],
    ["/healthz", "*/*"],
  ])("makes no Auth call for %s", async (path, accept) => {
    await open(visit(cookieFor(session(-60, "old")), path, { accept }));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("renews for in-app navigation", async () => {
    const fresh = session(3600, "new");
    fetchMock.mockResolvedValue(Response.json(fresh));
    const old = cookieFor(session(-60, "old"));
    const { token } = await open(visit(old, "/_root.data", { accept: "*/*" }));
    expect(token).toBe(fresh.access_token);
  });

  it("does not ask again while paused after a failure", async () => {
    const old = cookieFor(session(-60, "old"));
    const { response } = await open(visit(`${old}; ${PAUSE_COOKIE}=1`));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it.each([
    [400, 600],
    [429, 60],
  ])("after a %i, pauses for %i seconds", async (status, seconds) => {
    fetchMock.mockResolvedValue(
      Response.json({ code: "x", message: "x" }, { status }),
    );
    const { response } = await open(visit(cookieFor(session(-60, "old"))));
    const [pause, ...rest] = response.headers.getSetCookie();
    expect(rest).toEqual([]);
    expect(pause).toContain(`${PAUSE_COOKIE}=1`);
    expect(pause).toContain(`Max-Age=${String(seconds)}`);
  });

  it("never signs anyone out when the renewal is refused", async () => {
    fetchMock.mockResolvedValue(
      Response.json(
        { code: "refresh_token_not_found", message: "Invalid Refresh Token" },
        { status: 400 },
      ),
    );
    const old = session(-60, "old");
    const { response, token } = await open(visit(cookieFor(old)));
    expect(token).toBe(old.access_token);
    expect(
      response.headers
        .getSetCookie()
        .filter((c) => c.startsWith("__Host-cx-auth")),
    ).toEqual([]);
  });

  it("stops waiting for a slow Auth server", async () => {
    vi.useFakeTimers();
    fetchMock.mockReturnValue(new Promise<Response>(() => undefined));
    const old = session(-60, "old");
    const opened = open(visit(cookieFor(old)));
    await vi.advanceTimersByTimeAsync(RENEW_TIMEOUT_MS);
    expect((await opened).token).toBe(old.access_token);
  });

  it("lets a page that ends the session have the last word", async () => {
    fetchMock.mockResolvedValue(Response.json(session(3600, "new")));
    const cleared = serializeAppCookie("__Host-cx-auth", "", { maxAge: 0 });
    const { response } = await open(
      visit(cookieFor(session(-60, "old"))),
      () => new Response("ok", { headers: { "Set-Cookie": cleared } }),
    );
    const auth = response.headers
      .getSetCookie()
      .filter((c) => c.startsWith("__Host-cx-auth"));
    expect(auth).toHaveLength(2);
    expect(auth.at(-1)).toBe(cleared);
  });
});
