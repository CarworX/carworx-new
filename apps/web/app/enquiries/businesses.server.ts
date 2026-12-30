import type { SupabaseClient } from "@supabase/supabase-js";

export interface Businesses {
  /** The organisations whose enquiries this person may read and answer. */
  orgs: string[];
  /** One of their businesses hides its rows until they finish two-step sign-in. */
  needsMfa: boolean;
}

/** The businesses the signed-in person owns or manages; null when the read fails. */
export async function enquiryBusinesses(
  db: SupabaseClient,
): Promise<Businesses | null> {
  const mine: {
    data: unknown;
    error: unknown;
  } = await db.rpc("my_org_memberships");
  if (mine.error !== null) return null;
  const runs = (
    mine.data as {
      organisation_id: string;
      role: string;
      mfa_satisfied: boolean;
    }[]
  ).filter((m) => m.role === "owner" || m.role === "manager");
  return {
    orgs: runs.filter((m) => m.mfa_satisfied).map((m) => m.organisation_id),
    needsMfa: runs.some((m) => !m.mfa_satisfied),
  };
}
