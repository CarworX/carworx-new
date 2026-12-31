import { readFileSync } from "node:fs";

import { renderToStaticMarkup } from "react-dom/server";
import { createRoutesStub } from "react-router";
import { describe, expect, it } from "vitest";

import { pickCards, type HomeCatalogue } from "../server/catalogue/home";
import type { PublicListing } from "../server/catalogue/public";
import { SiteDataContext } from "../ui/site/useSiteViewer";
import Home, { headers, links } from "./home";

const listing = (
  id: number,
  extra: Partial<PublicListing> = {},
): PublicListing => ({
  public_id: `de3c1000-0000-4000-8000-${String(id).padStart(12, "0")}`,
  display_name: `Business ${String(id)}`,
  description: "Synthetic",
  metro: "Gauteng",
  mode: "fixed",
  service_slug: "wash",
  service_name: "Wash & valet",
  category_slug: "wash-and-detailing",
  category_name: "Wash & Detailing",
  public_address: "1 Synthetic Road",
  public_latitude: null,
  public_longitude: null,
  verification_labels: [],
  ...extra,
});

const catalogue: HomeCatalogue = {
  counts: {
    "wash-and-detailing": 4,
    "repairs-and-maintenance": 3,
    "glass-repair-and-replacement": 2,
    "tyres-and-wheel-alignment": 1,
  },
  total: 14,
  listings: [
    listing(1, {
      display_name: "Shine Studio",
      verification_labels: ["Identity checked", "Premises visited"],
    }),
    listing(2, {
      display_name: "Cape Mobile Glass",
      mode: "mobile",
      public_address: null,
      category_slug: "glass-repair-and-replacement",
      verification_labels: ["Identity checked"],
    }),
  ],
};

function render(data: { catalogue: HomeCatalogue | null }, finesOpen = true) {
  const Page = Home as unknown as (p: {
    loaderData: unknown;
  }) => React.JSX.Element;
  const Stub = createRoutesStub([
    {
      path: "/",
      Component: () => (
        <Page loaderData={{ now: "2026-11-25T08:00:00Z", ...data }} />
      ),
    },
  ]);
  return renderToStaticMarkup(
    <SiteDataContext value={{ viewer: null, csrf: "t", finesOpen }}>
      <Stub />
    </SiteDataContext>,
  ).replace(/&#x27;/g, "'");
}

const html = render({ catalogue });
const text = html.replace(/<[^>]+>/g, " ").toLowerCase();

describe("/ home: browse first (D-097)", () => {
  it("fills every object picture in the For businesses panel", () => {
    expect(html).not.toContain("__WASH_OBJECT__");
  });

  it("search comes first: name or service words, an area, no account needed", () => {
    const form = html.slice(html.indexOf('<form class="lp-search"'));
    const tag = form.slice(0, form.indexOf(">"));
    expect(tag).toContain('method="get"');
    expect(tag).toContain('action="/search"');
    expect(form).toContain('name="q"');
    expect(form).toContain('id="home-location"');
    expect(form).not.toContain('name="area"');
    expect(html).toContain("What do you need?");
    expect(html).toContain("Free to browse");
    expect(html).toContain("Sign in only to send an enquiry");
    expect(html.indexOf('class="lp-search"')).toBeLessThan(
      html.indexOf("What does your car need?"),
    );
    expect(html.match(/<h1\b/g)).toHaveLength(1);
  });

  it("shows the five categories with live counts", () => {
    for (const [slug, words] of [
      ["wash-and-detailing", "4 businesses"],
      ["repairs-and-maintenance", "3 businesses"],
      ["glass-repair-and-replacement", "2 businesses"],
      ["tyres-and-wheel-alignment", "1 business"],
    ] as const) {
      const tile = new RegExp(`href="/services/${slug}".*?</a>`).exec(
        html,
      )?.[0];
      expect(tile).toContain(words);
    }
    // The fifth tile points at the fines band on this page, not the fines pages.
    expect(html).toContain('href="#fines"');
  });

  it("lists live businesses without an account, with the sign-in hint", () => {
    expect(html).toContain("Businesses you can explore");
    expect(html).toContain("See all 14 →");
    expect(html).toContain(
      `href="/business/${catalogue.listings[0]?.public_id ?? ""}"`,
    );
    expect(html).toContain("Shine Studio");
    expect(html).toContain("Comes to you");
    expect(html).toContain('class="cx-lcard"');
    // No location filter: never a coverage claim or a distance.
    expect(text).not.toContain("serves your area");
    expect(text).not.toContain("straight-line");
  });

  it("has one intro: the brand intro, not the mockup one (B-01, B-09)", () => {
    expect(html).toContain('id="cx-intro"');
    expect(html).toContain("/intro/intro.js");
    expect(html).not.toContain('id="intro"');
    expect(html).not.toContain('class="intro-sub"');
    expect(html).not.toContain('class="intro-skip"');
  });

  it("keeps the page when the catalogue can't be read", () => {
    const h = render({ catalogue: null });
    expect(h).toContain("Businesses can't load right now.");
    expect(h).toContain('class="lp-search"');
    expect(h).toContain("See businesses");
  });

  it("keeps the hero objects, the fines and business bands; drops the glimpse and the timeline", () => {
    for (const keep of [
      'class="floats"',
      'class="obj o-note"',
      'class="obj o-timer"',
      'id="fines"',
      'id="business"',
      "Look first. Sign up when you're ready.",
    ])
      expect(html).toContain(keep);
    for (const gone of [
      'id="glimpse"',
      'class="gcard"',
      'id="how"',
      'id="quote-sec"',
      'class="keys"',
      'id="start"',
    ])
      expect(html).not.toContain(gone);
  });

  it("keeps the official fines links as a fallback in the fines band (D-003)", () => {
    expect(html).toContain("Prefer to check yourself?");
    expect(html).toContain('href="https://rtmc.co.za/"');
    expect(html).toContain('href="https://www.rtia.co.za/"');
    expect(html).toContain("Link checked 2026-11-11.");
  });

  it("offers only the official sites where My fines is off", () => {
    const off = render({ catalogue }, false);
    expect(off).toContain('href="https://rtmc.co.za/"');
    expect(off).toContain("Check your traffic fines");
    expect(off).not.toContain('href="#fines"');
    expect(off).not.toContain("Sign in to see your fines");
    expect(off).not.toContain("pay them in one");
  });

  it("uses the free-to-list copy: no pilot, R0 or CarworX fee wording (B-12)", () => {
    expect(html).toContain("Free to browse · Free to list");
    expect(html).toContain("Free to list.");
    expect(html).toContain("Paid directly.");
    expect(text).not.toMatch(/pilot|R0|CarworX fee/i);
  });

  it("has no demo, mock, concept or fictional wording", () => {
    for (const word of ["fictional", "demo", "mock", "concept", "prototype"])
      expect(text).not.toContain(word);
  });

  it("links to real routes only", () => {
    const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1] ?? "");
    for (const href of hrefs)
      expect(href).toMatch(
        /^(https:\/\/(rtmc\.co\.za|www\.rtia\.co\.za)\/|\/|#[a-z0-9-]+|\/(search(\/location|\?category=[a-z-]+)?|fines|fines\/mine|account|account\/saved\?add=[0-9a-f-]+|my-business|support|privacy|terms|sign-in(\?returnTo=%2Ffines%2Fmine)?|sign-up|list-your-business\/details|services\/[a-z-]+|business\/[a-z0-9-]+)|\/#(services|fines|business))$/,
      );
  });

  it("puts Sign in and Sign up in the shared header and in its menu sheet", () => {
    const header = html.slice(
      html.indexOf("<header"),
      html.indexOf("</header>"),
    );
    expect(header).toContain('href="/sign-in"');
    expect(header).toContain('href="/sign-up"');
    const sheet = html.slice(html.indexOf('class="cx-sheet"'));
    expect(sheet).toContain('href="/sign-up"');
  });

  it("uses the shared header's section links, with no mockup nav or All services", () => {
    const header = html.slice(
      html.indexOf("<header"),
      html.indexOf("</header>"),
    );
    expect(header).toContain('href="/#services"');
    expect(header).toContain('href="/#fines"');
    expect(header).toContain('href="/#business"');
    expect(html).not.toContain("All services");
  });

  it("keeps business information public and sends the application button to get listed", () => {
    expect(html).toContain('href="/#business"');
    expect(html).toContain('id="business"');
    expect(html).toMatch(
      /href="\/list-your-business\/details"[\s\S]{0,100}List your business free/,
    );
  });

  it("loads its stylesheets and script on this route only", () => {
    expect(links()).toHaveLength(4);
    expect(html).toContain('<script src="/home/home.js" defer="">');
    const js = readFileSync(
      new URL("../../public/home/home.js", import.meta.url),
      "utf8",
    );
    expect(js).not.toMatch(/fetch\(|localStorage|document\.cookie/);
  });

  it("is briefly cacheable when the catalogue loaded, never when it failed", () => {
    const h = (v: string | null) =>
      new Headers(
        headers({
          loaderHeaders: new Headers(v ? { "Cache-Control": v } : {}),
        } as never),
      ).get("Cache-Control");
    expect(h("public, max-age=300")).toBe("public, max-age=300");
    expect(h("no-store")).toBe("no-store");
  });

  it("puts the most-checked businesses first", () => {
    const picked = pickCards([
      listing(3),
      listing(4, { verification_labels: ["a", "b"] }),
      listing(5, { verification_labels: ["a"] }),
    ]);
    expect(picked.map((l) => l.display_name)).toEqual([
      "Business 4",
      "Business 5",
      "Business 3",
    ]);
  });
});
