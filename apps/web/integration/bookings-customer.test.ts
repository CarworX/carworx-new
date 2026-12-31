import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  Browser,
  createConfirmedUser,
  createOrganisation,
  signIn,
  sql,
  sqlRows,
  stack,
  workerEnv,
} from "./harness";

// B4: a customer books, approves a quote, moves and cancels, through the
// built Worker with real sign-ins, RLS and booking functions. A payment is
// made with the money lane's own functions until checkout (B5).
// SYNTHETIC DATA ONLY.

/** 09:00 (or another hour) on the n-th weekday from two weeks ahead. */
const slot = (offset = 0, hour = "09:00") =>
  new Date(
    sqlRows(`select to_char((d::date + time '${hour}') at time zone 'Africa/Johannesburg' at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
    from generate_series(current_date + 14, current_date + 40, interval '1 day') d
    where not private.is_public_holiday(d::date) and extract(isodow from d) between 1 and 5
    order by d offset ${String(offset)} limit 1`)[0] ?? "",
  ).toISOString();

let owner: { id: string; email: string };
let customer: { id: string; email: string };
let other: { id: string; email: string };
let me: Browser;
let business: Browser;
const listing = randomUUID();
const quiet = randomUUID();
const fixed = randomUUID();
const quoted = randomUUID();
const book = `/business/${listing}/book`;
const password = randomUUID();
let address = "";

const stateOf = (booking: string) =>
  sqlRows(`select state from public.bookings where id = '${booking}'`)[0];
const idIn = (location: string | null) =>
  /[0-9a-f-]{36}/.exec(location ?? "")?.[0] ?? "";
function pay(booking: string) {
  const attempt = randomUUID();
  sql(`insert into private.payment_attempts(id, hold_id, booking_id, customer_id, organisation_id, amount_minor, subaccount, hold_expires_at, state)
      select '${attempt}', hold_id, id, customer_id, organisation_id, amount_minor, 'ACCT_synthetic1', now() + interval '10 minutes', 'paid'
      from public.bookings where id = '${booking}';
    select private.confirm_paid(hold_id, '${attempt}') from public.bookings where id = '${booking}'`);
}
async function ask(starts: string) {
  const sent = await me.send(`/business/${address}/book`, {
    form: { intent: "book", offer: fixed, place: "workshop", starts, note: "" },
  });
  expect(sent.location).toMatch(/^\/account\/bookings\/.+\?done=sent$/);
  return idIn(sent.location);
}
async function paid(starts: string) {
  const booking = await ask(starts);
  await business.send(`/my-business/bookings/${booking}`, {
    form: { intent: "accept" },
  });
  pay(booking);
  expect(stateOf(booking)).toBe("confirmed");
  return booking;
}

let org = "";
beforeAll(async () => {
  [owner, customer, other] = await Promise.all([
    createConfirmedUser("bc-owner"),
    createConfirmedUser("bc-customer"),
    createConfirmedUser("bc-other"),
  ]);
  org = await createOrganisation("Customer booking");
  const [source, branch, bay] = [randomUUID(), randomUUID(), randomUUID()];
  sql(`insert into public.memberships(organisation_id, user_id, role, status) values ('${org}', '${owner.id}', 'owner', 'active');
    insert into public.coordinate_sources(id, organisation_id, source_kind, licence_note) values ('${source}', '${org}', 'provider_supplied', 'Synthetic');
    insert into public.branches(public_id, organisation_id, name, public_address, public_latitude, public_longitude, coordinate_source_id)
      values ('${branch}', '${org}', 'Workshop', '1 Synthetic Road', -26.1, 28.0, '${source}');
    insert into public.listings(public_id, organisation_id, branch_public_id, service_slug, display_name, description, metro, mode, status, provenance_kind, provenance_reference)
      values ('${listing}', '${org}', '${branch}', 'mobile-repair', 'Customer booking (synthetic)', 'Synthetic', 'Gauteng', 'both', 'live', 'admin_import', 'synthetic-b4'),
        ('${quiet}', '${org}', '${branch}', 'mobile-repair', 'No bookings here (synthetic)', 'Synthetic', 'Gauteng', 'fixed', 'live', 'admin_import', 'synthetic-b4');
    insert into public.service_areas(listing_public_id, organisation_id, listing_mode, centre_latitude, centre_longitude, radius_km, coordinate_source_id)
      values ('${listing}', '${org}', 'both', -26.1, 28.0, 40, '${source}');
    insert into public.resources(id, organisation_id, kind, name) values ('${bay}', '${org}', 'bay', 'Bay 1');
    insert into public.resource_hours(resource_id, organisation_id, weekday, opens, closes)
      select '${bay}', '${org}', d, '08:00', '17:00' from generate_series(1, 5) d;
    insert into public.service_offers(id, organisation_id, listing_public_id, name, pricing, price_minor, duration_minutes) values
      ('${fixed}', '${org}', '${listing}', 'Minor service', 'fixed', 125000, 60),
      ('${quoted}', '${org}', '${listing}', 'Panel repair', 'quote', null, 60);
    alter role catalogue_server password '${password}' valid until '${new Date(Date.now() + 3_600_000).toISOString()}'`);
  address =
    sqlRows(
      `select slug from public.listings where public_id = '${listing}'`,
    )[0] ?? "";
  [me, business] = await Promise.all([
    signIn(customer.email),
    signIn(owner.email),
  ]);
});
afterAll(() => {
  sql("alter role catalogue_server password null");
  // Other files count the live listings on the public pages.
  sql(
    `update public.listings set status = 'suspended' where organisation_id = '${org}'`,
  );
});

describe("B4 customer booking screens", () => {
  it("offers booking on the business page, signed out too", async () => {
    const url = new URL(stack.dbUrl);
    url.username = "catalogue_server";
    url.password = password;
    const visitor = new Browser({
      ...workerEnv,
      CATALOGUE_DB: { connectionString: url.toString() },
    });
    expect((await visitor.send(`/business/${address}`)).body).toContain(
      `/business/${address}/book`,
    );
    const none = sqlRows(
      `select slug from public.listings where public_id = '${quiet}'`,
    )[0];
    expect((await visitor.send(`/business/${none ?? ""}`)).body).not.toContain(
      "Book a time",
    );
    const signIn = await visitor.send(`/business/${address}/book`);
    expect(signIn.status).toBe(302);
    expect(decodeURIComponent(signIn.location ?? "")).toContain(
      `returnTo=/business/${address}/book`,
    );
  });

  it("asks for a time, and the customer can take it back", async () => {
    expect((await me.send(book)).location).toBe(`/business/${address}/book`);
    const start = await me.send(`/business/${address}/book`);
    expect(start.status).toBe(200);
    expect(start.headers.get("Cache-Control")).toBe("private, no-store");
    expect(start.body).toContain("Minor service");
    const starts = slot();
    const day = await me.send(
      `/business/${address}/book?offer=${fixed}&place=workshop&day=${starts.slice(0, 10)}`,
    );
    expect(day.body).toContain(`value="${starts}"`);
    // No team here travels, so "At your place" has no times to give away.
    const mobile = await me.send(
      `/business/${address}/book?offer=${fixed}&place=you&day=${starts.slice(0, 10)}`,
    );
    expect(mobile.body).toContain("No free times on");

    const booking = await ask(starts);
    const page = await me.send(`/account/bookings/${booking}`);
    expect(page.body).toContain("Waiting for the business");
    expect(page.body).toContain("R\u00a01\u00a0250");
    expect((await me.send("/account/bookings")).body).toContain(
      `data-booking="${booking}"`,
    );
    await me.send(`/account/bookings/${booking}`, {
      form: { intent: "cancel" },
    });
    expect(stateOf(booking)).toBe("cancelled");
    expect((await me.send("/account/bookings?tab=past")).body).toContain(
      `data-booking="${booking}"`,
    );
  });

  it("refuses a time that is too soon, and another business's service", async () => {
    const soon = await me.send(`/business/${address}/book`, {
      form: {
        intent: "book",
        offer: fixed,
        place: "workshop",
        starts: new Date(Date.now() + 60_000).toISOString(),
      },
    });
    expect(soon.status).toBe(409);
    expect(soon.body).toContain("That time is too soon");
    const wrong = await me.send(`/business/${quiet}/book`, {
      form: {
        intent: "book",
        offer: fixed,
        place: "workshop",
        starts: slot(),
      },
    });
    expect(wrong.status).toBe(409);
  });

  it("shows a paid booking, moves it, and cancels for a full refund", async () => {
    const booking = await ask(slot(1));
    const path = `/account/bookings/${booking}`;
    await business.send(`/my-business/bookings/${booking}`, {
      form: { intent: "accept" },
    });
    expect((await me.send(path)).body).toContain("to confirm it.");
    pay(booking);
    const next = slot(2, "11:00");
    expect((await me.send(`${path}?day=${next.slice(0, 10)}`)).body).toContain(
      `value="${next}"`,
    );
    expect(
      (await me.send(path, { form: { intent: "move", starts: next } }))
        .location,
    ).toBe(`${path}?done=move`);
    expect((await me.send(path)).body).toContain("You get all your money back");
    const closing = sqlRows(
      `do $$ begin insert into private.account_closures(user_id) values ('${customer.id}');
        exception when others then raise notice '%', sqlerrm; end $$;
       select count(*) from private.account_closures where user_id = '${customer.id}'`,
    );
    expect(closing.at(-1)).toBe("0");
    await me.send(path, { form: { intent: "cancel" } });
    expect(stateOf(booking)).toBe("cancelled");
    expect((await me.send(path)).body).toContain("Refund on its way");
  });

  it("approves a quote for a time, and extra work without one", async () => {
    const short = await me.send(`/business/${address}/book`, {
      form: { intent: "quote", offer: quoted, note: "Dent" },
    });
    expect(short.status).toBe(400);
    const sent = await me.send(`/business/${address}/book`, {
      form: {
        intent: "quote",
        offer: quoted,
        note: "Dent in the left door (synthetic)",
      },
    });
    const quote = idIn(sent.location);
    const path = `/account/quotes/${quote}`;
    expect((await me.send(path)).body).toContain("Waiting for their price");
    const price = { duration: "120", days: "7", "label-0": "Panel work" };
    await business.send(`/my-business/quotes/${quote}`, {
      form: { ...price, "amount-0": "900" },
    });
    expect((await me.send("/account/bookings")).body).toContain(
      "Quote ready: your turn",
    );
    const starts = slot(3, "10:00");
    const page = await me.send(`${path}?day=${starts.slice(0, 10)}`);
    expect(page.body).toContain(`value="${starts}"`);
    const first =
      /name="version" value="([0-9a-f-]{36})"/.exec(page.body)?.[1] ?? "";
    // A newer price arrives while the old one is on the screen.
    await business.send(`/my-business/quotes/${quote}`, {
      form: { ...price, "amount-0": "950" },
    });
    const old = await me.send(path, {
      form: { intent: "approve", version: first, starts },
    });
    expect(old.status).toBe(409);
    expect(old.body).toContain("newer version of this quote");
    const second =
      /name="version" value="([0-9a-f-]{36})"/.exec(
        (await me.send(path)).body,
      )?.[1] ?? "";
    const approved = await me.send(path, {
      form: { intent: "approve", version: second, starts },
    });
    const booking = idIn(approved.location);
    expect(stateOf(booking)).toBe("awaiting_payment");
    pay(booking);

    const extra = await business.send(`/my-business/bookings/${booking}`, {
      form: { intent: "extra" },
    });
    const more = idIn(extra.location);
    await business.send(`/my-business/quotes/${more}`, {
      form: { ...price, "amount-0": "200" },
    });
    const morePage = await me.send(`/account/quotes/${more}`);
    const version =
      /name="version" value="([0-9a-f-]{36})"/.exec(morePage.body)?.[1] ?? "";
    const added = await me.send(`/account/quotes/${more}`, {
      form: { intent: "approve", version },
    });
    expect(stateOf(idIn(added.location))).toBe("awaiting_payment");
    expect((await me.send(`/account/bookings/${booking}`)).body).toContain(
      idIn(added.location),
    );

    // Its own page promises what the main booking's terms give.
    const extraWork = idIn(added.location);
    pay(extraWork);
    const terms = async (late: boolean, byBusiness: boolean) => {
      sql(
        `update public.bookings set moved_late = ${String(late)}, moved_by_business = ${String(byBusiness)} where id = '${booking}'`,
      );
      return (await me.send(`/account/bookings/${extraWork}`)).body;
    };
    const all = "You get all your money back";
    const none = "so there is no refund";
    const late = await terms(true, false);
    expect(late).toContain(none);
    expect(late).not.toContain(all);
    const byBusiness = await terms(false, true);
    expect(byBusiness).toContain(all);
    expect(byBusiness).not.toContain(none);
    sql(
      `update public.bookings set moved_by_business = false where id = '${booking}'`,
    );

    // Once the job is done, extra work paid later still gets its own button.
    sql(
      `update public.bookings set during = tstzrange(now() - interval '1 hour', now() + interval '1 hour', '[)') where id in ('${booking}', '${extraWork}')`,
    );
    expect(
      (await business.send(`/my-business/bookings/${extraWork}`)).body,
    ).toContain("Finished the extra work?");
    await business.send(`/my-business/bookings/${booking}`, {
      form: { intent: "complete" },
    });
    expect(stateOf(booking)).toBe("completed");
    expect(stateOf(extraWork)).toBe("completed");
  });

  it("offers a new time or a refund after a late payment", async () => {
    const booking = await ask(slot(4));
    await business.send(`/my-business/bookings/${booking}`, {
      form: { intent: "accept" },
    });
    sql(`update public.reservations set expires_at = now() - interval '1 minute' where booking_id = '${booking}';
      select private.expire_holds()`);
    pay(booking);
    expect(stateOf(booking)).toBe("paid_after_expiry");
    const path = `/account/bookings/${booking}`;
    expect((await me.send(path)).body).toContain("Refund me");
    const starts = slot(5);
    expect(
      (await me.send(path, { form: { intent: "rebook", starts } })).status,
    ).toBe(302);
    expect(stateOf(booking)).toBe("confirmed");
  });

  it("keeps other customers out", async () => {
    const booking = await paid(slot(6));
    const stranger = await signIn(other.email);
    const path = `/account/bookings/${booking}`;
    expect((await stranger.send(path)).status).toBe(404);
    expect(
      (await stranger.send(path, { form: { intent: "cancel" } })).status,
    ).toBe(404);
    // Nor may the business use the customer's page to cancel as itself.
    expect(
      (await business.send(path, { form: { intent: "cancel" } })).status,
    ).toBe(404);
    expect(stateOf(booking)).toBe("confirmed");
  });

  it("isn't there on the live site", async () => {
    const live = new Browser({ ...workerEnv, CARWORX_ENV: "production" });
    for (const [k, v] of me.jar) live.jar.set(k, v);
    for (const path of ["/account/bookings", `/business/${address}/book`])
      expect((await live.send(path)).status).not.toBe(200);
  });
});
