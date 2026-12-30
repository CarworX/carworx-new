import type { SupabaseClient } from "@supabase/supabase-js";

import type { ClaimCursor } from "../server/providers/forms";

/** One of the signed-in person's own enquiries, with its latest message. */
export interface MyEnquiry {
  id: string;
  listing_public_id: string;
  listing_name: string;
  service_name: string | null;
  car: string | null;
  timing: string | null;
  message: string;
  state: "business" | "customer" | "closed";
  closed_by: "customer" | "business" | null;
  created_at: string;
  last_activity_at: string;
  last_side: "customer" | "business" | null;
  last_kind: "message" | "price_range" | "decline" | null;
  last_body: string | null;
  price_from_cents: number | null;
  price_to_cents: number | null;
}

/**
 * Senders have no direct read on `enquiries`; this RPC answers only for
 * auth.uid(). Null when the database can't be asked.
 */
export async function myEnquiries(
  db: SupabaseClient,
  ask: {
    id?: string;
    closed?: boolean;
    before?: ClaimCursor | null;
    limit?: number;
  },
): Promise<MyEnquiry[] | null> {
  const found = (await db.rpc("my_enquiries", {
    p_id: ask.id ?? null,
    p_closed: ask.closed ?? null,
    p_before: ask.before?.at ?? null,
    p_before_id: ask.before?.id ?? null,
    p_limit: ask.limit ?? 1,
  })) as { data: unknown; error: unknown };
  return found.error === null ? (found.data as MyEnquiry[]) : null;
}
