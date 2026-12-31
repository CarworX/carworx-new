import { describe, expect, it } from "vitest";

import { notReady, type SetupResource } from "./setup";
import {
  bookingProblem,
  parseDay,
  parseInstant,
  parseLocalTime,
  parseRange,
  parseText,
  problemStatus,
  refundOnCancel,
  startTimes,
  whenRange,
} from "./shared";

const form = (entries: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.set(k, v);
  return f;
};

describe("booking times are South African", () => {
  it("reads a date-and-time input as SAST", () => {
    expect(parseLocalTime(form({ t: "2026-12-24T12:00" }), "t")).toBe(
      "2026-12-24T10:00:00.000Z",
    );
    expect(parseLocalTime(form({ t: "24/12/2026" }), "t")).toBeNull();
  });
  it("shows a stored range", () => {
    const r = parseRange('["2026-11-13 22:30:00+00","2026-11-13 23:30:00+00")');
    expect(whenRange(r.start, r.end)).toBe("Sat 14 Nov, 00:30 to 01:30");
  });
  it("takes a day from today to 60 days ahead", () => {
    // 23:00 UTC is already the next day in South Africa.
    const now = new Date("2026-11-13T23:00:00Z");
    expect(parseDay("2026-11-13", now)).toBeNull();
    expect(parseDay("2026-11-14", now)).toBe("2026-11-14");
    expect(parseDay("2027-01-13", now)).toBe("2027-01-13");
    expect(parseDay("2027-01-14", now)).toBeNull();
    expect(parseDay("tomorrow", now)).toBeNull();
  });
  it("needs a time zone on a slot", () => {
    expect(parseInstant(form({ s: "2026-11-14T09:00" }), "s")).toBeNull();
    expect(parseInstant(form({ s: "2026-11-14T09:00:00+02:00" }), "s")).toBe(
      "2026-11-14T07:00:00.000Z",
    );
  });
});

describe("database errors", () => {
  it("map to fixed wording, never database text", () => {
    expect(bookingProblem({ code: "42501" })).toBe("not_allowed");
    expect(bookingProblem({ code: "P0001", message: "capacity_full" })).toBe(
      "capacity_full",
    );
    expect(bookingProblem({ code: "P0001", message: "toString" })).toBe(
      "unavailable",
    );
    expect(bookingProblem({ code: "23514", message: "secret" })).toBe(
      "invalid_input",
    );
    expect(bookingProblem({ message: "fetch failed" })).toBe("unavailable");
  });
  it("carry a fitting status", () => {
    expect(problemStatus("unavailable")).toBe(503);
    expect(problemStatus("mfa_required")).toBe(403);
    expect(problemStatus("capacity_full")).toBe(409);
  });
});

it("refuses control characters", () => {
  expect(parseText(form({ n: "Bay\n1" }), "n", 1, 80)).toBeNull();
  expect(parseText(form({ n: "  Bay 1 " }), "n", 1, 80)).toBe("Bay 1");
});

it("reads free times, and says when it can't", async () => {
  const db = (result: { data: unknown; error: null | { code: string } }) => ({
    rpc: () => Promise.resolve(result),
  });
  expect(
    await startTimes(
      db({ data: [{ starts_at: "2026-11-16T06:00:00+00:00" }], error: null }),
      "request_slots",
      {},
    ),
  ).toEqual([{ iso: "2026-11-16T06:00:00.000Z", time: "08:00" }]);
  expect(
    await startTimes(
      db({ data: null, error: { code: "XX000" } }),
      "move_slots",
      {},
    ),
  ).toBeNull();
});

describe("what a customer gets back when they cancel", () => {
  const now = Date.parse("2026-11-16T06:00:00Z");
  const booking = {
    state: "confirmed",
    starts_at: "2026-11-17T06:00:00Z",
    moved_late: false,
    moved_by_business: false,
  } as const;
  const soon = "2026-11-16T09:00:00Z";
  it.each([
    ["24 hours before", {}, "full"],
    ["later than that", { starts_at: soon }, "none"],
    ["after moving it late", { moved_late: true }, "none"],
    [
      "after the business moved it",
      { starts_at: soon, moved_by_business: true },
      "full",
    ],
    ["paid too late", { state: "paid_after_expiry" }, "full"],
    ["not paid yet", { state: "awaiting_payment" }, "nothing_paid"],
  ] as const)("%s", (_, change, expected) => {
    expect(refundOnCancel({ ...booking, ...change }, now)).toBe(expected);
  });
});

describe("what stops a service from being booked", () => {
  const offer = { pricing: "fixed", kind: "bay", active: true } as const;
  const listing = { mode: "fixed", live: true, bands: 0 } as const;
  const bay: SetupResource = {
    id: "1",
    kind: "bay",
    mobile: false,
    active: true,
    hours: 5,
  };
  it("nothing, once a matching bay has hours", () => {
    expect(notReady(offer, listing, [bay])).toBeNull();
  });
  it("a listing that isn't live, a missing bay, or no hours", () => {
    expect(notReady(offer, { ...listing, live: false }, [bay])).toMatch(/live/);
    expect(notReady(offer, listing, [{ ...bay, kind: "team" }])).toMatch(
      /Add this below/,
    );
    expect(notReady(offer, listing, [{ ...bay, hours: 0 }])).toMatch(/hours/);
  });
  it("mobile work without travel set up, or priced by quote", () => {
    const mobile = { ...listing, mode: "mobile" } as const;
    expect(notReady(offer, mobile, [bay])).toMatch(/Travels/);
    expect(notReady(offer, mobile, [{ ...bay, mobile: true }])).toMatch(/far/);
    expect(
      notReady(offer, { ...mobile, bands: 1 }, [{ ...bay, mobile: true }]),
    ).toBeNull();
    expect(notReady({ ...offer, pricing: "quote" }, mobile, [bay])).toMatch(
      /enquiry/,
    );
  });
});
