import { beforeEach, describe, expect, it, vi } from "vitest";

import { DIDIT_FRAME_CSP } from "../fines/didit-frame";
import { IDENTITY_COOKIE } from "../server/identity/session-cookie";

const USER = "11111111-1111-4111-8111-111111111111";
const SESSION = "https://verify.didit.me/session/abc";
const start = vi.hoisted(() => vi.fn());
const status = vi.hoisted(() => ({ state: "none" }));

vi.mock("../server/identity/didit.server", () => ({
  createIdentitySession: start,
}));
vi.mock("../auth/session.server", () => ({
  requireSignedIn: () =>
    Promise.resolve({
      headers: new Headers(),
      user: { id: USER },
      supabase: {
        rpc: () => Promise.resolve({ data: [status], error: null }),
      },
    }),
}));

const { action, headers, loader } = await import("./fines.verify");
const context = {
  security: { csrfToken: "t" },
  cloudflare: { env: {} },
};
const post = async (fields: Record<string, string>) => {
  const request = new Request("https://test.example/fines/verify", {
    method: "POST",
    body: new URLSearchParams(fields),
  });
  try {
    return await action({ request, context } as never);
  } catch (thrown) {
    return thrown as Response;
  }
};
const get = (cookie: string) =>
  loader({
    request: new Request("https://test.example/fines/verify", {
      headers: { Cookie: cookie },
    }),
    context,
  } as never);

describe("/fines/verify start and continue", () => {
  beforeEach(() => {
    start.mockReset().mockResolvedValue({ url: SESSION });
    status.state = "none";
  });

  it("starts the check on this page and remembers it for this person", async () => {
    const response = (await post({
      intent: "start",
      consent: "on",
    })) as Response;
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/fines/verify");
    expect(response.headers.get("Set-Cookie")).toContain(IDENTITY_COOKIE);
    expect(start).toHaveBeenCalledWith({}, USER);
  });

  it("starts nothing without the consent tick", async () => {
    const result = (await post({ intent: "start" })) as { data: unknown };
    expect(result.data).toEqual({ problem: "consent" });
    expect(start).not.toHaveBeenCalled();
  });

  it("continues an open check, and ends the cookie once it is decided", async () => {
    const cookie = `${IDENTITY_COOKIE}=${encodeURIComponent(`${USER} ${SESSION}`)}`;
    status.state = "checking";
    const open = await get(cookie);
    expect(open.data.sessionUrl).toBe(SESSION);
    status.state = "approved";
    const decided = await get(cookie);
    expect(decided.data.sessionUrl).toBeNull();
    const set = new Headers(decided.init?.headers).get("Set-Cookie");
    expect(set).toContain(`${IDENTITY_COOKIE}=;`);
    expect(set).toContain("Max-Age=0");
  });

  it("sends the frame policy with the page", async () => {
    const page = await get("");
    const sent = headers({
      loaderHeaders: new Headers(page.init?.headers),
      actionHeaders: new Headers(),
    } as never);
    expect(sent.get("Content-Security-Policy")).toBe(DIDIT_FRAME_CSP);
    expect(sent.get("Cache-Control")).toBe("private, no-store");
  });
});
