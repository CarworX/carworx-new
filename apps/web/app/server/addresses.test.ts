import { describe, expect, it, vi } from "vitest";

import { canonicalPath } from "../addresses";
import { forwardTo, movedPath } from "./addresses";

const ID = "0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20";
const SLUG = "van-wyk-motors-pretoria";
const go = (path: string, method = "GET", slug: string | null = SLUG) =>
  forwardTo(
    new Request(`https://carworx.example.test${path}`, { method }),
    () => Promise.resolve(slug),
  );

describe("old addresses", () => {
  it.each([
    [`/p/${ID}`, `/business/${SLUG}`],
    [`/p/${ID}/enquiry`, `/business/${SLUG}/enquiry`],
    [`/p/${ID}?sort=newest`, `/business/${SLUG}?sort=newest`],
    [`/business/${ID}/review`, `/business/${SLUG}/review`],
    [`/provider/claim/${ID}`, "/list-your-business"],
    [`/list-your-business/claim/${SLUG}`, "/list-your-business"],
    [`/admin/claims/${ID}`, "/admin/today"],
    ["/admin/claims?status=open", "/admin/today?status=open"],
    ["/c/wash-and-detailing?after=x", "/services/wash-and-detailing?after=x"],
    ["/demand?category=tyres", "/notify-me?category=tyres"],
    ["/provider", "/my-business"],
    [`/provider/enquiries/${ID}`, `/my-business/enquiries/${ID}`],
    [
      `/provider/setup/team/start?org=${ID}`,
      `/my-business/setup/team/start?org=${ID}`,
    ],
    ["/provider/get-listed/business", "/list-your-business/details"],
    ["/provider/get-listed/claim", "/list-your-business"],
    ["/provider/apply", "/list-your-business"],
    [`/org/${ID}`, `/my-business/organisation/${ID}`],
    ["/auth/sign-in?returnTo=%2Fprovider", "/sign-in?returnTo=%2Fprovider"],
    ["/auth/reset-password", "/sign-in/new-password"],
    ["/auth/mfa?returnTo=%2Fadmin", "/sign-in/security-code?returnTo=%2Fadmin"],
    ["/auth/terms", "/sign-up/accept-terms"],
    ["/fines/verify", "/fines/confirm-id"],
    ["/fines/GP-2026-118452", "/fines/mine/GP-2026-118452"],
  ])("%s goes to %s in one step", async (old, now) => {
    expect(await go(old)).toBe(now);
    expect(await go(now)).toBeNull();
  });

  it.each([
    "/",
    "/auth/callback?code=x",
    "/auth/confirm?token_hash=x&type=email",
    "/api/identity/didit",
    "/api/fines/callback",
    "/fines",
    "/fines/mine",
    "/fines/confirm-id",
    "/provider-evil",
    "/account/enquiries",
    `/business/${SLUG}`,
    "/my-business.data",
    "//evil.example/",
  ])("%s stays", async (path) => {
    expect(await go(path)).toBeNull();
  });

  it("never leaves the site", async () => {
    for (const path of [
      "/p//evil.example",
      "/provider//evil.example/",
      "/\\evil.example/",
    ])
      expect((await go(path)) ?? "/ok").toMatch(/^\/[^/\\]/);
  });

  it("follows a form post without spelling or lookup changes", async () => {
    const slugOf = vi.fn(() => Promise.resolve(SLUG));
    const post = new Request(`https://carworx.example.test/p/${ID}/enquiry`, {
      method: "POST",
    });
    expect(await forwardTo(post, slugOf)).toBe(`/business/${ID}/enquiry`);
    expect(slugOf).not.toHaveBeenCalled();
  });

  it("keeps the ID when the business isn't live or can't be read", async () => {
    expect(await go(`/p/${ID}`, "GET", null)).toBe(`/business/${ID}`);
    expect(await go(`/business/${ID}`, "GET", null)).toBeNull();
    const down = forwardTo(
      new Request(`https://carworx.example.test/p/${ID}`),
      () => Promise.reject(new Error("down")),
    );
    expect(await down).toBe(`/business/${ID}`);
  });
});

describe("one spelling per page", () => {
  it.each([
    ["/Business/Van-Wyk-Motors-Pretoria/", `/business/${SLUG}`],
    ["/services/Wash-And-Detailing", "/services/wash-and-detailing"],
    ["/fines/", "/fines"],
    ["/account/", "/account"],
  ])("%s goes to %s", async (asked, real) => {
    expect(await go(asked)).toBe(real);
  });

  it("leaves case alone where it carries meaning", async () => {
    expect(await go("/join/AbC123")).toBeNull();
    expect(await go("/fines/mine/GP-2026-118452")).toBeNull();
  });
});

it("moves nothing twice", () => {
  expect(movedPath(movedPath("/provider/get-listed/business"))).toBe(
    "/list-your-business/details",
  );
});

describe("the official address of a public page", () => {
  it.each([
    ["/", "?utm_source=x", "/"],
    [`/business/${SLUG}`, "?sort=newest", `/business/${SLUG}`],
    [
      "/services/wash-and-detailing",
      "?after=abc&x=1",
      "/services/wash-and-detailing?after=abc",
    ],
    ["/search", "?q=wash", null],
    [`/business/${SLUG}/enquiry`, "", null],
    ["/my-business", "", null],
  ])("%s%s", (path, search, official) => {
    expect(canonicalPath(path, search)).toBe(official);
  });
});
