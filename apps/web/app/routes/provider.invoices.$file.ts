import { bookingPage } from "../server/bookings/business.server";
import { rpc } from "../server/bookings/shared";
import { invoiceResponse } from "../server/receipts/invoice-route.server";
import type { Route } from "./+types/provider.invoices.$file";

/** GET /my-business/invoices/CXI-000001.pdf: an invoice and statement. */
export async function loader({ request, params, context }: Route.LoaderArgs) {
  const signedIn = await bookingPage(request, context.security);
  return invoiceResponse(params.file, {
    headers: signedIn.headers,
    invoice: (ref) =>
      rpc(signedIn.supabase, "provider_invoice", { p_ref: ref }),
  });
}
