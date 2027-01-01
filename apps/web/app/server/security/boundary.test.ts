import { describe, expect, it, vi } from "vitest";

import {
  checkMutation,
  finalizeResponse,
  MAX_FORM_BYTES,
  MAX_UPLOAD_BYTES,
  withSecurityBoundary,
} from "./boundary";
import { CSRF_COOKIE, serializeAppCookie } from "./cookies";

// Unit tests of the boundary with a stand-in app. The same checks run
// through the real routes and local Supabase in integration/.

const APP = "http://localhost:5173";
const env = {
  APP_ORIGIN: APP,
  SUPABASE_URL: "http://127.0.0.1:54321",
  SUPABASE_PUBLISHABLE_KEY: "unit-test-publishable-key-not-a-secret",
};
const TOKEN = "a".repeat(43);

function post(init: {
  origin?: string | null;
  cookie?: string;
  body?: string;
  type?: string;
  site?: string;
}): Request {
  const headers = new Headers({
    "Content-Type": init.type ?? "application/x-www-form-urlencoded",
  });
  if (init.origin !== null) headers.set("Origin", init.origin ?? APP);
  if (init.cookie !== undefined) headers.set("Cookie", init.cookie);
  if (init.site !== undefined) headers.set("Sec-Fetch-Site", init.site);
  return new Request(`${APP}/sign-in`, {
    method: "POST",
    headers,
    body: init.body ?? `csrf=${TOKEN}&email=a%40example.test`,
  });
}

const goodCookie = `${CSRF_COOKIE}=${TOKEN}`;

async function run(request: Request, response = new Response("ok")) {
  const app = vi.fn(() => Promise.resolve(response));
  const result = await withSecurityBoundary(request, env, app);
  return { result, called: app.mock.calls.length > 0 };
}

describe("mutation checks", () => {
  it("lets a same-origin form post with a matching CSRF token through", async () => {
    const { result, called } = await run(post({ cookie: goodCookie }));
    expect(called).toBe(true);
    expect(result.status).toBe(200);
  });

  it.each([
    [
      "a hostile Origin",
      { origin: "https://evil.example", cookie: goodCookie },
    ],
    ["a missing Origin", { origin: null, cookie: goodCookie }],
    // An opaque origin stays refused even with a valid CSRF token: the
    // no-JS fix is the referrer policy, never a weaker Origin check.
    ["a literal Origin: null", { origin: "null", cookie: goodCookie }],
    [
      "a look-alike Origin",
      { origin: "http://localhost:5173.evil.example", cookie: goodCookie },
    ],
    ["a cross-site fetch", { cookie: goodCookie, site: "cross-site" }],
    ["no CSRF cookie", {}],
    ["a mismatched CSRF token", { cookie: `${CSRF_COOKIE}=${"b".repeat(43)}` }],
    ["no CSRF field", { cookie: goodCookie, body: "email=a%40example.test" }],
    [
      "a JSON body",
      {
        cookie: goodCookie,
        type: "application/json",
        body: `{"csrf":"${TOKEN}"}`,
      },
    ],
  ])("refuses %s with 403 before the app runs", async (_name, init) => {
    const { result, called } = await run(post(init));
    expect(result.status).toBe(403);
    expect(called).toBe(false);
    expect(result.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("refuses oversized forms with 413", async () => {
    const big = `csrf=${TOKEN}&x=${"y".repeat(MAX_FORM_BYTES)}`;
    const { result, called } = await run(
      post({ cookie: goodCookie, body: big }),
    );
    expect(result.status).toBe(413);
    expect(called).toBe(false);
  });

  // A browser states the body's length; build uploads the same way.
  const upload = async (
    path: string,
    bytes: number,
    type = "multipart",
    length: (actual: number) => string | null = String,
  ) => {
    const form = new FormData();
    form.set("csrf", TOKEN);
    form.set("photo", new Blob([new Uint8Array(bytes)]), "cover.jpg");
    const encoded =
      type === "multipart"
        ? new Response(form)
        : new Response(`csrf=${TOKEN}&x=${"y".repeat(bytes)}`, {
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
          });
    const body = new Uint8Array(await encoded.arrayBuffer());
    const headers = new Headers({
      Origin: APP,
      Cookie: goodCookie,
      "Content-Type": encoded.headers.get("Content-Type") ?? "",
    });
    const stated = length(body.byteLength);
    if (stated !== null) headers.set("Content-Length", stated);
    return new Request(`${APP}${path}`, { method: "POST", headers, body });
  };
  const cover = "/my-business/setup/cover/start";

  it("allows a larger multipart body on the cover upload path only (D-098)", async () => {
    const ok = await run(await upload(cover, 4 * 1024 * 1024));
    expect(ok.called).toBe(true);
    for (const request of [
      await upload("/my-business/setup/team/start", 4 * 1024 * 1024),
      await upload(cover, MAX_UPLOAD_BYTES),
      await upload(cover, 2 * MAX_FORM_BYTES, "urlencoded"),
    ]) {
      const refused = await run(request);
      expect(refused.result.status).toBe(413);
      expect(refused.called).toBe(false);
    }
  });

  it("refuses an upload before reading it: too big, or no stated length (owner 2026-11-25)", async () => {
    const stated = await run(
      await upload(cover, 1024, "multipart", () =>
        String(MAX_UPLOAD_BYTES + 1),
      ),
    );
    expect(stated.result.status).toBe(413);
    expect(await stated.result.text()).toContain("up to 5 MB");
    expect(stated.called).toBe(false);
    const missing = await run(
      await upload(cover, 1024, "multipart", () => null),
    );
    expect(missing.result.status).toBe(413);
    expect(missing.called).toBe(false);
    const garbled = await run(
      await upload(cover, 1024, "multipart", () => "12abc"),
    );
    expect(garbled.result.status).toBe(413);
    expect(garbled.called).toBe(false);
  });

  it("refuses every mutation when Auth settings are missing, but still serves pages", async () => {
    const app = vi.fn(() => Promise.resolve(new Response("page")));
    const refused = await withSecurityBoundary(
      post({ cookie: goodCookie }),
      {},
      app,
    );
    expect(refused.status).toBe(500);
    expect(app).not.toHaveBeenCalled();
    const page = await withSecurityBoundary(new Request(`${APP}/`), {}, app);
    expect(page.status).toBe(200);
  });
});

describe("response finalisation", () => {
  const config = {
    environment: "local" as const,
    approvedRecipients: null,
    appOrigin: APP,
    supabaseUrl: env.SUPABASE_URL,
    supabasePublishableKey: env.SUPABASE_PUBLISHABLE_KEY,
  };

  it("forces private, no-store when the request carries an app cookie", () => {
    const request = new Request(`${APP}/`, { headers: { Cookie: goodCookie } });
    const response = new Response("x", {
      headers: { "Cache-Control": "public, max-age=600" },
    });
    expect(
      finalizeResponse(request, response, config).headers.get("Cache-Control"),
    ).toBe("private, no-store");
  });

  it.each([
    ["/join", "same-origin"],
    ["/join/opaque-invite", "no-referrer"],
    ["/my-business", "same-origin"],
    ["/my-business/setup/team/role", "same-origin"],
  ])(
    "never caches personal path %s or sends its URL to another site",
    (path, policy) => {
      const response = finalizeResponse(
        new Request(`${APP}${path}`),
        new Response("x", {
          headers: { "Cache-Control": "public, max-age=600" },
        }),
        config,
      );
      expect(response.headers.get("Cache-Control")).toBe("private, no-store");
      // The invite-token URL sends no referrer at all; other personal pages
      // send one only to this origin, so no-JS form posts keep a real Origin.
      expect(response.headers.get("Referrer-Policy")).toBe(policy);
    },
  );

  it("forces private, no-store on personal paths and when no policy was set", () => {
    const personal = finalizeResponse(
      new Request(`${APP}/account`),
      new Response("x", {
        headers: { "Cache-Control": "public, max-age=600" },
      }),
      config,
    );
    expect(personal.headers.get("Cache-Control")).toBe("private, no-store");
    const unset = finalizeResponse(
      new Request(`${APP}/`),
      new Response("x"),
      config,
    );
    expect(unset.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("keeps an explicit policy for an anonymous, cookie-free public response", () => {
    const response = finalizeResponse(
      new Request(`${APP}/healthz`),
      new Response("x", { headers: { "Cache-Control": "no-store" } }),
      config,
    );
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("fails closed on a cookie without the required flags", () => {
    const response = new Response("x");
    response.headers.append("Set-Cookie", "sb-access-token=abc; Path=/");
    expect(
      finalizeResponse(new Request(`${APP}/`), response, config).status,
    ).toBe(500);
  });

  it("allows app cookies built by serializeAppCookie", () => {
    const response = new Response("x");
    response.headers.append(
      "Set-Cookie",
      serializeAppCookie("__Host-cx-auth", "v"),
    );
    expect(
      finalizeResponse(new Request(`${APP}/`), response, config).status,
    ).toBe(200);
  });

  it.each([
    "https://evil.example/",
    "//evil.example/",
    "http://127.0.0.1:54321/auth/v1/admin/users",
  ])("fails closed on a redirect to %s", (location) => {
    const response = new Response(null, {
      status: 302,
      headers: { Location: location },
    });
    expect(
      finalizeResponse(new Request(`${APP}/`), response, config).status,
    ).toBe(500);
  });

  it("sends someone to Paystack only from a booking's own pay page", () => {
    const pay = "/account/bookings/0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20/pay";
    const status = (from: string, location: string) =>
      finalizeResponse(
        new Request(`${APP}${from}`),
        new Response(null, { status: 302, headers: { Location: location } }),
        config,
      ).status;
    expect(status(pay, "https://checkout.paystack.com/cx_1")).toBe(302);
    for (const [from, location] of [
      ["/account/bookings", "https://checkout.paystack.com/cx_1"],
      ["/", "https://checkout.paystack.com/cx_1"],
      [pay, "http://checkout.paystack.com/cx_1"],
      [pay, "https://checkout.paystack.com.evil.example/cx_1"],
      [pay, "https://user@checkout.paystack.com/cx_1"],
      [pay, "https://paystack.com/cx_1"],
    ] as const)
      expect(status(from, location)).toBe(500);
  });

  it("allows same-origin redirects and the Supabase authorize endpoint", () => {
    for (const location of [
      "/account",
      `${env.SUPABASE_URL}/auth/v1/authorize?provider=google`,
    ]) {
      const response = new Response(null, {
        status: 302,
        headers: { Location: location },
      });
      expect(
        finalizeResponse(new Request(`${APP}/`), response, config).status,
      ).toBe(302);
    }
  });

  it("refuses a redirect to Didit: the check runs in a frame", () => {
    const staging = { ...config, environment: "staging" as const };
    const response = new Response(null, {
      status: 302,
      headers: { Location: "https://verify.didit.me/en/session/test-token" },
    });
    expect(
      finalizeResponse(
        new Request(`${APP}/fines/confirm-id`, { method: "POST" }),
        response,
        staging,
      ).status,
    ).toBe(500);
  });

  it("adds the baseline security headers", () => {
    const headers = finalizeResponse(
      new Request(`${APP}/sign-in`),
      new Response("x"),
      config,
    ).headers;
    expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headers.get("X-Frame-Options")).toBe("DENY");
    expect(headers.get("Referrer-Policy")).toBe("same-origin");
    expect(headers.get("Content-Security-Policy")).toContain(
      "frame-ancestors 'none'",
    );
  });

  it.each([
    "/sign-in",
    "/account",
    "/admin/support",
    "/org",
    "/my-business/organisation/team",
  ])(
    "%s keeps referrers same-origin, so native form posts carry a real Origin",
    (path) => {
      const policy = finalizeResponse(
        new Request(`${APP}${path}`),
        new Response("x"),
        config,
      ).headers.get("Referrer-Policy");
      // never no-referrer: Chromium then sends `Origin: null` on form posts.
      expect(policy).toBe("same-origin");
    },
  );

  it.each(["/sign-in", "/sign-up"])(
    "%s with Google's button sends Google our origin, never the path",
    (path) => {
      const policy = finalizeResponse(
        new Request(`${APP}${path}?returnTo=%2Faccount`),
        new Response("x", {
          headers: {
            "Content-Security-Policy":
              "script-src https://accounts.google.com/gsi/client",
          },
        }),
        config,
      ).headers.get("Referrer-Policy");
      // Under `same-origin` Google sees no origin and answers the button 400.
      expect(policy).toBe("strict-origin-when-cross-origin");
    },
  );

  it.each(["/", "/search", "/business/abc", "/fines"])(
    "%s keeps the public default referrer policy",
    (path) => {
      expect(
        finalizeResponse(
          new Request(`${APP}${path}`),
          new Response("x"),
          config,
        ).headers.get("Referrer-Policy"),
      ).toBe("strict-origin-when-cross-origin");
    },
  );

  it("sets the CSRF cookie only on HTML responses", async () => {
    const html = await withSecurityBoundary(
      new Request(`${APP}/sign-in`),
      env,
      () =>
        Promise.resolve(
          new Response("<p>", { headers: { "Content-Type": "text/html" } }),
        ),
    );
    expect(
      html.headers.getSetCookie().some((c) => c.startsWith(`${CSRF_COOKIE}=`)),
    ).toBe(true);
    const json = await withSecurityBoundary(
      new Request(`${APP}/healthz`),
      env,
      () => Promise.resolve(Response.json({})),
    );
    expect(json.headers.getSetCookie()).toEqual([]);
  });
});

describe("mutation body handling (regressions)", () => {
  const config = {
    environment: "local" as const,
    approvedRecipients: null,
    appOrigin: APP,
    supabaseUrl: env.SUPABASE_URL,
    supabasePublishableKey: env.SUPABASE_PUBLISHABLE_KEY,
  };

  it("accepts a multipart body whose case-sensitive boundary is mixed case", async () => {
    const boundary = "----WebKitFormBoundaryAbCdEf123456";
    const body = [
      `--${boundary}`,
      'Content-Disposition: form-data; name="csrf"',
      "",
      TOKEN,
      `--${boundary}`,
      'Content-Disposition: form-data; name="email"',
      "",
      "a@example.test",
      `--${boundary}--`,
      "",
    ].join("\r\n");
    const request = new Request(`${APP}/sign-in`, {
      method: "POST",
      headers: {
        Origin: APP,
        Cookie: goodCookie,
        "Content-Type": `Multipart/Form-Data; boundary=${boundary}`,
      },
      body,
    });
    expect(await checkMutation(request, config)).toEqual({ ok: true });
  });

  it("stops reading an upload that is longer than it says, at the limit", async () => {
    const total = 8 * 1024 * 1024;
    let pulled = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (pulled >= total) {
          controller.close();
          return;
        }
        const chunk = new Uint8Array(64 * 1024);
        pulled += chunk.byteLength;
        controller.enqueue(chunk);
      },
    });
    const request = new Request(`${APP}/my-business/setup/cover/start`, {
      method: "POST",
      headers: {
        Origin: APP,
        Cookie: goodCookie,
        "Content-Type": "multipart/form-data; boundary=x",
        "Content-Length": "2048",
      },
      body: stream,
      duplex: "half",
    } as RequestInit & { duplex: "half" });
    expect(await checkMutation(request, config)).toEqual({
      ok: false,
      reason: "too-large",
    });
    expect(pulled).toBeLessThan(MAX_UPLOAD_BYTES + 256 * 1024);
  });

  it("stops reading an oversize body without Content-Length at the limit", async () => {
    const total = 1024 * 1024;
    let pulled = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (pulled >= total) {
          controller.close();
          return;
        }
        const chunk = new Uint8Array(16 * 1024);
        pulled += chunk.byteLength;
        controller.enqueue(chunk);
      },
    });
    const request = new Request(`${APP}/sign-in`, {
      method: "POST",
      headers: {
        Origin: APP,
        Cookie: goodCookie,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: stream,
      duplex: "half",
    } as RequestInit & { duplex: "half" });
    expect(await checkMutation(request, config)).toEqual({
      ok: false,
      reason: "too-large",
    });
    expect(pulled).toBeLessThan(total / 4);
  });
});

describe("the Google sign-in pop-up", () => {
  const opener = (path: string, csp: string) =>
    finalizeResponse(
      new Request(`${APP}${path}`),
      new Response("ok", { headers: { "Content-Security-Policy": csp } }),
      undefined,
    ).headers.get("Cross-Origin-Opener-Policy");
  const google = "script-src https://accounts.google.com/gsi/client";

  it.each(["/sign-in", "/sign-up"])("may open from %s", (path) => {
    expect(opener(path, google)).toBe("same-origin-allow-popups");
    expect(opener(path, "script-src 'self'")).toBe("same-origin");
  });

  it("may not open from any other page", () => {
    expect(opener("/account", google)).toBe("same-origin");
    expect(opener("/sign-in/forgot-password", google)).toBe("same-origin");
  });
});
