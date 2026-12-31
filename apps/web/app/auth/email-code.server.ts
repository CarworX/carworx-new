import { readEmailStepupConfig } from "./email-stepup.server";
import { isListedAdmin, type SignedIn } from "./session.server";

async function inABusiness(signedIn: SignedIn): Promise<boolean> {
  const mine: { data: unknown; error: unknown } =
    await signedIn.supabase.rpc("my_org_memberships");
  return (
    mine.error === null && Array.isArray(mine.data) && mine.data.length > 0
  );
}

export const hasPassword = (signedIn: SignedIn) =>
  (signedIn.user.identities ?? []).some((i) => i.provider === "email");

/**
 * The emailed code is for owners and staff whose app gives trouble (D-089).
 * Never for admins or Google-only accounts, and only where the service is set
 * up.
 */
export async function emailCodeOffered(
  signedIn: SignedIn,
  env: unknown,
): Promise<boolean> {
  return (
    hasPassword(signedIn) &&
    readEmailStepupConfig(env, signedIn.config) !== null &&
    (await inABusiness(signedIn)) &&
    !(await isListedAdmin(signedIn.supabase))
  );
}
