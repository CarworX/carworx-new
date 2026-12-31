import { randomUUID } from "node:crypto";

import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  onTestFinished,
} from "vitest";

import {
  admin,
  Browser,
  PASSWORD,
  sql,
  sqlRows,
  stack,
  workerEnv,
} from "./harness";

/**
 * P2-5 visitor forms through the built Worker, writing as the real scoped
 * forms_server login (Claude 22). Turnstile uses Cloudflare's official test
 * keys, and siteverify is answered by a stub: nothing calls Cloudflare.
 * Every row a test writes is removed in onTestFinished (shared stack).
 */
const password = `synthetic-${randomUUID()}`;
const SEED_FIXED_PAGE = "/business/highveld-spur-auto-works-gauteng";
/** What the fixed seed listing offers (supabase/seed.sql). */
const SEED_SERVICE = "service";
const SEED_PENDING = "ca7c1000-0000-4000-8000-000000000003";
const TAG = randomUUID().slice(0, 8);
// Cloudflare's published test pair (not secrets): troubleshooting/testing,
// read 2026-11-11. The same values as app/server/forms/turnstile.ts.
const SITEVERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const TEST_SITE_KEY_PASS = "1x00000000000000000000AA";
const TEST_SECRET_PASS = "1x0000000000000000000000000000000AA";
const DUMMY_TOKEN = "XXXX.DUMMY.TOKEN.XXXX";

function login(): string {
  const url = new URL(stack.dbUrl);
  url.username = "forms_server";
  url.password = password;
  return url.toString();
}

/** In-memory stand-in for the limiter namespace (no workerd in this harness). */
function limiter(answer: unknown = { allowed: true }) {
  const names: string[] = [];
  return {
    names,
    idFromName: (name: string) => name,
    get: (name: unknown) => {
      names.push(String(name));
      return { fetch: () => Promise.resolve(Response.json(answer)) };
    },
  };
}

// --- siteverify stub ----------------------------------------------------------
const realFetch = globalThis.fetch;
let verifyAnswer: unknown = { success: true, hostname: "example.com" };
let verifyCalls: URLSearchParams[] = [];
beforeAll(() => {
  const until = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  sql(`alter role forms_server password '${password}' valid until '${until}'`);
  globalThis.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url === SITEVERIFY_URL) {
      // verifyTurnstile always sends a URLSearchParams body.
      verifyCalls.push(new URLSearchParams(init?.body as URLSearchParams));
      return Promise.resolve(Response.json(verifyAnswer));
    }
    if (url.startsWith("https://challenges.cloudflare.com"))
      return Promise.reject(new Error("unexpected Cloudflare call"));
    return realFetch(input, init);
  };
});
afterEach(() => {
  verifyAnswer = { success: true, hostname: "example.com" };
  verifyCalls = [];
});
afterAll(() => {
  globalThis.fetch = realFetch;
  sql("alter role forms_server password null");
});

function browser(extra: Record<string, unknown> = {}) {
  return new Browser({
    ...workerEnv,
    SEARCH_LIMITER_SALT: `synthetic-salt-${randomUUID()}`,
    SEARCH_LIMITER: limiter(),
    FORMS_DB: { connectionString: login() },
    TURNSTILE_SITE_KEY: TEST_SITE_KEY_PASS,
    TURNSTILE_SECRET_KEY: TEST_SECRET_PASS,
    ...extra,
  });
}

function email(label: string) {
  return `forms-${label}-${TAG}-${randomUUID().slice(0, 6)}@example.test`;
}

/** Removes everything written with this address, consents included. */
function cleanUp(address: string) {
  onTestFinished(() => {
    sql(`
      delete from public.enquiries where sender_email = '${address}';
      delete from public.demand_requests where email = '${address}';
      delete from public.support_cases where email = '${address}';
      delete from public.consents where subject_email = '${address}';`);
  });
}

/**
 * D-097: enquiries need an account. A confirmed synthetic customer with this
 * address, signed in through the real form in a browser with the forms env.
 * The account is deleted when the test finishes.
 */
/** Records account-terms consent as sign-up does, so a synthetic customer is not pending. */
function acceptTerms(userId: string): void {
  // The version must match ACCOUNT_TERMS_VERSION (app/auth/account-terms.server.ts).
  sql(
    `insert into public.consents (user_id, purpose, notice_version) values ('${userId}', 'account_terms', 'account-terms-v1')`,
  );
}

async function customer(address: string, extra: Record<string, unknown> = {}) {
  const { data, error } = await admin.auth.admin.createUser({
    email: address,
    password: PASSWORD,
    email_confirm: true,
  });
  if (error !== null) throw new Error(`createUser failed: ${error.message}`);
  acceptTerms(data.user.id);
  onTestFinished(async () => {
    sql(
      `delete from public.enquiries where sender_user_id = '${data.user.id}'`,
    );
    await admin.auth.admin.deleteUser(data.user.id);
  });
  const b = browser(extra);
  await b.send("/sign-in");
  const reply = await b.send("/sign-in", {
    form: {
      intent: "password",
      email: address,
      password: PASSWORD,
      returnTo: "",
    },
  });
  if (reply.status !== 302)
    throw new Error(`sign-in failed with ${String(reply.status)}`);
  await b.send(`${SEED_FIXED_PAGE}/enquiry`);
  return { browser: b, id: data.user.id };
}

function count(table: string, column: string, value: string): number {
  return Number(
    sqlRows(
      `select count(*) from public.${table} where ${column} = '${value}'`,
    )[0],
  );
}

const enquiry = (address: string, extra: Record<string, string> = {}) => ({
  name: "Sam Sender",
  email: address,
  message: "Synthetic enquiry: do you do weekend washes?",
  consent: "on",
  "cf-turnstile-response": DUMMY_TOKEN,
  ...extra,
});

describe("enquiry on /business/:publicId/enquiry", () => {
  it("renders the form with an unticked consent box and the widget slot", async () => {
    const address = email("render");
    cleanUp(address);
    const { browser: b } = await customer(address);
    const reply = await b.send(`${SEED_FIXED_PAGE}/enquiry`);
    expect(reply.status).toBe(200);
    expect(reply.headers.get("Cache-Control")).toBe("private, no-store");
    expect(reply.body).toContain('data-form="enquiry"');
    expect(reply.body).toContain('data-human-check="enquiry"');
    const consent = /<input[^>]*name="consent"[^>]*>/.exec(reply.body)?.[0];
    expect(consent).toBeDefined();
    expect(consent).not.toMatch(/\bchecked\b/);
    // The sitekey reaches the client only as page data; the secret never does.
    expect(reply.body).toContain(TEST_SITE_KEY_PASS);
    expect(reply.body).not.toContain(TEST_SECRET_PASS);
  });

  it("stores an enquiry as forms_server after Turnstile passes", async () => {
    const address = email("enquiry");
    cleanUp(address);
    const { browser: b, id } = await customer(address);
    const reply = await b.send(`${SEED_FIXED_PAGE}/enquiry`, {
      form: enquiry(address.toUpperCase(), {
        service: SEED_SERVICE,
        car: "2019 Volkswagen Polo",
        timing: "this_week",
      }),
      headers: { "CF-Connecting-IP": "198.51.100.7" },
    });
    expect(reply.status).toBe(302);
    const sentId = sqlRows(
      `select id from public.enquiries where sender_email = '${address}'`,
    )[0];
    expect(reply.location).toBe(`/account/enquiries/${String(sentId)}/sent`);
    expect(count("enquiries", "sender_email", address)).toBe(1);
    expect(
      sqlRows(
        `select c.purpose || '|' || c.method || '|' || c.notice_version from public.enquiries e join public.consents c on c.id = e.consent_id where e.sender_email = '${address}'`,
      ),
    ).toEqual([
      "enquiry_share_with_provider|checkbox_unticked_default|privacy-2026-11-11",
    ]);
    // D-097: the sender is the account; a name or email in the form is ignored.
    expect(
      sqlRows(
        `select sender_user_id || '|' || sender_email from public.enquiries where sender_email = '${address}'`,
      ),
    ).toEqual([`${id}|${address}`]);
    expect(verifyCalls).toHaveLength(1);
    expect(verifyCalls[0]?.get("secret")).toBe(TEST_SECRET_PASS);
    expect(verifyCalls[0]?.get("response")).toBe(DUMMY_TOKEN);
    expect(verifyCalls[0]?.get("remoteip")).toBe("198.51.100.7");
    expect(
      sqlRows(
        `select service_slug || '|' || car || '|' || timing || '|' || state from public.enquiries where id = '${String(sentId)}'`,
      ),
    ).toEqual([`${SEED_SERVICE}|2019 Volkswagen Polo|this_week|business`]);
    const sent = await b.send(reply.location ?? "");
    expect(sent.status).toBe(200);
    expect(sent.headers.get("Cache-Control")).toBe("private, no-store");
    expect(sent.body).toContain("Your enquiry is on its way");
    expect(sent.body).toContain(`/account/enquiries/${String(sentId)}"`);
  });

  it("signed out: writes nothing and answers with the sign-in step, message kept (D-097)", async () => {
    const address = email("signedout");
    cleanUp(address);
    const ns = limiter();
    const b = browser({ SEARCH_LIMITER: ns });
    const page = await b.send(`${SEED_FIXED_PAGE}/enquiry`);
    expect(page.body).toContain("Sign in to send your enquiry");
    expect(page.body).not.toMatch(/name="email"/);
    const reply = await b.send(`${SEED_FIXED_PAGE}/enquiry`, {
      form: enquiry(address, { message: "Synthetic: kept across sign-in" }),
    });
    expect(reply.status).toBe(401);
    expect(reply.body).toMatch(/<dialog class="gate"[^>]*\bopen/);
    expect(reply.body).toContain(">Synthetic: kept across sign-in</textarea>");
    expect(ns.names).toHaveLength(0);
    expect(verifyCalls).toHaveLength(0);
    expect(count("consents", "subject_email", address)).toBe(0);
    expect(count("enquiries", "sender_email", address)).toBe(0);
  });

  it("without JavaScript the message survives sign-in and is sent, then forgotten", async () => {
    const address = email("nojs-draft");
    cleanUp(address);
    const { data } = await admin.auth.admin.createUser({
      email: address,
      password: PASSWORD,
      email_confirm: true,
    });
    if (data.user) acceptTerms(data.user.id);
    onTestFinished(async () => {
      if (data.user) {
        sql(
          `delete from public.enquiries where sender_user_id = '${data.user.id}'`,
        );
        await admin.auth.admin.deleteUser(data.user.id);
      }
    });
    const b = browser();
    await b.send(`${SEED_FIXED_PAGE}/enquiry`);
    const asked = await b.send(`${SEED_FIXED_PAGE}/enquiry`, {
      form: { message: "Synthetic: kept without JavaScript" },
    });
    expect(asked.status).toBe(401);
    expect(b.jar.get("__Host-cx-draft") ?? "").not.toBe("");
    // Sign in through the step's link, as a browser without JavaScript would.
    const back = `${SEED_FIXED_PAGE}/enquiry`;
    await b.send(`/sign-in?returnTo=${encodeURIComponent(back)}`);
    const signedIn = await b.send("/sign-in", {
      form: {
        intent: "password",
        email: address,
        password: PASSWORD,
        returnTo: back,
      },
    });
    expect(signedIn.location).toBe(back);
    const page = await b.send(`${SEED_FIXED_PAGE}/enquiry`);
    expect(page.body).toContain(
      ">Synthetic: kept without JavaScript</textarea>",
    );
    const sent = await b.send(`${SEED_FIXED_PAGE}/enquiry`, {
      form: {
        message: "Synthetic: kept without JavaScript",
        consent: "on",
        "cf-turnstile-response": DUMMY_TOKEN,
      },
    });
    expect(sent.status).toBe(302);
    expect(count("enquiries", "sender_email", address)).toBe(1);
    expect(b.jar.get("__Host-cx-draft") ?? "").toBe("");
  });

  it("signing in from the step comes straight back to the business page", async () => {
    const address = email("returnto");
    cleanUp(address);
    const { data } = await admin.auth.admin.createUser({
      email: address,
      password: PASSWORD,
      email_confirm: true,
    });
    if (data.user) acceptTerms(data.user.id);
    onTestFinished(async () => {
      if (data.user) await admin.auth.admin.deleteUser(data.user.id);
    });
    const b = browser();
    const back = `${SEED_FIXED_PAGE}/enquiry`;
    const signIn = await b.send(
      `/sign-in?returnTo=${encodeURIComponent(back)}`,
    );
    expect(signIn.body).toContain(
      `/sign-up?returnTo=${encodeURIComponent(back)}`,
    );
    const reply = await b.send("/sign-in", {
      form: {
        intent: "password",
        email: address,
        password: PASSWORD,
        returnTo: back,
      },
    });
    expect(reply.status).toBe(302);
    expect(reply.location).toBe(back);
    const page = await b.send(`${SEED_FIXED_PAGE}/enquiry`);
    expect(page.body).toContain('data-human-check="enquiry"');
  });

  it("refuses without consent, before Turnstile and the database", async () => {
    const address = email("noconsent");
    cleanUp(address);
    const { browser: b } = await customer(address);
    const reply = await b.send(`${SEED_FIXED_PAGE}/enquiry`, {
      form: enquiry(address, { consent: "" }),
    });
    expect(reply.status).toBe(400);
    expect(reply.body).toContain('data-problem="consent_required"');
    expect(verifyCalls).toHaveLength(0);
    expect(count("consents", "subject_email", address)).toBe(0);
  });

  it("refuses a service this business doesn't offer", async () => {
    const address = email("otherservice");
    cleanUp(address);
    const { browser: b } = await customer(address);
    const reply = await b.send(`${SEED_FIXED_PAGE}/enquiry`, {
      form: enquiry(address, { service: "not-their-service" }),
    });
    expect(reply.status).toBe(400);
    expect(reply.body).toContain('data-problem="invalid_input"');
    expect(count("enquiries", "sender_email", address)).toBe(0);
  });

  it("writes nothing when Turnstile fails", async () => {
    const address = email("botcheck");
    cleanUp(address);
    verifyAnswer = {
      success: false,
      "error-codes": ["invalid-input-response"],
    };
    const { browser: b } = await customer(address);
    const reply = await b.send(`${SEED_FIXED_PAGE}/enquiry`, {
      form: enquiry(address),
    });
    expect(reply.status).toBe(400);
    expect(reply.body).toContain('data-problem="check_failed"');
    expect(count("consents", "subject_email", address)).toBe(0);
  });

  it("refuses an enquiry to a listing that isn't live", async () => {
    const address = email("pending");
    cleanUp(address);
    const { browser: b } = await customer(address);
    const reply = await b.send(`/business/${SEED_PENDING}/enquiry`, {
      form: enquiry(address),
    });
    // The page itself is a 404, so the action never reaches the database
    // with a usable listing; either way nothing is stored.
    expect([404, 409]).toContain(reply.status);
    expect(count("consents", "subject_email", address)).toBe(0);
  });

  it("is limited per IP before anything else (429, Retry-After)", async () => {
    const address = email("limited");
    cleanUp(address);
    const ns = limiter({ allowed: false, retry_after: 42 });
    const { browser: b } = await customer(address, { SEARCH_LIMITER: ns });
    const reply = await b.send(`${SEED_FIXED_PAGE}/enquiry`, {
      form: enquiry(address),
      headers: { "CF-Connecting-IP": "198.51.100.7" },
    });
    expect(reply.status).toBe(429);
    expect(reply.headers.get("Retry-After")).toBe("42");
    expect(verifyCalls).toHaveLength(0);
    expect(ns.names).toHaveLength(1);
    expect(ns.names[0]).toMatch(/^form:enquiry:ip:[0-9a-f]{64}$/);
  });

  it("is closed without keys, and test keys are refused outside local", async () => {
    for (const env of [
      { TURNSTILE_SITE_KEY: undefined, TURNSTILE_SECRET_KEY: undefined },
      { CARWORX_ENV: "staging" },
    ]) {
      const address = email("closed");
      cleanUp(address);
      const { browser: b } = await customer(address, env);
      const page = await b.send(`${SEED_FIXED_PAGE}/enquiry`);
      expect(page.body).toContain("available right now.");
      expect(page.body).not.toContain('data-form="enquiry"');
      const reply = await b.send(`${SEED_FIXED_PAGE}/enquiry`, {
        form: enquiry(address),
      });
      expect(reply.status).toBe(503);
      expect(count("consents", "subject_email", address)).toBe(0);
    }
    expect(verifyCalls).toHaveLength(0);
  });

  it("fails closed without the forms database", async () => {
    const address = email("nodb");
    cleanUp(address);
    const { browser: b } = await customer(address, { FORMS_DB: undefined });
    const reply = await b.send(`${SEED_FIXED_PAGE}/enquiry`, {
      form: enquiry(address),
    });
    expect(reply.status).toBe(503);
  });

  it("refuses a cross-site post or a missing CSRF token (T5)", async () => {
    const address = email("csrf");
    cleanUp(address);
    const { browser: b } = await customer(address);
    expect(
      (
        await b.send(`${SEED_FIXED_PAGE}/enquiry`, {
          form: enquiry(address),
          origin: "https://evil.example",
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await b.send(`${SEED_FIXED_PAGE}/enquiry`, {
          form: enquiry(address),
          csrf: false,
        })
      ).status,
    ).toBe(403);
    expect(count("consents", "subject_email", address)).toBe(0);
  });
});

describe("demand capture (A13)", () => {
  const demand = (address: string, extra: Record<string, string> = {}) => ({
    email: address,
    category: "wash-and-detailing",
    province: "gauteng",
    consent: "on",
    "cf-turnstile-response": DUMMY_TOKEN,
    ...extra,
  });

  it("an empty search links to the demand form with the service", async () => {
    const until = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const catalogue = `synthetic-${randomUUID()}`;
    sql(
      `alter role catalogue_server password '${catalogue}' valid until '${until}'`,
    );
    onTestFinished(() => {
      sql("alter role catalogue_server password null");
    });
    const url = new URL(stack.dbUrl);
    url.username = "catalogue_server";
    url.password = catalogue;
    // Northern Cape interior: far from every seeded provider.
    const reply = await browser({
      SEARCH_CURSOR_KEY: `synthetic-cursor-${randomUUID()}`,
      CATALOGUE_DB: { connectionString: url.toString() },
    }).send(
      "/search?lat=-29.1&lng=21.1&radius=5&category=glass-repair-and-replacement",
    );
    expect(reply.status).toBe(200);
    expect(reply.body).toContain("No providers found here yet.");
    expect(reply.body).toContain(
      'href="/notify-me?category=glass-repair-and-replacement"',
    );
    // "No results" isn't "no providers": the copy says so.
    expect(reply.body).toContain("doesn&#x27;t mean there are none");
  });

  it("stores one private row per email, service and province", async () => {
    const address = email("demand");
    cleanUp(address);
    const b = browser();
    const page = await b.send("/notify-me?category=wash-and-detailing");
    expect(page.status).toBe(200);
    expect(page.headers.get("Cache-Control")).toBe("private, no-store");
    expect(page.body).toContain('data-form="demand"');
    expect(page.body).not.toMatch(/name="(?:lat|lng|area)"/);
    for (let i = 0; i < 2; i++) {
      const reply = await b.send("/notify-me", { form: demand(address) });
      expect(reply.status).toBe(302);
      expect(reply.location).toBe("/notify-me?sent=1");
    }
    expect(count("demand_requests", "email", address)).toBe(1);
    expect(count("consents", "subject_email", address)).toBe(2);
  });

  it("is never readable or writable through the public API", async () => {
    const address = email("demand-api");
    cleanUp(address);
    const b = browser();
    await b.send("/notify-me");
    await b.send("/notify-me", { form: demand(address) });
    expect(count("demand_requests", "email", address)).toBe(1);
    const headers = {
      apikey: stack.anonKey,
      Authorization: `Bearer ${stack.anonKey}`,
      "Content-Type": "application/json",
    };
    for (const table of [
      "demand_requests",
      "consents",
      "enquiries",
      "support_cases",
    ]) {
      const read = await realFetch(
        `${stack.apiUrl}/rest/v1/${table}?select=*`,
        {
          headers,
        },
      );
      const text = await read.text();
      expect(read.ok && text !== "[]").toBe(false);
      expect(text).not.toContain(address);
    }
    const rpc = await realFetch(`${stack.apiUrl}/rest/v1/rpc/capture_demand`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        p_email: email("direct"),
        p_category: "wash-and-detailing",
        p_province: "gauteng",
        p_consent: true,
        p_notice: "privacy-2026-11-11",
      }),
    });
    expect(rpc.ok).toBe(false);
    await rpc.body?.cancel();
    // Nor is it anywhere on a public page.
    const listing = await browser().send(SEED_FIXED_PAGE);
    expect(listing.body).not.toContain(address);
  });

  it("refuses an unknown service and missing consent", async () => {
    const address = email("demand-bad");
    cleanUp(address);
    const b = browser();
    await b.send("/notify-me");
    const bad = await b.send("/notify-me", {
      form: demand(address, { category: "fines" }),
    });
    expect(bad.status).toBe(400);
    expect(bad.body).toContain('data-problem="invalid_input"');
    const unticked = await b.send("/notify-me", {
      form: demand(address, { consent: "" }),
    });
    expect(unticked.body).toContain('data-problem="consent_required"');
    expect(count("consents", "subject_email", address)).toBe(0);
  });
});

describe("support case", () => {
  it("renders the public contact outside the form even without Turnstile configuration", async () => {
    for (const keys of [
      {},
      { TURNSTILE_SITE_KEY: undefined, TURNSTILE_SECRET_KEY: undefined },
    ]) {
      const reply = await browser({
        SUPPORT_CONTACT_EMAIL: "synthetic-support@example.test",
        ...keys,
      }).send("/support");
      expect(reply.status).toBe(200);
      expect(reply.body).toContain(
        'href="mailto:synthetic-support@example.test"',
      );
      const contact = reply.body.indexOf("data-support-contact");
      const form = reply.body.indexOf('data-form="support"');
      expect(contact).toBeGreaterThan(0);
      if (form !== -1) expect(contact).toBeLessThan(form);
      expect(reply.headers.get("Cache-Control")).toBe("private, no-store");
    }
  });
  it("does not invent or render an unsafe contact address", async () => {
    for (const value of [
      undefined,
      "support@example.test?bcc=someone@example.test",
    ]) {
      const reply = await browser({ SUPPORT_CONTACT_EMAIL: value }).send(
        "/support",
      );
      expect(reply.body).toContain("data-support-contact-unavailable");
      expect(reply.body).not.toContain('href="mailto:');
    }
  });
  it("stores an open case", async () => {
    const address = email("support");
    cleanUp(address);
    const b = browser();
    const page = await b.send("/support");
    expect(page.body).toContain('data-form="support"');
    expect(page.body).toContain("data-support-transfer-notice");
    expect(page.body).toMatch(/servers outside\s+South Africa/);
    expect(page.body.indexOf("data-support-transfer-notice")).toBeLessThan(
      page.body.indexOf("Send message"),
    );
    const reply = await b.send("/support", {
      form: {
        email: address,
        topic: "privacy_request",
        message: "Synthetic: please delete my demand request.",
        "cf-turnstile-response": DUMMY_TOKEN,
      },
    });
    expect(reply.status).toBe(302);
    expect(reply.location).toBe("/support?sent=1");
    expect(
      sqlRows(
        `select topic || '|' || status from public.support_cases where email = '${address}'`,
      ),
    ).toEqual(["privacy_request|open"]);
  });

  it("never puts a form body in the audit log", async () => {
    const address = email("audit");
    cleanUp(address);
    const b = browser();
    await b.send("/support");
    await b.send("/support", {
      form: {
        email: address,
        topic: "other",
        message: `Synthetic audit probe ${TAG}`,
        "cf-turnstile-response": DUMMY_TOKEN,
      },
    });
    expect(
      sqlRows(
        `select count(*) from public.audit_log where target_table in ('consents','enquiries','demand_requests','support_cases') and (details::text like '%${TAG}%' or details::text like '%@%')`,
      ),
    ).toEqual(["0"]);
  });
});
