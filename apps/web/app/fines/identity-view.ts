/**
 * The ID check's screen, decided from my_identity_status (K2). Pure: the route
 * reads the row, this says which screen to show and what it says. The webhook
 * decides the state; a redirect back to the page never does.
 */

/** One row of public.my_identity_status(). */
export interface IdentityRow {
  state: string;
  reason: string | null;
  attempt: number;
  tries_left: number;
  decided_at: string | null;
  /** An admin's own words, only for a check an admin declined. */
  note: string | null;
  /** Only while approved. */
  id_last4: string | null;
  /** What to quote to support, such as VR-2612-9F3A2C41. */
  reference: string | null;
  started_at: string | null;
}

/** Tries a person may use per cycle (K2: three attempts). */
export const MAX_TRIES = 3;

export type IdentityView =
  | { kind: "intro" }
  | { kind: "checking" }
  | { kind: "approved"; last4: string | null }
  | { kind: "in_review"; startedAt: string | null }
  | { kind: "declined"; reason: string; used: number; left: number }
  | { kind: "locked"; reason: string; reference: string | null };

/** Didit's decline reasons in plain words (keep this table in step with K2's check). */
export const REASON_COPY: Record<string, string> = {
  document_expired:
    "The ID in the photo looks expired. Use one that is still valid.",
  face_mismatch:
    "The face in the selfie didn't match the photo on the ID. Take off glasses or a cap, and face the light.",
  liveness_failed:
    "The selfie check couldn't see you clearly. Hold the phone at eye level, in good light, and follow the steps on screen.",
  document_unreadable:
    "The photo of your ID couldn't be read. Lay it flat in good light, with all four corners showing, and hold the phone still.",
  verification_declined: "The check couldn't be confirmed this time.",
};

const FALLBACK_REASON = "We couldn't confirm it this time.";

/**
 * Why it was declined: what an admin wrote, or plain words for Didit's reason.
 * Anything unknown gets the general line.
 */
export function reasonCopy(
  reason: string | null,
  note: string | null = null,
): string {
  if (note !== null && note !== "") return note;
  return (reason !== null && REASON_COPY[reason]) || FALLBACK_REASON;
}

/**
 * Which screen to show. No row (no check yet, or the status could not be read)
 * is the intro. Tries are counted from the server's tries_left, never from the
 * number of rows.
 */
export function identityView(row: IdentityRow | null): IdentityView {
  if (row === null) return { kind: "intro" };
  const left = Math.max(0, Math.min(MAX_TRIES, row.tries_left));
  const used = MAX_TRIES - left;
  switch (row.state) {
    case "approved":
      return { kind: "approved", last4: row.id_last4 };
    case "checking":
      return { kind: "checking" };
    case "in_review":
      return { kind: "in_review", startedAt: row.started_at };
    case "locked":
    case "declined": {
      const reason = reasonCopy(row.reason, row.note);
      return left === 0 || row.state === "locked"
        ? { kind: "locked", reason, reference: row.reference }
        : { kind: "declined", reason, used, left };
    }
    default:
      return { kind: "intro" };
  }
}

/** The one row of my_identity_status() as a typed row, or null if the reply is unusable. */
export function parseIdentityRow(result: {
  data: unknown;
  error: unknown;
}): IdentityRow | null {
  if (result.error !== null || !Array.isArray(result.data)) return null;
  const [row] = result.data as Partial<IdentityRow>[];
  if (row === undefined || typeof row.state !== "string") return null;
  const text = (value: unknown) => (typeof value === "string" ? value : null);
  return {
    state: row.state,
    reason: text(row.reason),
    attempt: typeof row.attempt === "number" ? row.attempt : 0,
    tries_left: typeof row.tries_left === "number" ? row.tries_left : MAX_TRIES,
    decided_at: text(row.decided_at),
    note: text(row.note),
    id_last4: text(row.id_last4),
    reference: text(row.reference),
    started_at: text(row.started_at),
  };
}
