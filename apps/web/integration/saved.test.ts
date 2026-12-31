import { expect, it } from "vitest";

import { Browser, createConfirmedUser, signIn, sql, sqlRows } from "./harness";

/** C3: saved businesses, through the built Worker and the seeded catalogue. */
const SEED = "ca7c1000-0000-4000-8000-000000000001";
const NAME = "Highveld Spur Auto Works";
const ids = async (b: Browser) =>
  (JSON.parse((await b.send("/account/saved/ids")).body) as { ids: string[] })
    .ids;

it("a person saves, sees and removes a business, and nobody else sees it", async () => {
  const ann = await signIn((await createConfirmedUser("saved-ann")).email);
  const ben = await signIn((await createConfirmedUser("saved-ben")).email);

  // From a heart pressed before signing in: the page asks, and saves nothing.
  const asked = await ann.send(`/account/saved?add=${SEED}`);
  expect(asked.status).toBe(200);
  expect(asked.body).toContain(`Save <!-- -->${NAME}<!-- -->?`);
  expect(await ids(ann)).toEqual([]);

  const saved = await ann.send("/account/saved", {
    form: { listing: SEED, intent: "save" },
  });
  expect(saved.status).toBe(302);
  expect(saved.location).toBe("/account/saved");
  const again = await ann.send("/account/saved/ids", {
    form: { listing: SEED, intent: "save" },
  });
  expect(again.status).toBe(200);
  expect(await ids(ann)).toEqual([SEED]);
  const page = await ann.send("/account/saved");
  expect(page.body).toContain(NAME);
  expect(page.headers.get("Cache-Control")).toContain("no-store");

  expect(await ids(ben)).toEqual([]);
  expect((await ben.send("/account/saved")).body).toContain(
    "Nothing saved yet.",
  );
  await ben.send("/account/saved/ids", {
    form: { listing: SEED, intent: "remove" },
  });
  expect(await ids(ann)).toEqual([SEED]);

  await ann.send("/account/saved/ids", {
    form: { listing: SEED, intent: "remove" },
  });
  expect(await ids(ann)).toEqual([]);
});

it("refuses a business that isn't live, a missing token and a stranger", async () => {
  const cat = await signIn((await createConfirmedUser("saved-cat")).email);
  await cat.send("/account/saved");
  const [hidden = ""] = sqlRows(
    "select public_id from public.listings where status <> 'live' limit 1",
  );
  const gone = await cat.send("/account/saved/ids", {
    form: { listing: hidden, intent: "save" },
  });
  expect(gone.status).toBe(404);
  const forged = await cat.send("/account/saved/ids", {
    form: { listing: SEED, intent: "save" },
    csrf: false,
  });
  expect(forged.status).toBe(403);
  const visitor = await new Browser().send(`/account/saved?add=${SEED}`);
  expect(visitor.status).toBe(302);
  expect(visitor.location).toContain("/sign-in");
});

it("lets a person clear saved businesses that are no longer listed", async () => {
  const dee = await signIn((await createConfirmedUser("saved-dee")).email);
  await dee.send("/account/saved");
  await dee.send("/account/saved/ids", {
    form: { listing: SEED, intent: "save" },
  });
  // Without scripts, each card still has its own Remove button.
  expect((await dee.send("/account/saved")).body).toContain("<noscript>");
  sql(
    `update public.listings set status='suspended' where public_id='${SEED}'`,
  );
  try {
    expect((await dee.send("/account/saved")).body).toContain("Remove");
    const cleared = await dee.send("/account/saved", {
      form: { intent: "remove-unlisted" },
    });
    expect(cleared.status).toBe(302);
    expect(await ids(dee)).toEqual([]);
  } finally {
    sql(`update public.listings set status='live' where public_id='${SEED}'`);
  }
});
