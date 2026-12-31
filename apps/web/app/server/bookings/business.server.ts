import { throwRedirect, throwStatus } from "../../auth/http.server";
import { requireSignedIn, type SignedIn } from "../../auth/session.server";
import { enquiryBusinesses } from "../../enquiries/businesses.server";
import { senderOf } from "../../enquiries/view";
import { privateHeaders } from "../../team/server";
import type { SecurityContext } from "../security/boundary";
import { bookingsOpen, rpc } from "./shared";

/** The signed-in person on a booking page; a 404 where bookings aren't open. */
export async function bookingPage(
  request: Request,
  security: SecurityContext,
): Promise<SignedIn> {
  if (!bookingsOpen(security.config)) throwStatus(404, new Headers());
  const signedIn = await requireSignedIn(request, security);
  privateHeaders(signedIn.headers);
  return signedIn;
}

/** The businesses this person owns or manages, for any booking screen. */
export async function managedBusinesses(signedIn: SignedIn) {
  const mine = await enquiryBusinesses(signedIn.supabase);
  if (mine === null) throwStatus(503, signedIn.headers);
  return mine;
}

/** Nothing found: their business may hide it until two-step sign-in is done. */
export function hiddenOrMissing(
  signedIn: SignedIn,
  needsMfa: boolean,
  path: string,
): never {
  if (needsMfa)
    throwRedirect(
      `/sign-in/security-code?returnTo=${encodeURIComponent(path)}`,
      signedIn.headers,
    );
  throwStatus(404, signedIn.headers);
}

/** "Thandi N." for each customer with a booking or quote at these businesses. */
export async function customerNames(
  signedIn: SignedIn,
  orgs: readonly string[],
): Promise<Map<string, ReturnType<typeof senderOf>>> {
  const names = new Map<string, ReturnType<typeof senderOf>>();
  const found = await Promise.all(
    orgs.map((org) =>
      rpc<{ customer_id: string; customer_name: string | null }[]>(
        signedIn.supabase,
        "booking_customers",
        { p_org: org },
      ),
    ),
  );
  for (const { data, error } of found) {
    if (error !== null) throwStatus(503, signedIn.headers);
    for (const row of data ?? [])
      names.set(row.customer_id, senderOf(row.customer_name ?? ""));
  }
  return names;
}
/** The name to show for a customer; a deleted account has no id any more. */
export function customerOf(
  names: Map<string, ReturnType<typeof senderOf>>,
  id: string | null,
) {
  return id === null
    ? senderOf("Deleted account")
    : (names.get(id) ?? senderOf(""));
}
