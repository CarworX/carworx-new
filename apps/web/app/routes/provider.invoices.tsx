/**
 * /my-business/invoices: CarworX's monthly invoices, which are also the
 * statements, for the businesses somebody owns or manages. Not found until
 * commission starts (D-054, D-096).
 */
import { data } from "react-router";

import { throwStatus } from "../auth/http.server";
import { bookingPage } from "../server/bookings/business.server";
import { rpc } from "../server/bookings/shared";
import { parseInvoiceList } from "../server/receipts/invoice-list";
import { InvoiceList } from "../ui/InvoiceList";
import { PublicShell } from "../ui/public/PublicShell";
import type { Route } from "./+types/provider.invoices";

export { privateNoStore as headers } from "../server/bookings/headers";
export const meta: Route.MetaFunction = () => [
  { title: "Invoices · CarworX" },
  { name: "robots", content: "noindex" },
];

export async function loader({ request, context }: Route.LoaderArgs) {
  const signedIn = await bookingPage(request, context.security);
  const found = await rpc(signedIn.supabase, "provider_invoices");
  if (found.error !== null) throwStatus(503, signedIn.headers);
  const invoices = parseInvoiceList(found.data);
  if (invoices === null) throwStatus(404, signedIn.headers);
  return data({ invoices }, { headers: signedIn.headers });
}

export default function Invoices({ loaderData }: Route.ComponentProps) {
  return (
    <PublicShell signedIn>
      <section className="cx-mid cx-flow" aria-labelledby="invoices-h">
        <h1 id="invoices-h" className="cx-h1">
          Invoices
        </h1>
        <p className="cx-sub">
          One a month: CarworX&rsquo;s fee on bookings paid in the app. It was
          taken when the customer paid, so there is nothing to pay here. We keep
          them for five years.{" "}
          <a className="cx-tlink" href="/my-business/bookings">
            Back to bookings
          </a>
        </p>
        <InvoiceList invoices={loaderData.invoices} />
      </section>
    </PublicShell>
  );
}
