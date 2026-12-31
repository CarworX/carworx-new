import { createHmac, randomUUID } from "node:crypto";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import {
  attr,
  Browser,
  createConfirmedUser,
  createOrganisation,
  makePlatformAdmin,
  sendRaw,
  signIn,
  sql,
  sqlRows,
  stack,
  totp,
  workerEnv,
} from "./harness";

// B5: a customer pays on Paystack's test page, and the money page handles
// refunds and disputes, through the built Worker with the real money login.
// Paystack is a stand-in that is never called for real. SYNTHETIC DATA ONLY.

const SECRET = `sk_test_${"S".repeat(24)}`;
const moneyPassword = randomUUID();
const moneyUrl = new URL(stack.dbUrl);
moneyUrl.username = "money_server";
moneyUrl.password = moneyPassword;
const env = {
  ...workerEnv,
  PAYSTACK_ENABLED: "1",
  PAYSTACK_MODE: "test",
  PAYSTACK_SECRET_KEY: SECRET,
  PAYSTACK_FEE_BEARER: "account",
  MONEY_DB: { connectionString: moneyUrl.toString() },
};

// --- The stand-in: what Paystack would remember. ----------------------------
interface Transaction {
  id: number;
  domain: "test";
  reference: string;
  amount: number;
  currency: "ZAR";
  status: string;
}
const base = Math.trunc(Math.random() * 1e9) * 1000;
let nextId = base;
const transactions = new Map<string, Transaction>();
const refunds = new Map<string, Record<string, unknown>>();
const disputes = new Map<string, Record<string, unknown>>();
const opened: Record<string, unknown>[] = [];
function paystack(path: string, body: Record<string, unknown>): unknown {
  if (path === "/transaction/initialize") {
    opened.push(body);
    const reference = String(body["reference"]);
    transactions.set(reference, {
      id: ++nextId,
      domain: "test",
      reference,
      amount: Number(body["amount"]),
      currency: "ZAR",
      status: "abandoned",
    });
    return {
      reference,
      access_code: "synthetic",
      authorization_url: `https://checkout.paystack.com/${reference}`,
    };
  }
  const verify = /^\/transaction\/verify\/(.+)$/.exec(path)?.[1];
  if (verify !== undefined) {
    const t = transactions.get(verify);
    if (t === undefined) return undefined;
    const now = { ...t };
    // A full refund is on its way once, then done.
    if (t.status === "reversal-pending") t.status = "reversed";
    return now;
  }
  if (path === "/refund") {
    const t = transactions.get(String(body["transaction"]));
    const id = String(++nextId);
    refunds.set(id, {
      ...body,
      id: Number(id),
      domain: "test",
      transaction: t?.id,
      status: "processed",
    });
    if (t !== undefined && t.amount === Number(body["amount"]))
      t.status = "reversal-pending";
    return refunds.get(id);
  }
  const refund = /^\/refund\/(\d+)$/.exec(path)?.[1];
  if (refund !== undefined) return refunds.get(refund);
  const dispute = /^\/dispute\/(\d+)$/.exec(path)?.[1];
  if (dispute !== undefined) return disputes.get(dispute);
  if (path.startsWith("/settlement")) return [];
  return undefined;
}
async function message(event: string, about: unknown, secret = SECRET) {
  const body = JSON.stringify({ event, data: about });
  return (
    await sendRaw(
      new Request(`${env.APP_ORIGIN}/api/payments/paystack`, {
        method: "POST",
        body,
        headers: {
          "x-paystack-signature": createHmac("sha512", secret)
            .update(body)
            .digest("hex"),
        },
      }),
      env,
    )
  ).status;
}
async function minuteJob() {
  const work: Promise<unknown>[] = [];
  const module = (await import(
    pathToFileURL(
      join(import.meta.dirname, "..", "build", "server", "index.js"),
    ).href
  )) as {
    default: { scheduled(c: unknown, e: unknown, x: unknown): Promise<void> };
  };
  await module.default.scheduled({ cron: "* * * * *" }, env, {
    waitUntil: (p: Promise<unknown>) => work.push(p),
    passThroughOnException: () => undefined,
  });
  await Promise.all(work);
}

/** Runs the job until it has sent this booking's refund: it sends two a
 * minute, and an earlier run's refunds may come first. */
async function untilRefunded(id: string) {
  for (let run = 0; run < 8; run += 1) {
    await minuteJob();
    if (
      sqlRows(`select r.state from private.payment_refunds r join private.payment_attempts a on a.id = r.attempt_id
        where a.booking_id = '${id}'`)[0] === "processed"
    )
      return;
  }
}

const real = globalThis.fetch;
const [listing, offer] = [randomUUID(), randomUUID()];
let org = "";
let address = "";
let me: Browser;
let other: Browser;
let business: Browser;
let admin: Browser;

async function browserFor(email: string) {
  const signedIn = await signIn(email);
  const browser = new Browser(env);
  for (const [name, value] of signedIn.jar) browser.jar.set(name, value);
  return browser;
}
async function stepUp(browser: Browser) {
  const enrolled = await browser.send("/sign-in/security-code", {
    form: { intent: "enrol", returnTo: "/admin" },
  });
  const verified = await browser.send("/sign-in/security-code", {
    form: {
      intent: "verify",
      factorId:
        /name="factorId" value="([^"]+)"/.exec(enrolled.body)?.[1] ?? "",
      code: totp(attr(enrolled.body, "data-totp-secret") ?? ""),
      returnTo: "/admin",
    },
  });
  if (verified.status !== 302) throw new Error("TOTP step-up failed");
}
const slot = (offset: number) =>
  new Date(
    sqlRows(`select to_char((d::date + time '09:00') at time zone 'Africa/Johannesburg' at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
    from generate_series(current_date + 14, current_date + 40, interval '1 day') d
    where not private.is_public_holiday(d::date) and extract(isodow from d) between 1 and 5
    order by d offset ${String(offset)} limit 1`)[0] ?? "",
  ).toISOString();
const stateOf = (id: string) =>
  sqlRows(`select state from public.bookings where id = '${id}'`)[0];
/** Lets the minute job look at this booking's payment again. */
async function lookAgain(id: string) {
  sql(
    `update private.payment_attempts set checked_at = now() - interval '1 hour' where booking_id = '${id}'`,
  );
  await minuteJob();
}
const casesOf = (id: string) =>
  sqlRows(`select c.kind from private.payment_cases c join private.payment_attempts a on a.id = c.attempt_id
    where a.booking_id = '${id}' and c.status = 'open'`);
const read = async (browser: Browser, path: string) =>
  (await browser.send(path)).body.replaceAll("<!-- -->", "");

/** A booking the business has accepted, waiting for its payment. */
async function accepted(offset: number) {
  const sent = await me.send(`/business/${address}/book`, {
    form: {
      intent: "book",
      offer,
      place: "workshop",
      starts: slot(offset),
      note: "",
    },
  });
  const id = /[0-9a-f-]{36}/.exec(sent.location ?? "")?.[0] ?? "";
  await business.send(`/my-business/bookings/${id}`, {
    form: { intent: "accept" },
  });
  expect(stateOf(id)).toBe("awaiting_payment");
  return id;
}
/** Opens the payment page and returns the payment's reference. */
async function open(id: string) {
  const sent = await me.send(`/account/bookings/${id}/pay`, { form: {} });
  expect(sent.location).toMatch(/^https:\/\/checkout\.paystack\.com\/cx_/);
  return sent.location?.split("/").at(-1) ?? "";
}
function succeed(reference: string) {
  const t = transactions.get(reference);
  if (t === undefined) throw new Error("unknown reference");
  t.status = "success";
  return t;
}

beforeAll(async () => {
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.hostname !== "api.paystack.co") return real(input, init);
    const answer = paystack(
      url.pathname,
      typeof init?.body === "string"
        ? (JSON.parse(init.body) as Record<string, unknown>)
        : {},
    );
    return Promise.resolve(
      Response.json(
        { status: answer !== undefined, data: answer },
        { status: answer === undefined ? 404 : 200 },
      ),
    );
  });
  const [owner, customer, stranger, boss] = await Promise.all([
    createConfirmedUser("co-owner"),
    createConfirmedUser("co-customer"),
    createConfirmedUser("co-other"),
    createConfirmedUser("co-admin"),
  ]);
  makePlatformAdmin(boss.id);
  org = await createOrganisation("Checkout");
  const [source, branch, bay] = [randomUUID(), randomUUID(), randomUUID()];
  sql(`alter role money_server password '${moneyPassword}' valid until '${new Date(Date.now() + 3_600_000).toISOString()}';
    insert into public.memberships(organisation_id, user_id, role, status) values ('${org}', '${owner.id}', 'owner', 'active');
    insert into public.coordinate_sources(id, organisation_id, source_kind, licence_note) values ('${source}', '${org}', 'provider_supplied', 'Synthetic');
    insert into public.branches(public_id, organisation_id, name, public_address, public_latitude, public_longitude, coordinate_source_id)
      values ('${branch}', '${org}', 'Workshop', '1 Synthetic Road', -26.1, 28.0, '${source}');
    insert into public.listings(public_id, organisation_id, branch_public_id, service_slug, display_name, description, metro, mode, status, provenance_kind, provenance_reference)
      values ('${listing}', '${org}', '${branch}', 'mobile-repair', 'Checkout (synthetic)', 'Synthetic', 'Gauteng', 'fixed', 'live', 'admin_import', 'synthetic-b5');
    insert into public.resources(id, organisation_id, kind, name) values ('${bay}', '${org}', 'bay', 'Bay 1');
    insert into public.resource_hours(resource_id, organisation_id, weekday, opens, closes)
      select '${bay}', '${org}', d, '08:00', '17:00' from generate_series(1, 5) d;
    insert into public.service_offers(id, organisation_id, listing_public_id, name, pricing, price_minor, duration_minutes)
      values ('${offer}', '${org}', '${listing}', 'Minor service', 'fixed', 125000, 60)`);
  address =
    sqlRows(
      `select slug from public.listings where public_id = '${listing}'`,
    )[0] ?? "";
  [me, other, business, admin] = (await Promise.all(
    [customer, stranger, owner, boss].map((u) => browserFor(u.email)),
  )) as [Browser, Browser, Browser, Browser];
  await stepUp(admin);
});
afterAll(() => {
  vi.unstubAllGlobals();
  sql("alter role money_server password null");
  // Other files count the live listings on the public pages.
  sql(
    `update public.listings set status = 'suspended' where organisation_id = '${org}'`,
  );
});

describe("B5 test checkout and money page", () => {
  it("can't open a payment for a business that isn't connected, until an admin connects it", async () => {
    const id = await accepted(0);
    const refused = await me.send(`/account/bookings/${id}/pay`, { form: {} });
    expect(refused.status).toBe(503);
    expect(refused.body).toContain("Nothing was taken");
    expect(await read(admin, "/admin/money")).toContain("Not connected");
    const wrong = await admin.send("/admin/money", {
      form: { intent: "account", id: org, code: "nonsense" },
    });
    expect(wrong.status).toBe(400);
    const saved = await admin.send("/admin/money", {
      form: { intent: "account", id: org, code: "ACCT_synthetic5" },
    });
    expect(saved.location).toBe("/admin/money?done=account");
    await open(id);
    await me.send(`/account/bookings/${id}`, { form: { intent: "cancel" } });
  });

  it("opens one payment, waits for Paystack and confirms the booking", async () => {
    const id = await accepted(1);
    const page = `/account/bookings/${id}/pay`;
    expect(await read(me, `/account/bookings/${id}`)).toContain(page);
    expect(await read(me, page)).toContain("Pay R\u00a01\u00a0250 securely");
    expect((await other.send(page)).status).toBe(404);
    const before = opened.length;
    const reference = await open(id);
    expect(await open(id)).toBe(reference);
    expect(opened.length - before).toBe(1);
    expect(opened.at(-1)).toMatchObject({
      amount: 125000,
      currency: "ZAR",
      subaccount: "ACCT_synthetic5",
      callback_url: `${env.APP_ORIGIN}/account/bookings/payment?reference=${reference}`,
    });
    const back = `/account/bookings/payment?reference=${reference}`;
    expect((await other.send(back)).status).toBe(404);
    expect((await business.send(back)).status).toBe(404);
    expect(await read(me, back)).toContain("Please don’t pay again.");
    expect(stateOf(id)).toBe("awaiting_payment");
    // An amount that doesn't match never confirms anything.
    const t = succeed(reference);
    t.amount = 100;
    expect(await read(me, back)).toContain("Checking your payment");
    expect(stateOf(id)).toBe("awaiting_payment");
    t.amount = 125000;
    expect((await me.send(back)).location).toBe(
      `/account/bookings/${id}?done=paid`,
    );
    expect(stateOf(id)).toBe("confirmed");
    expect(await read(me, `/account/bookings/${id}?done=paid`)).toContain(
      "Paid. Your booking is confirmed.",
    );
    expect((await me.send(page)).location).toBe(`/account/bookings/${id}`);
  });

  it("confirms from Paystack's signed message, and refunds a cancellation", async () => {
    const id = await accepted(2);
    const t = succeed(await open(id));
    expect(
      await message("charge.success", t, `sk_test_${"X".repeat(24)}`),
    ).toBe(401);
    expect(await message("charge.success", t)).toBe(200);
    expect(await message("charge.success", t)).toBe(200);
    await vi.waitFor(() => {
      expect(stateOf(id)).toBe("confirmed");
    });
    await me.send(`/account/bookings/${id}`, { form: { intent: "cancel" } });
    expect(await read(me, `/account/bookings/${id}`)).toContain(
      "Refund on its way",
    );
    await untilRefunded(id);
    expect(await read(me, `/account/bookings/${id}`)).toContain("Refunded");
    const sent = [...refunds.values()].filter((r) => r["transaction"] === t.id);
    expect(sent.map((r) => r["amount"])).toEqual([125000]);
    await minuteJob();
    expect(
      [...refunds.values()].filter((r) => r["transaction"] === t.id),
    ).toHaveLength(1);
    // Paystack now calls the payment "reversed". That is no surprise to us, and
    // its message about the refund still gets handled.
    expect(transactions.get(t.reference)?.status).toBe("reversed");
    expect(
      await message("refund.processed", { ...sent[0], currency: "ZAR" }),
    ).toBe(200);
    await lookAgain(id);
    expect(casesOf(id)).toEqual([]);
    expect(
      sqlRows(
        `select state from private.payment_inbox where kind = 'refund.processed' and provider_id = '${String(sent[0]?.["id"])}'`,
      ),
    ).toEqual(["applied"]);
  });

  it("records a dispute on a payment the bank has already taken back, and sends no refund", async () => {
    const id = await accepted(5);
    const t = succeed(await open(id));
    await message("charge.success", t);
    await vi.waitFor(() => {
      expect(stateOf(id)).toBe("confirmed");
    });
    t.status = "reversed";
    const dispute = { id: ++nextId, domain: "test", transaction: t };
    disputes.set(String(dispute.id), { ...dispute, status: "resolved" });
    expect(await message("charge.dispute.resolve", dispute)).toBe(200);
    await vi.waitFor(() => {
      expect(
        sqlRows(
          `select state from private.payment_disputes where provider_id = '${String(dispute.id)}'`,
        ),
      ).toEqual(["resolved"]);
    });
    await me.send(`/account/bookings/${id}`, { form: { intent: "cancel" } });
    await lookAgain(id);
    expect(
      [...refunds.values()].filter((r) => r["transaction"] === t.id),
    ).toEqual([]);
    expect(casesOf(id)).toEqual([]);
  });

  it("holds a refund during a dispute until an admin decides", async () => {
    const id = await accepted(3);
    const t = succeed(await open(id));
    await message("charge.success", t);
    await vi.waitFor(() => {
      expect(stateOf(id)).toBe("confirmed");
    });
    const dispute = { id: ++nextId, domain: "test", transaction: t };
    disputes.set(String(dispute.id), {
      ...dispute,
      status: "awaiting-merchant-feedback",
    });
    expect(await message("charge.dispute.create", dispute)).toBe(200);
    await vi.waitFor(() => {
      expect(
        sqlRows(`select count(*) from private.payment_disputes d join private.payment_attempts a on a.id = d.attempt_id
          where a.booking_id = '${id}'`),
      ).toEqual(["1"]);
    });
    await me.send(`/account/bookings/${id}`, { form: { intent: "cancel" } });
    await minuteJob();
    const refund =
      sqlRows(`select r.id from private.payment_refunds r join private.payment_attempts a on a.id = r.attempt_id
        where a.booking_id = '${id}'`)[0] ?? "";
    const page = await read(admin, "/admin/money");
    expect(page).toContain("Waiting for you");
    expect(page).toContain(refund);
    const early = await admin.send("/admin/money", {
      form: { intent: "send", id: refund, reason: "Synthetic check" },
    });
    expect(early.status).toBe(409);
    expect(early.body).toContain("still open");
    disputes.set(String(dispute.id), { ...dispute, status: "resolved" });
    await message("charge.dispute.resolve", dispute);
    await vi.waitFor(() => {
      expect(
        sqlRows(
          `select state from private.payment_disputes where provider_id = '${String(dispute.id)}'`,
        ),
      ).toEqual(["resolved"]);
    });
    await minuteJob();
    expect(await read(me, `/account/bookings/${id}`)).toContain(
      "Refund on its way",
    );
    const send = await admin.send("/admin/money", {
      form: { intent: "send", id: refund, reason: "Bank decided for us" },
    });
    expect(send.location).toBe("/admin/money?done=send");
    await untilRefunded(id);
    expect(await read(me, `/account/bookings/${id}`)).toContain("Refunded");
  });

  it("refunds part of a payment once, and only for admins", async () => {
    const id = await accepted(4);
    const reference = await open(id);
    succeed(reference);
    await me.send(`/account/bookings/payment?reference=${reference}`);
    const form = {
      intent: "refund",
      id,
      key: randomUUID(),
      amount: "R 250",
      reason: "Synthetic goodwill",
    };
    expect((await me.send("/admin/money")).status).not.toBe(200);
    expect((await admin.send("/admin/money", { form })).location).toBe(
      "/admin/money?done=refund",
    );
    await admin.send("/admin/money", { form });
    const over = await admin.send("/admin/money", {
      form: { ...form, key: randomUUID(), amount: "1 250" },
    });
    expect(over.status).toBe(409);
    expect(over.body).toContain("more than can still be refunded");
    expect(
      sqlRows(`select r.amount_minor from private.payment_refunds r join private.payment_attempts a on a.id = r.attempt_id
        where a.booking_id = '${id}'`),
    ).toEqual(["25000"]);
  });

  it("asks an admin once when money went back without us", async () => {
    const id = await accepted(6);
    const reference = await open(id);
    const t = succeed(reference);
    await me.send(`/account/bookings/payment?reference=${reference}`);
    t.status = "reversed";
    await lookAgain(id);
    expect(casesOf(id)).toEqual(["returned_elsewhere"]);
    expect(await read(admin, "/admin/money")).toContain(
      "Money went back, but not through us",
    );
  });

  it("gives only the payer a receipt, and a review once the job is done", async () => {
    const id = await accepted(5);
    const reference = await open(id);
    succeed(reference);
    await me.send(`/account/bookings/payment?reference=${reference}`);
    const page = await read(me, `/account/bookings/${id}`);
    const receipt =
      /href="(\/account\/receipts\/CX-[0-9A-F]{12}\.pdf)"/.exec(page)?.[1] ??
      "";
    expect(receipt).not.toBe("");
    expect(page).not.toContain("Write a review");
    const pdf = await me.send(receipt);
    expect(pdf.status).toBe(200);
    expect(pdf.body.startsWith("%PDF-")).toBe(true);
    for (const someoneElse of [other, business, admin])
      expect((await someoneElse.send(receipt)).status).toBe(404);
    sql(
      `update public.bookings set state = 'completed', completed_at = now() where id = '${id}'`,
    );
    const done = await read(me, `/account/bookings/${id}`);
    const review =
      /href="(\/business\/[0-9a-f-]{36}\/review)"/.exec(done)?.[1] ?? "";
    expect(review).not.toBe("");
    const form = await me.send(review);
    const at = form.location ?? review;
    const saved = await me.send(at, {
      form: {
        intent: "save",
        rating: "5",
        body: "Synthetic: they fixed it on the day.",
      },
    });
    expect(saved.status).toBe(302);
    expect(
      sqlRows(
        `select rating from public.reviews where listing_public_id = '${listing}'`,
      ),
    ).toEqual(["5"]);
  });

  it("keeps the invoices page closed until commission starts", async () => {
    expect((await business.send("/my-business/invoices")).status).toBe(404);
    expect(await read(business, "/my-business/bookings")).not.toContain(
      "/my-business/invoices",
    );
  });
});
