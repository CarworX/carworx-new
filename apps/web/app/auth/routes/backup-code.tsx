/**
 * /sign-in/backup-code: the way back when the authenticator app is gone (plan
 * step C4). It needs a sign-in from the last five minutes, which the database
 * reads from the signed token, plus one unused code. It only switches the old
 * app off; the person then sets up a new one.
 */
import { data, Form, redirect } from "react-router";

import { Button } from "../../ui/Button";
import { hasPassword } from "../email-code.server";
import { field } from "../forms";
import { startGoogle } from "../google.server";
import { requireSignedIn, type SignedIn } from "../session.server";
import { AuthPage, CsrfField, Notice } from "../ui";
import type { Route } from "./+types/backup-code";

export const meta: Route.MetaFunction = () => [
  { title: "Use a backup code · CarworX" },
];

/** A Google sign-in young enough to use a code with (the database decides). */
async function justSignedIn(signedIn: SignedIn): Promise<boolean> {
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

export async function loader({ request, context }: Route.LoaderArgs) {
  const signedIn = await requireSignedIn(request, context.security);
  const password = hasPassword(signedIn);
  return data(
    {
      csrf: context.security.csrfToken,
      email: signedIn.user.email ?? "",
      password,
      ready: password || (await justSignedIn(signedIn)),
    },
    { headers: signedIn.headers },
  );
}

export async function action({ request, context }: Route.ActionArgs) {
  const signedIn = await requireSignedIn(request, context.security);
  const form = await request.formData();
  const fail = (problem: keyof typeof PROBLEM) =>
    data(
      { problem },
      {
        status: problem === "unavailable" ? 503 : 400,
        headers: signedIn.headers,
      },
    );
  if (field(form, "intent") === "google")
    return (
      (await startGoogle(signedIn, "/sign-in/backup-code")) ??
      fail("unavailable")
    );
  if (hasPassword(signedIn)) {
    const password = field(form, "password");
    const email = signedIn.user.email;
    if (!email || password.length === 0 || password.length > 128)
      return fail("wrong");
    const again = await signedIn.supabase.auth.signInWithPassword({
      email,
      password,
    });
    // One answer for both, so a wrong password says nothing about the code.
    if (again.error !== null || again.data.user.id !== signedIn.user.id)
      return fail(again.error?.status === 429 ? "unavailable" : "wrong");
  }
  const used: {
    data: unknown;
    error: { message?: string } | null;
  } = await signedIn.supabase.rpc("redeem_recovery_code", {
    p_code: field(form, "code").slice(0, 40),
  });
  if (used.error !== null)
    return fail(
      used.error.message === "sign_in_again" ? "sign_in_again" : "unavailable",
    );
  if (used.data !== true) return fail("wrong");
  return redirect(
    "/sign-in/security-code?reset=1&returnTo=%2Faccount%2Fsecurity",
    { headers: signedIn.headers },
  );
}

const PROBLEM = {
  wrong: "That didn't work. Check each part, then try again.",
  sign_in_again: "Sign in again first. A code needs a sign-in from just now.",
  unavailable: "We can't do that right now. Try again in a few minutes.",
} as const;

export default function BackupCode({
  loaderData: d,
  actionData,
}: Route.ComponentProps) {
  const problem = actionData?.problem;
  return (
    <AuthPage title="Use a backup code">
      {problem ? (
        <Notice tone="error">
          <span data-problem={problem}>{PROBLEM[problem]}</span>
        </Notice>
      ) : null}
      <p>
        This switches your old app off and signs out your other devices. Then
        you set up your app again.
      </p>
      {d.ready ? (
        <Form method="post">
          <CsrfField token={d.csrf} />
          <input type="hidden" name="intent" value="use" />
          {d.password ? (
            <p className="cx-field">
              <label htmlFor="password">Password for {d.email}</label>
              <input
                className="cx-input"
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                maxLength={128}
                required
              />
            </p>
          ) : null}
          <p className="cx-field">
            <label htmlFor="code">Backup code</label>
            <input
              className="cx-input"
              id="code"
              name="code"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder="XXXX-XXXX-XXXX-XXXX"
              maxLength={40}
              required
            />
          </p>
          <Button type="submit" variant="primary" block>
            Use this code
          </Button>
        </Form>
      ) : (
        <Form method="post">
          <CsrfField token={d.csrf} />
          <input type="hidden" name="intent" value="google" />
          <p>First show it&apos;s you: sign in with Google again.</p>
          <Button type="submit" variant="primary" block>
            Continue with Google
          </Button>
        </Form>
      )}
      <p>
        No codes left? <a href="/support">Contact support</a>. We check
        it&apos;s you, then reset it.
      </p>
    </AuthPage>
  );
}
