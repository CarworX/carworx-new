import { describe, expect, it } from "vitest";

import { draftFromForm, type EnquiryDraft } from "../../enquiries/draft";
import { DRAFT_COOKIE, forgetDraft, keepDraft, readDraft } from "./draft";

const ID = "de3c1000-0000-4000-8000-000000000001";
const OTHER = "de3c1000-0000-4000-8000-000000000002";

const draft = (over: Partial<EnquiryDraft> = {}): EnquiryDraft => ({
  message: "",
  service: "",
  car: "",
  timing: "",
  ...over,
});

function back(setCookie: string): Request {
  const pair = setCookie.split(";")[0] ?? "";
  return new Request("http://localhost/p/x", { headers: { Cookie: pair } });
}

describe("draft kept through sign-in without JavaScript", () => {
  it("round-trips everything written, for its own listing only", () => {
    const full = draft({
      message: "Hi, any space on Saturday? Ünïcode ok.",
      service: "wash",
      car: "2019 Polo",
      timing: "this_week",
    });
    const set = keepDraft(ID, full) ?? "";
    expect(set).toMatch(new RegExp(`^${DRAFT_COOKIE}=`));
    expect(set).toMatch(/HttpOnly/i);
    expect(set).toMatch(/Max-Age=3600/i);
    expect(readDraft(back(set), ID)).toEqual(full);
    expect(readDraft(back(set), OTHER)).toBeNull();
  });

  it("keeps nothing for an empty form or a bad listing id", () => {
    expect(
      keepDraft(ID, draft({ message: "   ", service: "wash" })),
    ).toBeNull();
    expect(
      keepDraft("not-a-uuid", draft({ message: "Hello there" })),
    ).toBeNull();
  });

  it("caps the message, and skips one too big for a cookie", () => {
    const long = keepDraft(ID, draft({ message: "x".repeat(5000) })) ?? "";
    expect(readDraft(back(long), ID)?.message).toHaveLength(1000);
    expect(keepDraft(ID, draft({ message: "€".repeat(1000) }))).toBeNull();
  });

  it("drops only the car when everything doesn't fit", () => {
    const message = "é".repeat(690);
    const set =
      keepDraft(ID, draft({ message, service: "wash", car: "é".repeat(80) })) ??
      "";
    expect(readDraft(back(set), ID)).toEqual(
      draft({ message, service: "wash" }),
    );
  });

  it("keeps the message alone when even that doesn't fit", () => {
    const message = "é".repeat(725);
    const set =
      keepDraft(ID, draft({ message, service: "wash", timing: "this_week" })) ??
      "";
    expect(readDraft(back(set), ID)).toEqual(draft({ message }));
  });

  it("keeps the end of a full-length message with posted line breaks", () => {
    const message = `${"line\n".repeat(190)}${"x".repeat(47)}end`;
    expect(message).toHaveLength(1000);
    const form = new FormData();
    form.set("message", message.replaceAll("\n", "\r\n"));
    const posted = draftFromForm(form);
    expect(posted.message).toBe(message);
    const set = keepDraft(ID, posted) ?? "";
    expect(readDraft(back(set), ID)?.message).toBe(message);
  });

  it("ignores a tampered or garbage cookie and can be forgotten", () => {
    const bad = new Request("http://localhost/", {
      headers: { Cookie: `${DRAFT_COOKIE}=%%%` },
    });
    expect(readDraft(bad, ID)).toBeNull();
    expect(forgetDraft()).toMatch(/Max-Age=0/i);
  });
});
