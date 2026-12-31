import { describe, expect, it } from "vitest";

import { safeReturnTo } from "./redirect";

const APP = "http://localhost:5173";

describe("safeReturnTo", () => {
  it.each([
    "/",
    "/account",
    "/account?tab=1",
    "/admin",
    "/my-business/organisation/0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20",
    "/my-business",
    "/list-your-business",
    "/list-your-business/details",
    "/my-business/setup/team/role",
    "/my-business/setup/team/start?org=0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20",
    "/join",
    "/business/0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20",
    "/business/0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20#enquiry",
    "/business/0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20/enquiry",
    "/account/enquiries/0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20",
    "/fines/mine",
    "/fines/mine?payment=0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20",
    "/fines/mine/payments",
    "/fines/mine/payments/0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20",
    "/fines/mine/payments/0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20/checkout",
    "/fines/confirm-id",
    "/fines/mine/GP-2026-118452",
    "/business/van-wyk-motors-pretoria/enquiry",
    "/business/van-wyk-motors-pretoria/review",
    "/my-business/reviews",
    "/my-business/reviews?tab=all",
    "/my-business/enquiries",
    "/my-business/enquiries?tab=replied",
    "/my-business/enquiries/0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20",
    "/business/van-wyk-motors-pretoria/book",
    "/business/van-wyk-motors-pretoria/book?offer=0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20&place=you&day=2027-01-14",
    "/account/bookings",
    "/account/quotes/0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20?done=1",
    "/my-business/bookings",
    "/my-business/bookings?tab=quotes",
    "/my-business/bookings/setup?org=0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20",
    "/my-business/bookings/0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20",
    "/my-business/quotes/0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20",
    "/my-business/jobs",
    "/my-business/earnings?period=week",
    "/my-business/history",
    "/sign-up/accept-terms",
    "/sign-in/backup-code",
    "/my-business/listing/van-wyk-motors-pretoria",
    "/my-business/listing/van-wyk-motors-pretoria/place",
    "/my-business/hours/van-wyk-motors-pretoria",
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
    "/sign-out",
    "/sign-in/email-code",
    "/my-business/listing/a/b",
    "/admin-evil",
    "/provider-evil",
    "/my-business/elsewhere",
    "/my-business/enquiries/not-an-enquiry",
    "/my-business/bookings/not-a-booking",
    "/business/van-wyk-motors-pretoria/book?next=//evil.example",
    "/business/not_a_listing",
    "/business/0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20?next=//evil.example",
    "/business/0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20/elsewhere",
    "/join/secret-token",
    "/my-business/setup/team/start?org=not-a-uuid",
    "/my-business/setup/team/start?org=0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20&next=//evil.example",
    "/join?token=secret-token",
    "/list-your-business/not-a-step",
    "/my-business/organisation/../../sign-out",
    "",
    "account",
  ])("rejects %j", (hostile) => {
    expect(safeReturnTo(hostile, APP)).toBe("/");
  });

  it.each([
    ["/provider", "/my-business"],
    ["/provider/enquiries?tab=replied", "/my-business/enquiries?tab=replied"],
    [
      "/p/0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20/enquiry",
      "/business/0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20/enquiry",
    ],
    ["/fines/verify", "/fines/confirm-id"],
    ["/fines/GP-2026-118452", "/fines/mine/GP-2026-118452"],
  ])("brings the old address %s back to %s", (old, now) => {
    expect(safeReturnTo(old, APP)).toBe(now);
  });

  it("rejects non-strings and very long values", () => {
    expect(safeReturnTo(null, APP)).toBe("/");
    expect(safeReturnTo(["/admin"], APP)).toBe("/");
    expect(safeReturnTo(`/account?${"a".repeat(600)}`, APP)).toBe("/");
  });
});
