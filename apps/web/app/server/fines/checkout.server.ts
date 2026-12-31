/**
 * What this person has already paid, and starting a payment. Our own payment
 * records decide, not the partner's list, which can lag behind by days.
 */
import type { SignedIn } from "../../auth/session.server";
import {
  ALREADY_PAID_TEXT,
  PRICE_CHANGED_TEXT,
  type Settled,
} from "../../fines/fine-view";
import { ALREADY_PAID, PRICE_CHANGED } from "./adapter";
import { sandboxAdapter } from "./sandbox.server";

/** Notices that are paid or wait for the issuer; null if that can't be read. */
export async function settledNotices(auth: SignedIn): Promise<Settled | null> {
  const result: { data: unknown; error: unknown } = await auth.supabase
    .from("fines_payments")
    .select("id,notice_ids,status")
    .eq("user_id", auth.user.id)
    .in("status", ["pending_issuer", "paid"]);
  if (result.error || !Array.isArray(result.data)) return null;
  return new Map(
    (
      result.data as { id: string; notice_ids: string[]; status: string }[]
    ).flatMap((payment) =>
      payment.notice_ids.map((notice) => [
        notice,
        { payment: payment.id, paid: payment.status === "paid" },
      ]),
    ),
  );
}

/** Starts the payment, or says in plain words why nothing was charged. */
export async function startFinesCheckout(
  env: unknown,
  auth: SignedIn,
  notices: string[],
  shownCents: number,
): Promise<{ url: string } | { problem: string }> {
  try {
    const settled = await settledNotices(auth);
    if (settled === null) throw new Error("fines_unavailable");
    if (notices.some((id) => settled.has(id))) throw new Error(ALREADY_PAID);
    const { url } = await sandboxAdapter(env, auth).startCheckout(
      auth.user.id,
      notices,
      shownCents,
    );
    return { url };
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code === PRICE_CHANGED) return { problem: PRICE_CHANGED_TEXT };
    // The database refuses it too, when two payments cross.
    if (code === ALREADY_PAID || code === "fines_checkout_exists")
      return { problem: ALREADY_PAID_TEXT };
    return { problem: "We couldn't start the payment. Nothing was charged." };
  }
}
