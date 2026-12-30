/** What someone wrote on the enquiry form, kept while they sign in (D-097). */
export interface EnquiryDraft {
  message: string;
  service: string;
  car: string;
  timing: string;
}

const LIMITS = { message: 1000, service: 80, car: 80, timing: 20 } as const;

/** Only the known fields, as text and within bounds, whatever comes in. */
export function toDraft(value: unknown): EnquiryDraft {
  const from = (value ?? {}) as Record<string, unknown>;
  const text = (name: keyof typeof LIMITS) => {
    const v = from[name];
    // Forms post line breaks as CRLF; count each once, as the limit does.
    return typeof v === "string"
      ? v.replace(/\r\n?/g, "\n").slice(0, LIMITS[name])
      : "";
  };
  return {
    message: text("message"),
    service: text("service"),
    car: text("car"),
    timing: text("timing"),
  };
}

/** A chosen service or time alone isn't worth keeping. */
export function isEmptyDraft(draft: EnquiryDraft): boolean {
  return draft.message.trim() === "" && draft.car.trim() === "";
}

export function draftFromForm(form: FormData): EnquiryDraft {
  return toDraft(Object.fromEntries(form));
}
