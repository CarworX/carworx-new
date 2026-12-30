import { describe, expect, it } from "vitest";

import { isCompliantSetCookie } from "../security/cookies";
import {
  clearIdentityCookie,
  identityCookie,
  readIdentityCookie,
} from "./session-cookie";

const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const SESSION = "https://verify.didit.me/session/abc-123";
const request = (setCookie: string) =>
  new Request("https://test.example/fines/verify", {
    headers: { Cookie: setCookie.split(";")[0] ?? "" },
  });

describe("ID check cookie", () => {
  it("gives the session back to the same person only", () => {
    const cookie = identityCookie(USER, SESSION);
    expect(isCompliantSetCookie(cookie)).toBe(true);
    expect(readIdentityCookie(request(cookie), USER)).toBe(SESSION);
    expect(readIdentityCookie(request(cookie), OTHER)).toBeNull();
  });

  it("refuses anything but a hosted Didit session", () => {
    for (const address of [
      "https://evil.example/session/abc",
      "https://verify.didit.me/settings",
      "javascript:alert(1)",
      "nonsense",
      `${SESSION} extra`,
    ])
      expect(
        readIdentityCookie(request(identityCookie(USER, address)), USER),
      ).toBeNull();
    expect(readIdentityCookie(request(clearIdentityCookie()), USER)).toBeNull();
    expect(
      readIdentityCookie(new Request("https://test.example/"), USER),
    ).toBeNull();
  });
});
