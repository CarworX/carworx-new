import { randText } from "../../enquiries/view";
import { addDays, isDay, MAX_DAYS } from "../money/view";
import {
  BUSINESS_STATE,
  todayLocal,
  UUID,
  when,
  type BookingState,
} from "./shared";

/** One row of booking_history. */
export interface HistoryRow {
  id: string;
  starts_at: string;
  state: BookingState;
  cancelled_by: string | null;
  extra: boolean;
  service: string;
  customer: string | null;
  people: string | null;
  paid_minor: number;
  refunded_minor: number;
}
export const STATUSES = [
  { key: "", label: "All" },
  { key: "completed", label: "Completed" },
  { key: "cancelled", label: "Cancelled" },
  { key: "declined", label: "Declined" },
] as const;

/** The filters in the address; anything that can't be used is left out. */
export function historyFilters(query: URLSearchParams, today = todayLocal()) {
  const from = query.get("from");
  const to = query.get("to");
  const good =
    isDay(from) &&
    isDay(to) &&
    from <= to &&
    (Date.parse(to) - Date.parse(from)) / 86_400_000 <= MAX_DAYS;
  const status = STATUSES.find((s) => s.key === query.get("status"))?.key ?? "";
  const member = query.get("member") ?? "";
  return {
    from: good ? from : addDays(today, -29),
    to: good ? to : today,
    status,
    member: UUID.test(member) ? member : "",
    problem: !good && (from !== null || to !== null),
  };
}
export type HistoryFilters = ReturnType<typeof historyFilters>;
export const historyArgs = (org: string, f: HistoryFilters) => ({
  p_org: org,
  p_from: f.from,
  p_to: f.to,
  p_status: f.status === "" ? null : f.status,
  p_member: f.member === "" ? null : f.member,
});

const BY: Record<string, string> = {
  customer: "the customer",
  provider: "your business",
  admin: "CarworX",
};

/** The words of one line in a booking's record; null leaves it out. */
export function trailText(e: {
  kind: string;
  by_side: string | null;
  member: string | null;
  refund_minor: number | null;
}): string | null {
  const by = BY[e.by_side ?? ""];
  const who = e.member ?? "A team member";
  switch (e.kind) {
    case "requested":
      return "Request sent by the customer";
    case "quote_approved":
      return "Quote approved by the customer";
    case "accepted":
      return "Accepted by your business";
    case "declined":
      return "Declined by your business";
    case "lapsed":
      return "Closed: not answered in time";
    case "confirmed":
      return "Paid by the customer";
    case "paid_after_expiry":
      return "Paid after the time was let go";
    case "rebooked_after_late_payment":
      return "New time picked after the late payment";
    case "rescheduled":
      return `Moved${by === undefined ? "" : ` by ${by}`}`;
    case "staff_assigned":
      return `${who} put on the job`;
    case "staff_removed":
      return `${who} taken off the job`;
    case "completed":
      return "Marked as done";
    case "cancelled":
      return `Cancelled${by === undefined ? "" : ` by ${by}`}${
        (e.refund_minor ?? 0) > 0
          ? `, ${randText(e.refund_minor ?? 0)} to refund`
          : ""
      }`;
    default:
      return null;
  }
}

/**
 * One cell of a CSV file. A value that a spreadsheet would run as a formula
 * gets a quote in front, because names and services are typed by people.
 */
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}
const plain = (cents: number) => (cents / 100).toFixed(2);

export function historyCsv(rows: readonly HistoryRow[]): string {
  const lines = [
    [
      "Date and time (SAST)",
      "Service",
      "Customer",
      "Team",
      "Status",
      "Paid (R)",
      "Refunded (R)",
    ],
    ...rows.map((r) => [
      when(r.starts_at),
      r.extra ? `Extra work: ${r.service}` : r.service,
      r.customer ?? "",
      r.people ?? "",
      BUSINESS_STATE[r.state].label,
      plain(r.paid_minor),
      plain(r.refunded_minor),
    ]),
  ];
  // The mark at the start makes Excel read the file as UTF-8.
  return `\uFEFF${lines.map((l) => l.map(csvCell).join(",")).join("\r\n")}\r\n`;
}
