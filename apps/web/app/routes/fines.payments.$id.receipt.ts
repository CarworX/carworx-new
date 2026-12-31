/** GET /fines/mine/payments/:id/receipt.pdf: the receipt to keep. */
import { throwStatus } from "../auth/http.server";
import { requireSignedIn } from "../auth/session.server";
import { ownPayment, paidBy } from "../server/fines/payments.server";
import { receiptPdf } from "../server/fines/receipt";
import { sandboxEnabled } from "../server/fines/sandbox.server";
import type { Route } from "./+types/fines.payments.$id.receipt";

export async function loader({ request, context, params }: Route.LoaderArgs) {
  if (!sandboxEnabled(context.cloudflare.env)) throwStatus(404);
  const auth = await requireSignedIn(request, context.security);
  const payment = await ownPayment(auth, params.id);
  const { state, receipt } = payment;
  if (state !== "paid" || receipt === null) throwStatus(404, auth.headers);
  const headers = new Headers(auth.headers);
  headers.set("Cache-Control", "private, no-store");
  headers.set("Content-Type", "application/pdf");
  headers.set(
    "Content-Disposition",
    `attachment; filename="carworx-receipt-${receipt}.pdf"`,
  );
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(receiptPdf({ ...payment, receipt }, await paidBy(auth)), {
    headers,
  });
}
