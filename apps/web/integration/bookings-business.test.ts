import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  Browser,
  createConfirmedUser,
  createOrganisation,
  signIn,
  sql,
  sqlRows,
  workerEnv,
} from "./harness";

// B3: a business sets up bookings and handles them, through the built Worker
// with real sign-ins, RLS and booking functions. Payment itself comes with
// B5, so a paid booking is made with the money lane's own function here.
// SYNTHETIC DATA ONLY.

/** Two to four weeks ahead, never a public holiday: 09:00 in South Africa. */
const slot = (offset = 0) =>
  sqlRows(`select to_char((d::date + time '09:00') at time zone 'Africa/Johannesburg' at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
    from generate_series(current_date + 14, current_date + 40, interval '1 day') d
    where not private.is_public_holiday(d::date) and extract(isodow from d) between 1 and 5
    order by d offset ${String(offset)} limit 1`)[0] ?? "";

let owner: { id: string; email: string };
let staff: { id: string; email: string };
let manager: { id: string; email: string };
let customer: { id: string; email: string };
let stranger: { id: string; email: string };
let org = "";
let listing = "";
let staffMember = "";
let ownerBrowser: Browser;

const SETUP = "/my-business/bookings/setup";

async function save(form: Record<string, string>) {
  const reply = await ownerBrowser.send(SETUP, {
    form: { org, id: "", ...form },
  });
  return reply;
}

/** A customer's request, as the customer screens (B4) will send it. */
function request(offer: string, at: string): string {
  return (
    sqlRows(`with claims as materialized (select set_config('request.jwt.claims',
        '{"sub":"${customer.id}","role":"authenticated","aal":"aal1"}', true))
      select private.request_booking('${offer}', '${at}', 'Blue hatchback (synthetic)') from claims`)[0] ??
    ""
  );
}
function pay(booking: string) {
  const attempt = randomUUID();
  sql(`insert into private.payment_attempts(id, hold_id, booking_id, organisation_id, amount_minor, subaccount, hold_expires_at, state)
      select '${attempt}', hold_id, id, organisation_id, amount_minor, 'ACCT_synthetic1', now() + interval '10 minutes', 'paid'
      from public.bookings where id = '${booking}';
    select private.confirm_paid(hold_id, '${attempt}') from public.bookings where id = '${booking}'`);
}
const member = (business: string, user: string, role: string) => {
  sql(
    `insert into public.memberships(organisation_id, user_id, role, status) values ('${business}', '${user}', '${role}', 'active')`,
  );
};
const stateOf = (booking: string) =>
  sqlRows(`select state from public.bookings where id = '${booking}'`)[0];
const act = (path: string, form: Record<string, string>, who = ownerBrowser) =>
  who.send(path, { form });

beforeAll(async () => {
  [owner, staff, manager, customer, stranger] = await Promise.all([
    createConfirmedUser("bk-owner"),
    createConfirmedUser("bk-staff"),
    createConfirmedUser("bk-manager"),
    createConfirmedUser("bk-customer"),
    createConfirmedUser("bk-stranger"),
  ]);
  org = await createOrganisation("Booking screens");
  member(org, owner.id, "owner");
  member(org, staff.id, "staff");
  member(org, manager.id, "manager");
  const other = await createOrganisation("Booking stranger");
  member(other, stranger.id, "owner");
  const source = randomUUID();
  const branch = randomUUID();
  listing = randomUUID();
  sql(`insert into public.coordinate_sources(id, organisation_id, source_kind, licence_note) values ('${source}', '${org}', 'provider_supplied', 'Synthetic');
    insert into public.branches(public_id, organisation_id, name, public_address, public_latitude, public_longitude, coordinate_source_id)
      values ('${branch}', '${org}', 'Workshop', '1 Synthetic Road', -26.1, 28.0, '${source}');
    insert into public.listings(public_id, organisation_id, branch_public_id, service_slug, display_name, description, metro, mode, status, provenance_kind, provenance_reference)
      values ('${listing}', '${org}', '${branch}', 'mobile-repair', 'Booking screens (synthetic)', 'Synthetic', 'Gauteng', 'both', 'live', 'admin_import', 'synthetic-b3');
    insert into public.profiles(id, display_name) values ('${customer.id}', 'Cara Customer') on conflict (id) do update set display_name = excluded.display_name`);
  staffMember =
    sqlRows(
      `select id from public.memberships where organisation_id = '${org}' and user_id = '${staff.id}'`,
    )[0] ?? "";
  ownerBrowser = await signIn(owner.email);
});

afterAll(() => {
  // Other files count the live listings on the public pages.
  sql(
    `update public.listings set status = 'suspended' where organisation_id = '${org}'`,
  );
});

describe("B3 business booking screens", () => {
  let offer = "";
  let quoted = "";

  it("sets up a service, a bay, hours, a day off and travel", async () => {
    const empty = await ownerBrowser.send("/my-business/bookings");
    expect(empty.status).toBe(200);
    expect(empty.headers.get("Cache-Control")).toBe("private, no-store");
    expect(empty.body).toContain("Customers can&#x27;t book you yet");

    const service = {
      intent: "offer",
      listing,
      name: "Minor service",
      pricing: "fixed",
      price: "R 1 250",
      duration: "60",
      buffer: "0",
      kind: "bay",
      active: "yes",
    };
    expect((await save({ ...service, price: "" })).status).toBe(400);
    expect((await save(service)).status).toBe(302);
    expect(
      (await save({ ...service, name: "Repair", pricing: "quote", price: "" }))
        .status,
    ).toBe(302);
    const offers = sqlRows(
      `select id from public.service_offers where organisation_id = '${org}' order by pricing`,
    );
    [offer = "", quoted = ""] = offers;
    expect(
      sqlRows(
        `select price_minor from public.service_offers where id = '${offer}'`,
      ),
    ).toEqual(["125000"]);
    expect((await ownerBrowser.send(SETUP)).body).toContain(
      "Minor service can&#x27;t be booked yet.",
    );

    expect(
      (
        await save({
          intent: "resource",
          name: "Bay 1",
          kind: "bay",
          capacity: "1",
        })
      ).status,
    ).toBe(302);
    const [bay = ""] = sqlRows(
      `select id from public.resources where organisation_id = '${org}'`,
    );
    const week: Record<string, string> = {};
    for (let d = 1; d <= 7; d++) {
      if (d <= 5) week[`open-${String(d)}`] = "on";
      week[`opens-${String(d)}`] = "08:00";
      week[`closes-${String(d)}`] = "17:00";
    }
    const wrong = await save({
      intent: "hours",
      id: bay,
      ...week,
      "closes-1": "07:00",
    });
    expect(wrong.status).toBe(400);
    expect(wrong.body).toContain("closing time must be after opening time");
    expect((await save({ intent: "hours", id: bay, ...week })).status).toBe(
      302,
    );
    expect((await ownerBrowser.send(SETUP)).body).not.toContain(
      "be booked yet",
    );

    const day = slot(3).slice(0, 10);
    const closure = { intent: "closure", id: bay, reason: "Stock count" };
    expect(
      (await save({ ...closure, from: `${day}T17:00`, to: `${day}T08:00` }))
        .status,
    ).toBe(400);
    expect(
      (await save({ ...closure, from: `${day}T08:00`, to: `${day}T17:00` }))
        .status,
    ).toBe(302);
    const page = (await ownerBrowser.send(SETUP)).body;
    expect(page).toContain("Stock count");
    const [closed = "", from] = (
      sqlRows(
        `select id || ' ' || to_char(lower(during) at time zone 'UTC', 'HH24:MI') from public.resource_closures where organisation_id = '${org}'`,
      )[0] ?? ""
    ).split(" ");
    expect(from).toBe("06:00");
    expect((await save({ intent: "remove-closure", id: closed })).status).toBe(
      302,
    );

    expect(
      (
        await save({
          intent: "band",
          listing,
          km: "15",
          minutes: "20",
          charge: "150",
        })
      ).status,
    ).toBe(302);
    expect((await ownerBrowser.send(SETUP)).body).toContain("Up to 15 km");
  });

  it("accepts, assigns, moves and cancels a booking", async () => {
    const booking = request(offer, slot());
    const path = `/my-business/bookings/${booking}`;
    const list = await ownerBrowser.send("/my-business/bookings");
    expect(list.body).toContain(`data-booking="${booking}"`);
    expect(list.body).toContain("Cara C.");
    expect((await ownerBrowser.send("/my-business")).body).toContain(
      "1 booking is waiting for your answer.",
    );
    const page = await ownerBrowser.send(path);
    expect(page.status).toBe(200);
    expect(page.body).toContain("Blue hatchback (synthetic)");
    expect(page.body).not.toContain(customer.email);

    expect((await act(path, { intent: "accept" })).location).toContain(
      "done=accept",
    );
    expect(stateOf(booking)).toBe("awaiting_payment");
    const twice = await act(path, { intent: "accept" });
    expect(twice.status).toBe(409);
    expect(twice.body).toContain("This can&#x27;t be done any more");
    pay(booking);

    expect((await act(path, { intent: "complete" })).body).toContain(
      "This job hasn&#x27;t started yet.",
    );
    expect(
      (await act(path, { intent: "assign", member: staffMember })).status,
    ).toBe(302);
    const staffBrowser = await signIn(staff.email);
    const jobs = await staffBrowser.send("/my-business/jobs");
    expect(jobs.body).toContain("Minor service");
    expect((await staffBrowser.send("/my-business")).body).toContain(
      "/my-business/jobs",
    );

    const next = slot(1);
    const day = next.slice(0, 10);
    const times = await ownerBrowser.send(`${path}?day=${day}`);
    const iso = new Date(next).toISOString();
    expect(times.body).toContain(`value="${iso}"`);
    expect((await act(path, { intent: "move", starts: iso })).status).toBe(302);
    expect(
      sqlRows(
        `select lower(during) = '${next}' from public.bookings where id = '${booking}'`,
      ),
    ).toEqual(["t"]);

    const extra = await act(path, { intent: "extra" });
    expect(extra.location).toMatch(/^\/my-business\/quotes\/[0-9a-f-]{36}$/);

    expect(
      (await act(path, { intent: "cancel", reason: "Synthetic" })).status,
    ).toBe(302);
    expect(stateOf(booking)).toBe("cancelled");
    expect(
      (await ownerBrowser.send("/my-business/bookings?tab=past")).body,
    ).toContain(`data-booking="${booking}"`);
  });

  it("declines a request", async () => {
    const booking = request(offer, slot(5));
    const path = `/my-business/bookings/${booking}`;
    expect((await act(path, { intent: "decline" })).status).toBe(302);
    expect(stateOf(booking)).toBe("declined");
  });

  it("sends a quote, then a second version that replaces it", async () => {
    const [quote = ""] =
      sqlRows(`with claims as materialized (select set_config('request.jwt.claims',
        '{"sub":"${customer.id}","role":"authenticated","aal":"aal1"}', true))
      select private.request_quote('${quoted}', 'Grinding noise (synthetic)') from claims`);
    const path = `/my-business/quotes/${quote}`;
    expect(
      (await ownerBrowser.send("/my-business/bookings?tab=quotes")).body,
    ).toContain(path);
    const form = {
      "label-0": "Brake pads",
      "amount-0": "1200",
      "label-1": "Labour",
      "amount-1": "450.50",
      duration: "90",
      days: "7",
    };
    expect((await act(path, { ...form, "amount-1": "" })).status).toBe(400);
    expect((await act(path, form)).status).toBe(302);
    expect((await act(path, { ...form, "amount-1": "400" })).status).toBe(302);
    const page = (await ownerBrowser.send(path)).body;
    expect(page).toContain("Grinding noise (synthetic)");
    expect(page).toContain("Replaced");
    expect(page).toContain("R\u00a01\u00a0600");
  });

  it("turns a quote request down", async () => {
    const [quote = ""] =
      sqlRows(`with claims as materialized (select set_config('request.jwt.claims',
        '{"sub":"${customer.id}","role":"authenticated","aal":"aal1"}', true))
      select private.request_quote('${quoted}', 'Squeaky door (synthetic)') from claims`);
    const path = `/my-business/quotes/${quote}`;
    expect((await ownerBrowser.send(path)).body).toContain(
      "Turn this request down",
    );
    expect((await act(path, { intent: "decline" })).status).toBe(302);
    expect((await ownerBrowser.send(path)).body).toContain(
      "Your business turned this request down.",
    );
  });

  it("turns an enquiry into a formal quote the customer can open", async () => {
    const enquiry = randomUUID();
    const consent = randomUUID();
    sql(`insert into public.consents(id, purpose, notice_version, subject_email) values ('${consent}', 'enquiry_share_with_provider', 'test', '${customer.email}');
      insert into public.enquiries(id, listing_public_id, organisation_id, sender_name, sender_email, message, consent_id, sender_user_id)
        values ('${enquiry}', '${listing}', '${org}', 'Cara Customer', '${customer.email}', 'Grinding brakes (synthetic)', '${consent}', '${customer.id}')`);
    const path = `/my-business/enquiries/${enquiry}`;
    expect((await ownerBrowser.send(path)).body).toContain(
      "Start a formal quote",
    );
    expect((await act(path, { intent: "quote", offer: "x" })).status).toBe(400);
    const started = await act(path, { intent: "quote", offer: quoted });
    expect(started.status).toBe(302);
    const quote = started.location ?? "";
    expect(quote).toMatch(/^\/my-business\/quotes\/[0-9a-f-]{36}$/);

    const customerBrowser = await signIn(customer.email);
    const theirs = `/account/enquiries/${enquiry}`;
    const open = `/account/quotes/${quote.split("/").pop() ?? ""}`;
    expect((await customerBrowser.send(theirs)).body).not.toContain(open);
    expect((await customerBrowser.send(open)).status).toBe(404);
    const sent = await act(quote, {
      "label-0": "Brake pads",
      "amount-0": "1200",
      duration: "90",
      days: "7",
    });
    expect(sent.status).toBe(302);
    expect((await customerBrowser.send(theirs)).body).toContain(open);
    expect((await customerBrowser.send(open)).status).toBe(200);
    expect((await ownerBrowser.send(path)).body).toContain("Open the quote");
  });

  it("shows earnings and history to owners, not to staff or strangers", async () => {
    const booking = request(offer, slot(9));
    await act(`/my-business/bookings/${booking}`, { intent: "accept" });
    pay(booking);
    sql(
      `update public.bookings set state = 'completed', completed_at = now() where id = '${booking}'`,
    );
    const page = await ownerBrowser.send("/my-business/earnings?period=week");
    expect(page.status).toBe(200);
    expect(page.body).toContain("Earned on CarworX, all time");
    expect(page.body).toContain("These are test payments");
    expect((await ownerBrowser.send("/my-business")).body).toContain(
      "Earned, past month",
    );
    const to = slot(9).slice(0, 10);
    const period = `from=${new Date().toISOString().slice(0, 10)}&to=${to}`;
    const history = await ownerBrowser.send(`/my-business/history?${period}`);
    expect(history.body).toContain(`data-booking="${booking}"`);
    expect(
      (
        await ownerBrowser.send(
          `/my-business/history?${period}&status=declined`,
        )
      ).body,
    ).not.toContain(booking);
    const csv = await ownerBrowser.send(
      `/my-business/history/bookings.csv?${period}`,
    );
    expect(csv.status).toBe(200);
    expect(csv.body).toContain("Cara Customer");
    expect(
      (await ownerBrowser.send(`/my-business/bookings/${booking}`)).body,
    ).toContain("Accepted by your business");

    for (const who of [staff, stranger, customer]) {
      const browser = await signIn(who.email);
      for (const path of ["earnings", "history"]) {
        const reply = await browser.send(`/my-business/${path}?org=${org}`);
        expect(reply.status).toBe(404);
      }
      const file = await browser.send(
        `/my-business/history/bookings.csv?org=${org}`,
      );
      expect(file.status).toBe(404);
    }
  });

  it("keeps staff, other businesses and customers out", async () => {
    const booking = request(offer, slot(6));
    const path = `/my-business/bookings/${booking}`;
    for (const who of [staff, stranger, customer]) {
      const browser = await signIn(who.email);
      expect((await browser.send(path)).status).toBe(404);
      const reply = await act(path, { intent: "accept" }, browser);
      expect(reply.status).toBe(403);
      expect((await browser.send("/my-business/bookings")).body).not.toContain(
        booking,
      );
      const setup = await act(
        SETUP,
        {
          org,
          id: "",
          intent: "resource",
          name: "Sneaky",
          kind: "bay",
          capacity: "1",
        },
        browser,
      );
      expect(setup.status).toBe(403);
    }
    expect(stateOf(booking)).toBe("requested");
    const signedOut = await new Browser().send(path);
    expect(signedOut.status).toBe(302);
    expect(signedOut.location).toContain("/sign-in");
  });

  it("asks for two-step sign-in when the business requires it", async () => {
    const boss = await signIn(manager.email);
    expect((await boss.send("/my-business/bookings")).body).toContain(
      "Cara C.",
    );
    sql(
      `update public.organisations set team_mfa_policy = 'everyone' where id = '${org}'`,
    );
    try {
      const list = await boss.send("/my-business/bookings");
      expect(list.body).toContain("Finish two-step sign-in");
      expect(list.body).not.toContain("Cara C.");
      expect((await boss.send(SETUP)).location).toContain(
        "/sign-in/security-code",
      );
      expect(
        (
          await act(
            SETUP,
            {
              org,
              id: "",
              intent: "resource",
              name: "Bay 2",
              kind: "bay",
              capacity: "1",
            },
            boss,
          )
        ).location,
      ).toContain("/sign-in/security-code");
      expect(
        sqlRows(
          `select id from public.resources where organisation_id = '${org}' and name = 'Bay 2'`,
        ),
      ).toEqual([]);
    } finally {
      sql(
        `update public.organisations set team_mfa_policy = 'optional' where id = '${org}'`,
      );
    }
  });

  it("isn't there on the live site", async () => {
    const live = new Browser({
      ...workerEnv,
      CARWORX_ENV: "production",
      APP_ORIGIN: workerEnv.APP_ORIGIN,
    });
    for (const [k, v] of ownerBrowser.jar) live.jar.set(k, v);
    for (const path of [
      "/my-business/bookings",
      SETUP,
      "/my-business/jobs",
      "/my-business/earnings",
      "/my-business/history",
    ])
      expect((await live.send(path)).status).not.toBe(200);
  });
});
