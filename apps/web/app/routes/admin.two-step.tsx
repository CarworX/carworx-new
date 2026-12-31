/**
 * /admin/two-step: switch two-step sign-in off for somebody who lost their app
 * and their codes, another admin included (D-089, plan step C4). The database
 * checks aal2 again, refuses the admin's own account and records the reset.
 */
import { data, Form } from "react-router";

import { field, isTicked, parseEmail } from "../auth/forms";
import { throwRedirect, throwStatus } from "../auth/http.server";
import { CsrfField } from "../auth/ui";
import { requireAdmin } from "../server/providers/admin.server";
import {
  parseId,
  parseReason,
  PROBLEM_TEXT,
  problemFrom,
  type Problem,
} from "../server/providers/forms";
import { AdminShell } from "../ui/admin/AdminShell";
import { Button } from "../ui/Button";
import { TextField } from "../ui/Field";
import { StatusNote } from "../ui/Note";
import type { Route } from "./+types/admin.two-step";

export const meta: Route.MetaFunction = () => [
  { title: "Two-step resets · Admin · CarworX" },
];

interface Account {
  user_id: string;
  email: string;
  has_app: boolean;
  codes_left: number;
  is_admin: boolean;
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const admin = await requireAdmin(request, context.security);
  return data(
    {
      csrf: context.security.csrfToken,
      done: new URL(request.url).searchParams.has("done"),
    },
    { headers: admin.headers },
  );
}

/** The email is posted, never put in the address. */
export async function action({ request, context }: Route.ActionArgs) {
  const admin = await requireAdmin(request, context.security);
  const form = await request.formData();
  const answer = (
    account: (Account & { self: boolean }) | null,
    problem: Problem | "not_found" | null,
  ) =>
    data(
      { account, problem },
      {
        status: problem === null ? 200 : problem === "unavailable" ? 503 : 400,
        headers: admin.headers,
      },
    );
  if (field(form, "intent") === "find") {
    const email = parseEmail(form);
    if (email === null) return answer(null, "invalid_input");
    const found = await admin.supabase
      .rpc("admin_find_two_step", { p_email: email })
      .maybeSingle<Account>();
    if (found.error !== null) throwStatus(503, admin.headers);
    return found.data === null
      ? answer(null, "not_found")
      : answer(
          { ...found.data, self: found.data.user_id === admin.user.id },
          null,
        );
  }
  const user = parseId(form, "user");
  const reason = parseReason(form, "reason", 5, 500);
  if (user === null || reason === null || !isTicked(form, "checked"))
    return answer(null, "invalid_input");
  const { error } = await admin.supabase.rpc("admin_reset_two_step", {
    p_user: user,
    p_reason: reason,
  });
  if (error !== null) return answer(null, problemFrom(error));
  return throwRedirect("/admin/two-step?done=1", admin.headers);
}

export default function AdminTwoStep({
  loaderData: d,
  actionData,
}: Route.ComponentProps) {
  const account = actionData?.account;
  const problem = actionData?.problem;
  return (
    <AdminShell title="Two-step resets">
      <p className="type-body mb-5 max-w-[65ch]">
        For somebody who lost their authenticator app and has no backup codes.
        Check it&apos;s really them first, by calling a number we already have.
      </p>
      {d.done && !actionData ? (
        <StatusNote tone="ok" title="Reset.">
          Their app is off and they&apos;re signed out everywhere. We&apos;ll
          email them.
        </StatusNote>
      ) : null}
      {problem ? (
        <div data-problem={problem}>
          <StatusNote tone="err" title="That didn't work.">
            {problem === "not_found"
              ? "No account uses exactly that email."
              : PROBLEM_TEXT[problem]}
          </StatusNote>
        </div>
      ) : null}
      <Form method="post" className="mt-4 grid max-w-[65ch] gap-4">
        <CsrfField token={d.csrf} />
        <input type="hidden" name="intent" value="find" />
        <TextField
          label="Their exact email address"
          name="email"
          type="email"
          autoComplete="off"
          required
          maxLength={254}
        />
        <div>
          <Button type="submit">Find the account</Button>
        </div>
      </Form>
      {account ? (
        <section
          className="cx-admin-panel mt-8 grid max-w-[65ch] gap-4"
          aria-labelledby="account-h"
          data-account={account.user_id}
        >
          <h2 id="account-h" className="type-title">
            {account.email}
          </h2>
          <p className="type-body">
            {account.has_app
              ? "Two-step sign-in is on"
              : "Two-step sign-in is off"}
            {` · ${String(account.codes_left)} backup codes left`}
            {account.is_admin ? " · Admin" : ""}
          </p>
          {account.self ? (
            <StatusNote title="This is your own account.">
              Another admin has to reset it.
            </StatusNote>
          ) : account.has_app ? (
            <Form method="post" className="grid gap-4">
              <CsrfField token={d.csrf} />
              <input type="hidden" name="intent" value="reset" />
              <input type="hidden" name="user" value={account.user_id} />
              <TextField
                label="How you checked it's them (kept in the audit log)"
                name="reason"
                required
                minLength={5}
                maxLength={500}
              />
              <label className="flex items-start gap-3">
                <input type="checkbox" name="checked" required />
                <span>I&apos;ve checked it&apos;s really them.</span>
              </label>
              <div>
                <Button type="submit" variant="primary">
                  Reset two-step sign-in
                </Button>
              </div>
            </Form>
          ) : (
            <p className="type-body">There&apos;s nothing to reset.</p>
          )}
        </section>
      ) : null}
    </AdminShell>
  );
}
