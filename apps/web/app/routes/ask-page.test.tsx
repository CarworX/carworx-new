import { renderToStaticMarkup } from "react-dom/server";
import { createRoutesStub } from "react-router";
import { describe, expect, it } from "vitest";

import AskPage from "./p.$publicId.enquiry";

const ID = "de3c1000-0000-4000-8000-000000000001";

function render(extra: Record<string, unknown> = {}, actionData?: unknown) {
  const Page = AskPage as unknown as (p: {
    loaderData: unknown;
    actionData?: unknown;
  }) => React.JSX.Element;
  const Stub = createRoutesStub([
    {
      path: "/",
      Component: () => (
        <Page
          loaderData={{
            id: ID,
            href: `/business/${ID}`,
            business: "Shine Studio",
            service: { slug: "wash", name: "Wash & valet" },
            csrf: "csrf-token-for-test",
            siteKey: "1x00000000000000000000AA",
            signedIn: true,
            draft: null,
            ...extra,
          }}
          actionData={actionData}
        />
      ),
    },
  ]);
  return renderToStaticMarkup(<Stub />).replace(/&#x27;/g, "'");
}

const values = {
  message: "Do you do weekend washes?",
  service: "",
  car: "2019 Polo",
  timing: "this_week",
};

describe("/business/:name/enquiry", () => {
  it("signed in: asks what they need, never for a name or email (D-097)", () => {
    const h = render();
    expect(h.match(/<h1\b/g)).toHaveLength(1);
    for (const name of [
      "service",
      "car",
      "timing",
      "message",
      "consent",
      "csrf",
    ])
      expect(h).toMatch(new RegExp(`name="${name}`));
    expect(h).not.toMatch(/name="name"|name="email"/);
    expect(h).toContain('data-human-check="enquiry"');
    expect(h).not.toMatch(/<input[^>]*name="consent"[^>]*\bchecked\b/);
    expect(h).not.toContain('class="gate"');
  });

  it("signed out: the form and the sign-in step, closed until sent", () => {
    const h = render({ signedIn: false });
    expect(h).toContain('data-form="enquiry"');
    expect(h).not.toContain('name="consent"');
    expect(h).toMatch(/<dialog class="gate"(?![^>]*\bopen)/);
    const back = encodeURIComponent(`/business/${ID}/enquiry`);
    expect(h).toContain(`href="/sign-up?returnTo=${back}"`);
    expect(h).toContain(`href="/sign-in?returnTo=${back}"`);
  });

  it("without JavaScript a signed-out post opens the step with everything kept", () => {
    const h = render(
      { signedIn: false },
      { problem: "account_required", values },
    );
    expect(h).toMatch(/<dialog class="gate"[^>]*\bopen/);
    expect(h).toContain(`>${values.message}</textarea>`);
    expect(h).toContain('value="2019 Polo"');
    expect(h).toMatch(/<option value="" selected="">Something else/);
    expect(h).toMatch(/<input[^>]*value="this_week"[^>]*/);
  });

  it("signed in after the step: the kept enquiry is back", () => {
    const h = render({ draft: values });
    expect(h).toContain(`>${values.message}</textarea>`);
    expect(h).toContain("Your message is kept.");
  });

  it("a refused send says why and keeps what they wrote", () => {
    const h = render({}, { problem: "check_failed", values });
    expect(h).toContain('data-problem="check_failed"');
    expect(h).toContain(`>${values.message}</textarea>`);
  });

  it("is closed without a site key", () => {
    const h = render({ siteKey: null });
    expect(h).toContain("Enquiries aren't available right now.");
    expect(h).not.toContain('data-form="enquiry"');
  });
});
