import { throwStatus } from "../auth/http.server";
import { bookingPage } from "../server/bookings/business.server";
import {
  historyArgs,
  historyCsv,
  historyFilters,
  type HistoryRow,
} from "../server/bookings/history";
import { rpc } from "../server/bookings/shared";
import { chosenBusiness } from "../server/money/business.server";
import type { Route } from "./+types/provider.history.csv";

/** GET /my-business/history/bookings.csv: the same rows as the page. */
export async function loader({ request, context }: Route.LoaderArgs) {
  const signedIn = await bookingPage(request, context.security);
  const query = new URL(request.url).searchParams;
  const { org } = await chosenBusiness(signedIn, query.get("org"));
  if (org === null) return throwStatus(404, signedIn.headers);
  const filters = historyFilters(query);
  const found = await rpc<HistoryRow[]>(
    signedIn.supabase,
    "booking_history",
    historyArgs(org.id, filters),
  );
  if (found.error !== null) throwStatus(503, signedIn.headers);
  const headers = new Headers(signedIn.headers);
  headers.set("Content-Type", "text/csv; charset=utf-8");
  headers.set(
    "Content-Disposition",
    `attachment; filename="carworx-bookings-${filters.from}-to-${filters.to}.csv"`,
  );
  headers.set("Cache-Control", "private, no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(historyCsv(found.data ?? []), { headers });
}
