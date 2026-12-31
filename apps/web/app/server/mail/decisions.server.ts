import {
  prepareMailEnvelope,
  type DecisionMailEvent,
  type MailEnvelopeConfig,
} from "./outbox.server";

/** Somebody who should hear about a decision (private.decision_mail_due). */
export interface DecisionMailDue {
  id: string;
  event: DecisionMailEvent;
  side: "author" | "business";
  listing_public_id: string;
  business: string;
  reason: string | null;
  email: string;
}
export interface DecisionMailDatabase {
  decisionMailDue(limit: number): Promise<DecisionMailDue[]>;
  /** Without `ready` the email is dropped: the sending policy refuses it. */
  queueDecisionMail(
    id: string,
    ready: {
      recipientHash: string;
      envelope: string;
      expiresAt: string;
    } | null,
  ): Promise<boolean>;
}

const BATCH = 10;
const KEEP_MS = 6 * 86_400_000;

/**
 * Moves waiting decision emails into the encrypted outbox (plan step C1).
 * Runs in the mail job only, like the enquiry emails.
 */
export async function queueDecisionMails(
  config: MailEnvelopeConfig,
  db: DecisionMailDatabase,
  now = Date.now,
): Promise<void> {
  for (const due of await db.decisionMailDue(BATCH)) {
    const ready = await prepareMailEnvelope(
      config,
      `decision/${due.id}`,
      {
        kind: "decision",
        to: due.email,
        event: due.event,
        side: due.side,
        listingId: due.listing_public_id,
        business: due.business,
        reason: due.reason,
        expiresAt: new Date(now() + KEEP_MS).toISOString(),
      },
      now,
    );
    await db.queueDecisionMail(due.id, ready);
  }
}
