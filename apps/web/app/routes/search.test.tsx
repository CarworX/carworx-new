import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { PageModel } from "../server/search/page";
import SearchPage from "./search";

function render(m: PageModel) {
  const Page = SearchPage as unknown as (p: {
    loaderData: PageModel & { now: string };
  }) => React.JSX.Element;
  return renderToStaticMarkup(
    <Page loaderData={{ now: "2026-11-25T08:00:00Z", ...m }} />,
  ).replace(/&#x27;/g, "'");
}

const results: PageModel = {
  kind: "results",
  lat: "-26.146",
  lng: "28.041",
  near: "Rosebank",
  category: "",
  radius: 25,
  body: {
    fixed: {
      items: [
        {
          public_id: "de3c1000-0000-4000-8000-000000000001",
          display_name: "Shine Studio",
          metro: "Gauteng",
          service_name: "Wash & valet",
          category_slug: "wash-and-detailing",
          verification_labels: ["Identity checked"],
          distance_km: 0.4,
          public_latitude: -26.146,
          public_longitude: 28.041,
        },
      ],
      next: null,
    },
    mobile: { items: [], next: null },
  } as never,
  radiusLinks: [5, 10, 25, 50].map((r) => ({
    radius: r,
    href: `/search?radius=${String(r)}`,
    current: r === 25,
  })),
  categoryLinks: [
    { slug: "", label: "All services", href: "/search?x", current: true },
    {
      slug: "wash-and-detailing",
      label: "Wash & Detailing",
      href: "/search?y",
      current: false,
    },
  ],
  moreFixed: null,
  moreMobile: null,
  showMap: null,
  mapImage: null,
};

describe("/search page: the Sites preview search screen", () => {
  it("browse state: preview head, GET form, service pills and the side card", () => {
    const h = render({
      kind: "browse",
      q: "",
      category: "",
      radius: 25,
      body: {
        fixed: null,
        mobile: null,
        all: { items: [], next: null },
      } as never,
      categoryLinks: [
        { slug: "", label: "All services", href: "/search", current: true },
      ],
      moreAll: null,
    });
    expect(h.match(/<h1\b/g)).toHaveLength(1);
    expect(h).toContain("Find a car service");
    expect(h).toMatch(/<form[^>]*action="\/search"/);
    expect(h).toContain('name="q"');
    expect(h).toContain("What do you need?");
    expect(h).not.toMatch(/name="area"[^>]*required/);
    expect(h).toContain('class="card summary"');
    expect(h).toContain('class="cx-h1"');
    expect(h).toContain('href="/sign-up"');
  });

  it("results: the card's name is its one link, with labels and distance", () => {
    const h = render(results);
    expect(h).toContain("Businesses near Rosebank");
    expect(
      h.match(/href="\/business\/de3c1000-0000-4000-8000-000000000001"/g),
    ).toHaveLength(1);
    expect(h).toContain("Identity checked");
    expect(h).toContain("Gauteng");
    expect(h).toContain("0.4 km");
    expect(h).toContain("straight-line");
    expect(h).toContain('aria-current="page"');
    expect(h).toContain("1 result");
    const m0 = /.{0,60}(fictional|example listing|demo).{0,40}/i.exec(h);
    expect(m0?.[0] ?? "").toBe("");
  });

  it("results with nothing found keep the demand route", () => {
    const h = render({
      ...results,
      body: {
        fixed: { items: [], next: null },
        mobile: { items: [], next: null },
      } as never,
    });
    expect(h).toContain('href="/notify-me?category="');
  });

  it("browse results: businesses without an area, no distance chips", () => {
    const h = render({
      kind: "browse",
      q: "Shine",
      category: "",
      radius: 25,
      body: {
        fixed: null,
        mobile: null,
        all: {
          items: [
            {
              public_id: "de3c1000-0000-4000-8000-000000000001",
              display_name: "Shine Studio",
              metro: "Gauteng",
              mode: "fixed",
              service_name: "Wash & valet",
              category_slug: "wash-and-detailing",
              verification_labels: [],
              public_address: "1 Synthetic Road",
            },
          ],
          next: "cursor",
        },
      } as never,
      categoryLinks: [
        {
          slug: "",
          label: "All services",
          href: "/search?q=Shine",
          current: true,
        },
      ],
      moreAll: "/search?q=Shine&all_cursor=cursor",
    });
    expect(h).toContain("Businesses matching “Shine”");
    expect(h).toContain(
      'href="/business/de3c1000-0000-4000-8000-000000000001"',
    );
    expect(h).toContain('value="Shine"');
    expect(h).toContain("More businesses →");
    expect(h).not.toContain("Within 25 km");
    expect(h).not.toContain("straight-line");
  });
});
