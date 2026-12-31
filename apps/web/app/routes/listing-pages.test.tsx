import { renderToStaticMarkup } from "react-dom/server";
import { createRoutesStub } from "react-router";
import { describe, expect, it } from "vitest";

import { openStatus } from "../catalogue/hours";
import CategoryPage from "./c.$category";
import ListingPage from "./p.$publicId";

/**
 * Render smoke tests: the Sites preview listing view (app.js `listing()`) and
 * the category page in the preview's search markup. Behaviour stays covered
 * by integration/pages.test.ts and integration/forms.test.ts.
 */
const ID = "de3c1000-0000-4000-8000-000000000001";
const listing = {
  public_id: ID,
  display_name: "Shine Studio",
  description: "Hand wash, valet and interior detailing while you wait.",
  metro: "Gauteng",
  mode: "fixed",
  public_address: "12 Kestrel Lane, Rosebank",
  service_name: "Wash & valet",
  category_slug: "wash-and-detailing",
  verification_labels: ["Identity checked"],
};

function renderListing(extra: Record<string, unknown> = {}) {
  const Page = ListingPage as unknown as (p: {
    loaderData: unknown;
    actionData?: unknown;
  }) => React.JSX.Element;
  const Stub = createRoutesStub([
    {
      path: "/",
      Component: () => (
        <Page
          loaderData={{
            listing,
            reviews: [],
            sort: "recent",
            eligibility: "sign_in",
            hours: [{ day: 1, opens: "08:00", closes: "17:00" }],
            today: 1,
            status: openStatus([], new Date("2026-11-16T08:00:00Z")),
            csrf: "csrf-token-for-test",
            canMessage: false,
            ...extra,
          }}
        />
      ),
    },
  ]);
  return renderToStaticMarkup(<Stub />).replace(/&#x27;/g, "'");
}

describe("/business/:name: the preview listing view", () => {
  it("has the preview's title block, tags, cards and message side card", () => {
    const h = renderListing();
    expect(h.match(/<h1\b/g)).toHaveLength(1);
    expect(h).toContain('class="cx-h1"');
    expect(h).toContain('class="tag green"');
    expect(h).toContain("Workshop you visit");
    expect(h).toContain("12 Kestrel Lane, Rosebank · Gauteng");
    expect(h).toContain('id="hours"');
    expect(h).toContain('id="enquiry"');
    expect(h).not.toMatch(/claim this|is this your business/i);
    expect(h).toContain('href="/services/wash-and-detailing"');
    expect(h).toContain('href="/sign-up"');
    expect(h).not.toMatch(/fictional|example listing|demo/i);
  });

  it("a mobile provider shows no address", () => {
    const h = renderListing({
      listing: { ...listing, mode: "mobile", public_address: null },
    });
    expect(h).toContain("Comes to you");
    expect(h).not.toContain("Kestrel Lane");
  });

  it("messages unavailable: keeps the notice and invites nobody to message", () => {
    for (const eligibility of ["sign_in", "message_first"]) {
      const h = renderListing({ eligibility });
      expect(h).toContain("Messages aren't available right now.");
      expect(h).toContain("Nothing is booked or paid through CarworX.");
      expect(h).not.toContain("from your free account");
      expect(h).not.toContain(`/business/${ID}/enquiry`);
      expect(h).not.toContain("Customers who send them a message");
      expect(h).not.toContain("Message them first.");
      expect(h).not.toMatch(/<(a|button)\b[^>]*>\s*Send a message/);
    }
  });

  it("messages available: every invitation opens the enquiry page", () => {
    const h = renderListing({ canMessage: true, eligibility: "message_first" });
    expect(h).toContain("Send an enquiry from your free account");
    expect(h).toContain("Message them first.");
    const to = `<a [^>]*href="/business/${ID}/enquiry"[^>]*>Send a`;
    expect(h.match(new RegExp(to, "g"))).toHaveLength(3);
    expect(h).not.toMatch(/name="message"/);
  });
});

describe("/services/:category in the preview's search markup", () => {
  const Page = CategoryPage as unknown as (p: {
    loaderData: unknown;
  }) => React.JSX.Element;
  const category = {
    key: "wash",
    slug: "wash-and-detailing",
    label: "Wash & Detailing",
    children: [],
  };
  const render = (d: Record<string, unknown>) =>
    renderToStaticMarkup(
      <Page
        loaderData={{
          category,
          now: "2026-11-25T08:00:00Z",
          place: null,
          radius: "25",
          filters: { type: null, comes_to_you: null, open: null, radius: null },
          items: [],
          more: null,
          problem: null,
          ...d,
        }}
      />,
    ).replace(/&#x27;/g, "'");

  it("marks the current service chip and lists cards without claiming coverage", () => {
    const h = render({ items: [listing] });
    expect(h).toMatch(
      /class="chip active" href="\/services\/wash-and-detailing"/,
    );
    expect(h).toContain(`href="/business/${ID}"`);
    expect(h).toContain("1 business<");
    expect(h).toContain("Set your location");
    expect(h).not.toContain("serves your area");
  });

  it("keeps the unavailable note", () => {
    expect(render({ problem: "unavailable" })).toContain(
      "Listings can't load right now.",
    );
  });

  it("near a place: says where, and every filter keeps the place", () => {
    const place = { lat: "-26.15", lng: "28.04", near: "Rosebank" };
    const h = render({
      place,
      filters: { type: null, comes_to_you: null, open: "1", radius: null },
      items: [{ ...listing, distance_km: 2.4 }],
    });
    expect(h).toContain("Rosebank");
    expect(h).toContain("1 business · nearest first");
    expect(h).toContain(
      'href="/services/wash-and-detailing?lat=-26.15&amp;lng=28.04&amp;near=Rosebank&amp;comes_to_you=1&amp;open=1"',
    );
    // The chip that is on switches itself off.
    expect(h).toMatch(
      /href="[^"]*near=Rosebank" aria-current="true">Open now</,
    );
  });

  it("near a place: only says nearest first when something has a distance", () => {
    const place = { lat: "-26.15", lng: "28.04", near: "Rosebank" };
    expect(render({ place, items: [listing] })).not.toContain("nearest first");
    const none = render({
      place,
      filters: { type: null, comes_to_you: null, open: "1", radius: null },
      more: "/services/wash-and-detailing?fixed_cursor=x",
    });
    expect(none).toContain("None of these are open right now.");
    expect(none).not.toContain("0+ businesses");
  });

  it("near a place with nothing: offers a wider area and another place", () => {
    const place = { lat: "-23.9", lng: "29.45", near: "Polokwane" };
    const h = render({ place });
    expect(h).toContain("0 businesses within 25 km");
    expect(h).toContain("Nothing near Polokwane yet.");
    expect(h).toContain("radius=50");
    expect(h).toContain("Change location");
  });
});
