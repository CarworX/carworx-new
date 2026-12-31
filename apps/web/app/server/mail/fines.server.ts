import {
  prepareMailEnvelope,
  type FinesMailEvent,
  type MailEnvelopeConfig,
} from "./outbox.server";

/** Somebody whose ID check was decided (private.fines_mail_due). */
export interface FinesMailDue {
  id: string;
  event: FinesMailEvent;
  email: string;
}
export interface FinesMailDatabase {
  finesMailDue(limit: number): Promise<FinesMailDue[]>;
  /** Without `ready` the email is dropped: the sending policy refuses it. */
  queueFinesMail(
    id: string,
    ready: {
      recipientHash: string;
      envelope: string;
      expiresAt: string;
    } | null,
  ): Promise<boolean>;
}

const BATCH = 10;
/** The database allows a day. */
const KEEP_MS = 23 * 3_600_000;

/**
 * Moves waiting ID check emails into the encrypted outbox (plan step A4). Runs
 * in the mail job only, like the enquiry emails.
 */
export async function queueFinesMails(
  config: MailEnvelopeConfig,
  db: FinesMailDatabase,
  now = Date.now,
): Promise<void> {
  for (const due of await db.finesMailDue(BATCH)) {
    const ready = await prepareMailEnvelope(
      config,
      `fines/${due.id}`,
      {
        kind: "fines",
        to: due.email,
        event: due.event,
        expiresAt: new Date(now() + KEEP_MS).toISOString(),
      },
      now,
    );
    await db.queueFinesMail(due.id, ready);
  }
}
