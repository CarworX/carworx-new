// The amount charged is the amount shown, with and without a running discount.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const FULL = "GP-2026-118452"; // R450, no discount
const DISCOUNTED = "GP-2026-131204"; // R600, R300 until the end of 2027
const query = vi.hoisted(() => vi.fn());

vi.mock("pg", () => ({
  Client: class {
    connect = () => Promise.resolve();
    end = () => Promise.resolve();
    query = query;
  },
}));
vi.mock("../auth/session.server", () => ({
  requireSignedIn: () =>
    Promise.resolve({
      headers: new Headers(),
      user: { id: "customer" },
      supabase: {
        rpc: () =>
          Promise.resolve({ data: [{ state: "approved" }], error: null }),
      },
    }),
}));

const list = await import("./fines.mine");
const detail = await import("./fines.$id");
const context = {
  security: { csrfToken: "t" },
  cloudflare: {
    env: {
      CARWORX_ENV: "staging",
      FINES_PROVIDER: "sandbox",
      FORMS_DB: { connectionString: "postgres://test.example/db" },
    },
  },
};
const request = (fields: [string, string][]) =>
  new Request("https://test.example/fines/mine", {
    method: "POST",
    body: new URLSearchParams(fields),
  });
const payList = (ids: string[], shown: Record<string, string>) =>
  list.action({
    request: request([
      ["intent", "checkout"],
      ...ids.map((id): [string, string] => ["notice", id]),
      ...Object.entries(shown).map(([id, cents]): [string, string] => [
        `shown:${id}`,
        cents,
      ]),
    ]),
    context,
  } as never);
const payOne = (id: string, shown: string) =>
  detail.action({
    request: request([["shown", shown]]),
    context,
    params: { id },
  } as never);

/** The cents each checkout sent to the payment record. */
const charged = () => query.mock.calls.map((c) => (c[1] as unknown[])[2]);
const refused = {
  data: { problem: expect.stringContaining("Nothing was charged") as string },
  init: { status: 409 },
};

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-31T10:00:00+02:00") });
  query.mockReset().mockResolvedValue({ rows: [{ id: "payment" }] });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("fines checkout amount", () => {
  it("charges the discounted price while the discount runs", async () => {
    await payOne(DISCOUNTED, "30000");
    await payList([DISCOUNTED], { [FULL]: "45000", [DISCOUNTED]: "30000" });
    await payList([FULL, DISCOUNTED], {
      [FULL]: "45000",
      [DISCOUNTED]: "30000",
    });
    expect(charged()).toEqual([30000, 30000, 75000]);
  });

  it("charges the full price once the discount has ended", async () => {
    vi.setSystemTime(new Date("2028-01-01T00:00:00+02:00"));
    await payOne(DISCOUNTED, "60000");
    expect(charged()).toEqual([60000]);
  });

  it("stops, and charges nothing, when the price changed after the page opened", async () => {
    vi.setSystemTime(new Date("2028-01-01T00:00:00+02:00"));
    expect(await payOne(DISCOUNTED, "30000")).toMatchObject(refused);
    expect(
      await payList([DISCOUNTED], { [DISCOUNTED]: "30000" }),
    ).toMatchObject(refused);
    expect(query).not.toHaveBeenCalled();
  });

  it("never charges an amount the browser made up or left out", async () => {
    for (const shown of ["1", "", "-1", "3e4", "30000.0"])
      expect(await payOne(DISCOUNTED, shown)).toMatchObject(refused);
    expect(await payList([DISCOUNTED], {})).toMatchObject(refused);
    expect(query).not.toHaveBeenCalled();
  });

  it("counts a fine sent twice once", async () => {
    await payList([FULL, FULL], { [FULL]: "45000" });
    expect(charged()).toEqual([45000]);
  });
});
