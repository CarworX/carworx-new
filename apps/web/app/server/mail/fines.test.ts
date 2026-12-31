import { describe, expect, it } from "vitest";

import {
  queueFinesMails,
  type FinesMailDatabase,
  type FinesMailDue,
} from "./fines.server";
import {
  createMailService,
  FINES_MAIL_EVENTS,
  type ClaimedMail,
  type MailConfig,
} from "./outbox.server";

const NOW = Date.parse("2026-12-31T05:00:00.000Z");
const config: MailConfig = {
  origin: "https://staging.carworx.example.test",
  from: "hello@mail.example.test",
  apiKey: "re_synthetic_key_only",
  encryptionKey: "AQ".repeat(21) + "A",
  approvedRecipients: new Set(["synthetic@example.test"]),
  dailyLimit: 100,
};
const due = (over: Partial<FinesMailDue> = {}): FinesMailDue => ({
  id: "d9400000-0000-4000-8000-000000000002",
  event: "id_approved",
  email: "synthetic@example.test",
  ...over,
});
type Queued = Parameters<FinesMailDatabase["queueFinesMail"]>;

async function queue(rows: FinesMailDue[]) {
  const queued: Queued[] = [];
  await queueFinesMails(
    config,
    {
      finesMailDue: () => Promise.resolve(rows),
      queueFinesMail: (...args) => {
        queued.push(args);
        return Promise.resolve(true);
      },
    },
    () => NOW,
  );
  return queued;
}

/** Queues one, then sends it: what the person would receive. */
async function sent(row: FinesMailDue) {
  const [one] = await queue([row]);
  const ready = one?.[1];
  if (ready == null) throw new Error("not queued");
  const job: ClaimedMail = {
    id: "d9400000-0000-4000-8000-000000000001",
    logical_key: `fines/${row.id}`,
    template: "fines",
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

describe("ID check emails (plan step A4)", () => {
  const PAGES = {
    id_approved: "mine",
    id_declined: "confirm-id",
    fine_paid: "mine/payments",
  };
  it.each(FINES_MAIL_EVENTS)("links %s to the right page", async (event) => {
    const mail = await sent(due({ event }));
    expect(mail.to).toEqual(["synthetic@example.test"]);
    expect(mail.text).toContain(`${config.origin}/fines/${PAGES[event]}\n`);
  });

  it("says it was declined without the reason", async () => {
    const mail = await sent(due({ event: "id_declined" }));
    expect(mail.subject).toBe("We couldn't confirm your ID");
    expect(mail.text).toContain("Nothing is wrong with your account.");
  });

  it("seals the address, lasts under a day, and drops one staging may not email", async () => {
    const queued = await queue([due({ email: "other@example.test" }), due()]);
    expect(queued.map((q) => q[1] === null)).toEqual([true, false]);
    expect(queued[1]?.[1]?.envelope).not.toContain("synthetic@example.test");
    expect(queued[1]?.[1]?.expiresAt).toBe("2027-01-01T04:00:00.000Z");
  });
});
