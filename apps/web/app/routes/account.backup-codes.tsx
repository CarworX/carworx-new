/**
 * /account/backup-codes: make backup codes (plan step C4). They're shown once,
 * in the answer to the POST, and only their hashes are kept.
 */
import { data, Form } from "react-router";

import { throwRedirect } from "../auth/http.server";
import { requireSignedIn } from "../auth/session.server";
import { AuthPage, CsrfField, Notice } from "../auth/ui";
import { Button, ButtonLink } from "../ui/Button";
import type { Route } from "./+types/account.backup-codes";

export const meta: Route.MetaFunction = () => [
  { title: "Backup codes · CarworX" },
];
export const headers: Route.HeadersFunction = () => ({
  "Cache-Control": "private, no-store",
});

async function proven(request: Request, context: Route.LoaderArgs["context"]) {
  const signedIn = await requireSignedIn(request, context.security);
  signedIn.headers.set("Cache-Control", "private, no-store");
  if (signedIn.aal !== "aal2")
    throwRedirect(
      "/sign-in/security-code?returnTo=%2Faccount%2Fbackup-codes",
      signedIn.headers,
    );
  return signedIn;
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const signedIn = await proven(request, context);
  const left: { data: unknown } = await signedIn.supabase.rpc(
    "recovery_codes_left",
  );
  return data(
    {
      csrf: context.security.csrfToken,
      left: typeof left.data === "number" ? left.data : 0,
    },
    { headers: signedIn.headers },
  );
}

export async function action({ request, context }: Route.ActionArgs) {
  const signedIn = await proven(request, context);
  const made: { data: unknown; error: unknown } = await signedIn.supabase.rpc(
    "create_recovery_codes",
  );
  const codes =
    made.error === null && Array.isArray(made.data)
      ? (made.data as string[])
      : null;
  return data(
    { codes },
    { status: codes ? 200 : 503, headers: signedIn.headers },
  );
}

export default function BackupCodes({
  loaderData: d,
  actionData,
}: Route.ComponentProps) {
  const codes = actionData?.codes;
  return (
    <AuthPage title="Backup codes">
      {codes ? (
        <>
          <p>
            Save these now. We can&apos;t show them again. Each one works once,
            and using one replaces the whole set.
          </p>
          <ul className="grid grid-cols-1 gap-2 font-mono" data-codes>
            {codes.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <p>
            Keep them away from your phone: on paper, or in a password manager.
          </p>
          <ButtonLink href="/account/security" variant="primary" block>
            I&apos;ve saved my codes
          </ButtonLink>
        </>
      ) : (
        <>
          {actionData ? (
            <Notice tone="error">
              We couldn&apos;t make codes just now. Try again.
            </Notice>
          ) : null}
          <p>
            Eight single-use codes for when you can&apos;t reach your
            authenticator app.
            {d.left > 0
              ? ` You have ${String(d.left)} unused. New ones replace them.`
              : ""}
          </p>
          <Form method="post">
            <CsrfField token={d.csrf} />
            <Button type="submit" variant="primary" block>
              {d.left > 0 ? "Replace my codes" : "Make my codes"}
            </Button>
          </Form>
          <p>
            <a href="/account/security">Back to Security</a>
          </p>
        </>
      )}
    </AuthPage>
  );
}
