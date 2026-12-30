import type { Timing } from "../server/forms/parse";
import { SERVICE_OPTIONS } from "../server/providers/forms";

/*
 * Words for the enquiry screens. The loaders call these, so the times are
 * worked out once, on the server, and always in South African time.
 */

const SAST = "Africa/Johannesburg";
const DAY_KEY = new Intl.DateTimeFormat("en-CA", {
  timeZone: SAST,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const TIME = new Intl.DateTimeFormat("en-GB", {
  timeZone: SAST,
  hour: "2-digit",
  minute: "2-digit",
});
const DATE = new Intl.DateTimeFormat("en-GB", {
  timeZone: SAST,
  day: "numeric",
  month: "short",
  year: "numeric",
});
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "today, 14:20", "yesterday, 09:12" or "12 Dec 2026, 14:20". */
export function whenText(iso: string, now: number): string {
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return "";
  const day = DAY_KEY.format(at);
  const label =
    day === DAY_KEY.format(now)
      ? "today"
      : day === DAY_KEY.format(now - DAY)
        ? "yesterday"
        : DATE.format(at);
  return `${label}, ${TIME.format(at)}`;
}

/** "just now", "45 min", "3 hours", "1 day". */
export function ageText(iso: string, now: number): string {
  const age = Math.max(0, now - Date.parse(iso));
  const plural = (n: number, unit: string) =>
    `${String(n)} ${unit}${n === 1 ? "" : "s"}`;
  if (Number.isNaN(age) || age < MINUTE) return "just now";
  if (age < HOUR) return `${String(Math.floor(age / MINUTE))} min`;
  if (age < DAY) return plural(Math.floor(age / HOUR), "hour");
  return plural(Math.floor(age / DAY), "day");
}

export interface Tag {
  tone: "info" | "warn";
  text: string;
}

/** The tag on an enquiry that waits for the business. */
export function waitingTag(
  since: string,
  answeredBefore: boolean,
  now: number,
): Tag {
  const age = ageText(since, now);
  if (now - Date.parse(since) >= DAY)
    return { tone: "warn", text: `Waiting ${age}` };
  return {
    tone: "info",
    text: `${answeredBefore ? "New reply" : "New"} · ${age}`,
  };
}

export interface Sender {
  /** "Thandi N.", for lists. */
  short: string;
  /** "Thandi", inside a sentence. */
  first: string;
  /** "Thandi", on its own. */
  label: string;
  initials: string;
}

/**
 * A customer's name as a business sees it. An account without a display name
 * is stored under its email address, which stays private; a deleted account
 * is stored as "Deleted account".
 */
export function senderOf(name: string): Sender {
  // "Test (owner)" is "Test O.": initials come from letters, not brackets.
  const parts = name
    .trim()
    .split(/\s+/)
    .map((part) => part.replace(/^[^\p{L}\p{N}]+/u, ""))
    .filter((part, i) => i === 0 || part !== "");
  // What the database stores for a customer without a display name.
  if (name.includes("@") || name === "CarworX customer" || parts[0] === "")
    return {
      short: "CarworX customer",
      first: "the customer",
      label: "Customer",
      initials: "C",
    };
  if (name === "Deleted account")
    return {
      short: name,
      first: "a deleted account",
      label: name,
      initials: "D",
    };
  const first = parts[0] ?? "";
  const last = parts.length > 1 ? (parts.at(-1) ?? "").charAt(0) : "";
  return {
    short: last === "" ? first : `${first} ${last.toUpperCase()}.`,
    first,
    label: first,
    initials: `${first.charAt(0)}${last}`.toUpperCase(),
  };
}

export const TIMING: Record<Timing, string> = {
  asap: "As soon as possible",
  this_week: "This week",
  flexible: "I'm flexible",
};
export function timingText(timing: string | null): string | null {
  return timing !== null && Object.hasOwn(TIMING, timing)
    ? TIMING[timing as Timing]
    : null;
}

export function serviceText(slug: string | null): string | null {
  return SERVICE_OPTIONS.find((s) => s.slug === slug)?.label ?? null;
}

/** Whole rand where possible: "R 1 400" or "R 1 400.50". */
export function randText(cents: number): string {
  const whole = String(Math.floor(cents / 100)).replace(
    /\B(?=(\d{3})+$)/g,
    "\u00a0",
  );
  const rest = cents % 100;
  return `R\u00a0${whole}${rest === 0 ? "" : `.${String(rest).padStart(2, "0")}`}`;
}

/**
 * What someone types for a price ("850", "R 1 400", "1,400.50") in cents.
 * Null when it isn't a price from R1 to R1 000 000, the database's limits.
 */
export function parseRand(text: string): number | null {
  const plain = text
    .trim()
    .replace(/^R/i, "")
    .replace(/\s/g, "")
    .replace(/,(?=\d{3}(?:\D|$))/g, "")
    .replace(",", ".");
  const m = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(plain);
  if (m === null) return null;
  const cents = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
  return cents >= 100 && cents <= 100_000_000 ? cents : null;
}

/** One amount, or "R 850 to R 1 400". Null for a message without a price. */
export function priceText(m: {
  price_from_cents: number | null;
  price_to_cents: number | null;
}): string | null {
  const { price_from_cents: from, price_to_cents: to } = m;
  if (from === null || to === null) return null;
  return from === to ? randText(from) : `${randText(from)} to ${randText(to)}`;
}

/** "SS" for Shine Studio, for a business's round badge. */
export function businessInitials(name: string): string {
  const words = name.match(/[\p{L}\p{N}]+/gu) ?? [];
  return words
    .slice(0, 2)
    .map((w) => Array.from(w)[0] ?? "")
    .join("")
    .toUpperCase();
}
