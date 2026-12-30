import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SearchArgs } from "./handler";

const pg = vi.hoisted<{
  queries: { sql: string; values: unknown[] }[];
  connections: number;
  search: { public_id: string }[];
  hours: () => Record<string, unknown>[];
}>(() => ({
  queries: [],
  connections: 0,
  search: [],
  hours: () => [],
}));

vi.mock("pg", () => ({
  Client: class {
    connect() {
      pg.connections += 1;
      return Promise.resolve();
    }
    query(sql: string, values: unknown[]) {
      pg.queries.push({ sql, values });
      // A throwing fake rejects, as the driver does.
      return new Promise((resolve) => {
        resolve({
          rows: sql.includes("listings_hours") ? pg.hours() : pg.search,
        });
      });
    }
    end() {
      return Promise.resolve();
    }
  },
}));

const { createCatalogueSearch, createListingsHours, groupHours } =
  await import("./db");

const A = "d6401000-0000-4000-8000-000000000001";
const B = "d6401000-0000-4000-8000-000000000002";
const row = { public_id: A, day: 1, opens: "08:00", closes: "17:00" };
const period = { day: 1, opens: "08:00", closes: "17:00" };
const args = {} as SearchArgs;
const URL = "postgres://synthetic";

beforeEach(() => {
  pg.queries = [];
  pg.connections = 0;
  pg.search = [{ public_id: A }, { public_id: B }];
  pg.hours = () => [row];
});

describe("search rows with opening hours", () => {
  it("adds hours in one more call on the same connection", async () => {
    const rows = await createCatalogueSearch(URL, { withHours: true })(args);
    expect(pg.connections).toBe(1);
    expect(pg.queries).toHaveLength(2);
    expect(pg.queries[1]?.values).toEqual([[A, B]]);
    // B has no rows: listed as none, not unknown.
    expect(rows.map((r) => r.hours)).toEqual([[period], []]);
  });

  it("still returns the results when the hours read fails", async () => {
    pg.hours = () => {
      throw new Error("function api.listings_hours does not exist");
    };
    const rows = await createCatalogueSearch(URL, { withHours: true })(args);
    expect(rows.map((r) => r.public_id)).toEqual([A, B]);
    expect(rows.map((r) => r.hours)).toEqual([undefined, undefined]);
  });

  it("does not read hours unless asked, or with no results", async () => {
    await createCatalogueSearch(URL)(args);
    expect(pg.queries).toHaveLength(1);
    pg.search = [];
    await createCatalogueSearch(URL, { withHours: true })(args);
    expect(pg.queries).toHaveLength(2);
  });

  it("reads hours alone for Home and category cards", async () => {
    const hours = await createListingsHours(URL)([A, A, B]);
    expect(pg.queries[0]?.values).toEqual([[A, B]]);
    expect(hours.get(A)).toEqual([period]);
  });
});

describe("unverified hours rows", () => {
  it("leaves a listing unknown when its rows don't read cleanly", () => {
    const hours = groupHours([A, B], [{ ...row, closes: "07:00" }]);
    expect(hours.has(A)).toBe(false);
    expect(hours.get(B)).toEqual([]);
  });

  it("trusts nothing when a row is for a listing that wasn't asked for", () => {
    expect(groupHours([B], [row]).size).toBe(0);
  });
});
