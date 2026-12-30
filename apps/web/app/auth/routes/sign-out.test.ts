import { describe, expect, it, vi } from "vitest";

import { IDENTITY_COOKIE } from "../../server/identity/session-cookie";

vi.mock("../session.server", () => ({
  authRequest: () => ({
    headers: new Headers(),
    supabase: { auth: { signOut: () => Promise.resolve({ error: null }) } },
  }),
}));
const { action } = await import("./sign-out");
const signOut = async (cookie: string) => {
  const response = await action({
    request: new Request("https://test.example/auth/sign-out", {
      method: "POST",
      headers: { Cookie: cookie },
    }),
    context: { security: {} },
  } as never);
  return response.headers.get("Set-Cookie");
};

describe("POST /auth/sign-out", () => {
  it("removes an open ID check from the browser", async () => {
    expect(await signOut(`${IDENTITY_COOKIE}=x`)).toContain("Max-Age=0");
    expect(await signOut("")).toBeNull();
  });
});
