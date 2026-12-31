import { describe, expect, it } from "vitest";

import {
  createMailService,
  SECURITY_NOTICE_EVENTS,
  type ClaimedMail,
  type MailConfig,
  type SecurityNoticeEvent,
} from "./outbox.server";
import { queueSecurityNotices, type SecurityNotice } from "./security.server";

const NOW = Date.parse("2026-12-31T09:00:00.000Z");
const config: MailConfig = {
  origin: "https://staging.carworx.example.test",
  from: "hello@mail.example.test",
  apiKey: "re_synthetic_key_only",
  encryptionKey: "AQ".repeat(21) + "A",
  approvedRecipients: new Set(["synthetic@example.test"]),
  dailyLimit: 100,
};
const notice = (event: SecurityNoticeEvent, email: string): SecurityNotice => ({
  id: "d9400000-0000-4000-8000-000000000002",
  event,
  email,
});

async function queued(row: SecurityNotice) {
  const seen: ({ envelope: string; expiresAt: string } | null)[] = [];
  await queueSecurityNotices(
    config,
    {
      securityNoticesDue: () => Promise.resolve([row]),
      queueSecurityNotice: (_id, ready) => {
        seen.push(ready);
        return Promise.resolve(true);
      },
    },
    () => NOW,
  );
  return seen[0];
}

describe("two-step sign-in notices (plan step C4)", () => {
  it.each(SECURITY_NOTICE_EVENTS)(
    "tells the person about %s and what to do if it wasn't them",
    async (event) => {
      const ready = await queued(notice(event, "synthetic@example.test"));
      if (ready == null) throw new Error("not queued");
      const job: ClaimedMail = {
        id: "d9400000-0000-4000-8000-000000000001",
        logical_key: "security/d9400000-0000-4000-8000-000000000002",
        template: "security_alert",
        encrypted_payload: ready.envelope,
        expires_at: ready.expiresAt,
        lease_token: "d9600000-0000-4000-8000-000000000001",
        attempts: 1,
      };
      let body = "";
      await createMailService(
        config,
        {
          enqueue: () => Promise.resolve(job.id),
          claim: () => Promise.resolve(job),
          purge: () => Promise.resolve(0),
          finish: () => Promise.resolve(true),
          delivery: () => Promise.resolve(true),
        },
        (_input, init) => {
          body = init?.body as string;
          return Promise.resolve(
            Response.json({ id: "d9500000-0000-4000-8000-000000000001" }),
          );
        },
        () => NOW,
      ).drainOne();
      const mail = JSON.parse(body) as { to: string[]; text: string };
      expect(mail.to).toEqual(["synthetic@example.test"]);
      expect(mail.text).toContain("If this wasn't you, reset your password");
      expect(mail.text).toContain(`${config.origin}/sign-in/forgot-password`);
    },
  );
  it("drops an address staging may not write to", async () => {
    expect(await queued(notice("code_used", "other@example.test"))).toBeNull();
  });
});
