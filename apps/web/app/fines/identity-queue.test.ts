import { describe, expect, it } from "vitest";

import {
  checkCounts,
  checkRows,
  declineReason,
  DECLINE_REASONS,
  hoursWaiting,
  NOTE_MAX,
  OTHER_REASON,
  personName,
  statusBadge,
  type CheckRow,
} from "./identity-queue";

const row: CheckRow = {
  id: "de3c1000-0000-4000-8000-000000000001",
  user_id: "de3c1000-0000-4000-8000-000000000002",
  status: "in_review",
  id_last4: "1234",
  attempt: 1,
  reference: "VR-2611-DE3C1000",
  account_name: "Pat Synthetic",
  email: "pat@example.test",
  provider_session_id: "de3c1000-0000-4000-8000-000000000003",
  decline_reason: null,
  note: null,
  decided_by: null,
  locked: false,
  created_at: "2026-11-25T10:00:00Z",
  decided_at: null,
};

describe("checkRows and checkCounts", () => {
  it("keeps only well-formed rows", () => {
    expect(checkRows({ data: [row, { id: "x" }], error: null })).toEqual([row]);
  });

  it("returns null on an error or an unusable reply", () => {
    expect(checkRows({ data: null, error: { code: "42501" } })).toBeNull();
    expect(checkRows({ data: { row }, error: null })).toBeNull();
    expect(checkCounts({ data: [], error: null })).toBeNull();
    expect(checkCounts({ data: null, error: { code: "42501" } })).toBeNull();
  });

  it("reads the three counts", () => {
    const counts = { in_review: 4, approved: 142, declined: 11 };
    expect(checkCounts({ data: [counts], error: null })).toEqual(counts);
  });
});

describe("a check's labels", () => {
  it("names the person, or the account when it has no name", () => {
    expect(personName(row)).toBe("Pat Synthetic");
    expect(personName({ ...row, account_name: null })).toBe("Account de3c1000");
  });

  it("calls a check nobody finished just that", () => {
    expect(statusBadge("declined").label).toBe("Declined");
    expect(statusBadge("abandoned").label).toBe("Not finished");
  });
});

describe("hoursWaiting", () => {
  it("counts whole hours, never negative", () => {
    const now = Date.parse("2026-11-25T13:30:00Z");
    expect(hoursWaiting("2026-11-25T10:00:00Z", now)).toBe(3);
    expect(hoursWaiting("2026-11-25T14:00:00Z", now)).toBe(0);
  });
});

describe("declineReason", () => {
  it("is the listed reason, with the note after it when there is one", () => {
    expect(declineReason(DECLINE_REASONS[2], null)).toBe(
      "Name doesn't match the account.",
    );
    expect(declineReason(DECLINE_REASONS[2], " Use your\nown ID. ")).toBe(
      "Name doesn't match the account. Use your own ID.",
    );
  });

  it("needs the admin's own words for Other, three characters or more", () => {
    expect(declineReason(OTHER_REASON, "  ID photo cut off  ")).toBe(
      "ID photo cut off",
    );
    expect(declineReason(OTHER_REASON, "no")).toBeNull();
    expect(declineReason(OTHER_REASON, null)).toBeNull();
  });

  it("always fits the 240 characters the database takes", () => {
    for (const reason of DECLINE_REASONS)
      expect(
        declineReason(reason, "x".repeat(NOTE_MAX + 50))?.length,
      ).toBeLessThanOrEqual(240);
  });

  it("refuses a reason that is not on the list", () => {
    expect(declineReason("Because I said so", null)).toBeNull();
  });
});
