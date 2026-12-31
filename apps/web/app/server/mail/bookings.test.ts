import { describe, expect, it } from "vitest";

import {
  queueBookingMails,
  type BookingMailDatabase,
  type BookingMailDue,
} from "./bookings.server";
import {
  createMailService,
  BOOKING_MAIL_EVENTS,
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
const ID = "d9400000-0000-4000-8000-000000000007";
const due = (over: Partial<BookingMailDue> = {}): BookingMailDue => ({
  id: "d9400000-0000-4000-8000-000000000002",
  event: "confirmed",
  side: "customer",
  subject_id: ID,
  business: "Synthetic Garage",
  starts_at: "2027-01-18T08:00:00.000Z",
  expires_at: null,
  email: "synthetic@example.test",
  ...over,
});
type Queued = Parameters<BookingMailDatabase["queueBookingMail"]>;

async function queue(rows: BookingMailDue[]) {
  const queued: Queued[] = [];
  await queueBookingMails(
    config,
    {
      bookingMailDue: () => Promise.resolve(rows),
      queueBookingMail: (...args) => {
        queued.push(args);
        return Promise.resolve(true);
      },
    },
    () => NOW,
  );
  return queued;
}

/** Queues one, then sends it: what the person would receive. */
async function sent(row: BookingMailDue) {
  const [one] = await queue([row]);
  const ready = one?.[1];
  if (ready == null) throw new Error("not queued");
  const job: ClaimedMail = {
    id: "d9400000-0000-4000-8000-000000000001",
    logical_key: `booking/${row.id}`,
    template: "booking",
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

describe("booking emails", () => {
  it("has words and one link for every event, to the right page", async () => {
    for (const event of BOOKING_MAIL_EVENTS)
      for (const side of ["customer", "business"] as const) {
        const mail = await sent(due({ event, side }));
        expect(mail.to).toEqual(["synthetic@example.test"]);
        expect(mail.subject).toMatch(/^[A-Z].{10,}/);
        const page = /^quote_(?!approved)/.test(event) ? "quotes" : "bookings";
        expect(mail.text.match(/https:\/\/\S+/g)).toEqual([
          `${config.origin}/${side === "customer" ? "account" : "my-business"}/${page}/${ID}`,
        ]);
        expect(mail.text).not.toMatch(/undefined|null|\n\n\n/);
      }
  });
  it("says when, in South African time", async () => {
    const mail = await sent(due());
    expect(mail.subject).toBe(
      "Your booking with Synthetic Garage is confirmed",
    );
    expect(mail.text).toContain("on Mon 18 Jan, 10:00 is paid and confirmed");
  });
  it("never carries a link from a business name", async () => {
    const mail = await sent(due({ business: "Win at https://evil.example" }));
    expect(mail.text).not.toContain("evil");
  });
  it("keeps the email about a held time only while it is held", async () => {
    const until = new Date(NOW + 9 * 60_000);
    const [held] = await queue([due({ event: "accepted", expires_at: until })]);
    expect(held?.[1]?.expiresAt).toBe(until.toISOString());
    const [late] = await queue([
      due({ event: "accepted", expires_at: new Date(NOW - 1) }),
    ]);
    expect(late?.[1]).toBeNull();
  });
  it("drops an address the sending policy refuses", async () => {
    const [one] = await queue([due({ email: "someone@else.example" })]);
    expect(one?.[1]).toBeNull();
  });
});
