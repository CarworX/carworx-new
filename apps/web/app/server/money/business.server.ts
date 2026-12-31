import type { SignedIn } from "../../auth/session.server";
import { throwStatus } from "../../auth/http.server";
import { managedBusinesses } from "../bookings/business.server";
import { rpc, UUID } from "../bookings/shared";

import type { MoneyReport } from "./view";

/** The business whose figures are shown: the one asked for, or the first. */
export async function chosenBusiness(
  signedIn: SignedIn,
  wanted: string | null,
) {
  const { orgs, needsMfa } = await managedBusinesses(signedIn);
  const found = await signedIn.supabase
    .from("organisations")
    .select("id, name")
    .in("id", orgs)
    .order("name")
    .order("id")
    .overrideTypes<{ id: string; name: string }[], { merge: false }>();
  if (found.error !== null) throwStatus(503, signedIn.headers);
  if (wanted !== null && !UUID.test(wanted)) throwStatus(404, signedIn.headers);
  const org =
    wanted === null ? found.data[0] : found.data.find((o) => o.id === wanted);
  if (org === undefined && wanted !== null && !needsMfa)
    throwStatus(404, signedIn.headers);
  return { org: org ?? null, businesses: found.data, needsMfa };
}

export const earnings = (
  db: SignedIn["supabase"],
  org: string,
  from: string,
  to: string,
) =>
  rpc<MoneyReport>(db, "business_earnings", {
    p_org: org,
    p_from: from,
    p_to: to,
  });
