import { describe, expect, it, vi } from "vitest";

import { loader as robots } from "./robots";
import { loader as sitemap } from "./sitemap";

const args = (environment: "staging" | "production") =>
  ({
    context: {
      security: {
        config: {
          environment,
          appOrigin: "https://carworx.example.test",
          supabaseUrl: "https://db.example.test",
          supabasePublishableKey: "synthetic",
        },
      },
    },
  }) as unknown as Parameters<typeof robots>[0] & Parameters<typeof sitemap>[0];

describe("search engine files", () => {
  it("keep staging out of search engines", async () => {
    expect(await robots(args("staging")).text()).toBe(
      "User-agent: *\nDisallow: /\n",
    );
    expect((await sitemap(args("staging"))).status).toBe(404);
  });
  it("open only public pages on the live site", async () => {
    const text = await robots(args("production")).text();
    expect(text).toContain("Disallow: /admin");
    expect(text).toContain("Sitemap: https://carworx.example.test/sitemap.xml");
    vi.stubGlobal("fetch", () =>
      Promise.resolve(Response.json([{ slug: "synthetic-motors" }])),
    );
    const xml = await (await sitemap(args("production"))).text();
    vi.unstubAllGlobals();
    expect(xml).toContain("/business/synthetic-motors</loc>");
    expect(xml).toContain("/services/wash-and-detailing</loc>");
    expect(xml).not.toContain("/fines</loc>");
  });
  it("list every business, past the API's 1,000 rows a read", async () => {
    const offsets: string[] = [];
    vi.stubGlobal("fetch", (url: URL | string) => {
      const offset = new URL(url).searchParams.get("offset") ?? "";
      offsets.push(offset);
      const count = offset === "0" ? 1000 : 1;
      return Promise.resolve(
        Response.json(
          Array.from({ length: count }, (_, i) => ({
            slug: `s-${offset}-${String(i)}`,
          })),
        ),
      );
    });
    const xml = await (await sitemap(args("production"))).text();
    vi.unstubAllGlobals();
    expect(offsets).toEqual(["0", "1000"]);
    expect(xml).toContain("/business/s-1000-0</loc>");
  });
});
