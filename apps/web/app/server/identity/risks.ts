/**
 * Didit's risk codes in the few reasons CarworX keeps (D-099). The codes are
 * Didit's own: docs.didit.me, the warnings pages of ID verification, liveness
 * and face match.
 */
const REASONS = {
  document_expired: ["DOCUMENT_EXPIRED"],
  face_mismatch: [
    "LOW_FACE_MATCH_SIMILARITY",
    "LOW_FRONT_CAMERA_FACE_MATCH_SIMILARITY",
  ],
  liveness_failed: [
    "LOW_LIVENESS_SCORE",
    "LIVENESS_FACE_ATTACK",
    "NO_FACE_DETECTED",
    "NO_FACE_IN_SELFIE",
    "LOW_FACE_QUALITY",
    "LOW_FACE_LUMINANCE",
    "HIGH_FACE_LUMINANCE",
  ],
  document_unreadable: [
    "IMAGE_TOO_BLURRY",
    "IMAGE_TOO_DARK",
    "IMAGE_TOO_BRIGHT",
    "COULD_NOT_RECOGNIZE_DOCUMENT",
    "COULD_NOT_DETECT_DOCUMENT_TYPE",
    "PORTRAIT_IMAGE_NOT_DETECTED",
    "NAME_NOT_DETECTED",
    "DATE_OF_BIRTH_NOT_DETECTED",
    "DOCUMENT_NUMBER_NOT_DETECTED",
    "CRITICAL_FIELD_OCCLUSION_DETECTED",
  ],
} as const;

export type RiskReason = keyof typeof REASONS;

export function riskReason(risk: unknown): RiskReason | null {
  for (const [reason, codes] of Object.entries(REASONS))
    if ((codes as readonly unknown[]).includes(risk))
      return reason as RiskReason;
  return null;
}

/** For an admin, in our own words, so nothing Didit read can come along. */
const WORDS: Record<string, string> = {
  DOCUMENT_EXPIRED: "The document has expired",
  LOW_FACE_MATCH_SIMILARITY: "The selfie may not match the ID photo",
  LOW_FRONT_CAMERA_FACE_MATCH_SIMILARITY:
    "The front camera photo may not match the ID photo",
  LOW_LIVENESS_SCORE: "Low liveness score",
  LIVENESS_FACE_ATTACK: "The selfie may not be of a live person",
  NO_FACE_DETECTED: "No face found",
  NO_FACE_IN_SELFIE: "No face found in the selfie",
  LOW_FACE_QUALITY: "The selfie is not clear",
  LOW_FACE_LUMINANCE: "The selfie is too dark",
  HIGH_FACE_LUMINANCE: "The selfie is too bright",
  IMAGE_TOO_BLURRY: "The ID photo is blurred",
  IMAGE_TOO_DARK: "The ID photo is too dark",
  IMAGE_TOO_BRIGHT: "The ID photo is too bright",
  COULD_NOT_RECOGNIZE_DOCUMENT: "The document wasn't recognised",
  COULD_NOT_DETECT_DOCUMENT_TYPE: "The document type wasn't recognised",
  PORTRAIT_IMAGE_NOT_DETECTED: "No photo found on the document",
  NAME_NOT_DETECTED: "The name couldn't be read",
  DATE_OF_BIRTH_NOT_DETECTED: "The birth date couldn't be read",
  DOCUMENT_NUMBER_NOT_DETECTED: "The document number couldn't be read",
  CRITICAL_FIELD_OCCLUSION_DETECTED: "Part of the document is covered",
};
export function riskWords(risk: unknown): string {
  return (
    (typeof risk === "string" && Object.hasOwn(WORDS, risk)
      ? WORDS[risk]
      : undefined) ?? "Another warning: open Didit's console to read it"
  );
}

/** Why Didit declined: an error decides before a warning does. */
export function declineReason(
  warnings: readonly Record<string, unknown>[],
): RiskReason | "verification_declined" {
  const errorsFirst = [
    ...warnings.filter((w) => w["log_type"] === "error"),
    ...warnings.filter(
      (w) => w["log_type"] !== "error" && w["log_type"] !== "information",
    ),
  ];
  for (const warning of errorsFirst) {
    const reason = riskReason(warning["risk"]);
    if (reason !== null) return reason;
  }
  return "verification_declined";
}
