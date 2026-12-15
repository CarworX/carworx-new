import { requireSignedIn } from "../auth/session.server";
import { throwRedirect, throwStatus } from "../auth/http.server";
import { UUID } from "../server/bookings/shared";
import type { Route } from "./+types/bookings.$id.review";

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const a = await requireSignedIn(request, context.security);
  a.headers.set("Cache-Control", "private, no-store");
  if (!UUID.test(params.id)) throwStatus(404, a.headers);
  const listing = await a.supabase.rpc("booking_review_listing", {
    p_booking: params.id,
  });
  if (listing.error !== null) throwStatus(503, a.headers);
  if (typeof listing.data !== "string" || !UUID.test(listing.data))
    throwStatus(404, a.headers);
  throwRedirect("/p/" + listing.data + "/review", a.headers);
}
