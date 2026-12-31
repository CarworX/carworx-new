import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SiteDataContext } from "../ui/site/useSiteViewer";
import { SaveButton } from "./saved";

const id = "5ea01000-0000-4000-8000-000000000001";
const render = (signedIn: boolean, words = false) =>
  renderToStaticMarkup(
    <SiteDataContext
      value={{
        viewer: signedIn ? { firstName: "Thandi", initials: "T" } : null,
        csrf: "synthetic-csrf",
      }}
    >
      <SaveButton id={id} name="Synthetic Wash" words={words} />
    </SiteDataContext>,
  );

describe("the save heart", () => {
  it("signed out: a link that goes through sign-in, and saves nothing itself", () => {
    const html = render(false);
    expect(html).toContain(`href="/account/saved?add=${id}"`);
    expect(html).not.toContain("<form");
  });

  it("signed in: a form that works without scripts", () => {
    const html = render(true);
    expect(html).toMatch(
      /<form class="cx-save-form" action="\/account\/saved" method="post"/,
    );
    expect(html).toContain('name="csrf" value="synthetic-csrf"');
    expect(html).toContain(`name="listing" value="${id}"`);
    expect(html).toContain('aria-label="Save Synthetic Wash"');
    expect(html).toContain('aria-pressed="false"');
  });

  it("on the business page it says what it does", () => {
    expect(render(true, true)).toMatch(/<\/svg>Save<\/button>/);
  });
});
