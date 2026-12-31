import { randText } from "../../enquiries/view";
import { todayLocal } from "../bookings/shared";

/*
 * The figures of the Earnings page and the admin's Money page, in words. The
 * database adds up the payment records (money_report); this only groups the
 * days into columns and compares the period with the one before it.
 */

interface Sum {
  cents: number;
  fee_cents: number;
  count: number;
  businesses: number;
}
export interface MoneyReport {
  from: string;
  to: string;
  before_from: string;
  since: string | null;
  test: boolean;
  all: Sum;
  now: Sum;
  before: Sum;
  days: { day: string; cents: number; count: number }[];
  services: { name: string; cents: number }[];
  people: { name: string | null; cents: number }[];
  businesses: { name: string; cents: number }[];
}

export const PERIODS = [
  { key: "week", label: "Past week", days: 7 },
  { key: "month", label: "Past month", days: 30 },
  { key: "year", label: "Past year", days: 365 },
] as const;
export type Period = (typeof PERIODS)[number]["key"] | "custom";

const DAY = 86_400_000;
const at = (day: string) => Date.parse(`${day}T00:00:00Z`);
const key = (t: number) => new Date(t).toISOString().slice(0, 10);
export const addDays = (day: string, n: number) => key(at(day) + n * DAY);
/** A real calendar day, written as the date input sends it. */
export const isDay = (v: string | null): v is string =>
  v !== null &&
  /^20\d\d-\d\d-\d\d$/.test(v) &&
  !Number.isNaN(at(v)) &&
  key(at(v)) === v;
/** The longest custom period, as in the database. */
export const MAX_DAYS = 1100;
/** The earliest day the database reports on. */
export const FIRST_DAY = "2020-01-01";

const fmt = (o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...o });
const LONG = fmt({ day: "numeric", month: "short", year: "numeric" });
const SHORT = fmt({ day: "numeric", month: "short" });
const DAY_NAME = fmt({
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
});
const MONTH = fmt({ month: "long", year: "numeric" });
const MONTH_SHORT = fmt({ month: "short" });
const WEEKDAY = fmt({ weekday: "short" });
const DAY_ONLY = fmt({ day: "numeric" });
export const dayText = (day: string) => LONG.format(at(day));

/** The period in the address; a custom one that can't be used says so. */
export function periodFrom(
  query: URLSearchParams,
  today = todayLocal(),
): { period: Period; from: string; to: string; problem: boolean } {
  const wanted = query.get("period");
  if (wanted === "custom") {
    const from = query.get("from");
    const to = query.get("to");
    if (
      isDay(from) &&
      isDay(to) &&
      from >= FIRST_DAY &&
      from <= to &&
      to <= today &&
      (at(to) - at(from)) / DAY <= MAX_DAYS
    )
      return { period: "custom", from, to, problem: false };
    return {
      period: "custom",
      from: addDays(today, -29),
      to: today,
      problem: from !== null || to !== null,
    };
  }
  const p = PERIODS.find((x) => x.key === wanted) ?? PERIODS[1];
  return {
    period: p.key,
    from: addDays(today, 1 - p.days),
    to: today,
    problem: false,
  };
}

export interface Change {
  way: "up" | "down" | "flat" | "new";
  text: string;
  before: string;
}
function change(now: number, before: number, words: string): Change {
  if (before === 0) return { way: "new", text: "New this period", before: "" };
  const p = ((now - before) / before) * 100;
  const way = p >= 0.05 ? "up" : p <= -0.05 ? "down" : "flat";
  return {
    way,
    text: `${way === "up" ? "+" : way === "down" ? "−" : ""}${Math.abs(p).toFixed(1)}%`,
    before: words,
  };
}

/** Rounded to the rand: these are totals to compare, not amounts to pay. */
const rand = (cents: number) =>
  cents < 0
    ? `−${randText(Math.round(-cents / 100) * 100)}`
    : randText(Math.round(cents / 100) * 100);
const count = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, "\u00a0");

function axis(cents: number): string {
  const r = cents / 100;
  return r >= 1e6
    ? `R${String(+(r / 1e6).toFixed(1))}m`
    : r >= 1000
      ? `R${String(+(r / 1000).toFixed(1))}k`
      : `R${String(r)}`;
}

export interface Column {
  key: string;
  label: string;
  when: string;
  value: string;
  jobs: string;
  /** Height as a share of the top grid line. */
  share: number;
}

function columns(report: MoneyReport) {
  const from = at(report.from);
  const span = (at(report.to) - from) / DAY + 1;
  const unit = span <= 31 ? "day" : span <= 120 ? "week" : "month";
  const start = (t: number) => {
    if (unit === "day") return t;
    if (unit === "week")
      return from + Math.floor((t - from) / (7 * DAY)) * 7 * DAY;
    const d = new Date(t);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  };
  const sums = new Map<number, { cents: number; count: number }>();
  // Every column exists, also a day without a booking.
  for (let i = 0; i < span; i++)
    sums.set(start(from + i * DAY), { cents: 0, count: 0 });
  for (const d of report.days) {
    const sum = sums.get(start(at(d.day)));
    if (sum === undefined) continue;
    sum.cents += d.cents;
    sum.count += d.count;
  }
  const max = Math.max(0, ...[...sums.values()].map((s) => s.cents));
  let step = 10_000;
  for (let i = 0; max / step > 4; i++) step *= [2, 2.5, 2][i % 3] ?? 2;
  const top = Math.max(1, Math.ceil(max / step)) * step;
  const out: Column[] = [...sums].map(([t, s]) => ({
    key: key(t),
    label:
      unit === "month"
        ? MONTH_SHORT.format(t)
        : unit === "week"
          ? SHORT.format(t)
          : sums.size > 10
            ? DAY_ONLY.format(t)
            : WEEKDAY.format(t),
    when:
      unit === "day"
        ? DAY_NAME.format(t)
        : unit === "week"
          ? `Week of ${LONG.format(t)}`
          : MONTH.format(t),
    value: rand(s.cents),
    jobs: `${count(s.count)} booking${s.count === 1 ? "" : "s"}`,
    share: Math.max(0, s.cents) / top,
  }));
  const lines = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => ({
    text: axis(i * step),
    share: (i * step) / top,
  }));
  return { unit, out, lines };
}

const ranked = (
  rows: { name: string | null; cents: number }[],
  total: number,
  none: string,
) => {
  const max = Math.max(1, ...rows.map((r) => r.cents));
  return rows.map((r) => ({
    name: r.name ?? none,
    value: rand(r.cents),
    percent: total > 0 ? `${String(Math.round((r.cents / total) * 100))}%` : "",
    width: Math.max(0, Math.round((r.cents / max) * 100)),
  }));
};

export function moneyView(
  report: MoneyReport,
  scope: "business" | "platform",
  period: Period,
) {
  const { all, now, before } = report;
  const platform = scope === "platform";
  const versus =
    period === "custom"
      ? "the previous period of the same length"
      : `the previous ${period}`;
  const vs = (value: string) => `vs ${versus} · ${value}`;
  const average = (s: Sum) => (s.count === 0 ? 0 : s.cents / s.count);
  const value = {
    label: platform ? "Booking value" : "Earned",
    value: rand(now.cents),
    change: change(now.cents, before.cents, vs(rand(before.cents))),
  };
  const jobs = {
    label: "Completed bookings",
    value: count(now.count),
    change: change(now.count, before.count, vs(count(before.count))),
  };
  return {
    platform,
    test: report.test,
    total: rand(all.cents),
    totalNote:
      report.since === null
        ? "No completed bookings yet."
        : `${count(all.count)} completed booking${all.count === 1 ? "" : "s"} since ${dayText(report.since)}.`,
    range: `${dayText(report.from)} to ${dayText(report.to)} · compared with ${versus} (${dayText(report.before_from)} to ${dayText(addDays(report.from, -1))})`,
    tiles: platform
      ? [
          value,
          { label: "CarworX fees", value: rand(now.fee_cents), change: null },
          jobs,
          {
            label: "Active businesses",
            value: count(now.businesses),
            change: change(
              now.businesses,
              before.businesses,
              vs(count(before.businesses)),
            ),
          },
        ]
      : [
          value,
          jobs,
          {
            label: "Average booking",
            value: now.count === 0 ? "–" : rand(average(now)),
            change: change(
              average(now),
              average(before),
              vs(rand(average(before))),
            ),
          },
        ],
    chart: columns(report),
    lists: platform
      ? [
          {
            title: "Top businesses",
            rows: ranked(report.businesses, now.cents, ""),
          },
          { title: "By service", rows: ranked(report.services, now.cents, "") },
        ]
      : [
          { title: "By service", rows: ranked(report.services, now.cents, "") },
          {
            title: "By team member",
            rows: ranked(report.people, now.cents, "Nobody chosen"),
          },
        ],
  };
}
export type MoneyViewModel = ReturnType<typeof moneyView>;
