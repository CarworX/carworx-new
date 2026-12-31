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
