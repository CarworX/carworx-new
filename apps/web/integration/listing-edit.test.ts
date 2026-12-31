import { beforeAll, expect, it } from "vitest";

import {
  address,
  Browser,
  attr,
  createConfirmedUser,
  makePlatformAdmin,
  setMembership,
  signIn,
  sqlRows,
  totp,
} from "./harness";
import { apply } from "./onboarding";

/** C2: change a live listing, through the built Worker. Synthetic only. */
const words = {
  name: "Edit Motors (synthetic)",
  text: "Synthetic workshop with its first words",
};
let admin: Browser;

beforeAll(async () => {
  const a = await createConfirmedUser("edit-admin");
  makePlatformAdmin(a.id);
  admin = await signIn(a.email);
  await admin.send("/sign-in/security-code?returnTo=%2Fadmin");
  const enrolled = await admin.send("/sign-in/security-code", {
    form: { intent: "enrol", returnTo: "/admin" },
  });
  const secret = attr(enrolled.body, "data-totp-secret") ?? "";
  const factorId =
    /name="factorId" value="([^"]+)"/.exec(enrolled.body)?.[1] ?? "";
  const verified = await admin.send("/sign-in/security-code", {
    form: {
      intent: "verify",
      factorId,
      code: totp(secret),
      returnTo: "/admin",
    },
  });
  expect(verified.status).toBe(302);
});

async function liveListing(label: string, over: Record<string, string> = {}) {
  const user = await createConfirmedUser(label);
  const owner = await signIn(user.email);
  const sent = await apply(owner, {
    businessName: words.name,
    description: words.text,
    service: "service",
    mode: "fixed",
    metro: "Gauteng",
    address: "3 Synthetic Close, Exampleville",
    latitude: "-26.1501",
    longitude: "28.0101",
    ...over,
  });
  expect(sent.status).toBe(302);
  const page = await owner.send("/my-business");
  const id = /data-listing="([0-9a-f-]{36})"/.exec(page.body)?.[1] ?? "";
  const approved = await admin.send(`/admin/listings/${id}`, {
    form: {
      intent: "decide",
      decision: "approve",
      method: "site_visit",
      ...(over["mode"] === "mobile"
        ? { labels: "identity_checked" }
        : { labels: ["identity_checked", "premises_visited"] }),
      evidence: "synthetic-visit",
    },
  });
  expect(approved.status).toBe(302);
  return { owner, id, edit: `/my-business/listing/${address(id)}` };
}
const shown = async (id: string) => {
  const page = await new Browser().send(`/business/${id}`);
  return page.status >= 300 && page.location
    ? (await new Browser().send(page.location)).body
    : page.body;
};
const waitingSince = async (id: string) =>
  /name="submittedAt" value="([^"]+)"/
    .exec((await admin.send(`/admin/listings/${id}`)).body)?.[1]
    ?.replaceAll("&#x2B;", "+") ?? "";

it("keeps the old words up until an admin approves the new ones", async () => {
  const { owner, id, edit } = await liveListing("edit-words");
  expect((await owner.send("/my-business")).body).toContain(edit);
  const next = {
    intent: "words",
    displayName: "Edited Motors (synthetic)",
    description: "Synthetic workshop with its second words",
  };
  const sent = await owner.send(edit, { form: next });
  expect(sent.status).toBe(302);
  const mine = await owner.send(sent.location ?? "");
  expect(mine.headers.get("Cache-Control")).toContain("no-store");
  expect(mine.body).toContain("Waiting for an admin.");
  expect(await shown(id)).toContain(words.text);
  expect(await shown(id)).not.toContain("second words");
  expect((await admin.send("/admin/listings?status=changes")).body).toContain(
    `data-row="${id}"`,
  );

  // Sent back with a reason, then changed while the admin still reads.
  const first = await waitingSince(id);
  const back = await admin.send(`/admin/listings/${id}`, {
    form: {
      intent: "return-text",
      submittedAt: first,
      reason: "Synthetic: say what you do",
    },
  });
  expect(back.status).toBe(302);
  expect((await owner.send(edit)).body).toContain("Synthetic: say what you do");
  await owner.send(edit, { form: next });
  const stale = await admin.send(`/admin/listings/${id}`, {
    form: { intent: "approve-text", submittedAt: first },
  });
  expect(stale.body).toContain('data-problem="edit_changed"');
  expect(await shown(id)).not.toContain("second words");

  const approved = await admin.send(`/admin/listings/${id}`, {
    form: { intent: "approve-text", submittedAt: await waitingSince(id) },
  });
  expect(approved.status).toBe(302);
  expect(await shown(id)).toContain("second words");
  expect(
    sqlRows(
      `select event from private.decision_mail where listing_public_id = '${id}' and event like 'text%'`,
    ),
  ).toEqual(["text_approved"]);
});

it("changes services and place at once, and drops a visited label after a move", async () => {
  const { owner, id, edit } = await liveListing("edit-place");
  expect(await shown(id)).toContain("Premises visited");
  const services = await owner.send(edit, {
    form: { intent: "services", main: "tyres", services: ["service"] },
  });
  expect(services.status).toBe(302);
  expect(
    sqlRows(
      `select service_slug from public.listing_services where listing_public_id = '${id}' order by position`,
    ),
  ).toEqual(["tyres", "service"]);

  const place = `${edit}/place`;
  expect((await owner.send(place)).body).toContain(
    "3 Synthetic Close, Exampleville",
  );
  const same = await owner.send(place, {
    form: {
      intent: "save",
      metro: "Gauteng",
      address: "3 Synthetic Close, Exampleville",
      pinLat: "",
      pinLng: "",
      pinSource: "",
    },
  });
  expect(same.status).toBe(302);
  expect(await shown(id)).toContain("Premises visited");
  const moved = await owner.send(place, {
    form: {
      intent: "save",
      metro: "Gauteng",
      address: "9 Synthetic Road, Exampleville",
      pinLat: "-26.2",
      pinLng: "28.1",
      pinSource: "tap",
    },
  });
  expect(moved.status).toBe(302);
  const page = await shown(id);
  expect(page).toContain("9 Synthetic Road, Exampleville");
  expect(page).not.toContain("Premises visited");
});

it("keeps a mobile team's starting point off the page and lets it change its distance", async () => {
  const { owner, id, edit } = await liveListing("edit-mobile", {
    service: "mobile-repair",
    mode: "mobile",
    address: "",
    latitude: "-26.0731",
    longitude: "28.1173",
    radiusKm: "43",
  });
  const page = await owner.send(`${edit}/place`);
  expect(page.body).toContain("43");
  for (const secret of ["-26.0731", "28.1173"])
    expect(page.body).not.toContain(secret);
  const saved = await owner.send(`${edit}/place`, {
    form: { intent: "save", metro: "Gauteng", radiusKm: "12", pinLat: "" },
  });
  expect(saved.status).toBe(302);
  expect(
    sqlRows(
      `select radius_km::int || ' ' || centre_latitude from public.service_areas where listing_public_id = '${id}'`,
    ),
  ).toEqual(["12 -26.0731"]);
});

it("is 404 for strangers and staff, and refuses a missing token", async () => {
  const { owner, id, edit } = await liveListing("edit-roles");
  const [org = ""] = sqlRows(
    `select organisation_id from public.listings where public_id = '${id}'`,
  );
  const staffUser = await createConfirmedUser("edit-staff");
  await setMembership(org, staffUser.id, "active");
  const staff = await signIn(staffUser.email);
  const stranger = await signIn(
    (await createConfirmedUser("edit-stranger")).email,
  );
  for (const b of [staff, stranger])
    for (const path of [edit, `${edit}/place`]) {
      expect((await b.send(path)).status).toBe(404);
      expect(
        (await b.send(path, { form: { intent: "take-back" } })).status,
      ).toBe(404);
    }
  expect((await new Browser().send(edit)).location).toContain("/sign-in");
  const forged = await owner.send(edit, {
    form: { intent: "take-back" },
    csrf: false,
  });
  expect(forged.status).toBe(403);
});
