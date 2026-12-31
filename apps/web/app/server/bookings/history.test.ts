import { describe, expect, it } from "vitest";

import { csvCell, historyCsv, historyFilters, trailText } from "./history";

const filters = (s: string) =>
  historyFilters(new URLSearchParams(s), "2026-12-31");

describe("booking history", () => {
  it("reads the filters, and falls back to the past month", () => {
    expect(filters("")).toEqual({
      from: "2026-12-02",
      to: "2026-12-31",
      status: "",
      member: "",
      problem: false,
    });
    expect(filters("from=2026-12-31&to=2026-12-01").problem).toBe(true);
    expect(filters("status=completed&member=x")).toMatchObject({
      status: "completed",
      member: "",
    });
    // A coming job is in the future, so the end may be too.
    expect(filters("from=2026-12-01&to=2027-01-31").to).toBe("2027-01-31");
  });
  it("never writes a formula into the spreadsheet", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell('+1,"a"')).toBe('"\'+1,""a"""');
    expect(csvCell("Wash, wax")).toBe('"Wash, wax"');
    const file = historyCsv([
      {
        id: "1",
        starts_at: "2026-12-30T08:00:00Z",
        state: "completed",
        cancelled_by: null,
        extra: true,
        service: "Wash",
        customer: "@cara",
        people: null,
        paid_minor: 12550,
        refunded_minor: 0,
      },
    ]);
    expect(file).toContain("Extra work: Wash,'@cara,,Done,125.50,0.00\r\n");
  });
  it("says who did what", () => {
    const line = (kind: string, more = {}) =>
      trailText({
        kind,
        by_side: null,
        member: null,
        refund_minor: null,
        ...more,
      });
    expect(line("staff_assigned", { member: "Lerato" })).toBe(
      "Lerato put on the job",
    );
    expect(line("cancelled", { by_side: "customer", refund_minor: 5000 })).toBe(
      "Cancelled by the customer, R\u00a050 to refund",
    );
    expect(line("hold_placed")).toBeNull();
  });
});
