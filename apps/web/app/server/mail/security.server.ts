import {
  prepareMailEnvelope,
  type MailEnvelopeConfig,
  type SecurityNoticeEvent,
} from "./outbox.server";

/** Somebody whose two-step sign-in changed (private.security_notices_due). */
export interface SecurityNotice {
  id: string;
  event: SecurityNoticeEvent;
  email: string;
}
export interface SecurityNoticeDatabase {
  securityNoticesDue(limit: number): Promise<SecurityNotice[]>;
  /** Without `ready` the email is dropped: the sending policy refuses it. */
  queueSecurityNotice(
    id: string,
    ready: {
      recipientHash: string;
      envelope: string;
      expiresAt: string;
    } | null,
  ): Promise<boolean>;
}

/** Tells people about their own account, before any other mail (step C4). */
export async function queueSecurityNotices(
  config: MailEnvelopeConfig,
  db: SecurityNoticeDatabase,
  now = Date.now,
): Promise<void> {
  for (const due of await db.securityNoticesDue(10)) {
    const ready = await prepareMailEnvelope(
      config,
      `security/${due.id}`,
      {
        kind: "security_alert",
        to: due.email,
        event: due.event,
        expiresAt: new Date(now() + 23 * 3_600_000).toISOString(),
      },
      now,
    );
    await db.queueSecurityNotice(due.id, ready);
  }
}
