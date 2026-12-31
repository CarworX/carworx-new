/**
 * The admin ID-review data (A7, B-21): the rows of
 * public.admin_identity_checks(), and the reasons an admin may decline with.
 * Pure, so the routes stay component-only.
 */

export const CHECK_STATUSES = ["in_review", "approved", "declined"] as const;
export type CheckStatus = (typeof CHECK_STATUSES)[number];

/** One row of public.admin_identity_checks(). */
export interface CheckRow {
  id: string;
  user_id: string;
  status: string;
  id_last4: string | null;
  attempt: number;
  reference: string;
  account_name: string | null;
  email: string | null;
  provider_session_id: string;
  decline_reason: string | null;
  note: string | null;
  decided_by: string | null;
  /** The person used every try and can't start another. */
  locked: boolean;
  created_at: string;
  decided_at: string | null;
}

/** Target from the spec: a second look within one business day. */
export const TARGET_HOURS = 24;

/** Reasons an admin may decline with. The person reads them, with the note. */
export const DECLINE_REASONS = [
  "Face doesn't match the ID photo",
  "Document looks altered or not genuine",
  "Name doesn't match the account",
  "Other (write a note)",
] as const;

export const OTHER_REASON = "Other (write a note)";
/** The database takes 240 characters for the reason and the note together. */
export const NOTE_MAX = 190;

/** Approval has no reason field on the form; the audit row still needs a note. */
export const APPROVE_NOTE = "Approved by the team after a second look.";

/** The rows from the RPC reply, or null if the reply is unusable. */
export function checkRows(result: {
  data: unknown;
  error: unknown;
}): CheckRow[] | null {
  if (result.error !== null || !Array.isArray(result.data)) return null;
  return (result.data as Partial<CheckRow>[]).filter(
    (r): r is CheckRow =>
      typeof r.id === "string" &&
      typeof r.user_id === "string" &&
      typeof r.status === "string" &&
      typeof r.reference === "string" &&
      typeof r.provider_session_id === "string" &&
      typeof r.created_at === "string" &&
      typeof r.attempt === "number",
  );
}

/** How many checks each list holds, or null if the reply is unusable. */
export function checkCounts(result: {
  data: unknown;
  error: unknown;
}): Record<CheckStatus, number> | null {
  if (result.error !== null || !Array.isArray(result.data)) return null;
  const [row] = result.data as Partial<Record<CheckStatus, unknown>>[];
  const { in_review, approved, declined } = row ?? {};
  return typeof in_review === "number" &&
    typeof approved === "number" &&
    typeof declined === "number"
    ? { in_review, approved, declined }
    : null;
}

/** The account's name, or its short id when it has none. */
export function personName(row: CheckRow): string {
  return row.account_name ?? `Account ${row.user_id.slice(0, 8)}`;
}

const STATUS: Record<string, { label: string; tone: "ok" | "warn" | "err" }> = {
  in_review: { label: "In review", tone: "warn" },
  approved: { label: "Approved", tone: "ok" },
  declined: { label: "Declined", tone: "err" },
};
/** A locked-out person's last check may be one they never finished. */
export function statusBadge(status: string) {
  return STATUS[status] ?? { label: "Not finished", tone: "warn" as const };
}

/** How long a check has waited, in whole hours. */
export function hoursWaiting(createdAt: string, now = Date.now()): number {
  return Math.max(0, Math.floor((now - Date.parse(createdAt)) / 3_600_000));
}

/**
 * What to record for a decline, and what the person reads: the chosen reason
 * with the optional note. "Other" is the note alone, three characters or more.
 */
export function declineReason(
  picked: string,
  note: string | null,
): string | null {
  if (!(DECLINE_REASONS as readonly string[]).includes(picked)) return null;
  const words = (note ?? "").trim().replace(/\s+/g, " ").slice(0, NOTE_MAX);
  if (picked === OTHER_REASON) return words.length >= 3 ? words : null;
  return words === "" ? `${picked}.` : `${picked}. ${words}`;
}
