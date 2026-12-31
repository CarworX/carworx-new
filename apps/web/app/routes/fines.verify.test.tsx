import { renderToStaticMarkup } from "react-dom/server";
import { createRoutesStub } from "react-router";
import { describe, expect, it } from "vitest";

import type { IdentityView } from "../fines/identity-view";
import VerifyFines from "./fines.verify";

function render(
  view: IdentityView,
  extra: {
    firstName?: string | null;
    problem?: string;
    sessionUrl?: string;
  } = {},
): string {
  const Page = VerifyFines as unknown as (p: {
    loaderData: unknown;
    actionData: unknown;
  }) => React.JSX.Element;
  const Stub = createRoutesStub([
    {
      path: "/fines/confirm-id",
      Component: () => (
        <Page
          loaderData={{
            csrf: "t",
            view,
            firstName: extra.firstName ?? null,
            sessionUrl: extra.sessionUrl ?? null,
          }}
          actionData={extra.problem ? { problem: extra.problem } : undefined}
        />
      ),
    },
  ]);
  return renderToStaticMarkup(<Stub initialEntries={["/fines/confirm-id"]} />);
}

describe("/fines/confirm-id", () => {
  it("intro: the start button is there and waits for the consent box", () => {
    const html = render({ kind: "intro" });
    expect(html).toContain("Confirm it&#x27;s you.");
    expect(html).toContain("Start verification");
    expect(html).toContain('name="consent"');
    expect(html).toContain("Tick the box above to continue.");
    // Server HTML leaves the button enabled: with JavaScript off, the native
    // `required` checkbox still applies; the browser disables it after hydration.
    expect(html).not.toMatch(/<button[^>]*disabled/);
    const box = /<input[^>]*>/g;
    const consent = [...html.matchAll(box)]
      .map((m) => m[0])
      .find((t) => t.includes('name="consent"'));
    expect(consent).toMatch(/\brequired\b/);
  });

  it("checking: names the person when it knows the first name, and says the page can be left", () => {
    const html = render({ kind: "checking" }, { firstName: "Thandi" });
    expect(html).toContain("Checking…");
    expect(html).toContain("Thanks, Thandi.");
    expect(html).toContain("This page updates by itself");
  });

  it("checking with an open session: shows Didit in a frame and names it", () => {
    const html = render(
      { kind: "checking" },
      { sessionUrl: "https://verify.didit.me/session/abc" },
    );
    expect(html).toContain("<iframe");
    expect(html).toContain("Didit, our verification partner, runs this check.");
    expect(html).not.toContain("Checking…");
  });

  it("a decided check never shows the frame", () => {
    expect(
      render(
        { kind: "approved", last4: "0823" },
        { sessionUrl: "https://verify.didit.me/session/abc" },
      ),
    ).not.toContain("<iframe");
  });

  it("approved: says so and links to the fines", () => {
    const html = render({ kind: "approved", last4: "0823" });
    expect(html).toContain("You&#x27;re verified.");
    expect(html).toContain("Your ID ending 0823 is confirmed.");
    expect(html).toContain('href="/fines/mine"');
  });

  it("in review: says a person is checking it", () => {
    const html = render({
      kind: "in_review",
      startedAt: "2026-11-25T12:32:00Z",
    });
    expect(html).toContain("A person is checking it.");
    expect(html).toContain("25 Nov 2026, 14:32 SAST");
    expect(html).toContain("We&#x27;ll email you either way.");
  });

  it("declined with tries left: the reason, the tries meter, and try again", () => {
    const html = render({
      kind: "declined",
      reason: "The selfie didn't match the photo on your ID.",
      used: 1,
      left: 2,
    });
    expect(html).toContain("We couldn&#x27;t confirm your ID.");
    expect(html).toContain(
      "The selfie didn&#x27;t match the photo on your ID.",
    );
    expect(html).toContain("Try 1 of 3 used · 2 left");
    expect(html).toContain("Try again");
  });

  it("locked: no tries left, the reason, and the way forward", () => {
    const html = render({
      kind: "locked",
      reason: "The ID photo was too blurry or dark to read.",
      reference: "VR-2611-DE3C1000",
    });
    expect(html).toContain("Last reason");
    expect(html).toContain("VR-2611-DE3C1000");
    expect(html).toContain("after 3 tries.");
    expect(html).toContain("3 of 3 tries used");
    expect(html).toContain('href="/support"');
  });

  it("shows the consent message when the start was sent without the box", () => {
    expect(render({ kind: "intro" }, { problem: "consent" })).toContain(
      "Tick the box to continue.",
    );
  });

  it("uses no fictional, demo, mock, sandbox or pilot wording", () => {
    for (const view of [
      { kind: "intro" },
      { kind: "checking" },
      { kind: "approved", last4: "0823" },
      { kind: "in_review", startedAt: "2026-11-25T12:32:00Z" },
      { kind: "locked", reason: "x", reference: null },
    ] as IdentityView[]) {
      const text = render(view).toLowerCase();
      for (const word of ["fictional", "demo", "mock", "sandbox", "pilot"])
        expect(text).not.toContain(word);
    }
  });
});
