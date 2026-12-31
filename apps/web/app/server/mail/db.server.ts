import { Client } from "pg";

import type { BookingMailDatabase, BookingMailDue } from "./bookings.server";
import type { DecisionMailDatabase, DecisionMailDue } from "./decisions.server";
import type { EnquiryMailDatabase, EnquiryMailDue } from "./enquiries.server";
import type { FinesMailDatabase, FinesMailDue } from "./fines.server";
import type { SecurityNotice, SecurityNoticeDatabase } from "./security.server";
import type {
  ClaimedMail,
  MailDatabase,
  OptionalMailDatabase,
} from "./outbox.server";

/** Use MAIL_DB Hyperdrive with mail_server, never the broad service-role key. */
export function createMailDatabase(
  connectionString: string,
): MailDatabase &
  OptionalMailDatabase &
  EnquiryMailDatabase &
  DecisionMailDatabase &
  FinesMailDatabase &
  BookingMailDatabase &
  SecurityNoticeDatabase {
  async function query<T>(sql: string, params: unknown[]): Promise<T[]> {
    const client = new Client({
      connectionString,
      application_name: "carworx-mail",
      connectionTimeoutMillis: 3_000,
      statement_timeout: 3_000,
      query_timeout: 3_500,
    });
    try {
      await client.connect();
      const result = await client.query(sql, params);
      return result.rows as T[];
    } catch {
      throw new Error("mail_database_unavailable");
    } finally {
      await client.end().catch(() => undefined);
    }
  }
  return {
    async enqueue(key, template, recipientHash, envelope, expiresAt) {
      const rows = await query<{ id: string }>(
        "select private.enqueue_mail($1,$2,$3,$4,$5) as id",
        [key, template, recipientHash, envelope, expiresAt],
      );
      if (rows[0] === undefined) throw new Error("mail_database_unavailable");
      return rows[0].id;
    },
    async enqueueOptional(
      recipientUserId,
      key,
      template,
      recipientHash,
      envelope,
      expiresAt,
    ) {
      const [row] = await query<{ queued: boolean }>(
        "select private.enqueue_optional_mail($1,$2,$3,$4,$5,$6) as queued",
        [recipientUserId, key, template, recipientHash, envelope, expiresAt],
      );
      if (row === undefined) throw new Error("mail_database_unavailable");
      return row.queued;
    },
    async enquiryMailDue(limit) {
      return query<EnquiryMailDue>(
        "select id, seq, event, enquiry_id, business, email from private.enquiry_mail_due($1)",
        [limit],
      );
    },
    async queueEnquiryMail(id, seq, ready) {
      const [row] = await query<{ queued: boolean }>(
        "select private.queue_enquiry_mail($1,$2,$3,$4,$5) as queued",
        [
          id,
          seq,
          ready?.recipientHash ?? null,
          ready?.envelope ?? null,
          ready?.expiresAt ?? null,
        ],
      );
      return row?.queued === true;
    },
    async decisionMailDue(limit) {
      return query<DecisionMailDue>(
        "select id, event, side, listing_public_id, business, reason, email from private.decision_mail_due($1)",
        [limit],
      );
    },
    async queueDecisionMail(id, ready) {
      const [row] = await query<{ queued: boolean }>(
        "select private.queue_decision_mail($1,$2,$3,$4) as queued",
        [
          id,
          ready?.recipientHash ?? null,
          ready?.envelope ?? null,
          ready?.expiresAt ?? null,
        ],
      );
      return row?.queued === true;
    },
    async finesMailDue(limit) {
      return query<FinesMailDue>(
        "select id, event, email from private.fines_mail_due($1)",
        [limit],
      );
    },
    async queueFinesMail(id, ready) {
      const [row] = await query<{ queued: boolean }>(
        "select private.queue_fines_mail($1,$2,$3,$4) as queued",
        [
          id,
          ready?.recipientHash ?? null,
          ready?.envelope ?? null,
          ready?.expiresAt ?? null,
        ],
      );
      return row?.queued === true;
    },
    async bookingMailDue(limit) {
      return query<BookingMailDue>(
        "select id, event, side, subject_id, business, starts_at, expires_at, email from private.booking_mail_due($1)",
        [limit],
      );
    },
    async queueBookingMail(id, ready) {
      const [row] = await query<{ queued: boolean }>(
        "select private.queue_booking_mail($1,$2,$3,$4) as queued",
        [
          id,
          ready?.recipientHash ?? null,
          ready?.envelope ?? null,
          ready?.expiresAt ?? null,
        ],
      );
      return row?.queued === true;
    },
    async securityNoticesDue(limit) {
      return query<SecurityNotice>(
        "select id, event, email from private.security_notices_due($1)",
        [limit],
      );
    },
    async queueSecurityNotice(id, ready) {
      const [row] = await query<{ queued: boolean }>(
        "select private.queue_security_notice($1,$2,$3,$4) as queued",
        [
          id,
          ready?.recipientHash ?? null,
          ready?.envelope ?? null,
          ready?.expiresAt ?? null,
        ],
      );
      return row?.queued === true;
    },
    async purge() {
      return (
        (
          await query<{ count: number }>(
            "select private.purge_expired_mail() as count",
            [],
          )
        )[0]?.count ?? 0
      );
    },
    async claim(limit) {
      return (
        (
          await query<ClaimedMail>(
            "select id,logical_key,template,encrypted_payload,expires_at::text as expires_at,lease_token,attempts from private.claim_mail($1)",
            [limit],
          )
        )[0] ?? null
      );
    },
    async finish(id, lease, result, providerId) {
      return (
        (
          await query<{ ok: boolean }>(
            "select private.finish_mail($1,$2,$3,$4) as ok",
            [id, lease, result, providerId ?? null],
          )
        )[0]?.ok === true
      );
    },
    async delivery(providerId, event) {
      return (
        (
          await query<{ ok: boolean }>(
            "select private.mail_delivery($1,$2) as ok",
            [providerId, event],
          )
        )[0]?.ok === true
      );
    },
  };
}
