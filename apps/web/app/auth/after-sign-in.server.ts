import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Where a person goes after signing in with no safe returnTo (B-14):
 * anyone with an active business membership goes to their business
 * (/my-business); everyone else goes to the home page. A failed lookup goes to
 * the home page, never to a page that errors without a membership.
 */
export async function signedInDestination(
  supabase: SupabaseClient,
): Promise<string> {
  // Not the memberships table: a business's two-step rule hides that row
  // until the person has used their app (plan step C4).
  const mine: { data: unknown; error: unknown } =
    await supabase.rpc("my_org_memberships");
  return mine.error === null && Array.isArray(mine.data) && mine.data.length > 0
    ? "/my-business"
    : "/";
}
