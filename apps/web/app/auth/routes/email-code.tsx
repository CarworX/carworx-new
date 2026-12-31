/**
 * /sign-in/email-code: a code by email when the authenticator app gives
 * trouble (D-089, plan step C4). Password first, then the code. It opens the
 * team's business for up to 12 hours on this device; it never raises the
 * session to aal2, so admin pages and security settings stay closed.
 */
import { data, Form, redirect } from "react-router";

import { safeReturnTo } from "../../server/security/redirect";
import { Button } from "../../ui/Button";
import { emailCodeOffered } from "../email-code.server";
import { createEmailStepupDatabase } from "../email-stepup-db.server";
import {
  createEmailStepupService,
  readEmailStepupConfig,
} from "../email-stepup.server";
import { field, parseTotpCode } from "../forms";
import { throwRedirect, throwStatus } from "../http.server";
import { requireSignedIn } from "../session.server";
import { AuthPage, CsrfField, Notice } from "../ui";
import type { Route } from "./+types/email-code";

export const meta: Route.MetaFunction = () => [
  { title: "Get a code by email · CarworX" },
];

export async function loader({ request, context }: Route.LoaderArgs) {
  const signedIn = await requireSignedIn(request, context.security);
  const returnTo = safeReturnTo(
    new URL(request.url).searchParams.get("returnTo"),
    signedIn.config.appOrigin,
    "/my-business",
  );
  if (!(await emailCodeOffered(signedIn, context.cloudflare.env)))
    throwRedirect(
      `/sign-in/security-code?returnTo=${encodeURIComponent(returnTo)}`,
      signedIn.headers,
    );
  return data(
    {
      csrf: context.security.csrfToken,
      returnTo,
      email: signedIn.user.email ?? "",
    },
    { headers: signedIn.headers },
  );
}

export async function action({ request, context }: Route.ActionArgs) {
  const signedIn = await requireSignedIn(request, context.security);
  const env: unknown = context.cloudflare.env;
  const config = readEmailStepupConfig(env, signedIn.config);
  if (config === null || !(await emailCodeOffered(signedIn, env)))
    return throwStatus(404, signedIn.headers);
  const form = await request.formData();
  const service = createEmailStepupService(
    config,
    createEmailStepupDatabase(config.connectionString),
  );
  const answer = (
    problem: "invalid" | "wrong_code" | "unavailable" | null,
    challenge: string | null,
  ) =>
    data(
      { problem, challenge },
      {
        status: problem === null ? 200 : problem === "unavailable" ? 503 : 400,
        headers: signedIn.headers,
      },
    );
  if (field(form, "intent") === "send") {
    const sent = await service.request(signedIn, field(form, "password"));
    return sent.status === "queued"
      ? answer(null, sent.challenge)
      : answer(sent.status, null);
  }
  const challenge = field(form, "challenge");
  const code = parseTotpCode(form);
  const result =
    code === null ? "invalid" : await service.verify(signedIn, challenge, code);
  if (result !== "team_access")
    return answer(result === "invalid" ? "wrong_code" : result, challenge);
  return redirect(
    safeReturnTo(
      field(form, "returnTo"),
      signedIn.config.appOrigin,
      "/my-business",
    ),
    { headers: signedIn.headers },
  );
}

const PROBLEM = {
  invalid:
    "We couldn't send a code. Check your password. You can ask for one code a minute, and three an hour.",
  wrong_code:
    "That code didn't work. Check the latest email, or send a new code.",
  unavailable: "We can't send codes right now. Try again in a few minutes.",
} as const;

export default function EmailCode({
  loaderData: d,
  actionData,
}: Route.ComponentProps) {
  const challenge = actionData?.challenge ?? null;
  const problem = actionData?.problem ?? null;
  return (
    <AuthPage
      title={challenge === null ? "Get a code by email" : "Check your email"}
    >
      {problem ? (
        <Notice tone="error">
          <span data-problem={problem}>{PROBLEM[problem]}</span>
        </Notice>
      ) : null}
      {challenge === null ? (
        <Form method="post">
          <p>
            Enter your password and we&apos;ll send a 6-digit code to {d.email}.
          </p>
          <CsrfField token={d.csrf} />
          <input type="hidden" name="intent" value="send" />
          <p className="cx-field">
            <label htmlFor="password">Password</label>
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
          <Button type="submit" variant="primary" block>
            Send the code
          </Button>
        </Form>
      ) : (
        <Form method="post">
          <p>We sent a 6-digit code to {d.email}. It works for 10 minutes.</p>
          <CsrfField token={d.csrf} />
          <input type="hidden" name="intent" value="verify" />
          <input type="hidden" name="challenge" value={challenge} />
          <input type="hidden" name="returnTo" value={d.returnTo} />
          <p className="cx-field">
            <label htmlFor="code">6-digit code from the email</label>
            <input
              className="cx-input"
              id="code"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              required
            />
          </p>
          <Button type="submit" variant="primary" block>
            Continue
          </Button>
        </Form>
      )}
      <p>
        <a
          href={`/sign-in/security-code?returnTo=${encodeURIComponent(d.returnTo)}`}
        >
          Use my authenticator app
        </a>
      </p>
    </AuthPage>
  );
}
