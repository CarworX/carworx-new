import {
  prepareMailEnvelope,
  type EnquiryMailEvent,
  type MailEnvelopeConfig,
} from "./outbox.server";

/** Somebody who should hear about an enquiry (private.enquiry_mail_due). */
export interface EnquiryMailDue {
  id: string;
  seq: number;
  event: EnquiryMailEvent;
  enquiry_id: string;
  business: string;
  email: string;
}
export interface EnquiryMailDatabase {
  enquiryMailDue(limit: number): Promise<EnquiryMailDue[]>;
  /** Without `ready` the email is dropped: the sending policy refuses it. */
  queueEnquiryMail(
    id: string,
    seq: number,
    ready: {
      recipientHash: string;
      envelope: string;
      expiresAt: string;
    } | null,
  ): Promise<boolean>;
}

const BATCH = 10;
/** Yesterday's news isn't worth an email; the database allows a day. */
const KEEP_MS = 23 * 3_600_000;

/**
 * Moves waiting enquiry emails into the encrypted outbox (D-103). Runs in the
 * mail job only, so no web request ever reads a recipient's address.
 */
export async function queueEnquiryMails(
  config: MailEnvelopeConfig,
  db: EnquiryMailDatabase,
  now = Date.now,
): Promise<void> {
  for (const due of await db.enquiryMailDue(BATCH)) {
    const ready = await prepareMailEnvelope(
      config,
      `enquiry/${due.id}/${String(due.seq)}`,
      {
        kind: "enquiry",
        to: due.email,
        event: due.event,
        enquiryId: due.enquiry_id,
        business: due.business,
        expiresAt: new Date(now() + KEEP_MS).toISOString(),
      },
      now,
    );
    await db.queueEnquiryMail(due.id, due.seq, ready);
  }
}
