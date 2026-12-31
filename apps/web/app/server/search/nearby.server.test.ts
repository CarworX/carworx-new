import { afterEach, describe, expect, it, vi } from "vitest";

import type { SearchArgs, SearchDeps, SearchRow } from "./handler";
import { nearby } from "./nearby.server";

const config = {
  supabaseUrl: "https://synthetic.invalid",
  supabasePublishableKey: "synthetic",
};
const place = { lat: "-26.15", lng: "28.04", near: "Rosebank" };
const row = (n: number, mode: string): SearchRow => ({
  public_id: `5ea01000-0000-4000-8000-00000000000${String(n)}`,
  display_name: `Synthetic ${String(n)}`,
  description: "Synthetic",
  metro: "Gauteng",
  mode,
  service_slug: "wash",
  service_name: "Wash",
  category_slug: "wash-and-detailing",
  category_name: "Wash & Detailing",
  public_address: null,
  public_latitude: null,
  public_longitude: null,
  verification_labels: [],
  distance_bucket: mode === "fixed" ? 12 : null,
});

function deps(over: Partial<SearchDeps> = {}) {
  const asked: SearchArgs[] = [];
  const value: SearchDeps = {
    cursorKey: "synthetic-cursor-key-".repeat(3),
    limits: () => Promise.resolve({ kind: "allowed" }),
    search: (args) => {
      asked.push(args);
      return Promise.resolve(
        args.group === "fixed" ? [row(1, "fixed")] : [row(2, "both")],
      );
    },
    ...over,
  };
  return { asked, value };
}
const look = (d: SearchDeps, options = {}) =>
  nearby(
    new Request("https://carworx.test/services/wash-and-detailing"),
    {},
    config,
    place,
    options,
    d,
  );

afterEach(() => vi.unstubAllGlobals());

describe("cards near a place", () => {
  it("gives premises a distance and mobile teams none", async () => {
    vi.stubGlobal("fetch", () => Promise.resolve(Response.json([])));
    const found = await look(deps().value);
    if (found.kind !== "found") throw new Error(found.kind);
    expect(found.fixed[0]).toMatchObject({ mode: "fixed", distance_km: 1.2 });
    expect(found.mobile[0]).toMatchObject({ mode: "both" });
    expect(found.mobile[0]).not.toHaveProperty("distance_km");
    expect(found.cookie).toBeDefined();
  });

  it("asks only for mobile teams when that filter is on", async () => {
    vi.stubGlobal("fetch", () => Promise.resolve(Response.json([])));
    const d = deps();
    await look(d.value, { comesToYou: true, category: "mobile-mechanic" });
    expect(d.asked).toHaveLength(1);
    expect(d.asked[0]).toMatchObject({
      group: "mobile",
      comesToYou: true,
      category: "mobile-mechanic",
    });
  });

  it("passes on the rate limit, bad cursors and an outage", async () => {
    const limited = deps({
      limits: () => Promise.resolve({ kind: "limited", retryAfterSeconds: 9 }),
    });
    expect(await look(limited.value)).toMatchObject({
      kind: "limited",
      retryAfterSeconds: 9,
    });
    expect(limited.asked).toEqual([]);
    expect((await look(deps().value, { fixedCursor: "made.up" })).kind).toBe(
      "bad_link",
    );
    expect((await look(deps({ search: undefined }).value)).kind).toBe(
      "unavailable",
    );
  });
});
