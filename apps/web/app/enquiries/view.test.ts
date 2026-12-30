import { describe, expect, it } from "vitest";

import {
  businessInitials,
  priceText,
  ageText,
  parseRand,
  randText,
  senderOf,
  waitingTag,
  whenText,
} from "./view";

// 30 Dec 2026, 00:30 in South Africa, still 29 Dec in UTC.
const NOW = Date.parse("2026-12-29T22:30:00Z");

describe("enquiry screen words", () => {
  it("says today and yesterday by the South African day", () => {
    expect(whenText("2026-12-29T22:05:00Z", NOW)).toBe("today, 00:05");
    expect(whenText("2026-12-29T21:55:00Z", NOW)).toBe("yesterday, 23:55");
    expect(whenText("2026-12-12T12:20:00Z", NOW)).toBe("12 Dec 2026, 14:20");
    expect(whenText("not a date", NOW)).toBe("");
  });

  it("gives ages in the largest whole unit", () => {
    const ago = (ms: number) => ageText(new Date(NOW - ms).toISOString(), NOW);
    expect(ago(20_000)).toBe("just now");
    expect(ago(45 * 60_000)).toBe("45 min");
    expect(ago(60 * 60_000)).toBe("1 hour");
    expect(ago(49 * 3_600_000)).toBe("2 days");
  });

  it("marks an enquiry as waiting after a day", () => {
    const at = (h: number) => new Date(NOW - h * 3_600_000).toISOString();
    expect(waitingTag(at(2), false, NOW)).toEqual({
      tone: "info",
      text: "New · 2 hours",
    });
    expect(waitingTag(at(2), true, NOW).text).toBe("New reply · 2 hours");
    expect(waitingTag(at(24), false, NOW)).toEqual({
      tone: "warn",
      text: "Waiting 1 day",
    });
  });

  it("shortens names", () => {
    expect(senderOf("Thandi van der Nkosi")).toEqual({
      short: "Thandi N.",
      first: "Thandi",
      label: "Thandi",
      initials: "TN",
    });
    expect(senderOf("  Thandi  ").short).toBe("Thandi");
    expect(senderOf("Test (owner)")).toMatchObject({
      short: "Test O.",
      initials: "TO",
    });
    expect(senderOf("CarworX customer").short).toBe("CarworX customer");
    expect(senderOf("Deleted account").first).toBe("a deleted account");
  });

  it("never shows an email address used as a name", () => {
    for (const name of ["someone@example.test", "a b@example.test", ""])
      expect(Object.values(senderOf(name)).join(" ")).toBe(
        "CarworX customer the customer Customer C",
      );
  });

  it.each([
    ["850", 85_000],
    ["R 1 400", 140_000],
    ["r1,400", 140_000],
    ["1,400.50", 140_050],
    ["99,5", 9_950],
    ["1000000", 100_000_000],
  ])("reads %s", (text, cents) => {
    expect(parseRand(text)).toBe(cents);
  });

  it.each(["", "0", "0.99", "1000001", "-5", "about 500", "1.2.3", "1e3"])(
    "refuses %j",
    (text) => {
      expect(parseRand(text)).toBeNull();
    },
  );

  it("writes prices with spaces", () => {
    expect(randText(140_000)).toBe("R\u00a01\u00a0400");
    expect(randText(85_050)).toBe("R\u00a0850.50");
  });
});

describe("priceText and businessInitials", () => {
  it("words one amount or a range", () => {
    const price = (from: number | null, to: number | null) =>
      priceText({ price_from_cents: from, price_to_cents: to });
    expect(price(null, null)).toBeNull();
    expect(price(85_000, 85_000)).toBe("R\u00a0850");
    expect(price(85_000, 140_000)).toBe("R\u00a0850 to R\u00a01\u00a0400");
  });
  it("takes a business's first two words", () => {
    expect(businessInitials("Shine Studio Rosebank")).toBe("SS");
    expect(businessInitials("(4x4) élan")).toBe("4É");
    expect(businessInitials("!")).toBe("");
  });
});
