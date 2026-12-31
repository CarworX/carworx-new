import {
  prepareMailEnvelope,
  type BookingMailEvent,
  type BookingMailSide,
  type MailEnvelopeConfig,
} from "./outbox.server";

/** Somebody who should hear about a booking (private.booking_mail_due). */
export interface BookingMailDue {
  id: string;
  event: BookingMailEvent;
  side: BookingMailSide;
  subject_id: string;
  business: string;
  starts_at: Date | string | null;
  /** Only for a held time: when it runs out. */
  expires_at: Date | string | null;
  email: string;
}
export interface BookingMailDatabase {
  bookingMailDue(limit: number): Promise<BookingMailDue[]>;
  /** Without `ready` the email is dropped: the sending policy refuses it. */
  queueBookingMail(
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
const iso = (at: Date | string) => new Date(at).toISOString();

/**
 * Moves waiting booking news into the encrypted outbox (plan step B6). Runs in
 * the mail job only, like the enquiry emails.
 */
export async function queueBookingMails(
  config: MailEnvelopeConfig,
  db: BookingMailDatabase,
  now = Date.now,
): Promise<void> {
  for (const due of await db.bookingMailDue(BATCH)) {
    const ready = await prepareMailEnvelope(
      config,
      `booking/${due.id}`,
      {
        kind: "booking",
        to: due.email,
        event: due.event,
        side: due.side,
        subjectId: due.subject_id,
        business: due.business,
        startsAt: due.starts_at === null ? null : iso(due.starts_at),
        expiresAt:
          due.expires_at === null
            ? new Date(now() + KEEP_MS).toISOString()
            : iso(due.expires_at),
      },
      now,
    );
    await db.queueBookingMail(due.id, ready);
  }
}
