import { describe, expect, it } from "vitest";

import { apply } from "./onboarding";

import {
  address,
  Browser,
  createConfirmedUser,
  signIn,
  sql,
  sqlRows,
} from "./harness";

// P2-4 (Claude 21): provider pages through the built Worker and the local
// stack. Admin decisions here are applied as the database owner; the admin
// routes, at aal2, are tested with them in the admin PR. SYNTHETIC DATA ONLY.
// Integration tests import no app files (tsconfig.node), so the service
// slugs below are the seed's.

const fixed = {
  businessName: "Integration Motors (synthetic)",
  service: "service",
  mode: "fixed",
  metro: "Gauteng",
  description: "Synthetic workshop for integration tests",
  address: "9 Synthetic Lane, Exampleville",
  latitude: "-26.1001",
  longitude: "28.0402",
  confirm: "on",
};

function listingIds(body: string): string[] {
  return [...body.matchAll(/data-listing="([0-9a-f-]{36})"/g)].map(
    (m) => m[1] ?? "",
  );
}

function setLive(publicId: string) {
  if (!/^[0-9a-f-]{36}$/.test(publicId)) throw new Error("bad id");
  sql(
    `update public.listings set status = 'live' where public_id = '${publicId}'`,
  );
}

describe("provider applications", () => {
  it("needs a signed-in person", async () => {
    const anon = new Browser();
    for (const path of ["/my-business", "/list-your-business"]) {
      const reply = await anon.send(path);
      expect(reply.status).toBe(302);
      // Sign-in brings the person back to the page they asked for.
      expect(reply.location).toBe(
        `/sign-in?returnTo=${encodeURIComponent(path)}`,
      );
    }
  });

  it("the account page links to the provider dashboard and application", async () => {
    const user = await createConfirmedUser("provider-entry");
    const browser = await signIn(user.email);
    const page = await browser.send("/account");
    expect(page.status).toBe(200);
    expect(page.body).toContain('href="/my-business"');
    expect(page.body).toContain('href="/list-your-business"');
  });

  it("resumes a saved both-mode draft and requires the final acknowledgements", async () => {
    const user = await createConfirmedUser("onboarding-resume");
    const browser = await signIn(user.email);
    const premature = await browser.send("/list-your-business/check");
    expect(premature.location).toBe("/list-your-business/details");
    await browser.send("/list-your-business/details");
    expect(
      (
        await browser.send("/list-your-business/details", {
          form: {
            intent: "save",
            businessName: "Resumed Motors (synthetic)",
            role: "manager",
          },
        })
      ).location,
    ).toBe("/list-your-business/service");
    const resumed = await signIn(user.email);
    const servicePage = await resumed.send("/list-your-business/service");
    expect(servicePage.status).toBe(200);
    expect(servicePage.body).toContain("Resumed Motors (synthetic)");
    expect(
      (
        await resumed.send("/list-your-business/service", {
          form: {
            intent: "save",
            services: ["wash", "service"],
            work: ["fixed", "mobile"],
            team: "2-5",
          },
        })
      ).location,
    ).toBe("/list-your-business/location");
    await resumed.send("/list-your-business/location");
    // The submitted mode is deliberately wrong: the saved draft remains authoritative.
    expect(
      (
        await resumed.send("/list-your-business/location", {
          form: {
            intent: "save",
            mode: "mobile",
            metro: "Johannesburg",
            address: "12 Synthetic Street",
            pinLat: "-26.204100123456789",
            pinLng: "28.047300123456789",
            pinSource: "device",
            radiusKm: "25",
          },
        })
      ).location,
    ).toBe("/list-your-business/about");
    expect(
      sqlRows(
        `select mode || '|' || public_address from public.provider_applications where user_id = '${user.id}' and submitted_at is null`,
      ),
    ).toEqual(["both|12 Synthetic Street"]);
    await resumed.send("/list-your-business/about");
    expect(
      (
        await resumed.send("/list-your-business/about", {
          form: {
            intent: "save",
            description: "Synthetic resumed business",
            "open-1": "on",
            "opens-1": "08:00",
            "closes-1": "17:00",
            "open-5": "on",
            "opens-5": "08:00",
            "closes-5": "17:00",
          },
        })
      ).location,
    ).toBe("/list-your-business/check");
    await resumed.send("/list-your-business/check");
    expect(
      (
        await resumed.send("/list-your-business/check", {
          form: { intent: "submit", probing: "on" },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await resumed.send("/list-your-business/check", {
          form: { intent: "submit", adult: "on", consent: "on" },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await resumed.send("/list-your-business/check", {
          form: { intent: "submit", adult: "on", probing: "on" },
        })
      ).status,
    ).toBe(400);
    expect(
      sqlRows(
        `select count(*) from public.listings l join public.memberships m on m.organisation_id = l.organisation_id where m.user_id = '${user.id}'`,
      ),
    ).toEqual(["0"]);
    const sent = await resumed.send("/list-your-business/check", {
      form: { intent: "submit", adult: "on", consent: "on", probing: "on" },
    });
    expect(sent.location).toBe("/list-your-business/submitted");
    expect(
      sqlRows(
        `select (adult_attested_at is not null and probing_notice_ack_at is not null)::text from public.provider_applications where user_id = '${user.id}' and submitted_at is not null`,
      ),
    ).toEqual(["true"]);
  });

  it("every service offered on the form exists in the catalogue", () => {
    const slugs = new Set(sqlRows("select slug from public.services"));
    for (const slug of [
      "wash",
      "service",
      "paint",
      "electrical",
      "mobile-repair",
      "glass",
      "tyres",
    ])
      expect(slugs.has(slug)).toBe(true);
  });

  it("apply → submitted (private, no-store) → one at a time → live after review", async () => {
    const user = await createConfirmedUser("applicant");
    const browser = await signIn(user.email);

    const bad = await apply(browser, { ...fixed, latitude: "51.5" });
    expect(bad.status).toBe(400);
    expect(bad.body).toContain("Check your answers");

    const sent = await apply(browser, fixed);
    expect(sent.status).toBe(302);
    expect(sent.location).toBe("/list-your-business/submitted");

    const submitted = await browser.send("/list-your-business/submitted");
    expect(submitted.body).toContain("Application sent");
    const page = await browser.send("/my-business");
    expect(page.status).toBe(200);
    expect(page.headers.get("Cache-Control")).toMatch(/no-store/);
    expect(page.body).toContain('data-status="submitted"');
    const [publicId = ""] = listingIds(page.body);

    const again = await apply(browser, {
      ...fixed,
      businessName: "Second (synthetic)",
    });
    expect(again.status).toBe(400);
    expect(again.body).toContain("already waiting for review");

    expect(
      (await new Browser().send(`/business/${address(publicId)}`)).status,
    ).toBe(404);
    setLive(publicId);
    const listing = await new Browser().send(`/business/${address(publicId)}`);
    expect(listing.status).toBe(200);
    expect(listing.body).toContain("Integration Motors (synthetic)");
  });

  it("a multi-line description is accepted and keeps its line break", async () => {
    const user = await createConfirmedUser("multiline");
    const browser = await signIn(user.email);
    const sent = await apply(browser, {
      ...fixed,
      businessName: "Multiline Motors (synthetic)",
      description: "Synthetic workshop\r\nOpen on weekdays",
    });
    expect(sent.status).toBe(302);
    const [row] = sqlRows(
      `select replace(replace(l.description, chr(13), '<CR>'), chr(10), '<LF>') from public.listings l join public.memberships m on m.organisation_id = l.organisation_id
       where m.user_id = '${user.id}'`,
    );
    expect(row).toBe("Synthetic workshop<LF>Open on weekdays");
  });

  it("never renders a mobile base or radius, even to its owner (A10)", async () => {
    const user = await createConfirmedUser("mobile");
    const browser = await signIn(user.email);
    const sent = await apply(browser, {
      ...fixed,
      businessName: "Integration Mobile (synthetic)",
      service: "mobile-repair",
      mode: "mobile",
      address: "",
      latitude: "-26.0517",
      longitude: "28.0389",
      radiusKm: "37",
    });
    expect(sent.status).toBe(302);
    const page = await browser.send("/my-business");
    expect(page.body).toContain("Your base and distance stay private");
    for (const secret of [
      "-26.0517",
      "28.0389",
      "26.05",
      "28.03",
      "37 km",
      '"37"',
    ])
      expect(page.body).not.toContain(secret);
  });

  it("rejected → owner sees the reason and resubmits", async () => {
    const user = await createConfirmedUser("resubmit");
    const browser = await signIn(user.email);
    await apply(browser, {
      ...fixed,
      businessName: "Resubmit Motors (synthetic)",
    });
    const [publicId = ""] = listingIds(
      (await browser.send("/my-business")).body,
    );
    sql(`update public.listings set status = 'draft' where public_id = '${publicId}';
      insert into public.listing_decisions(listing_public_id, organisation_id, decision, reason, decided_by)
      select public_id, organisation_id, 'rejected', 'Synthetic: add your opening hours', '${user.id}'
      from public.listings where public_id = '${publicId}'`);
    const page = await browser.send("/my-business");
    expect(page.body).toContain("Synthetic: add your opening hours");
    const sent = await browser.send("/my-business", {
      form: {
        intent: "resubmit",
        listing: publicId,
        displayName: "Resubmit Motors (synthetic)",
        description: "Synthetic workshop, open weekdays 8 to 5",
      },
    });
    expect(sent.status).toBe(302);
    expect((await browser.send("/my-business")).body).toContain(
      'data-status="submitted"',
    );
  });
});

describe("former staff", () => {
  it("an owner revokes former staff; access ends on their next request", async () => {
    const owner = await createConfirmedUser("staff-owner");
    const ownerBrowser = await signIn(owner.email);
    await apply(ownerBrowser, {
      ...fixed,
      businessName: "Staffed Motors (synthetic)",
    });
    const [publicId = ""] = listingIds(
      (await ownerBrowser.send("/my-business")).body,
    );
    const staff = await createConfirmedUser("staff");
    sql(`insert into public.memberships(organisation_id, user_id, role, status)
      select organisation_id, '${staff.id}', 'staff', 'active' from public.listings where public_id = '${publicId}'`);
    const staffBrowser = await signIn(staff.email);
    expect(
      listingIds((await staffBrowser.send("/my-business")).body),
    ).toContain(publicId);

    const ownerPage = await ownerBrowser.send("/my-business");
    const members = [
      ...ownerPage.body.matchAll(/data-member="([0-9a-f-]{36})"/g),
    ].map((m) => m[1] ?? "");
    expect(members).toHaveLength(2);
    const staffMembership = sqlRows(
      `select id from public.memberships where user_id = '${staff.id}'`,
    )[0];
    expect(members).toContain(staffMembership);

    // Staff can't revoke anyone; the owner can.
    const denied = await staffBrowser.send("/my-business", {
      form: {
        intent: "revoke",
        membership: members.find((m) => m !== staffMembership) ?? "",
      },
    });
    expect(denied.body).toContain('data-problem="not_allowed"');
    const revoked = await ownerBrowser.send("/my-business", {
      form: { intent: "revoke", membership: staffMembership ?? "" },
    });
    expect(revoked.status).toBe(302);
    expect(
      listingIds((await staffBrowser.send("/my-business")).body),
    ).not.toContain(publicId);
  });

  it("refuses a cross-site post", async () => {
    const user = await createConfirmedUser("csrf");
    const browser = await signIn(user.email);
    await browser.send("/list-your-business/details");
    const reply = await browser.send("/list-your-business/details", {
      form: { intent: "save", businessName: fixed.businessName, role: "owner" },
      origin: "https://evil.example",
    });
    expect(reply.status).toBe(403);
  });
});
