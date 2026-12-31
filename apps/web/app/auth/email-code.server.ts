import { teamNeedsTwoStep } from "../team/two-step.server";
import { readEmailStepupConfig } from "./email-stepup.server";
import { isListedAdmin, type SignedIn } from "./session.server";

export const hasPassword = (signedIn: SignedIn) =>
  (signedIn.user.identities ?? []).some((i) => i.provider === "email");

/**
 * An email code only opens a business that asks its team for two-step sign-in
 * (D-089). Never for admins or Google-only accounts, and only where the
 * service is set up.
 */
export async function emailCodeOffered(
  signedIn: SignedIn,
  env: unknown,
): Promise<boolean> {
  return (
    hasPassword(signedIn) &&
    readEmailStepupConfig(env, signedIn.config) !== null &&
    (await teamNeedsTwoStep(signedIn.supabase)) &&
    !(await isListedAdmin(signedIn.supabase))
  );
}
