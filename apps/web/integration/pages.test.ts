import { randomUUID } from "node:crypto";

import { Client } from "pg";
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
  onTestFinished,
} from "vitest";

import {
  Browser,
  createConfirmedUser,
  signIn,
  sql,
  stack,
  workerEnv,
} from "./harness";

/**
 * P2-3 public pages through the built Worker, server-rendered with no client
 * JavaScript, against the seeded synthetic catalogue (Claude 20, D-083).
 */
const password = `synthetic-${randomUUID()}`;
const SEED_FIXED = "ca7c1000-0000-4000-8000-000000000001";
const SEED_FIXED_PAGE = "/business/highveld-spur-auto-works-gauteng";
const SEED_MOBILE_PAGE = "/business/veldline-mobile-mechanics-gauteng";
const SEED_PENDING = "ca7c1000-0000-4000-8000-000000000003";

function login(): string {
  const url = new URL(stack.dbUrl);
  url.username = "catalogue_server";
  url.password = password;
  return url.toString();
}

/** In-memory stand-in for the limiter namespace (no workerd in this harness). */
function allowAll() {
  return {
    idFromName: (name: string) => name,
    get: () => ({
      fetch: () => Promise.resolve(Response.json({ allowed: true })),
    }),
  };
}

beforeAll(() => {
  const until = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  sql(
    `alter role catalogue_server password '${password}' valid until '${until}'`,
  );
});
afterAll(() => {
  sql("alter role catalogue_server password null");
});

function browser(extra: Record<string, unknown> = {}) {
  return new Browser({
    ...workerEnv,
    SEARCH_CURSOR_KEY: `synthetic-cursor-${randomUUID()}`,
    SEARCH_LIMITER_SALT: `synthetic-salt-${randomUUID()}`,
    SEARCH_LIMITER: allowAll(),
    CATALOGUE_DB: { connectionString: login() },
    ...extra,
  });
}

describe("catalogue matches the design taxonomy", () => {
  it("has the four design categories and four repair subcategories", async () => {
    const client = new Client({ connectionString: stack.dbUrl });
    await client.connect();
    try {
      const { rows } = await client.query<{
        slug: string;
        parent: string | null;
      }>(
        "select slug, parent_slug as parent from public.categories where slug not like 'srch-%' order by slug",
      );
      expect(rows).toEqual([
        { slug: "auto-electrical", parent: "repairs-and-maintenance" },
        { slug: "glass-repair-and-replacement", parent: null },
        { slug: "mechanical-service", parent: "repairs-and-maintenance" },
        { slug: "mobile-mechanic", parent: "repairs-and-maintenance" },
        { slug: "panel-and-paint", parent: "repairs-and-maintenance" },
        { slug: "repairs-and-maintenance", parent: null },
        { slug: "tyres-and-wheel-alignment", parent: null },
        { slug: "wash-and-detailing", parent: null },
      ]);
    } finally {
      await client.end();
    }
  });
});

describe("public pages without JavaScript", () => {
  it("home links to search and has the five service keys", async () => {
    const reply = await browser().send("/");
    expect(reply.status).toBe(200);
    // The owner-approved preview home sends visitors to /search (its form).
    expect(reply.body).toContain('href="/search"');
    for (const href of [
      "/services/wash-and-detailing",
      "/services/repairs-and-maintenance",
      "/services/glass-repair-and-replacement",
      "/services/tyres-and-wheel-alignment",
    ])
      expect(reply.body).toContain(`href="${href}"`);
    // The fifth tile opens the fines band on this page (handoff §2), not /fines.
    expect(reply.body).toContain('href="#fines"');
  });

  it("old addresses forward for good, in one step", async () => {
    for (const [old, now] of [
      [`/p/${SEED_FIXED}`, SEED_FIXED_PAGE],
      [`/p/${SEED_FIXED}/enquiry`, `${SEED_FIXED_PAGE}/enquiry`],
      [`/business/${SEED_FIXED}`, SEED_FIXED_PAGE],
      [SEED_FIXED_PAGE.toUpperCase(), SEED_FIXED_PAGE],
      ["/c/repairs-and-maintenance", "/services/repairs-and-maintenance"],
      ["/provider/enquiries?tab=replied", "/my-business/enquiries?tab=replied"],
      ["/auth/sign-in", "/sign-in"],
    ] as const) {
      const reply = await browser().send(old);
      expect([old, reply.status, reply.location]).toEqual([old, 308, now]);
    }
    // A business that isn't live gives nothing away: still a 404.
    const pending = await browser().send(`/p/${SEED_PENDING}`);
    expect(pending.location).toBe(`/business/${SEED_PENDING}`);
    expect((await browser().send(pending.location ?? "")).status).toBe(404);
    expect((await browser().send("/business/no-such-business")).status).toBe(
      404,
    );
  });

  it("a renamed business keeps its old links", async () => {
    const rename = (name: string) => {
      sql(
        `update public.listings set display_name='${name}' where public_id='${SEED_FIXED}'`,
      );
    };
    onTestFinished(() => {
      rename("Highveld Spur Auto Works");
    });
    rename("Synthetic Renamed Works");
    const renamed = "/business/synthetic-renamed-works-gauteng";
    expect((await browser().send(renamed)).status).toBe(200);
    const old = await browser().send(`${SEED_FIXED_PAGE}?sort=newest`);
    expect([old.status, old.location]).toEqual([308, `${renamed}?sort=newest`]);
    // A form open while the name changed still answers, not a redirect.
    const b = browser();
    await b.send(`${renamed}/enquiry`);
    const posted = await b.send(`${SEED_FIXED_PAGE}/enquiry`, {
      form: { message: "Synthetic message kept through a rename" },
    });
    expect(posted.status).toBe(401);
    expect(posted.body).toContain("Synthetic message kept through a rename");
  });

  it("public pages name their official address, without filters", async () => {
    const page = await browser().send(`${SEED_FIXED_PAGE}?sort=newest`);
    expect(page.body).toMatch(
      new RegExp(
        `<link rel="canonical" href="https?://[^/"]+${SEED_FIXED_PAGE}"/>`,
      ),
    );
    expect((await browser().send("/sign-in")).body).not.toContain("canonical");
  });

  it("a category page lists live providers from its subcategories, never pending ones", async () => {
    const reply = await browser().send("/services/repairs-and-maintenance");
    expect(reply.status).toBe(200);
    expect(reply.body).toContain(SEED_FIXED_PAGE);
    expect(reply.body).toContain(SEED_MOBILE_PAGE);
    expect(reply.body).not.toContain(SEED_PENDING);
    // Browsing is not location-filtered: show the region, claim no coverage.
    expect(reply.body).toContain('data-where="mobile"');
    expect(reply.body).toMatch(/Comes to you<\/b> · Gauteng/);
    expect(reply.body).not.toContain("data-covers");
    expect(reply.body).not.toContain("Covers your area");
    expect((await browser().send("/services/not-a-category")).status).toBe(404);
  });

  it("a mobile listing shows no address or coordinates", async () => {
    const reply = await browser().send(SEED_MOBILE_PAGE);
    expect(reply.status).toBe(200);
    expect(reply.body).toContain("Comes to you.");
    expect(reply.body).not.toMatch(/26\.112233|28\.112233/);
    expect(reply.body).not.toMatch(/"public_latitude":\s*-?\d/);
    expect((await browser().send(`/business/${SEED_PENDING}`)).status).toBe(
      404,
    );
    expect((await browser().send("/business/not-a-uuid")).status).toBe(404);
  });

  it("search by point renders both groups, is never cached and keeps the base private", async () => {
    const reply = await browser().send(
      "/search?lat=-26.2&lng=28.04&near=Johannesburg",
    );
    expect(reply.status).toBe(200);
    expect(reply.headers.get("Cache-Control")).toBe("private, no-store");
    expect(reply.body).toContain("Workshops you visit");
    expect(reply.body).toContain("Providers who come to you");
    expect(reply.body).toContain(SEED_FIXED_PAGE);
    expect(reply.body).toContain(SEED_MOBILE_PAGE);
    // Only results that passed the location search claim coverage.
    expect(reply.body).toMatch(/Comes to you<\/b> · Gauteng/);
    expect(reply.body).toContain("data-covers");
    expect(reply.body).toContain("Covers your area");
    expect(reply.body).not.toMatch(/26\.112233|28\.112233/);
  });

  it("search without an area browses every live business (D-097)", async () => {
    const reply = await browser().send("/search");
    expect(reply.status).toBe(200);
    expect(reply.headers.get("Cache-Control")).toBe("private, no-store");
    expect(reply.body).toContain("Businesses you can explore");
    expect(reply.body).toContain(SEED_FIXED_PAGE);
    expect(reply.body).toContain(SEED_MOBILE_PAGE);
    expect(reply.body).not.toContain(SEED_PENDING);
    // Not location-filtered: no distance, no coverage claim.
    expect(reply.body).not.toContain("straight-line");
    expect(reply.body).not.toContain("serves your area (approximate)");
    expect(reply.body).not.toMatch(/26\.112233|28\.112233/);
  });

  it("name words find a business with no area, and narrow an area search", async () => {
    const byName = await browser().send("/search?q=veldline+MOBILE&area=");
    expect(byName.status).toBe(200);
    expect(byName.body).toContain("Businesses matching “veldline MOBILE”");
    expect(byName.body).toContain(SEED_MOBILE_PAGE);
    expect(byName.body).not.toContain(SEED_FIXED_PAGE);
    const located = await browser().send(
      "/search?q=highveld+spur&lat=-26.2&lng=28.04&near=Johannesburg",
    );
    expect(located.status).toBe(200);
    expect(located.body).toContain(SEED_FIXED_PAGE);
    expect(located.body).not.toContain(SEED_MOBILE_PAGE);
    const bad = await browser().send("/search?q=%3Cb%3E");
    expect(bad.status).toBe(400);
    expect(bad.body).toContain("Check what you typed.");
  });

  it("finds a live listing in the business claim picker and opens its claim form", async () => {
    const picker = "/list-your-business/claim";
    const b = browser();
    const matches = await b.send(`${picker}?q=veldline+MOBILE&area=ignored`);
    const claim = `/list-your-business/claim/veldline-mobile-mechanics-gauteng`;
    expect(matches.status).toBe(200);
    expect(matches.body).toContain("Find your business");
    expect(matches.body).toContain(`href="${claim}"`);
    expect(matches.body).not.toContain(SEED_FIXED);
    expect(matches.body).not.toContain(SEED_PENDING);
    expect(matches.body).toContain('href="/list-your-business/details"');
    expect((await b.send(claim)).location).toBe(
      `/sign-in?returnTo=${encodeURIComponent(claim)}`,
    );
    const claimant = await createConfirmedUser("claim-picker");
    const signedIn = await signIn(claimant.email, undefined, claim);
    const form = await signedIn.send(claim);
    expect(form.status).toBe(200);
    expect(form.body).toContain("Veldline Mobile Mechanics");
    expect(form.body).toContain("Nothing transfers when you send this claim.");

    const empty = await b.send(`${picker}?q=egoli+roadside`);
    expect(empty.status).toBe(200);
    expect(empty.body).toContain("No listings found");
    expect(empty.body).not.toContain(SEED_PENDING);
    expect((await b.send(`${picker}?q=%3Cb%3E`)).status).toBe(400);
  });

  it("the results form refines the same point without JavaScript", async () => {
    const reply = await browser().send(
      "/search?lat=-26.2&lng=28.04&near=Johannesburg",
    );
    expect(reply.body).toMatch(
      /<input type="hidden" name="lat" value="-26\.2"\/>/,
    );
    expect(reply.body).toMatch(
      /<input type="hidden" name="lng" value="28\.04"\/>/,
    );
    expect(reply.body).toContain(
      "Leave empty to keep searching near Johannesburg",
    );
    // What the form submits after the visitor changes only the service.
    const refined = await browser().send(
      "/search?area=&lat=-26.2&lng=28.04&near=Johannesburg&category=repairs-and-maintenance&radius=10",
    );
    expect(refined.status).toBe(200);
    expect(refined.body).toContain("Repairs");
    expect(refined.body).toContain("near Johannesburg");
    expect(refined.body).toContain(SEED_MOBILE_PAGE);
  });

  it("area search fails closed without a Mapbox token and spends nothing", async () => {
    const reply = await browser().send("/search?area=Sandton");
    expect(reply.status).toBe(200);
    expect(reply.body).toContain("Area search isn");
    expect(reply.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("the map is opt-in, server-fetched and fails closed", async () => {
    const plain = await browser().send("/search?lat=-26.2&lng=28.04");
    expect(plain.body).not.toContain("Show workshops on a map");
    const mapped = browser({
      MAPBOX_SERVER_TOKEN: "sk.synthetic-server-token-0123456789",
    });
    const offered = await mapped.send("/search?lat=-26.2&lng=28.04");
    expect(offered.body).toContain("Show workshops on a map");
    expect(offered.body).not.toContain("/search/map?m=");
    expect(offered.body).not.toContain("sk.synthetic");
    expect(offered.body).not.toContain("api.mapbox.com");
    const noToken = await browser().send("/search/map?m=junk");
    expect(noToken.status).toBe(503);
    expect(noToken.headers.get("Cache-Control")).toBe("private, no-store");
    expect((await mapped.send("/search/map?m=junk")).status).toBe(404);
  });
});
