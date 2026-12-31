import { describe, expect, it } from "vitest";

import { receiptPdf } from "../server/fines/receipt";
import { paymentOf, paymentTitle, type PaymentRow } from "./payment-view";

const NOW = Date.parse("2026-12-31T10:00:00Z");
const row: PaymentRow = {
  id: "de3c1000-0000-4000-8000-000000000009",
  notice_ids: ["GP-1", "GP-2"],
  cents: 75000,
  status: "created",
  provider_ref: "sandbox:de3c1000-0000-4000-8000-000000000009",
  receipt_number: null,
  lines: [
    { id: "GP-1", issuer: "Metro (North)", offence: "Speeding", cents: 45000 },
    { id: "GP-2", issuer: "Metro (North)", offence: "Parking", cents: 30000 },
  ],
  created_at: "2026-12-31T08:00:00Z",
  paid_at: null,
  settled_at: null,
};
const state = (over: Partial<PaymentRow>) =>
  paymentOf({ ...row, ...over }, NOW).state;

describe("a fines payment", () => {
  it("is paid only when the issuer confirmed it, with a receipt", () => {
    expect(state({ status: "paid", receipt_number: "CXF-DE3C1000" })).toBe(
      "paid",
    );
    expect(state({ status: "paid" })).toBe("failed");
    expect(state({ status: "pending_issuer" })).toBe("waiting");
    expect(state({ status: "cancelled" })).toBe("cancelled");
    expect(state({ status: "failed" })).toBe("failed");
  });

  it("can be continued for 24 hours, like the database allows", () => {
    expect(state({})).toBe("ready");
    expect(state({ created_at: "2026-12-30T09:59:00Z" })).toBe("expired");
  });

  it("names its fines, its one issuer and the partner's reference", () => {
    const payment = paymentOf(row, NOW);
    expect(paymentTitle(payment)).toBe("Speeding and 1 more");
    expect(payment.issuer).toBe("Metro (North)");
    expect(payment.reference).toBe(row.id);
  });

  it("falls back to the notice numbers for an older payment", () => {
    const payment = paymentOf({ ...row, lines: null }, NOW);
    expect(paymentTitle(payment)).toBe("GP-1 and 1 more");
    expect(payment.issuer).toBeNull();
  });
});

describe("the PDF receipt", () => {
  const paid = paymentOf(
    {
      ...row,
      status: "paid",
      receipt_number: "CXF-DE3C1000",
      paid_at: "2026-12-29T08:06:00Z",
      settled_at: "2026-12-31T08:20:00Z",
    },
    NOW,
  );
  const read = (bytes: Uint8Array) => new TextDecoder("latin1").decode(bytes);

  it("says who paid what, when, and the total", () => {
    const text = read(
      receiptPdf({ ...paid, receipt: "CXF-DE3C1000" }, "Pat Synthetic"),
    );
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    for (const words of [
      "CXF-DE3C1000",
      "Pat Synthetic",
      "Speeding",
      "Metro \\(North\\)",
      "GP-2",
      "29 Dec 2026, 10:06 SAST",
      "31 Dec 2026, 10:20 SAST",
      "R 750,00",
    ])
      expect(text).toContain(words);
    expect(text).toContain("/Count 1");
  });

  it("goes on to a second page for the most fines one payment can hold", () => {
    const lines = Array.from({ length: 20 }, (_, i) => ({
      id: `GP-${String(i)}`,
      issuer: "Metro",
      offence: "Speeding",
      cents: 1000,
    }));
    const text = read(
      receiptPdf({ ...paid, lines, receipt: "CXF-DE3C1000" }, null),
    );
    expect(text).toContain("GP-19");
    expect(text).toContain("Page 1 of");
    expect(text).not.toContain("/Count 1 ");
  });
});
