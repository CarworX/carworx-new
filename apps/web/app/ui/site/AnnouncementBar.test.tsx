import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { AnnouncementBar } from "./AnnouncementBar";

describe("announcement bar (D-104)", () => {
  it("draws nothing when there is no news", () => {
    expect(renderToStaticMarkup(<AnnouncementBar announcement={null} />)).toBe(
      "",
    );
  });

  it("shows the text and its link", () => {
    const html = renderToStaticMarkup(
      <AnnouncementBar
        announcement={{
          text: "CarworX is in Gauteng.",
          link: { href: "/search", label: "Find a service" },
        }}
      />,
    );
    expect(html).toContain('aria-label="Announcement"');
    expect(html).toContain("CarworX is in Gauteng.");
    expect(html).toContain('href="/search"');
  });
});

describe("page headings (D-104)", () => {
  const routes = join(import.meta.dirname, "..", "..", "routes");
  it.each(
    readdirSync(routes).filter(
      (f) => f.endsWith(".tsx") && !f.includes(".test.") && !f.startsWith("_"),
    ),
  )("%s has no breadcrumb trail", (file) => {
    expect(readFileSync(join(routes, file), "utf8")).not.toMatch(
      /breadcrumb|cx-crumbs/i,
    );
  });
});
