import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  Browser,
  createConfirmedUser,
  sendRaw,
  signIn,
  sql,
  sqlRows,
  stack,
  workerEnv,
} from "./harness";

const env = {
  ...workerEnv,
  CARWORX_ENV: "staging",
  FINES_PROVIDER: "sandbox",
  SEARCH_CURSOR_KEY: `synthetic-fines-${randomUUID()}`,
  FORMS_DB: { connectionString: stack.dbUrl },
};

async function customer(email: string) {
  const signedIn = await signIn(email);
  const browser = new Browser(env);
  for (const [name, value] of signedIn.jar) browser.jar.set(name, value);
  return browser;
}

function approve(userId: string) {
  sql(
    `insert into private.identity_checks(user_id,provider_session_id,status,attempt) values ('${userId}','${randomUUID()}','approved',1)`,
  );
}

function expectNeutralCopy(html: string) {
  const visible = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<[^>]+>/g, "");
  expect(visible).not.toMatch(/\b(?:sandbox|simulat\w*|test(?:ing)?)\b/i);
}

describe("staging fines payments", () => {
  it("gates fines, reuses checkout, verifies callbacks and protects receipts", async () => {
    const user = await createConfirmedUser("fines-customer");
    const browser = await customer(user.email);
    const path = "/fines/mine";
    const checkout = {
      form: {
        intent: "checkout",
        notice: "GP-2026-118452",
        "shown:GP-2026-118452": "45000",
      },
    };

    // A6: until the ID check is approved, /fines/mine sends the customer to the
    // verify page instead of showing any notice.
    const gated = await browser.send(path);
    expect(gated.status).toBe(302);
    expect(gated.location).toBe("/fines/confirm-id");
    const verify = await browser.send("/fines/confirm-id");
    expect(verify.status).toBe(200);
    expectNeutralCopy(verify.body);
    expect(verify.body).not.toContain("Speeding, 72 km/h in a 60 zone");
    const refused = await browser.send(path, checkout);
    expect(
      refused.status,
      `${String(refused.status)} ${refused.location ?? ""} ${refused.body.slice(0, 200)}`,
    ).toBe(403);

    approve(user.id);
    const results = (await browser.send(path)).body;
    expect(results).toContain("Speeding, 72 km/h in a 60 zone");
    expect(results).toContain("GP-2026-118452");
    expect(results).toContain("GP-2026-123817");
    expect(results).toContain("Highveld Metro Traffic");
    expectNeutralCopy(results);
    const started = await browser.send(path, checkout);
    expect(started.status).toBe(302);
    const location = started.location ?? "";
    expect(location).toMatch(/^\/fines\/mine\/payments\/[a-f0-9-]{36}$/);
    expect((await browser.send(path, checkout)).location).toBe(location);
    const id = location.split("/").at(-1) ?? "";
    const receipt = "CXF-" + id.slice(0, 8).toUpperCase();
    const record = `select status,cents,coalesce(receipt_number,'') from public.fines_payments where id='${id}'`;
    expect(sqlRows(record)).toEqual(["created|45000|"]);

    // A link from before the payment had its own page.
    expect((await browser.send(`${path}?payment=${id}`)).location).toBe(
      location,
    );
    // a6-11: what is paid and where to, before leaving. Nothing is paid yet,
    // whatever the address says.
    const handoff = (await browser.send(location + "?status=paid")).body;
    expect(handoff).toContain("Continue to secure checkout");
    expect(handoff).toContain("GP-2026-118452");
    expect(handoff).not.toContain(receipt);
    expectNeutralCopy(handoff);
    expect((await browser.send(`${location}/receipt.pdf`)).status).toBe(404);

    const callback = await sendRaw(
      new Request(new URL("/api/fines/callback", env.APP_ORIGIN), {
        method: "POST",
        body: JSON.stringify({ paymentId: id, status: "paid" }),
      }),
      env,
    );
    expect(callback.status).toBe(401);
    // The issuer can't confirm what nobody paid.
    await browser.send(location, { form: { intent: "confirm" } });
    expect(sqlRows(record)).toEqual(["created|45000|"]);

    const other = await createConfirmedUser("fines-other");
    approve(other.id);
    const otherBrowser = await customer(other.email);
    const pages = [location, `${location}/checkout`, `${location}/receipt.pdf`];
    for (const page of pages)
      expect((await otherBrowser.send(page)).status).toBe(404);
    expect(
      (
        await otherBrowser.send(`${location}/checkout`, {
          form: { outcome: "pay" },
        })
      ).status,
    ).toBe(404);
    expect(sqlRows(record)).toEqual(["created|45000|"]);

    // a6-12: the partner took the money, the issuer hasn't confirmed.
    const pay = { form: { outcome: "pay" } };
    expect((await browser.send(`${location}/checkout`)).status).toBe(200);
    expect((await browser.send(`${location}/checkout`, pay)).location).toBe(
      location,
    );
    expect(sqlRows(record)).toEqual(["pending_issuer|45000|"]);
    const waiting = (await browser.send(location)).body;
    expect(waiting).toContain("Payment received. Waiting for");
    expect(waiting).not.toContain(receipt);
    expect((await browser.send(`${location}/checkout`)).location).toBe(
      location,
    );
    await browser.send(`${location}/checkout`, { form: { outcome: "fail" } });
    expect(sqlRows(record)).toEqual(["pending_issuer|45000|"]);

    // a6-13: only the issuer's answer makes a receipt.
    expect(
      (await browser.send(location, { form: { intent: "confirm" } })).status,
    ).toBe(302);
    expect(sqlRows(record)).toEqual([`paid|45000|${receipt}`]);
    const page = (await browser.send(location)).body;
    expect(page).toContain(receipt);
    expect(page).toContain("Speeding, 72 km/h in a 60 zone");
    const pdf = await browser.send(`${location}/receipt.pdf`);
    expect(pdf.status).toBe(200);
    expect(pdf.body.startsWith("%PDF-1.4")).toBe(true);
    expect(pdf.body).toContain(receipt);
    const list = (await browser.send(`${path}/payments`)).body;
    expect(list).toContain(receipt);
    expect(list).toContain(location);
    const none = (await otherBrowser.send(`${path}/payments`)).body;
    expect(none).toContain("No payments yet.");
    expect((await otherBrowser.send(location)).status).toBe(404);

    // One email waits already, so asking for it adds none.
    const emailed = await browser.send(location, { form: { intent: "email" } });
    expect(emailed.status).toBe(200);
    expect(emailed.body).toContain("On its way.");
    expect(
      sqlRows(
        `select event,pending from private.fines_mail where subject_id='${id}'`,
      ),
    ).toEqual(["fine_paid|t"]);

    // A paid fine can't be paid again, from the list or from its own page.
    const after = (await browser.send(path)).body;
    expect(after).toContain("Already paid here");
    expect(after).not.toContain('value="GP-2026-118452"');
    const again = await browser.send(path, checkout);
    expect(again.status).toBe(409);
    expect(again.body).toContain("already paid");
    const single = await browser.send(`${path}/GP-2026-118452`, {
      form: { shown: "45000" },
    });
    expect(single.status).toBe(409);
    expect(
      sqlRows(
        `select count(*) from public.fines_payments where user_id='${user.id}'`,
      ),
    ).toEqual(["1"]);
  });
});
