import type { ServerConfig } from "../security/config";
import { when } from "../bookings/shared";
import { clean } from "../mail-templates/format";
import { canonicalEmail } from "../security/recipient-policy";

/** Server only. No method returns a recipient, token, body or provider error. */
export interface MailEnvelopeConfig {
  origin: string;
  encryptionKey: string;
  approvedRecipients: ReadonlySet<string>;
}
export interface MailConfig extends MailEnvelopeConfig {
  from: string;
  apiKey: string;
  dailyLimit: number;
}
export const ENQUIRY_MAIL_EVENTS = ["sent", "new", "reply", "answer"] as const;
export type EnquiryMailEvent = (typeof ENQUIRY_MAIL_EVENTS)[number];
/** Plan step A4. Never the reason or anything from the ID. */
export const FINES_MAIL_EVENTS = [
  "id_approved",
  "id_declined",
  "fine_paid",
] as const;
export type FinesMailEvent = (typeof FINES_MAIL_EVENTS)[number];
/** Plan step B6. Never a name, an address, a note or a price. */
export const BOOKING_MAIL_EVENTS = [
  "requested",
  "accepted",
  "declined",
  "lapsed",
  "hold_expired",
  "confirmed",
  "paid_late",
  "moved",
  "place_moved",
  "cancelled",
  "completed",
  "refunded",
  "quote_requested",
  "quote_sent",
  "quote_approved",
  "quote_declined",
  "quote_withdrawn",
] as const;
export type BookingMailEvent = (typeof BOOKING_MAIL_EVENTS)[number];
export type BookingMailSide = "customer" | "business";
/** What an admin decided (plan step C1). */
export const DECISION_MAIL_EVENTS = [
  "application_approved",
  "application_returned",
  "text_approved",
  "text_returned",
  "review_hidden",
  "review_kept",
  "review_restored",
] as const;
export type DecisionMailEvent = (typeof DECISION_MAIL_EVENTS)[number];
/** Changes to somebody's two-step sign-in (plan step C4). */
export const SECURITY_NOTICE_EVENTS = [
  "codes_created",
  "code_used",
  "two_step_reset",
] as const;
export type SecurityNoticeEvent = (typeof SECURITY_NOTICE_EVENTS)[number];
export type MailMessage =
  | { kind: "fines"; to: string; event: FinesMailEvent; expiresAt: string }
  /** The booking's time is there so the reader knows which one it is. */
  | {
      kind: "booking";
      to: string;
      event: BookingMailEvent;
      side: BookingMailSide;
      /** The booking, or the quote for news about a quote. */
      subjectId: string;
      business: string;
      startsAt: string | null;
      expiresAt: string;
    }
  /** Never a review's text: only the decision and the admin's reason. */
  | {
      kind: "decision";
      to: string;
      event: DecisionMailEvent;
      side: "author" | "business";
      listingId: string;
      business: string;
      reason: string | null;
      expiresAt: string;
    }
  /** D-103: news about an enquiry. Never what was written in it. */
  | {
      kind: "enquiry";
      to: string;
      event: EnquiryMailEvent;
      enquiryId: string;
      business: string;
      expiresAt: string;
    }
  | {
      kind: "security_alert";
      to: string;
      /** Absent: an email code was used for team access. */
      event?: SecurityNoticeEvent;
      expiresAt: string;
    }
  /** D-098: the last email to a deleted account (copied at deletion time). */
  | { kind: "account_deleted"; to: string; expiresAt: string }
  | { kind: "invite"; to: string; token: string; expiresAt: string }
  | { kind: "security_code"; to: string; code: string; expiresAt: string }
  | {
      kind: "auth_signup";
      to: string;
      tokenHash: string;
      expiresAt: string;
    }
  | {
      kind: "auth_recovery";
      to: string;
      tokenHash: string;
      expiresAt: string;
    };

export interface ClaimedMail {
  id: string;
  logical_key: string;
  template: MailMessage["kind"];
  encrypted_payload: string;
  expires_at: string;
  lease_token: string;
  attempts: number;
}
export interface MailDatabase {
  enqueue(
    key: string,
    template: string,
    recipientHash: string,
    envelope: string,
    expiresAt: string,
  ): Promise<string>;
  claim(dailyLimit: number): Promise<ClaimedMail | null>;
  purge(): Promise<number>;
  finish(
    id: string,
    lease: string,
    result: "sent" | "retry" | "failed" | "reconcile",
    providerId?: string,
  ): Promise<boolean>;
  delivery(
    providerId: string,
    event: "email.bounced" | "email.complained",
  ): Promise<boolean>;
}

/** Producer needs encryption and recipient policy, never a Resend API key. */
export function readMailEnvelopeConfig(
  env: unknown,
  security: ServerConfig,
): MailEnvelopeConfig | null {
  const value = (env ?? {}) as Record<string, unknown>;
  const key = value["MAIL_ENCRYPTION_KEY"];
  if (
    security.environment !== "staging" ||
    !security.appOrigin.startsWith("https:") ||
    security.approvedRecipients === null ||
    security.approvedRecipients.size === 0 ||
    value["MAIL_ENABLED"] !== "1" ||
    typeof key !== "string" ||
    !/^[A-Za-z0-9_-]{43}$/.test(key)
  )
    return null;
  return {
    origin: security.appOrigin,
    encryptionKey: key,
    approvedRecipients: security.approvedRecipients,
  };
}

/** Deliberately staging-only until production mail has its own launch evidence. */
export function readMailConfig(
  env: unknown,
  security: ServerConfig,
): MailConfig | null {
  const value = (env ?? {}) as Record<string, unknown>;
  const from = canonicalEmail(value["MAIL_FROM"]);
  const key = value["MAIL_ENCRYPTION_KEY"];
  const apiKey = value["RESEND_API_KEY"];
  const domain = value["MAIL_SENDING_DOMAIN"];
  const limit = Number(value["MAIL_DAILY_LIMIT"] ?? 100);
  if (
    security.environment !== "staging" ||
    !security.appOrigin.startsWith("https:") ||
    security.approvedRecipients === null ||
    security.approvedRecipients.size === 0 ||
    value["MAIL_ENABLED"] !== "1" ||
    value["MAIL_DOMAIN_VERIFIED"] !== "1" ||
    from === null ||
    typeof domain !== "string" ||
    from.split("@")[1] !== domain ||
    typeof key !== "string" ||
    !/^[A-Za-z0-9_-]{43}$/.test(key) ||
    typeof apiKey !== "string" ||
    !/^re_[A-Za-z0-9_-]{10,}$/.test(apiKey) ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100
  )
    return null;
  return {
    origin: security.appOrigin,
    from,
    apiKey,
    encryptionKey: key,
    approvedRecipients: security.approvedRecipients,
    dailyLimit: limit,
  };
}

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
const KEY = /^[a-z0-9_/-]{1,160}$/;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
function b64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}
function unb64(value: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(
    atob(value.replaceAll("-", "+").replaceAll("_", "/")),
    (c) => c.charCodeAt(0),
  );
}
async function cipherKey(value: string) {
  const bytes = unb64(value);
  if (bytes.length !== 32) throw new Error("mail_configuration");
  return crypto.subtle.importKey("raw", bytes, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}
/** A business name is somebody's own text: one plain line, no links. */
function businessName(value: unknown): string {
  const name =
    typeof value === "string" ? clean(value.replace(/\p{Cf}/gu, ""), 80) : "";
  const dots = name.normalize("NFKC").replaceAll("\u3002", ".");
  return name === "" ||
    /:\/\/|www\.|[\p{L}\p{N}]\.[\p{L}]{2,}|\d+(\.\d+){3}/iu.test(dots)
    ? "the business"
    : name;
}
function message(
  value: unknown,
  now: number,
  config: MailEnvelopeConfig,
): MailMessage | null {
  if (typeof value !== "object" || value === null) return null;
  const m = value as Record<string, unknown>;
  const to = canonicalEmail(m["to"]);
  const kind = m["kind"];
  if (
    to === null ||
    !config.approvedRecipients.has(to) ||
    (kind !== "invite" &&
      kind !== "security_code" &&
      kind !== "auth_signup" &&
      kind !== "auth_recovery" &&
      kind !== "security_alert" &&
      kind !== "account_deleted" &&
      kind !== "enquiry" &&
      kind !== "decision" &&
      kind !== "fines" &&
      kind !== "booking")
  )
    return null;
  const expiresAt = m["expiresAt"];
  const expiry = typeof expiresAt === "string" ? Date.parse(expiresAt) : NaN;
  if (
    !Number.isFinite(expiry) ||
    expiry <= now ||
    expiry >
      now +
        (kind === "invite" || kind === "account_deleted" || kind === "decision"
          ? 7 * 86400_000
          : kind === "security_alert" ||
              kind === "enquiry" ||
              kind === "fines" ||
              kind === "booking"
            ? 86400_000
            : 600_000)
  )
    return null;
  if (kind === "security_alert" && m["event"] !== undefined) {
    const event = SECURITY_NOTICE_EVENTS.find((e) => e === m["event"]);
    return event === undefined
      ? null
      : { kind, to, event, expiresAt: expiresAt as string };
  }
  if (kind === "security_alert" || kind === "account_deleted")
    return { kind, to, expiresAt: expiresAt as string };
  if (kind === "fines") {
    const event = FINES_MAIL_EVENTS.find((e) => e === m["event"]);
    return event === undefined
      ? null
      : { kind, to, event, expiresAt: expiresAt as string };
  }
  if (kind === "booking") {
    const event = BOOKING_MAIL_EVENTS.find((e) => e === m["event"]);
    const { side, subjectId, startsAt } = m;
    if (
      event === undefined ||
      (side !== "customer" && side !== "business") ||
      typeof subjectId !== "string" ||
      !UUID.test(subjectId) ||
      (startsAt !== null &&
        (typeof startsAt !== "string" || Number.isNaN(Date.parse(startsAt))))
    )
      return null;
    return {
      kind,
      to,
      event,
      side,
      subjectId,
      business: businessName(m["business"]),
      startsAt,
      expiresAt: expiresAt as string,
    };
  }
  if (kind === "enquiry") {
    const event = ENQUIRY_MAIL_EVENTS.find((e) => e === m["event"]);
    const { enquiryId, business } = m;
    return event !== undefined &&
      typeof enquiryId === "string" &&
      UUID.test(enquiryId)
      ? {
          kind,
          to,
          event,
          enquiryId,
          business: businessName(business),
          expiresAt: expiresAt as string,
        }
      : null;
  }
  if (kind === "decision") {
    const event = DECISION_MAIL_EVENTS.find((e) => e === m["event"]);
    const { side, listingId, reason } = m;
    if (
      event === undefined ||
      (side !== "author" && side !== "business") ||
      typeof listingId !== "string" ||
      !UUID.test(listingId) ||
      (reason !== null && typeof reason !== "string")
    )
      return null;
    return {
      kind,
      to,
      event,
      side,
      listingId,
      business: businessName(m["business"]),
      reason: reason === null ? null : clean(reason, 500) || null,
      expiresAt: expiresAt as string,
    };
  }
  if (
    kind === "invite" &&
    typeof m["token"] === "string" &&
    /^[A-Za-z0-9_-]{43}$/.test(m["token"])
  )
    return { kind, to, expiresAt: expiresAt as string, token: m["token"] };
  if (
    kind === "security_code" &&
    typeof m["code"] === "string" &&
    /^\d{6}$/.test(m["code"])
  )
    return { kind, to, expiresAt: expiresAt as string, code: m["code"] };
  if (
    (kind === "auth_signup" || kind === "auth_recovery") &&
    typeof m["tokenHash"] === "string" &&
    /^[A-Za-z0-9_-]{8,256}$/.test(m["tokenHash"])
  )
    return {
      kind,
      to,
      expiresAt: expiresAt as string,
      tokenHash: m["tokenHash"],
    };
  return null;
}
async function seal(
  key: string,
  logicalKey: string,
  m: MailMessage,
): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = await crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv,
      additionalData: encoder.encode(`${logicalKey}:${m.kind}`),
    },
    await cipherKey(key),
    encoder.encode(JSON.stringify(m)),
  );
  return `v1.${b64(iv)}.${b64(new Uint8Array(bytes))}`;
}
async function open(
  config: MailConfig,
  job: ClaimedMail,
  now: number,
): Promise<MailMessage | null> {
  const parts = /^v1\.([A-Za-z0-9_-]{16})\.([A-Za-z0-9_-]{24,})$/.exec(
    job.encrypted_payload,
  );
  if (parts === null || !KEY.test(job.logical_key)) return null;
  const iv = parts[1];
  const ciphertext = parts[2];
  if (iv === undefined || ciphertext === undefined) return null;
  const bytes = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: unb64(iv),
      additionalData: encoder.encode(`${job.logical_key}:${job.template}`),
    },
    await cipherKey(config.encryptionKey),
    unb64(ciphertext),
  );
  const m = message(JSON.parse(decoder.decode(bytes)) as unknown, now, config);
  return m?.kind === job.template &&
    Date.parse(m.expiresAt) === Date.parse(job.expires_at)
    ? m
    : null;
}
function enquiryWords(
  event: EnquiryMailEvent,
  business: string,
): { subject: string; line: string; path: string } {
  switch (event) {
    case "sent":
      return {
        subject: `Your enquiry to ${business} is on its way`,
        line: `We've passed your enquiry to ${business}. You haven't paid anything. We'll email you when they reply.`,
        path: "/account/enquiries/",
      };
    case "reply":
      return {
        subject: `${business} replied to your enquiry`,
        line: `${business} replied to your enquiry on CarworX. Read it and answer here:`,
        path: "/account/enquiries/",
      };
    case "new":
      return {
        subject: `New enquiry for ${business}`,
        line: `A customer sent ${business} an enquiry on CarworX. Read it and reply here:`,
        path: "/my-business/enquiries/",
      };
    case "answer":
      return {
        subject: `A customer answered ${business}`,
        line: `A customer added to their enquiry to ${business} on CarworX. Read it and reply here:`,
        path: "/my-business/enquiries/",
      };
  }
}
function decisionWords(
  event: DecisionMailEvent,
  side: "author" | "business",
  business: string,
  listingId: string,
): { subject: string; line: string; path: string } {
  const review = side === "author" ? "Your review" : "A review";
  const path =
    side === "author" ? `/business/${listingId}` : "/my-business/reviews";
  switch (event) {
    case "application_approved":
      return {
        subject: `${business} is live on CarworX`,
        line: `We've approved ${business}. Customers can now find it on CarworX. See your listing and finish setting up here:`,
        path: "/my-business",
      };
    case "application_returned":
      return {
        subject: `${business} needs a change before it can go live`,
        line: `We've checked ${business} and need you to change something first. Fix it and send it for review again here:`,
        path: "/my-business",
      };
    case "text_approved":
      return {
        subject: `Your new wording for ${business} is up`,
        line: `We've approved your new name or description. Customers now see it on CarworX. See your listing here:`,
        path: `/business/${listingId}`,
      };
    case "text_returned":
      return {
        subject: `Your new wording for ${business} needs a change`,
        line: `We couldn't use your new name or description as it is. Your listing still shows the old words. Change it and send it again here:`,
        path: `/my-business/listing/${listingId}`,
      };
    case "review_hidden":
      return {
        subject: `${review} of ${business} was hidden`,
        line: `${review} of ${business} was reported and we've hidden it. It no longer shows on CarworX or counts in the rating. See the reviews here:`,
        path,
      };
    case "review_kept":
      return {
        subject: `${review} of ${business} stays up`,
        line: `${review} of ${business} was reported. We checked it and it stays up. See the reviews here:`,
        path,
      };
    case "review_restored":
      return {
        subject: `${review} of ${business} is back up`,
        line: `${review} of ${business} was hidden. We looked again and it now shows on CarworX and counts in the rating. See the reviews here:`,
        path,
      };
  }
}
/** Subject, then what happened and what to do, in words the page also uses. */
function bookingWords(
  event: BookingMailEvent,
  side: BookingMailSide,
  business: string,
  at: string,
): { subject: string; line: string } {
  const mine = side === "customer";
  switch (event) {
    case "requested":
      return {
        subject: `New booking request for ${business}`,
        line: `A customer asked ${business} for a booking${at}. Accept or decline it here:`,
      };
    case "accepted":
      return {
        subject: `${business} accepted: pay soon to keep your time`,
        line: `${business} accepted your booking${at}. Your time is held for a few minutes only. See how long is left and pay here:`,
      };
    case "declined":
      return {
        subject: `${business} can't take your booking`,
        line: `${business} can't take your booking${at}. You haven't paid anything. See your booking and find another time here:`,
      };
    case "lapsed":
      return {
        subject: `${business} didn't answer in time`,
        line: `${business} didn't answer your booking request${at} in time, so it has ended. You haven't paid anything. See your booking here:`,
      };
    case "hold_expired":
      return {
        subject: `Your held time at ${business} ran out`,
        line: `We didn't see a payment for your booking${at} in time, so the time is no longer held. See what you can do here:`,
      };
    case "confirmed":
      return mine
        ? {
            subject: `Your booking with ${business} is confirmed`,
            line: `Your booking with ${business}${at} is paid and confirmed. See it, move it or cancel it here:`,
          }
        : {
            subject: `Booking confirmed for ${business}`,
            line: `A customer paid and their booking${at} is confirmed. See the job here:`,
          };
    case "paid_late":
      return {
        subject: "Your payment arrived after your held time ran out",
        line: `Your payment to ${business} arrived after your held time ran out. Pick a new time or get your money back here:`,
      };
    case "moved":
      return mine
        ? {
            subject: `Your booking with ${business} has moved`,
            line: `${business} moved your booking. It is now${at}. If that doesn't suit you, change or cancel it here:`,
          }
        : {
            subject: `A booking at ${business} has moved`,
            line: `A customer moved their booking. It is now${at}. See it here:`,
          };
    case "place_moved":
      return {
        subject: `${business} has a new address`,
        line: `${business} changed the address of its workshop. Your booking${at} is there. See the new address on its page before you go. If it doesn't suit you, change or cancel your booking here:`,
      };
    case "cancelled":
      return mine
        ? {
            subject: `Your booking with ${business} is cancelled`,
            line: `Your booking with ${business}${at} is cancelled. If you paid, see what happens with your money here:`,
          }
        : {
            subject: `A booking at ${business} is cancelled`,
            line: `The booking${at} is cancelled and the time is open again. See it here:`,
          };
    case "completed":
      return {
        subject: `${business} finished your job`,
        line: `${business} marked your job as done. See your booking, or tell us if that isn't right, here:`,
      };
    case "refunded":
      return {
        subject: "Your refund is on its way",
        line: `We've sent a refund for your booking with ${business}. Your bank can take a few working days to show it. See your booking here:`,
      };
    case "quote_requested":
      return {
        subject: `New quote request for ${business}`,
        line: `A customer asked ${business} for a price. Read the request and send a quote here:`,
      };
    case "quote_sent":
      return {
        subject: `${business} sent you a quote`,
        line: `${business} sent you a quote. Nothing is booked or paid until you approve it. Read it here:`,
      };
    case "quote_approved":
      return {
        subject: `A customer approved a quote from ${business}`,
        line: `A customer approved a quote from ${business} and picked a time${at}. It is confirmed once they pay. See it here:`,
      };
    case "quote_declined":
      return {
        subject: `A customer said no to a quote from ${business}`,
        line: `A customer declined a quote from ${business}. See it here:`,
      };
    case "quote_withdrawn":
      return {
        subject: `${business} withdrew a quote`,
        line: `${business} withdrew your quote or can't give you one. You haven't paid anything for it. See it here:`,
      };
  }
}
/** News about a quote links to the quote; an approved one is a booking. */
const QUOTE_NEWS = new Set<BookingMailEvent>([
  "quote_requested",
  "quote_sent",
  "quote_declined",
  "quote_withdrawn",
]);
const FINES_WORDS: Record<
  FinesMailEvent,
  { subject: string; line: string; path: string; foot?: string }
> = {
  id_approved: {
    subject: "Your ID is confirmed",
    line: "Your ID check is done and your ID is confirmed. You can now see your traffic fines on CarworX:",
    path: "/fines/mine",
  },
  id_declined: {
    subject: "We couldn't confirm your ID",
    line: "Your ID check is done, but we couldn't confirm your ID. Nothing is wrong with your account. See why, and what you can do next:",
    path: "/fines/confirm-id",
  },
  // Never which fine, or for how much: an email can be read by others.
  fine_paid: {
    subject: "Your fine payment is confirmed",
    line: "The issuer confirmed your payment. Your receipt is on CarworX, to read or to download:",
    path: "/fines/mine/payments",
    foot: "We never ask for card details or a password by email. If you didn't make this payment, tell us at",
  },
};
const SECURITY_WORDS: Record<SecurityNoticeEvent, [string, string]> = {
  codes_created: [
    "New backup codes for your CarworX account",
    "New backup codes were just made for your CarworX account. Any older ones stopped working.",
  ],
  code_used: [
    "A backup code was used on your CarworX account",
    "A backup code was just used on your CarworX account. Two-step sign-in is off and your other devices are signed out. Set up your authenticator app again from Security in your account.",
  ],
  two_step_reset: [
    "Two-step sign-in was reset on your CarworX account",
    "A CarworX admin just reset two-step sign-in on your account. It is off, and all your devices are signed out. Sign in and set up your authenticator app again.",
  ],
};
function rendered(config: MailConfig, m: MailMessage) {
  if (m.kind === "fines") {
    const {
      subject,
      line,
      path,
      foot = "We never ask for your ID, a photo or a password by email. If you didn't start this check, tell us at",
    } = FINES_WORDS[m.event];
    return {
      from: config.from,
      to: [m.to],
      subject,
      text: `${line}\n\n${config.origin}${path}\n\n${foot} ${config.origin}/support.`,
    };
  }
  if (m.kind === "booking") {
    const { subject, line } = bookingWords(
      m.event,
      m.side,
      m.business,
      m.startsAt === null ? "" : ` on ${when(m.startsAt)}`,
    );
    const path = `${m.side === "customer" ? "/account" : "/my-business"}/${QUOTE_NEWS.has(m.event) ? "quotes" : "bookings"}/${m.subjectId}`;
    return {
      from: config.from,
      to: [m.to],
      subject: subject.charAt(0).toUpperCase() + subject.slice(1),
      text: `${line.charAt(0).toUpperCase()}${line.slice(1)}\n\n${config.origin}${path}\n\nPay only through CarworX. We never ask for card details by email. Nobody reads replies to this address.`,
    };
  }
  if (m.kind === "enquiry") {
    const { subject, line, path } = enquiryWords(m.event, m.business);
    return {
      from: config.from,
      to: [m.to],
      subject: subject.charAt(0).toUpperCase() + subject.slice(1),
      text: `${line.charAt(0).toUpperCase()}${line.slice(1)}\n\n${config.origin}${path}${m.enquiryId}\n\nReply on CarworX, not to this email. Nobody reads this address.`,
    };
  }
  if (m.kind === "decision") {
    const { subject, line, path } = decisionWords(
      m.event,
      m.side,
      m.business,
      m.listingId,
    );
    const why = m.reason === null ? "" : `Our reason: ${m.reason}\n\n`;
    return {
      from: config.from,
      to: [m.to],
      subject: subject.charAt(0).toUpperCase() + subject.slice(1),
      text: `${line}\n\n${config.origin}${path}\n\n${why}Think we got it wrong? Tell us at ${config.origin}/support. Nobody reads replies to this email.`,
    };
  }
  if (m.kind === "account_deleted") {
    return {
      from: config.from,
      to: [m.to],
      subject: "Your CarworX account has been deleted",
      text: "Your CarworX account has now been deleted, as you asked 14 days ago. Your profile, sign-in details and settings are gone. Messages you sent to businesses stay with them without your name or email, and records the law requires us to keep are kept without your name.\n\nThis is the last email we will send to this address. To use CarworX again, create a new account.",
    };
  }
  if (m.kind === "security_alert" && m.event !== undefined) {
    const [subject, text] = SECURITY_WORDS[m.event];
    return {
      from: config.from,
      to: [m.to],
      subject,
      text: `${text}\n\nIf this wasn't you, reset your password now at ${config.origin}/sign-in/forgot-password and tell us at ${config.origin}/support. Nobody reads replies to this email.`,
    };
  }
  if (m.kind === "security_alert") {
    return {
      from: config.from,
      to: [m.to],
      subject: "CarworX email sign-in code used",
      text: "An email code was just used for team access on your CarworX account. This did not verify an authenticator factor. If this was not you, change your password and sign out other sessions from Security.",
    };
  }
  if (m.kind === "auth_signup" || m.kind === "auth_recovery") {
    const link = new URL("/auth/confirm", config.origin);
    link.searchParams.set("token_hash", m.tokenHash);
    link.searchParams.set(
      "type",
      m.kind === "auth_signup" ? "email" : "recovery",
    );
    const subject =
      m.kind === "auth_signup"
        ? "Confirm your CarworX email"
        : "Reset your CarworX password";
    return {
      from: config.from,
      to: [m.to],
      subject,
      text: `${subject}\n\n${link.href}\n\nIf you did not request this, ignore this message.`,
    };
  }
  // Plain-text templates do not interpolate untrusted HTML or arbitrary URLs.
  return {
    from: config.from,
    to: [m.to],
    subject:
      m.kind === "invite"
        ? "Your CarworX team invitation"
        : "Your CarworX sign-in code",
    text:
      m.kind === "invite"
        ? `You've been invited to a CarworX team. Sign in with your own account to join:\n${config.origin}/join/${m.token}\n\nThis link expires at ${m.expiresAt}. If you did not expect this invitation, ignore it.`
        : `Your CarworX sign-in code is ${m.code}. It expires at ${m.expiresAt}.\n\nNever share this code. CarworX support will never ask for it. If you did not request it, ignore this message.`,
  };
}

/** Prepares ciphertext for an atomic domain transaction; never exposes plaintext. */
export async function prepareMailEnvelope(
  config: MailEnvelopeConfig,
  logicalKey: string,
  input: MailMessage,
  now = Date.now,
): Promise<{
  template: MailMessage["kind"];
  recipientHash: string;
  envelope: string;
  expiresAt: string;
} | null> {
  const m = message(input, now(), config);
  if (!KEY.test(logicalKey) || m === null) return null;
  const envelope = await seal(config.encryptionKey, logicalKey, m);
  const hash = new Uint8Array(
    await crypto.subtle.digest("SHA-256", encoder.encode(m.to)),
  );
  return {
    template: m.kind,
    recipientHash: Array.from(hash, (v) =>
      v.toString(16).padStart(2, "0"),
    ).join(""),
    envelope,
    expiresAt: m.expiresAt,
  };
}

export function createMailEnqueuer(
  config: MailEnvelopeConfig,
  db: Pick<MailDatabase, "enqueue">,
  now = Date.now,
) {
  return async (
    logicalKey: string,
    input: MailMessage,
  ): Promise<"queued" | "invalid" | "unavailable"> => {
    try {
      const ready = await prepareMailEnvelope(config, logicalKey, input, now);
      if (ready === null) return "invalid";
      await db.enqueue(
        logicalKey,
        ready.template,
        ready.recipientHash,
        ready.envelope,
        ready.expiresAt,
      );
      return "queued";
    } catch {
      return "unavailable";
    }
  };
}

export interface OptionalMailDatabase {
  enqueueOptional(
    recipientUserId: string,
    key: string,
    template: string,
    recipientHash: string,
    envelope: string,
    expiresAt: string,
  ): Promise<boolean>;
}

/** Pass the trusted account ID for the message's recipient. */
export function createOptionalMailEnqueuer(
  config: MailEnvelopeConfig,
  db: OptionalMailDatabase,
  now = Date.now,
) {
  return async (
    recipientUserId: string,
    logicalKey: string,
    input: MailMessage,
  ): Promise<"queued" | "skipped" | "invalid" | "unavailable"> => {
    try {
      const ready = await prepareMailEnvelope(config, logicalKey, input, now);
      if (ready === null) return "invalid";
      const queued = await db.enqueueOptional(
        recipientUserId,
        logicalKey,
        ready.template,
        ready.recipientHash,
        ready.envelope,
        ready.expiresAt,
      );
      return queued ? "queued" : "skipped";
    } catch {
      return "unavailable";
    }
  };
}

export function createMailService(
  config: MailConfig,
  db: MailDatabase,
  fetcher: typeof fetch = fetch,
  now = Date.now,
) {
  return {
    enqueue: createMailEnqueuer(config, db, now),
    async drainOne(): Promise<
      "idle" | "sent" | "retry" | "failed" | "unavailable"
    > {
      let job: ClaimedMail | null;
      try {
        job = await db.claim(config.dailyLimit);
      } catch {
        return "unavailable";
      }
      if (job === null) return "idle";
      let m: MailMessage | null;
      try {
        m = await open(config, job, now());
      } catch {
        m = null;
      }
      let result: "sent" | "retry" | "failed" = m === null ? "failed" : "retry";
      let providerId: string | undefined;
      if (m !== null) {
        try {
          const response = await fetcher("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${config.apiKey}`,
              "Content-Type": "application/json",
              "Idempotency-Key": `carworx/${job.logical_key}`,
            },
            body: JSON.stringify(rendered(config, m)),
            signal: AbortSignal.timeout(8_000),
          });
          if (response.ok) {
            const raw: unknown = await response.json();
            const id =
              typeof raw === "object" && raw !== null
                ? (raw as Record<string, unknown>)["id"]
                : null;
            if (typeof id === "string" && UUID.test(id)) {
              providerId = id;
              result = "sent";
            }
          } else if (
            response.status !== 429 &&
            response.status !== 409 &&
            response.status < 500
          )
            result = "failed";
          // Discard provider bodies. An ambiguous response retries the SAME key.
        } catch {
          /* timeout/network: DB retains the encrypted original and key */
        }
      }
      try {
        return (await db.finish(job.id, job.lease_token, result, providerId))
          ? result
          : "unavailable";
      } catch {
        return "unavailable";
      }
    },
  };
}
