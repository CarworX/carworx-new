import { describe, expect, it } from "vitest";

import {
  queueEnquiryMails,
  type EnquiryMailDatabase,
  type EnquiryMailDue,
} from "./enquiries.server";
import {
  createMailService,
  ENQUIRY_MAIL_EVENTS,
  type ClaimedMail,
  type MailConfig,
  type MailDatabase,
} from "./outbox.server";

const NOW = Date.parse("2026-12-30T22:00:00.000Z");
const ENQUIRY = "d9500000-0000-4000-8000-000000000009";
const config: MailConfig = {
  origin: "https://staging.carworx.example.test",
  from: "hello@mail.example.test",
  apiKey: "re_synthetic_key_only",
  encryptionKey: "AQ".repeat(21) + "A",
  approvedRecipients: new Set(["synthetic@example.test"]),
  dailyLimit: 100,
};
const due = (over: Partial<EnquiryMailDue> = {}): EnquiryMailDue => ({
  id: "d9400000-0000-4000-8000-000000000002",
  seq: 3,
  event: "reply",
  enquiry_id: ENQUIRY,
  business: "Form test Wash A",
  email: "synthetic@example.test",
  ...over,
});

type Queued = Parameters<EnquiryMailDatabase["queueEnquiryMail"]>;

async function queue(rows: EnquiryMailDue[]) {
  const queued: Queued[] = [];
  await queueEnquiryMails(
    config,
    {
      enquiryMailDue: () => Promise.resolve(rows),
      queueEnquiryMail: (...args) => {
        queued.push(args);
        return Promise.resolve(true);
      },
    },
    () => NOW,
  );
  return queued;
}

/** Queues one, then sends it: what the person would receive. */
async function sent(row: EnquiryMailDue) {
  const [one] = await queue([row]);
  const ready = one?.[2];
  if (ready == null) throw new Error("not queued");
  const job: ClaimedMail = {
    id: "d9400000-0000-4000-8000-000000000001",
    logical_key: `enquiry/${row.id}/${String(row.seq)}`,
    template: "enquiry",
    encrypted_payload: ready.envelope,
    expires_at: ready.expiresAt,
    lease_token: "d9600000-0000-4000-8000-000000000001",
    attempts: 1,
  };
  const db: MailDatabase = {
    enqueue: () => Promise.resolve(job.id),
    claim: () => Promise.resolve(job),
    purge: () => Promise.resolve(0),
    finish: () => Promise.resolve(true),
    delivery: () => Promise.resolve(true),
  };
  let body = "";
  const send: typeof fetch = (_input, init) => {
    body = init?.body as string;
    return Promise.resolve(
      Response.json({ id: "d9500000-0000-4000-8000-000000000001" }),
    );
  };
  await createMailService(config, db, send, () => NOW).drainOne();
  return JSON.parse(body) as { to: string[]; subject: string; text: string };
}

describe("enquiry emails (D-103)", () => {
  it.each(ENQUIRY_MAIL_EVENTS)("links %s to the right side", async (event) => {
    const mail = await sent(due({ event }));
    const side =
      event === "sent" || event === "reply" ? "account" : "my-business";
    expect(mail.to).toEqual(["synthetic@example.test"]);
    expect(mail.subject).toContain("Form test Wash A");
    expect(mail.text).toContain(
      `${config.origin}/${side}/enquiries/${ENQUIRY}\n`,
    );
  });

  it("seals the address and lets it expire within a day", async () => {
    const [one] = await queue([due()]);
    expect(one?.slice(0, 2)).toEqual([due().id, 3]);
    expect(one?.[2]?.envelope).not.toContain("synthetic@example.test");
    expect(one?.[2]?.expiresAt).toBe("2026-12-31T21:00:00.000Z");
  });

  it("drops an address staging may not email, and carries on", async () => {
    const queued = await queue([due({ email: "other@example.test" }), due()]);
    expect(queued.map((q) => q[2] === null)).toEqual([true, false]);
  });

  it("keeps a business name to one line and never sends its link", async () => {
    expect((await sent(due({ business: "Wash\r\nA" }))).subject).toBe(
      "Wash A replied to your enquiry",
    );
    for (const business of [
      "Pay at evil.example",
      "Pay at evil.\u00ad\u2060example",
      "evil\u3002example",
      "Go to 192.0.2.1",
      "https://x",
      "\n",
    ])
      expect((await sent(due({ business }))).subject).toBe(
        "The business replied to your enquiry",
      );
  });
});
