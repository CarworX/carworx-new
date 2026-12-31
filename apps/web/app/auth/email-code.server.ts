import { readEmailStepupConfig } from "./email-stepup.server";
import type { SignedIn } from "./session.server";

export const hasPassword = (signedIn: SignedIn) =>
  (signedIn.user.identities ?? []).some((i) => i.provider === "email");

/** Everyone can ask for an emailed code, wherever the service is set up. */
export function emailCodeOffered(signedIn: SignedIn, env: unknown): boolean {
  return readEmailStepupConfig(env, signedIn.config) !== null;
}

/** A Google sign-in young enough to use a code with (the database decides). */
export async function justSignedIn(signedIn: SignedIn): Promise<boolean> {
  const { data: verified } = await signedIn.supabase.auth.getClaims();
  const amr: unknown = verified?.claims.amr;
  return (
    Array.isArray(amr) &&
    (amr as { method?: unknown; timestamp?: unknown }[]).some(
      (e) =>
        e.method === "oauth" &&
        typeof e.timestamp === "number" &&
        e.timestamp > Date.now() / 1000 - 240,
    )
  );
}
