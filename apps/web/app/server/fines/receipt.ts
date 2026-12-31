/** The receipt of a confirmed fines payment, as a one-page A4 PDF (a6-13). */
import { dateAndTime, rand } from "../../fines/fine-view";
import type { Payment } from "../../fines/payment-view";
import { A4, hex, Page, wrap, writePdf } from "../receipts/pdf";

const INK = hex("#0d0f12");
const MUTED = hex("#5b6470");
const RULE = hex("#d8d0c2");
const WHITE = hex("#ffffff");
const LEFT = 48;
const RIGHT = A4.width - LEFT;
/** Rows stop here; the payment holds at most 20 fines, so a page can fill. */
const BOTTOM = A4.height - 96;

/** Money and dates carry no-break spaces, which the PDF fonts don't draw. */
const plain = (text: string) => text.replace(/\s/g, " ");

export function receiptPdf(
  payment: Payment & { receipt: string },
  paidBy: string | null,
): Uint8Array<ArrayBuffer> {
  const pages: Page[] = [];
  let page!: Page;
  let y = 0;
  const open = () => {
    page = new Page();
    pages.push(page);
    page.rect(0, 0, A4.width, 64, INK);
    page.text(LEFT, 40, "CarworX", "bold", 20, WHITE);
    page.text(RIGHT, 39, payment.receipt, "mono", 11, WHITE, "right");
    y = 112;
  };
  const row = (label: string, value: string, strong = false) => {
    const font = strong ? "bold" : "sans";
    const lines = wrap(plain(value), font, 11, RIGHT - LEFT - 170);
    const height = 14 + Math.max(1, lines.length) * 15;
    if (y + height > BOTTOM) open();
    page.text(LEFT, y + 18, label, font, 11, strong ? INK : MUTED);
    lines.forEach((line, i) => {
      page.text(RIGHT, y + 18 + i * 15, line, font, 11, INK, "right");
    });
    y += height;
    page.line(LEFT, y, RIGHT, RULE);
  };

  open();
  page.text(LEFT, y, "Payment receipt", "bold", 24, INK);
  page.text(RIGHT, y, "PAID", "bold", 14, INK, "right");
  y += 20;
  if (paidBy !== null) row("Paid by", paidBy);
  for (const line of payment.lines) {
    row("Fine", line.offence ?? "Traffic fine");
    if (line.issuer !== null) row("Issuer", line.issuer);
    row("Notice number", line.id);
    if (line.cents !== null) row("Fine amount", rand(line.cents));
  }
  if (payment.paidAt !== null) row("Paid", dateAndTime(payment.paidAt));
  if (payment.confirmedAt !== null)
    row("Confirmed by issuer", dateAndTime(payment.confirmedAt));
  row("Partner reference", payment.reference);
  row("Partner fee", rand(0));
  row("Total paid", rand(payment.cents), true);
  pages.forEach((p, i) => {
    p.text(
      LEFT,
      A4.height - 48,
      "Paid through CarworX. Questions: carworx.app/support",
      "sans",
      9,
      MUTED,
    );
    p.text(
      RIGHT,
      A4.height - 48,
      `Page ${String(i + 1)} of ${String(pages.length)}`,
      "sans",
      9,
      MUTED,
      "right",
    );
  });
  return writePdf(pages, {
    title: `Receipt ${payment.receipt}`,
    author: "CarworX",
  });
}
