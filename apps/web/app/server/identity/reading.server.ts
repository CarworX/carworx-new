import { clean } from "../mail-templates/format";
import { riskReason, riskWords } from "./risks";

/**
 * What Didit found in one check, read for an admin while they look at it and
 * never stored (D-099). Only the values below leave this file: no photo
 * address, no full ID number and no date of birth.
 */
export interface DiditReading {
  checks: { label: string; ok: boolean; text: string; percent: number }[];
  warnings: string[];
  document: string | null;
  nameOnDocument: string | null;
  /** Whether the birth date printed on the ID agrees with its number. */
  birthDate: "matches" | "differs" | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Letters only: a number or a link in the name field is not a name. */
const NAME = /^[\p{L}\p{M}\p{Zs}.,'’-]+$/u;
const DOCUMENTS: Record<string, string> = {
  "Identity Card": "ID card or book",
  "Driver's License": "Driver's licence",
  Passport: "Passport",
};

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
function items(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.map(record) : [];
}
function line(value: unknown, max: number): string | null {
  return typeof value === "string" ? clean(value, max) || null : null;
}

/** One bar: Didit's own verdict, with its score when it isn't a pass. */
function check(label: string, item: Record<string, unknown> | undefined) {
  if (item === undefined) return [];
  const ok = item["status"] === "Approved";
  const score = item["score"];
  const percent =
    typeof score === "number" && score >= 0 && score <= 100
      ? Math.round(score)
      : null;
  return [
    {
      label,
      ok,
      text: ok
        ? "Passed"
        : percent !== null
          ? `${String(percent)}%`
          : item["status"] === "Declined"
            ? "Failed"
            : "Check",
      percent: ok ? 100 : (percent ?? 50),
    },
  ];
}

export function parseReading(input: unknown): DiditReading {
  const decision = record(input);
  const ids = items(decision["id_verifications"]);
  const liveness = items(decision["liveness_checks"]);
  const faces = items(decision["face_matches"]);
  const id = ids[0];
  const found = [...ids, ...liveness, ...faces]
    .flatMap((item) => items(item["warnings"]))
    .filter((w) => w["log_type"] !== "information");
  const readable = !found.some(
    (w) => riskReason(w["risk"]) === "document_unreadable",
  );
  const number = id?.["personal_number"];
  const born = id?.["date_of_birth"];
  const name = line(id?.["full_name"], 120);
  const type = line(id?.["document_type"], 40);
  return {
    checks: [
      ...check("Document authentic", id),
      ...check("Liveness (real person)", liveness[0]),
      ...check("Face match to ID photo", faces[0]),
      ...(id === undefined
        ? []
        : [
            {
              label: "Document readable",
              ok: readable,
              text: readable ? "Passed" : "Check",
              percent: readable ? 100 : 50,
            },
          ]),
    ],
    warnings: [...new Set(found.map((w) => riskWords(w["risk"])))].slice(0, 6),
    document: type === null ? null : (DOCUMENTS[type] ?? "Another document"),
    nameOnDocument: name !== null && NAME.test(name) ? name : null,
    birthDate:
      typeof number === "string" &&
      /^\d{13}$/.test(number) &&
      typeof born === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(born)
        ? number.slice(0, 6) === born.slice(2).replaceAll("-", "")
          ? "matches"
          : "differs"
        : null,
  };
}

/** Null when Didit can't be reached: the page then says so and still works. */
export async function readDiditSession(
  env: unknown,
  sessionId: string,
  send: typeof fetch = fetch,
): Promise<DiditReading | null> {
  const config = env as { CARWORX_ENV?: string; DIDIT_API_KEY?: string };
  if (
    config.CARWORX_ENV !== "staging" ||
    !config.DIDIT_API_KEY ||
    !UUID.test(sessionId)
  )
    return null;
  try {
    const response = await send(
      `https://verification.didit.me/v3/session/${sessionId}/decision/`,
      {
        headers: { "x-api-key": config.DIDIT_API_KEY },
        redirect: "manual",
        signal: AbortSignal.timeout(4_000),
      },
    );
    if (!response.ok) {
      await response.body?.cancel();
      return null;
    }
    const decision = record(await response.json());
    const session = decision["session_id"];
    return typeof session === "string" &&
      session.toLowerCase() === sessionId.toLowerCase()
      ? parseReading(decision)
      : null;
  } catch {
    return null;
  }
}
