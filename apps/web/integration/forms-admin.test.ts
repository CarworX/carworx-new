import { randomUUID } from "node:crypto";

import { beforeAll, describe, expect, it, onTestFinished } from "vitest";

import {
  address as pageAddress,
  attr,
  Browser,
  createConfirmedUser,
  makePlatformAdmin,
  signIn,
  sql,
  sqlRows,
  totp,
} from "./harness";

// P2-5 + P2-6 (Claude 22): who reads what the visitor forms stored, and the
// A14 fines rules, through the built Worker. Provider owners and managers
// read their own enquiries; demand and support are admin-at-aal2 only (A13).
// Rows are written directly as fixtures here (the submit path is covered in
// forms.test.ts) and removed in onTestFinished. SYNTHETIC DATA ONLY.

const ADMIN_PATHS = [
  "/admin/demand",
  "/admin/support",
  "/admin/support?status=closed",
];
const TAG = randomUUID().slice(0, 8);

async function stepUp(browser: Browser): Promise<void> {
  await browser.send("/sign-in/security-code?returnTo=%2Fadmin");
  const enrolled = await browser.send("/sign-in/security-code", {
    form: { intent: "enrol", returnTo: "/admin" },
  });
  const secret = attr(enrolled.body, "data-totp-secret");
  const factorId = /name="factorId" value="([^"]+)"/.exec(enrolled.body)?.[1];
  if (secret === undefined || factorId === undefined)
    throw new Error("no enrolment details");
  const verified = await browser.send("/sign-in/security-code", {
    form: {
      intent: "verify",
      factorId,
      code: totp(secret),
      returnTo: "/admin",
    },
  });
  if (verified.status !== 302) throw new Error("TOTP step-up failed");
}

/** An organisation with one live listing and an owner, plus a staff member. */
async function provider(label: string) {
  const owner = await createConfirmedUser(`${label}-owner`);
  const staff = await createConfirmedUser(`${label}-staff`);
  const org = randomUUID();
  const listing = randomUUID();
  sql(`
    insert into public.organisations(id, name) values ('${org}', 'Forms ${label} (synthetic)');
    insert into public.memberships(organisation_id, user_id, role, status) values
      ('${org}', '${owner.id}', 'owner', 'active'), ('${org}', '${staff.id}', 'staff', 'active');
    insert into public.listings(public_id, organisation_id, service_slug, display_name, description, metro, mode, status, provenance_kind, provenance_reference)
      values ('${listing}', '${org}', 'mobile-repair', 'Forms ${label} listing', 'Synthetic description', 'Gauteng', 'mobile', 'live', 'provider_application', 'synthetic-forms');`);
  onTestFinished(() => {
    sql(`
      do $$ declare consent_ids uuid[]; begin
        select array_agg(consent_id) into consent_ids from public.enquiries
          where listing_public_id = '${listing}';
        delete from public.enquiries where listing_public_id = '${listing}';
        delete from public.consents where id = any(consent_ids);
        delete from public.listings where public_id = '${listing}';
      end $$;`);
  });
  return { owner, staff, org, listing };
}

function enquiryFixture(listing: string, org: string, message: string) {
  const consent = randomUUID();
  sql(`
    insert into public.consents(id, purpose, notice_version, subject_email)
      values ('${consent}', 'enquiry_share_with_provider', 'privacy-2026-11-11', 'sender-${TAG}@example.test');
    insert into public.enquiries(listing_public_id, organisation_id, sender_name, sender_email, message, consent_id)
      values ('${listing}', '${org}', 'Sam Sender', 'sender-${TAG}@example.test', '${message}', '${consent}');`);
}

function demandFixture(address: string) {
  const consent = randomUUID();
  const id = randomUUID();
  sql(`
    insert into public.consents(id, purpose, notice_version, subject_email)
      values ('${consent}', 'demand_notify', 'privacy-2026-11-11', '${address}');
    insert into public.demand_requests(id, email, category_slug, province, consent_id, last_activity_at, expires_at)
      values ('${id}', '${address}', 'wash-and-detailing', 'limpopo', '${consent}', now(), now() + interval '12 months');`);
  onTestFinished(() => {
    sql(`
      delete from public.demand_requests where email = '${address}';
      delete from public.consents where subject_email = '${address}';`);
  });
  return id;
}

function supportFixture(address: string) {
  const id = randomUUID();
  sql(`insert into public.support_cases(id, email, topic, message)
    values ('${id}', '${address}', 'privacy_request', 'Synthetic support case ${TAG}');`);
  onTestFinished(() => {
    sql(`delete from public.support_cases where id = '${id}';`);
  });
  return id;
}

let admin: Browser;
let adminAal1: Browser;
let stranger: Browser;
beforeAll(async () => {
  const a = await createConfirmedUser("p25-admin");
  makePlatformAdmin(a.id);
  admin = await signIn(a.email);
  await stepUp(admin);
  const b = await createConfirmedUser("p25-admin-aal1");
  makePlatformAdmin(b.id);
  adminAal1 = await signIn(b.email);
  stranger = await signIn((await createConfirmedUser("p25-stranger")).email);
});

/** The same enquiry, sent from an account and with the D-103 details. */
function accountEnquiry(
  listing: string,
  org: string,
  sender: string,
  message: string,
): string {
  const id = randomUUID();
  const consent = randomUUID();
  sql(`
    insert into public.consents(id, purpose, notice_version, subject_email)
      values ('${consent}', 'enquiry_share_with_provider', 'privacy-2026-11-11', 'sender-${TAG}@example.test');
    insert into public.enquiries(id, listing_public_id, organisation_id, sender_name, sender_email, sender_user_id, message, consent_id, service_slug, car, timing)
      values ('${id}', '${listing}', '${org}', 'Thandi Synthetic', 'sender-${TAG}@example.test', '${sender}', '${message}', '${consent}', 'mobile-repair', '2019 Volkswagen Polo', 'this_week');`);
  return id;
}

describe("admin support replies", () => {
  it("encodes the reply address without injected recipients", async () => {
    const address = `?to=a%40example.test&bcc=b%40example.test&x=${TAG}@example.test`;
    const support = supportFixture(address);
    const detail = await admin.send(`/admin/support/${support}`);
    const href = `mailto:${encodeURIComponent(address).replaceAll("%40", "@")}`;
    expect(detail.status).toBe(200);
    expect(detail.body).toContain(`href="${href}"`);
    expect(detail.body).not.toContain('href="mailto:?to=');
  });
});

describe("customer enquiries (D-103)", () => {
  it("shows the sender their conversation and lets them answer and close it", async () => {
    const mine = await provider("customer-side");
    const sender = await createConfirmedUser("enq-customer");
    const id = accountEnquiry(
      mine.listing,
      mine.org,
      sender.id,
      `Synthetic customer question ${TAG}`,
    );
    const path = `/account/enquiries/${id}`;
    const [customer, owner] = await Promise.all([
      signIn(sender.email),
      signIn(mine.owner.email),
    ]);
    const list = await customer.send("/account/enquiries");
    expect(list.status).toBe(200);
    expect(list.headers.get("Cache-Control")).toBe("private, no-store");
    expect(list.body).toContain(`data-enquiry="${id}"`);
    expect(list.body).toContain("2019 Volkswagen Polo");
    expect(list.body).toContain("Waiting");

    const reply = await owner.send(`/my-business/enquiries/${id}`, {
      form: {
        intent: "reply",
        kind: "price_range",
        from: "850",
        to: "1400",
        body: "Synthetic: worn pads.",
      },
    });
    expect(reply.status).toBe(302);
    const answered = await customer.send("/account/enquiries");
    expect(answered.body).toContain("New reply");
    expect(answered.body).toContain("R\u00a0850 to R\u00a01\u00a0400");
    const talk = await customer.send(path);
    expect(talk.status).toBe(200);
    expect(talk.body).toContain("Synthetic: worn pads.");
    expect(talk.body).toContain("after they see the car");
    // Who at the business wrote it stays private.
    expect(talk.body).not.toContain(mine.owner.id);
    expect(talk.body).not.toContain(mine.owner.email);

    const short = await customer.send(path, {
      form: { intent: "reply", body: "x" },
    });
    expect(short.status).toBe(400);
    expect(short.body).toContain("Write 2 to 1000 characters.");
    const sent = await customer.send(path, {
      form: { intent: "reply", body: "Synthetic: Thursday at nine?" },
    });
    expect(sent.status).toBe(302);
    expect(sent.location).toBe(`${path}?sent=1`);
    expect((await owner.send("/my-business/enquiries")).body).toContain(
      "Synthetic: Thursday at nine?",
    );

    const forged = await customer.send(path, {
      form: { intent: "close" },
      csrf: false,
    });
    expect(forged.status).toBe(403);
    const closed = await customer.send(path, { form: { intent: "close" } });
    expect(closed.status).toBe(302);
    const after = await customer.send(path);
    expect(after.body).toContain("You closed it.");
    expect(after.body).not.toContain('name="body"');
    expect(
      (await customer.send("/account/enquiries?tab=closed")).body,
    ).toContain("Closed by you");
    const late = await customer.send(path, {
      form: { intent: "reply", body: "Too late" },
    });
    expect(late.status).toBe(409);
  });

  it("pages through tied times without losing or repeating one", async () => {
    const mine = await provider("customer-paged");
    const sender = await createConfirmedUser("enq-paged");
    const ids = Array.from({ length: 23 }, () =>
      accountEnquiry(mine.listing, mine.org, sender.id, "Synthetic paged ask"),
    );
    sql(
      `update public.enquiries set last_activity_at = (select max(created_at) from public.enquiries where listing_public_id = '${mine.listing}') where listing_public_id = '${mine.listing}'`,
    );
    const customer = await signIn(sender.email);
    const seen: string[] = [];
    let path = "/account/enquiries";
    for (const size of [20, 3]) {
      const page = await customer.send(path);
      const batch = [
        ...page.body.matchAll(/data-enquiry="([0-9a-f-]{36})"/g),
      ].map((m) => m[1] ?? "");
      expect(batch).toHaveLength(size);
      seen.push(...batch);
      path = (
        /href="([^"]*before=[^"]+)"/.exec(page.body)?.[1] ?? ""
      ).replaceAll("&amp;", "&");
    }
    expect(path).toBe("");
    expect(new Set(seen)).toEqual(new Set(ids));
  });

  it("belongs to the sender alone", async () => {
    const mine = await provider("customer-private");
    const sender = await createConfirmedUser("enq-private");
    const id = accountEnquiry(
      mine.listing,
      mine.org,
      sender.id,
      `Synthetic private question ${TAG}`,
    );
    const path = `/account/enquiries/${id}`;
    // Not another customer, not an admin, and not even the business: it has
    // its own page for this.
    for (const b of [stranger, admin, await signIn(mine.owner.email)]) {
      expect((await b.send("/account/enquiries")).body).not.toContain(id);
      for (const page of [path, `${path}/sent`])
        expect((await b.send(page)).status).toBe(404);
      for (const form of <Record<string, string>[]>[
        { intent: "reply", body: "Not allowed" },
        { intent: "close" },
      ])
        expect((await b.send(path, { form })).status).toBe(403);
    }
    expect(
      sqlRows(
        `select state || (select count(*) from public.enquiry_messages where enquiry_id = '${id}') from public.enquiries where id = '${id}'`,
      ),
    ).toEqual(["business0"]);
    const visitor = await new Browser().send(path);
    expect(visitor.status).toBe(302);
    expect(visitor.location).toBe(
      `/sign-in?returnTo=${encodeURIComponent(path)}`,
    );
    const customer = await signIn(sender.email);
    expect((await customer.send("/account/enquiries/nope")).status).toBe(404);
    expect(
      (await customer.send("/account/enquiries?before=invalid")).status,
    ).toBe(404);
  });
});

describe("provider enquiries inbox", () => {
  it("paginates tied enquiry timestamps without losing older messages or tenant isolation", async () => {
    const mine = await provider("paged-inbox");
    const other = await provider("paged-other");
    enquiryFixture(other.listing, other.org, "Synthetic hidden tenant enquiry");
    const ids = sqlRows(`with c as (
      insert into public.consents(purpose, notice_version, subject_email)
      select 'enquiry_share_with_provider','privacy-2026-11-11','inbox-${TAG}@example.test'
      from generate_series(1,61) returning id)
      insert into public.enquiries(id, listing_public_id, organisation_id, sender_name, sender_email, message, consent_id, created_at, last_activity_at)
      select c.id,'${mine.listing}','${mine.org}','Synthetic Sender','inbox-${TAG}@example.test',
      'Synthetic paged enquiry',c.id,timestamptz '2026-11-01 12:00:00.123456+00',timestamptz '2026-11-01 12:00:00.123456+00' from c returning id`);
    const b = await signIn(mine.owner.email);
    let path: string | null = "/my-business/enquiries";
    const seen: string[] = [];
    for (let pages = 0; path !== null; pages++) {
      expect(pages).toBeLessThan(4);
      const page = await b.send(path);
      expect(page.status).toBe(200);
      expect(page.headers.get("Cache-Control")).toBe("private, no-store");
      expect(page.body).not.toContain("Synthetic hidden tenant enquiry");
      const batch = [
        ...page.body.matchAll(/data-enquiry="([0-9a-f-]{36})"/g),
      ].map((m) => m[1] ?? "");
      expect(batch.length).toBeLessThanOrEqual(50);
      seen.push(...batch);
      const tag = /<a\b[^>]*\bdata-enquiries-older\b[^>]*>/.exec(
        page.body,
      )?.[0];
      const next =
        tag === undefined ? undefined : /href="([^"]+)"/.exec(tag)?.[1];
      path = next === undefined ? null : next.replaceAll("&amp;", "&");
    }
    expect(seen).toHaveLength(61);
    expect(new Set(seen)).toEqual(new Set(ids));
    expect((await b.send("/my-business/enquiries?before=invalid")).status).toBe(
      404,
    );
  });

  it("shows an owner their own enquiries without the sender's email, and nobody else's", async () => {
    const mine = await provider("mine");
    const theirs = await provider("theirs");
    const sender = await createConfirmedUser("enq-sender");
    const id = accountEnquiry(
      mine.listing,
      mine.org,
      sender.id,
      `Synthetic enquiry for mine ${TAG}`,
    );
    const hidden = accountEnquiry(
      theirs.listing,
      theirs.org,
      sender.id,
      `Synthetic enquiry for theirs ${TAG}`,
    );

    const owner = await signIn(mine.owner.email);
    expect((await owner.send("/my-business")).body).toContain(
      "1 enquiry is waiting for your reply.",
    );
    const inbox = await owner.send("/my-business/enquiries");
    const detail = await owner.send(`/my-business/enquiries/${id}`);
    for (const page of [inbox, detail]) {
      expect(page.status).toBe(200);
      expect(page.headers.get("Cache-Control")).toBe("private, no-store");
      expect(page.body).toContain(`Synthetic enquiry for mine ${TAG}`);
      expect(page.body).toContain("Thandi S.");
      expect(page.body).toContain("2019 Volkswagen Polo");
      expect(page.body).not.toContain(`Synthetic enquiry for theirs ${TAG}`);
      expect(page.body).not.toContain(`sender-${TAG}@example.test`);
      expect(page.body).not.toContain(sender.id);
    }
    expect((await owner.send(`/my-business/enquiries/${hidden}`)).status).toBe(
      404,
    );
    expect((await owner.send("/my-business/enquiries/nope")).status).toBe(404);

    // Staff help run the business but don't read or answer customers'
    // messages, and neither does an admin or the sender through these pages.
    for (const email of [mine.staff.email, sender.email]) {
      const b = await signIn(email);
      expect((await b.send("/my-business/enquiries")).body).not.toContain(id);
      expect((await b.send(`/my-business/enquiries/${id}`)).status).toBe(404);
      const forced = await b.send(`/my-business/enquiries/${id}`, {
        form: { intent: "reply", kind: "message", body: "Not allowed" },
      });
      expect(forced.status).toBe(403);
    }
    expect((await admin.send(`/my-business/enquiries/${id}`)).status).toBe(404);
    expect(
      sqlRows(
        `select id from public.enquiry_messages where enquiry_id = '${id}'`,
      ),
    ).toHaveLength(0);

    const out = await new Browser().send(`/my-business/enquiries/${id}`);
    expect(out.status).toBe(302);
    expect(out.location).toContain(
      encodeURIComponent(`/my-business/enquiries/${id}`),
    );
  });

  it("sends a price range, moves the enquiry along, and closes it", async () => {
    const mine = await provider("reply");
    const sender = await createConfirmedUser("enq-reply");
    const id = accountEnquiry(
      mine.listing,
      mine.org,
      sender.id,
      "Synthetic brakes squeal",
    );
    const owner = await signIn(mine.owner.email);
    const path = `/my-business/enquiries/${id}`;
    await owner.send(path);

    // Refused in words, with what they typed kept.
    const wrong = await owner.send(path, {
      form: {
        intent: "reply",
        kind: "price_range",
        from: "1400",
        to: "850",
        body: "Synthetic kept words",
      },
    });
    expect(wrong.status).toBe(400);
    expect(wrong.body).toContain("the same as the first amount, or more");
    expect(wrong.body).toContain("Synthetic kept words");
    expect(wrong.body).toContain('value="1400"');

    const sent = await owner.send(path, {
      form: {
        intent: "reply",
        kind: "price_range",
        from: "R 850",
        to: "1 400",
        body: "Synthetic: sounds like worn pads.",
      },
    });
    expect(sent.status).toBe(302);
    expect(sent.location).toBe(`${path}?sent=1`);
    expect(
      sqlRows(
        `select side || kind || price_from_cents || '-' || price_to_cents from public.enquiry_messages where enquiry_id = '${id}'`,
      ),
    ).toEqual(["businessprice_range85000-140000"]);
    const after = await owner.send(path);
    expect(after.body).toContain("R\u00a0850 to R\u00a01\u00a0400");
    expect((await owner.send("/my-business/enquiries")).body).not.toContain(id);
    expect(
      (await owner.send("/my-business/enquiries?tab=replied")).body,
    ).toContain(id);

    // "We can't help" closes it, and nothing can be added after that.
    const declined = await owner.send(path, {
      form: {
        intent: "reply",
        kind: "decline",
        // Prices left in the hidden boxes are ignored.
        from: "850",
        to: "1400",
        body: "Synthetic: we are full this month.",
      },
    });
    expect(declined.status).toBe(302);
    const closed = await owner.send(path);
    expect(closed.body).toContain("This enquiry is closed.");
    expect(closed.body).not.toContain('name="body"');
    expect(
      (await owner.send("/my-business/enquiries?tab=closed")).body,
    ).toContain(id);
    const late = await owner.send(path, {
      form: { intent: "reply", kind: "message", body: "Too late" },
    });
    expect(late.status).toBe(409);
    expect(late.body).toContain("already closed");
  });

  it("never shows the email of a sender without a display name", async () => {
    const mine = await provider("noname");
    const sender = await createConfirmedUser("enq-noname");
    const id = accountEnquiry(
      mine.listing,
      mine.org,
      sender.id,
      "Synthetic unnamed question",
    );
    sql(
      `update public.enquiries set sender_name = sender_email where id = '${id}'`,
    );
    const owner = await signIn(mine.owner.email);
    for (const path of [
      "/my-business/enquiries",
      `/my-business/enquiries/${id}`,
    ]) {
      const page = await owner.send(path);
      expect(page.body).toContain("CarworX customer");
      expect(page.body).not.toContain(`sender-${TAG}`);
    }
  });

  it("lets a manager answer, asks for two-step sign-in when the business does, and refuses a missing CSRF token", async () => {
    const mine = await provider("manager");
    const boss = await createConfirmedUser("enq-manager");
    const sender = await createConfirmedUser("enq-manager-s");
    sql(
      `insert into public.memberships(organisation_id, user_id, role, status) values ('${mine.org}', '${boss.id}', 'manager', 'active')`,
    );
    const id = accountEnquiry(
      mine.listing,
      mine.org,
      sender.id,
      "Synthetic manager question",
    );
    const path = `/my-business/enquiries/${id}`;
    const b = await signIn(boss.email);
    expect((await b.send(path)).status).toBe(200);
    // 1,000 characters as the browser counts them, 1,001 as it sends them.
    const body = `${"a".repeat(499)}\r\n${"b".repeat(500)}`;
    const form = { intent: "reply", kind: "message", body };
    expect((await b.send(path, { form, csrf: false })).status).toBe(403);
    expect((await b.send(path, { form })).status).toBe(302);

    sql(
      `update public.organisations set team_mfa_policy = 'managers' where id = '${mine.org}'`,
    );
    const inbox = await b.send("/my-business/enquiries?tab=replied");
    expect(inbox.body).toContain("Finish two-step sign-in");
    expect(inbox.body).not.toContain(id);
    const step = await b.send(path);
    expect(step.status).toBe(302);
    expect(step.location).toBe(
      `/sign-in/security-code?returnTo=${encodeURIComponent(path)}`,
    );
    const late = await b.send(path, { form });
    expect(late.location).toBe(step.location);
    expect(
      sqlRows(
        `select id from public.enquiry_messages where enquiry_id = '${id}'`,
      ),
    ).toHaveLength(1);
  });

  it("explains an enquiry from before accounts, and lets the business close it", async () => {
    const mine = await provider("old");
    enquiryFixture(mine.listing, mine.org, "Synthetic old enquiry");
    const id =
      sqlRows(
        `select id from public.enquiries where listing_public_id = '${mine.listing}'`,
      )[0] ?? "";
    const owner = await signIn(mine.owner.email);
    const path = `/my-business/enquiries/${id}`;
    await owner.send(path);
    const refused = await owner.send(path, {
      form: { intent: "reply", kind: "message", body: "Synthetic question" },
    });
    expect(refused.status).toBe(409);
    expect(refused.body).toContain("reply can&#x27;t reach them");
    const closed = await owner.send(path, { form: { intent: "close" } });
    expect(closed.status).toBe(302);
    expect((await owner.send(path)).body).toContain("This enquiry is closed.");
  });
});

describe("admin demand and support (A13: aal2 only)", () => {
  it("every new admin route is 404 to non-admins and sends aal1 admins to MFA", async () => {
    for (const path of ADMIN_PATHS) {
      expect((await stranger.send(path)).status).toBe(404);
      const step = await adminAal1.send(path);
      expect(step.status).toBe(302);
      expect(step.location).toMatch(/^\/sign-in\/security-code\?returnTo=/);
    }
    expect((await new Browser().send("/admin/demand")).status).toBe(302);
  });

  it("an aal2 admin reads demand and withdraws one; aal1 can't post", async () => {
    const address = `demand-${TAG}-${randomUUID().slice(0, 6)}@example.test`;
    const id = demandFixture(address);
    const page = await admin.send("/admin/demand");
    expect(page.status).toBe(200);
    expect(page.headers.get("Cache-Control")).toBe("private, no-store");
    expect(page.body).toContain(address);
    expect(page.body).toContain("Limpopo");

    await adminAal1.send("/admin");
    const blocked = await adminAal1.send("/admin/demand", { form: { id } });
    expect(blocked.status).toBe(302);
    expect(
      sqlRows(`select count(*) from public.demand_requests where id = '${id}'`),
    ).toEqual(["1"]);

    const done = await admin.send("/admin/demand", { form: { id } });
    expect(done.status).toBe(302);
    expect(done.location).toBe("/admin/demand?withdrawn=1");
    expect(
      sqlRows(`select count(*) from public.demand_requests where id = '${id}'`),
    ).toEqual(["0"]);
    expect(
      sqlRows(
        `select count(*) from public.consents where subject_email = '${address}' and withdrawn_at is not null`,
      ),
    ).toEqual(["1"]);
    expect((await admin.send("/admin/demand")).body).not.toContain(address);
  });

  it("demand never shows on a provider or public page", async () => {
    const address = `demand-hidden-${TAG}@example.test`;
    demandFixture(address);
    const mine = await provider("demand-hidden");
    const owner = await signIn(mine.owner.email);
    for (const path of [
      "/my-business",
      `/business/${pageAddress(mine.listing)}`,
      "/",
    ])
      expect((await owner.send(path)).body).not.toContain(address);
  });

  it("an aal2 admin reads and closes a support case", async () => {
    const address = `support-${TAG}@example.test`;
    const id = supportFixture(address);
    const list = await admin.send("/admin/support");
    expect(list.body).toContain(`/admin/support/${id}`);
    const detail = await admin.send(`/admin/support/${id}`);
    expect(detail.body).toContain(`Synthetic support case ${TAG}`);
    expect(detail.body).toContain('data-case-status="open"');
    const short = await admin.send(`/admin/support/${id}`, {
      form: { note: "no" },
    });
    expect(short.status).toBe(400);
    const closed = await admin.send(`/admin/support/${id}`, {
      form: { note: "Synthetic: replied by email." },
    });
    expect(closed.status).toBe(302);
    expect((await admin.send(`/admin/support/${id}`)).body).toContain(
      'data-case-status="closed"',
    );
    const again = await admin.send(`/admin/support/${id}`, {
      form: { note: "Synthetic: second close." },
    });
    expect(again.status).toBe(400);
    expect(again.body).toContain('data-problem="case_not_open"');
  });
});

describe("A14: no ID-number field anywhere; fines copy", () => {
  // Any form control whose name, id, autocomplete or nearby label suggests an
  // ID, licence or registration number, or that takes exactly 13 digits.
  const SUSPECT =
    /<(?:input|select|textarea)\b[^>]*(?:(?:name|id|autocomplete|aria-label|placeholder)="[^"]*(?:id[_-]?n(?:o|um)|identity|sa-?id|licen[cs]e|registration|\bvin\b)[^"]*"|pattern="[^"]*13[^"]*"|maxlength="13"|minlength="13")/i;
  const LABEL =
    /<label\b[^>]*>[^<]*(?:ID number|identity number|licence number|registration number)/i;

  it("no page a visitor or provider can open has such a field", async () => {
    const owner = await signIn((await createConfirmedUser("p26-scan")).email);
    const anon = new Browser();
    const pages = [
      [anon, "/"],
      [anon, "/fines"],
      [anon, "/support"],
      [anon, "/notify-me"],
      [anon, "/business/ca7c1000-0000-4000-8000-000000000001"],
      [anon, "/services/wash-and-detailing"],
      [anon, "/sign-up"],
      [anon, "/sign-in"],
      [owner, "/my-business"],
      [owner, "/list-your-business"],
      [owner, "/account"],
    ] as const;
    for (const [browser, path] of pages) {
      const reply = await browser.send(path);
      expect(reply.status, path).toBeLessThan(500);
      expect(SUSPECT.test(reply.body), path).toBe(false);
      expect(LABEL.test(reply.body), path).toBe(false);
    }
  });

  it("the scan does catch an ID field (self-check)", () => {
    expect(SUSPECT.test('<input name="id_number" />')).toBe(true);
    expect(SUSPECT.test('<input name="x" maxlength="13" />')).toBe(true);
    expect(LABEL.test("<label for=x>Your ID number</label>")).toBe(true);
  });

  it("/fines sends visitors to the landing's fines band", async () => {
    const reply = await new Browser().send("/fines");
    expect(reply.status).toBe(302);
    expect(reply.location).toBe("/#fines");
  });
});
