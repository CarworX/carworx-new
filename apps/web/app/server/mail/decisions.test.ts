import { describe, expect, it } from "vitest";

import {
  queueDecisionMails,
  type DecisionMailDatabase,
  type DecisionMailDue,
} from "./decisions.server";
import {
  createMailService,
  DECISION_MAIL_EVENTS,
  type ClaimedMail,
  type MailConfig,
} from "./outbox.server";

const NOW = Date.parse("2026-12-31T04:00:00.000Z");
const LISTING = "d9500000-0000-4000-8000-000000000009";
const config: MailConfig = {
  origin: "https://staging.carworx.example.test",
  from: "hello@mail.example.test",
  apiKey: "re_synthetic_key_only",
  encryptionKey: "AQ".repeat(21) + "A",
  approvedRecipients: new Set(["synthetic@example.test"]),
  dailyLimit: 100,
};
const due = (over: Partial<DecisionMailDue> = {}): DecisionMailDue => ({
  id: "d9400000-0000-4000-8000-000000000002",
  event: "review_hidden",
  side: "author",
  listing_public_id: LISTING,
  business: "Form test Wash A",
  reason: "It shares a private phone number.",
  email: "synthetic@example.test",
  ...over,
});
type Queued = Parameters<DecisionMailDatabase["queueDecisionMail"]>;

async function queue(rows: DecisionMailDue[]) {
  const queued: Queued[] = [];
  await queueDecisionMails(
    config,
    {
      decisionMailDue: () => Promise.resolve(rows),
      queueDecisionMail: (...args) => {
        queued.push(args);
        return Promise.resolve(true);
      },
    },
    () => NOW,
  );
  return queued;
}

/** Queues one, then sends it: what the person would receive. */
async function sent(row: DecisionMailDue) {
  const [one] = await queue([row]);
  const ready = one?.[1];
  if (ready == null) throw new Error("not queued");
  const job: ClaimedMail = {
    id: "d9400000-0000-4000-8000-000000000001",
    logical_key: `decision/${row.id}`,
    template: "decision",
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
  return JSON.parse(body) as { to: string[]; subject: string; text: string };
}

describe("decision emails (plan step C1)", () => {
  it.each(DECISION_MAIL_EVENTS)(
    "names the business and gives the reason for %s",
    async (event) => {
      const mail = await sent(due({ event, side: "business" }));
      expect(mail.to).toEqual(["synthetic@example.test"]);
      expect(mail.subject).toContain("Form test Wash A");
      expect(mail.text).toContain(
        `${config.origin}${
          event.startsWith("review")
            ? "/my-business/reviews"
            : event === "text_approved"
              ? `/business/${LISTING}`
              : event === "text_returned"
                ? `/my-business/listing/${LISTING}`
                : "/my-business"
        }\n`,
      );
      expect(mail.text).toContain(
        "Our reason: It shares a private phone number.",
      );
    },
  );

  it("sends the author to the business page, as their own review", async () => {
    const mail = await sent(due());
    expect(mail.subject).toBe("Your review of Form test Wash A was hidden");
    expect(mail.text).toContain(`${config.origin}/business/${LISTING}\n`);
  });

  it("leaves the reason out when there is none", async () => {
    const mail = await sent(
      due({ event: "application_approved", side: "business", reason: null }),
    );
    expect(mail.subject).toBe("Form test Wash A is live on CarworX");
    expect(mail.text).not.toContain("reason");
  });

  it("keeps the reason to one line and a business name free of links", async () => {
    const mail = await sent(
      due({ reason: "First line.\r\nSecond line.", business: "evil.example" }),
    );
    expect(mail.text).toContain("Our reason: First line. Second line.");
    expect(mail.subject).toBe("Your review of the business was hidden");
  });

  it("carries the longest reason, in any script", async () => {
    const [one] = await queue([due({ reason: "\u{1F697}".repeat(500) })]);
    expect(one?.[1]?.envelope.length).toBeLessThanOrEqual(8192);
  });

  it("seals the address, lasts 6 days, and drops one staging may not email", async () => {
    const queued = await queue([due({ email: "other@example.test" }), due()]);
    expect(queued.map((q) => q[1] === null)).toEqual([true, false]);
    expect(queued[1]?.[1]?.envelope).not.toContain("synthetic@example.test");
    expect(queued[1]?.[1]?.expiresAt).toBe("2027-01-06T04:00:00.000Z");
  });
});
