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

export function secondStepPath(returnTo: string): string {
  return `/sign-in/security-code?returnTo=${encodeURIComponent(returnTo)}`;
}

/**
 * Where a fresh sign-in goes: to the authenticator code first if the person has
 * an app, else where they asked, else by who they are. `requested` is already a
 * safe path or "".
 */
export async function afterSignIn(
  supabase: SupabaseClient,
  requested: string,
): Promise<string> {
  // Back to a code page after the fresh Google sign-in it asked for.
  if (/^\/sign-in\/(?:backup-code|email-code)$/.test(requested))
    return requested;
  const level = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (level.data?.currentLevel !== "aal2" && level.data?.nextLevel === "aal2")
    return secondStepPath(requested);
  return requested || (await signedInDestination(supabase));
}
