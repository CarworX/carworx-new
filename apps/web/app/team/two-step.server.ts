import type { SupabaseClient } from "@supabase/supabase-js";

import { throwRedirect } from "../auth/http.server";
import type { SignedIn } from "../auth/session.server";

/** One of their businesses is closed to them until they use their app. */
export async function teamNeedsTwoStep(db: SupabaseClient): Promise<boolean> {
  const mine: { data: unknown; error: unknown } =
    await db.rpc("my_org_memberships");
  return (
    mine.error === null &&
    Array.isArray(mine.data) &&
    (mine.data as { mfa_satisfied: boolean }[]).some((m) => !m.mfa_satisfied)
  );
}

/** Before a 404: the business's rule may be what hides the page. */
export async function stepUpIfHidden(
  request: Request,
  signedIn: SignedIn,
): Promise<void> {
  if (!(await teamNeedsTwoStep(signedIn.supabase))) return;
  const back = new URL(request.url).pathname;
  throwRedirect(
    `/sign-in/security-code?returnTo=${encodeURIComponent(back)}`,
    signedIn.headers,
  );
}

/** The businesses that ask this person for two-step sign-in. */
export async function twoStepRules(db: SupabaseClient): Promise<string[]> {
  const rules: { data: unknown; error: unknown } =
    await db.rpc("my_two_step_rules");
  return rules.error === null && Array.isArray(rules.data)
    ? (rules.data as { name: string }[]).map((r) => r.name)
    : [];
}
