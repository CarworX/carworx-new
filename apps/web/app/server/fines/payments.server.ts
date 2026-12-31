/** This person's own fines payments (the row policy allows no others). */
import { throwStatus } from "../../auth/http.server";
import type { SignedIn } from "../../auth/session.server";
import {
  paymentOf,
  type Payment,
  type PaymentRow,
} from "../../fines/payment-view";
import { approvedIdentity, PAYMENT_ID } from "./sandbox.server";

const COLUMNS =
  "id,notice_ids,cents,status,provider_ref,receipt_number,lines,created_at,paid_at,settled_at";

/** One payment, or a 404: also for a payment that is somebody else's. */
export async function ownPayment(auth: SignedIn, id: string): Promise<Payment> {
  if (!PAYMENT_ID.test(id)) throwStatus(404, auth.headers);
  const result: { data: unknown; error: unknown } = await auth.supabase
    .from("fines_payments")
    .select(COLUMNS)
    .eq("id", id)
    .eq("user_id", auth.user.id)
    .maybeSingle();
  if (result.error) throwStatus(503, auth.headers);
  if (result.data === null) throwStatus(404, auth.headers);
  return paymentOf(result.data as PaymentRow);
}

/** Payments where money went through, newest first. */
export async function madePayments(auth: SignedIn): Promise<Payment[]> {
  const result: { data: unknown; error: unknown } = await auth.supabase
    .from("fines_payments")
    .select(COLUMNS)
    .eq("user_id", auth.user.id)
    .in("status", ["pending_issuer", "paid"])
    .order("created_at", { ascending: false })
    .limit(200);
  if (result.error || !Array.isArray(result.data))
    throwStatus(503, auth.headers);
  return (result.data as PaymentRow[]).map((row) => paymentOf(row));
}

/** "Thandi Nkosi · ID ending 0823": what is known of it, or null. */
export async function paidBy(auth: SignedIn): Promise<string | null> {
  const [result, identity]: [
    { data: unknown; error: unknown },
    { last4: string | null } | null,
  ] = await Promise.all([
    auth.supabase
      .from("profiles")
      .select("display_name")
      .eq("id", auth.user.id)
      .maybeSingle(),
    approvedIdentity(auth),
  ]);
  if (result.error) throwStatus(503, auth.headers);
  const name = (result.data as { display_name: string | null } | null)
    ?.display_name;
  const last4 = identity?.last4;
  return (
    [name, last4 ? `ID ending ${last4}` : null].filter(Boolean).join(" · ") ||
    null
  );
}
