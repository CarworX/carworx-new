import { describe, expect, it } from "vitest";

import { moneyView, periodFrom, type MoneyReport } from "./view";

const TODAY = "2026-12-31";
const sum = (cents: number, count: number, businesses = 1) => ({
  cents,
  fee_cents: 0,
  count,
  businesses,
});
const report = (over: Partial<MoneyReport> = {}): MoneyReport => ({
  from: "2026-12-25",
  to: TODAY,
  before_from: "2026-12-18",
  since: "2026-11-12",
  test: true,
  all: sum(1_234_500, 1200),
  now: sum(60_050, 3),
  before: sum(40_000, 4),
  days: [
    { day: "2026-12-26", cents: 45_000, count: 2 },
    { day: "2026-12-31", cents: 15_050, count: 1 },
  ],
  services: [
    { name: "Wash", cents: 45_000 },
    { name: "Tyres", cents: 15_050 },
  ],
  people: [{ name: null, cents: 60_050 }],
  businesses: [],
  ...over,
});
const q = (s: string) => periodFrom(new URLSearchParams(s), TODAY);

describe("the period in the address", () => {
  it.each([
    ["", "month", "2026-12-02"],
    ["period=week", "week", "2026-12-25"],
    ["period=year", "year", "2026-01-01"],
    ["period=nonsense", "month", "2026-12-02"],
  ])("%s", (query, period, from) => {
    expect(q(query)).toEqual({ period, from, to: TODAY, problem: false });
  });
  it("turns down days before the database's first", () => {
    expect(q("period=custom&from=2019-12-31&to=2020-01-31").problem).toBe(true);
    expect(q("period=custom&from=2020-01-01&to=2020-01-31").problem).toBe(
      false,
    );
  });
  it("takes a custom one", () => {
    expect(q("period=custom&from=2026-02-01&to=2026-02-28")).toEqual({
      period: "custom",
      from: "2026-02-01",
      to: "2026-02-28",
      problem: false,
    });
    expect(q("period=custom").problem).toBe(false);
  });
  it.each([
    "from=2026-03-02&to=2026-03-01",
    "from=2026-02-30&to=2026-03-01",
    "from=2026-12-01&to=2027-01-01",
    "from=2020-01-01&to=2026-01-01",
    "from=x&to=2026-01-01",
  ])("says when %s can't be used", (query) => {
    const p = q(`period=custom&${query}`);
    expect(p.problem).toBe(true);
    expect([p.from, p.to]).toEqual(["2026-12-02", TODAY]);
  });
});

describe("the figures", () => {
  it("compares with the period before", () => {
    const v = moneyView(report(), "business", "week");
    expect(
      v.tiles.map((t) => [t.value, t.change?.way, t.change?.text]),
    ).toEqual([
      ["R\u00a0601", "up", "+50.1%"],
      ["3", "down", "−25.0%"],
      ["R\u00a0200", "up", "+100.2%"],
    ]);
    expect(v.totalNote).toBe(
      "1\u00a0200 completed bookings since 12 Nov 2026.",
    );
  });
  it("draws a column for every day, also an empty one", () => {
    const { chart } = moneyView(report(), "business", "week");
    expect(chart.unit).toBe("day");
    expect(chart.out).toHaveLength(7);
    expect(chart.out[0]).toMatchObject({ jobs: "0 bookings", share: 0 });
    expect(chart.out[6]).toMatchObject({ jobs: "1 booking", label: "Thu" });
    expect(chart.lines.at(-1)?.share).toBe(1);
    expect(Math.max(...chart.out.map((c) => c.share))).toBeLessThanOrEqual(1);
  });
  it("adds up weeks and months", () => {
    const weeks = moneyView(
      report({ from: "2026-11-01" }),
      "business",
      "custom",
    ).chart;
    expect(weeks.unit).toBe("week");
    expect(weeks.out).toHaveLength(9);
    const months = moneyView(
      report({ from: "2026-01-01" }),
      "business",
      "year",
    ).chart;
    expect(months.unit).toBe("month");
    expect(months.out).toHaveLength(12);
    expect(months.out[11]?.value).toBe("R\u00a0601");
  });
  it("copes with nothing earned yet", () => {
    const none = sum(0, 0, 0);
    const v = moneyView(
      report({
        since: null,
        all: none,
        now: none,
        before: none,
        days: [],
        services: [],
        people: [],
      }),
      "business",
      "month",
    );
    expect(v.totalNote).toBe("No completed bookings yet.");
    expect(v.tiles[2]).toMatchObject({ value: "–", change: { way: "new" } });
  });
  it("shows admins value, fees and businesses", () => {
    const v = moneyView(report(), "platform", "week");
    expect(v.tiles.map((t) => t.label)).toEqual([
      "Booking value",
      "CarworX fees",
      "Completed bookings",
      "Active businesses",
    ]);
  });
});
