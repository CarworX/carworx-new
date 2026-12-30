import { describe, expect, it } from "vitest";

import { safeReturnTo } from "./redirect";

const APP = "http://localhost:5173";

describe("safeReturnTo", () => {
  it.each([
    "/",
    "/account",
    "/account?tab=1",
    "/admin",
    "/org/0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20",
    "/provider",
    "/provider/apply",
    "/provider/get-listed/business",
    "/provider/setup/team/role",
    "/provider/setup/team/start?org=0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20",
    "/join",
    "/provider/claim/0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20",
    "/p/0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20",
    "/p/0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20#enquiry",
    "/book/0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20",
    "/book/0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20?offer=1b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20&day=2026-11-24",
    "/bookings/0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20/review",
    "/checkout/0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20",
    "/provider/bookings",
    "/fines/mine",
    "/fines/mine?payment=0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20",
    "/fines/verify",
    "/fines/GP-2026-118452",
    "/provider/reviews",
    "/provider/reviews?tab=all",
    "/auth/terms",
    "/admin/reviews",
    "/admin/reviews/0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20",
  ])("accepts %s", (path) => {
    expect(safeReturnTo(path, APP)).toBe(path);
  });

  it.each([
    "https://evil.example/account",
    "//evil.example/account",
    "///evil.example",
    "/\\evil.example",
    "\\\\evil.example",
    "/%2F%2Fevil.example",
    "/%5Cevil.example",
    "javascript:alert(1)",
    "http:/evil.example",
    "/account\r\nLocation: https://evil.example",
    "/auth/sign-out",
    "/admin-evil",
    "/provider-evil",
    "/provider/elsewhere",
    "/provider/claim/not-a-listing",
    "/book/not-a-listing",
    "/book/0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20?next=//evil.example",
    "/p/not-a-listing",
    "/p/0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20?next=//evil.example",
    "/p/0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20/elsewhere",
    "/join/secret-token",
    "/provider/setup/team/start?org=not-a-uuid",
    "/provider/setup/team/start?org=0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20&next=//evil.example",
    "/join?token=secret-token",
    "/provider/get-listed/not-a-step",
    "/org/../auth/sign-out",
    "",
    "account",
  ])("rejects %j", (hostile) => {
    expect(safeReturnTo(hostile, APP)).toBe("/");
  });

  it("rejects non-strings and very long values", () => {
    expect(safeReturnTo(null, APP)).toBe("/");
    expect(safeReturnTo(["/admin"], APP)).toBe("/");
    expect(safeReturnTo(`/account?${"a".repeat(600)}`, APP)).toBe("/");
  });
});
