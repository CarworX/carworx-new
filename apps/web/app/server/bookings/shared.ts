/**
 * Bookings: shared parsing, problem keys and wording for the booking screens.
 * Database errors map to fixed keys; database text is never shown.
 */
import { field } from "../../auth/forms";

export { UUID } from "../providers/forms";

export { bookingsOpen } from "./open";

export const BOOKING_PROBLEM_TEXT = {
  invalid_input: "Some details are missing or out of range. Check the form.",
  not_allowed: "Only the business's owners and managers can do that.",
  not_found: "We couldn't find that. It may have just been removed.",
  mfa_required:
    "This business needs two-step sign-in. Finish it, then try again.",
  offer_unavailable: "This service can't be booked right now.",
  mobile_quote_unavailable:
    "Mobile quotes aren't available online. Send the business an enquiry instead.",
  refund_already_requested:
    "A refund has already been requested for this payment.",
  refund_only: "This payment can only be refunded.",
  too_soon: "That time is too soon. Pick a later one.",
  too_far: "That's too far ahead. Pick a day in the next two months.",
  too_many_requests:
    "There are already 10 requests waiting for an answer. Try again once some are answered.",
  capacity_full:
    "That time has just been taken, or it's too short for the job. Pick another time.",
  outside_hours: "That time is outside the hours you set for bookings.",
  outside_area: "That address is outside the area this business travels to.",
  wrong_state:
    "This can't be done any more. The page now shows where it stands.",
  request_lapsed:
    "This request waited too long for an answer, so it has closed. The customer can ask again.",
  already_started: "This booking has already started.",
  not_started: "This job hasn't started yet.",
  quote_expired: "This quote has expired. A new one is needed.",
  version_not_current: "There's a newer version of this quote.",
  no_price: "This booking has no price yet.",
  resource_unavailable: "That bay or team isn't available.",
  travel_unconfirmed:
    "Confirm the travel time for this mobile job before you accept it.",
  unavailable: "Something went wrong on our side. Try again in a minute.",
} as const;
export type BookingProblem = keyof typeof BOOKING_PROBLEM_TEXT;

export interface DbError {
  code?: string;
  message?: string;
}

export function bookingProblem(error: DbError): BookingProblem {
  if (error.code === "42501") return "not_allowed";
  if (
    error.code === "P0001" &&
    error.message &&
    Object.hasOwn(BOOKING_PROBLEM_TEXT, error.message)
  )
    return error.message as BookingProblem;
  // Bad input, and the tables' own checks (a duplicate, a range, a wrong link).
  return error.code !== undefined && /^(?:22|23)/.test(error.code)
    ? "invalid_input"
    : "unavailable";
}

export function problemStatus(problem: BookingProblem): 400 | 403 | 409 | 503 {
  if (problem === "unavailable") return 503;
  if (problem === "invalid_input") return 400;
  return problem === "not_allowed" || problem === "mfa_required" ? 403 : 409;
}

const TZ = "Africa/Johannesburg";
const DAY_KEY = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const DAY_TEXT = new Intl.DateTimeFormat("en-GB", {
  timeZone: TZ,
  weekday: "short",
  day: "numeric",
  month: "short",
});
const CLOCK = new Intl.DateTimeFormat("en-GB", {
  timeZone: TZ,
  hour: "2-digit",
  minute: "2-digit",
});

/** "09:30", South African time. */
export function clock(iso: string): string {
  return CLOCK.format(new Date(iso));
}
/** "Fri 14 Nov" for an instant. */
function dayText(at: Date): string {
  return DAY_TEXT.format(at).replace(",", "");
}
/** "Fri 14 Nov, 09:30", South African time. */
export function when(iso: string): string {
  return `${dayText(new Date(iso))}, ${clock(iso)}`;
}
/** "Fri 14 Nov, 09:30 to 10:30". */
export function whenRange(start: string, end: string): string {
  return `${when(start)} to ${clock(end)}`;
}
/** "Fri 14 Nov" for YYYY-MM-DD. */
export function dayLabel(day: string): string {
  return dayText(new Date(`${day}T12:00:00+02:00`));
}
/** "45 min", "1 hour", "1 hour 30 min". */
export function lengthText(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [
    h > 0 ? `${String(h)} hour${h === 1 ? "" : "s"}` : "",
    m > 0 || h === 0 ? `${String(m)} min` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/** The next days from today, as YYYY-MM-DD. */
export function nextDays(count: number, now = new Date()): string[] {
  return Array.from({ length: count }, (_, i) =>
    todayLocal(new Date(now.getTime() + i * 86_400_000)),
  );
}
/** Today's date in South Africa as YYYY-MM-DD. */
export function todayLocal(now = new Date()): string {
  return DAY_KEY.format(now);
}
/** The slot list goes 60 days ahead (available_slots). */
export const DAYS_AHEAD = 60;
export function lastDay(now = new Date()): string {
  return todayLocal(new Date(now.getTime() + DAYS_AHEAD * 86_400_000));
}
/** A YYYY-MM-DD from today to 60 days ahead, or null. */
export function parseDay(
  value: string | null,
  now = new Date(),
): string | null {
  return value !== null &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) &&
    value >= todayLocal(now) &&
    value <= lastDay(now)
    ? value
    : null;
}

/** A slot's own timestamp, sent back by the form, or null. */
export function parseInstant(form: FormData, name: string): string | null {
  const value = field(form, name);
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(
      value,
    )
  )
    return null;
  const at = Date.parse(value);
  return Number.isNaN(at) ? null : new Date(at).toISOString();
}

/** What a date-and-time input sends ("2026-12-24T12:00"), as SAST. */
export function parseLocalTime(form: FormData, name: string): string | null {
  const value = field(form, name);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value)) return null;
  const at = Date.parse(`${value.slice(0, 16)}:00+02:00`);
  return Number.isNaN(at) ? null : new Date(at).toISOString();
}

/** Trimmed text of the given length without control characters, or null. */
export function parseText(
  form: FormData,
  name: string,
  min: number,
  max: number,
): string | null {
  const value = field(form, name).trim();
  if (value.length < min || value.length > max) return null;
  // eslint-disable-next-line no-control-regex -- as the database does
  return /[\u0000-\u001f\u007f]/.test(value) ? null : value;
}

/** Null when left empty, false when it isn't valid. */
export function parseOptionalText(
  form: FormData,
  name: string,
  max: number,
): string | null | false {
  return field(form, name).trim() === ""
    ? null
    : (parseText(form, name, 1, max) ?? false);
}

export function parseIntIn(
  form: FormData,
  name: string,
  min: number,
  max: number,
): number | null {
  const value = field(form, name).trim();
  if (!/^\d{1,9}$/.test(value)) return null;
  const n = Number(value);
  return n >= min && n <= max ? n : null;
}

export type BookingState =
  | "requested"
  | "declined"
  | "lapsed"
  | "awaiting_payment"
  | "payment_expired"
  | "confirmed"
  | "paid_after_expiry"
  | "cancelled"
  | "completed";

/** Where a booking stands, in the business's words. */
export const BUSINESS_STATE: Record<
  BookingState,
  { label: string; tone: "ok" | "info" | "warn" | "err" }
> = {
  requested: { label: "Needs your answer", tone: "warn" },
  declined: { label: "You declined", tone: "info" },
  lapsed: { label: "Not answered in time", tone: "warn" },
  awaiting_payment: { label: "Waiting for payment", tone: "info" },
  payment_expired: { label: "Not paid in time", tone: "warn" },
  confirmed: { label: "Paid and confirmed", tone: "ok" },
  paid_after_expiry: { label: "Paid late", tone: "warn" },
  cancelled: { label: "Cancelled", tone: "err" },
  completed: { label: "Done", tone: "ok" },
};

/** The same, in the customer's words. */
export const CUSTOMER_STATE: Record<
  BookingState,
  { label: string; tone: "ok" | "info" | "warn" | "err" }
> = {
  requested: { label: "Waiting for the business", tone: "info" },
  declined: { label: "They can't do it", tone: "info" },
  lapsed: { label: "Not answered in time", tone: "info" },
  awaiting_payment: { label: "Accepted: pay to keep it", tone: "warn" },
  payment_expired: { label: "Not paid in time", tone: "info" },
  confirmed: { label: "Confirmed", tone: "ok" },
  paid_after_expiry: { label: "Paid late: choose what's next", tone: "warn" },
  cancelled: { label: "Cancelled", tone: "err" },
  completed: { label: "Done", tone: "ok" },
};

/**
 * What a customer gets back when they cancel a paid booking now. The database
 * decides (cancel_booking); this only says it beforehand.
 */
export function refundOnCancel(
  b: {
    state: BookingState;
    starts_at: string;
    moved_late: boolean;
    moved_by_business: boolean;
  },
  now = Date.now(),
): "nothing_paid" | "full" | "none" {
  if (b.state === "paid_after_expiry") return "full";
  if (b.state !== "confirmed") return "nothing_paid";
  if (b.moved_by_business) return "full";
  return !b.moved_late && Date.parse(b.starts_at) - now >= 24 * 3_600_000
    ? "full"
    : "none";
}

function pgInstant(text: string): string {
  let t = text.trim().replace(" ", "T");
  if (/[+-]\d{2}$/.test(t)) t += ":00";
  const at = Date.parse(t);
  return Number.isNaN(at) ? text : new Date(at).toISOString();
}

/** Postgres tstzrange text `["a","b")` as two ISO instants. */
export function parseRange(range: string): { start: string; end: string } {
  const m = /^[[(]"?([^",]+)"?,"?([^",)\]]+)"?[)\]]$/.exec(range.trim());
  return m
    ? { start: pgInstant(m[1] ?? ""), end: pgInstant(m[2] ?? "") }
    : { start: range, end: range };
}

interface RpcClient {
  rpc: (
    fn: string,
    args?: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: DbError | null }>;
}
/** A database function call; the caller states the row shape it expects. */
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- the caller names the row shape
export async function rpc<T = unknown>(
  db: RpcClient,
  fn: string,
  args?: Record<string, unknown>,
): Promise<{ data: T | null; error: DbError | null }> {
  const result = await db.rpc(fn, args);
  return { data: result.data as T | null, error: result.error };
}

/**
 * Moves holds and unanswered requests whose time has passed on before a
 * booking screen reads them. Capacity already ignores them, so a failure
 * here is not fatal.
 */
export async function expireDue(db: RpcClient): Promise<void> {
  await rpc(db, "expire_due_bookings");
}

export interface StartTime {
  iso: string;
  time: string;
}
/**
 * Free start times from one of the *_slots database functions, or null when
 * they can't be read.
 */
export async function startTimes(
  db: RpcClient,
  fn: "request_slots" | "quote_slots" | "move_slots",
  args: Record<string, unknown>,
): Promise<StartTime[] | null> {
  const found = await rpc<{ starts_at: string }[]>(db, fn, args);
  if (found.error !== null || found.data === null) return null;
  return found.data.map((s) => {
    const iso = new Date(s.starts_at).toISOString();
    return { iso, time: clock(iso) };
  });
}
