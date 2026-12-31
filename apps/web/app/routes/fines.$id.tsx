/**
 * /fines/mine/:id: one notice on this ID (A6). Its details, and a single payment
 * when the issuer takes payment here. Staging only, like the list it comes from.
 */
import { Fragment } from "react";
import {
  data,
  Form,
  Link,
  redirect,
  type ShouldRevalidateFunctionArgs,
} from "react-router";

import { throwRedirect, throwStatus } from "../auth/http.server";
import { requireSignedIn } from "../auth/session.server";
import { CsrfField } from "../auth/ui";
import { FINES_HOME, VERIFY, paymentHref } from "../fines/fine-links";
import {
  dateAndTime,
  fineById,
  percentOff,
  deadline,
  plainWords,
  rand,
  shownCents,
} from "../fines/fine-view";
import { FineBadge, WhatToDo } from "../fines/FineParts";
import {
  settledNotices,
  startFinesCheckout,
} from "../server/fines/checkout.server";
import {
  hasApprovedIdentity,
  parseScenario,
  sandboxAdapter,
  sandboxEnabled,
} from "../server/fines/sandbox.server";
import { PublicShell } from "../ui/public/PublicShell";
import { Button } from "../ui/Button";
import { StatusNote } from "../ui/Note";
import type { Route } from "./+types/fines.$id";

export const meta: Route.MetaFunction = () => [
  { title: "Fine details · CarworX" },
  { name: "robots", content: "noindex" },
];

export async function loader({ request, context, params }: Route.LoaderArgs) {
  const env = context.cloudflare.env;
  if (!sandboxEnabled(env)) throwStatus(404);
  const auth = await requireSignedIn(request, context.security);
  auth.headers.set("Cache-Control", "private, no-store");
  if (!(await hasApprovedIdentity(auth))) throwRedirect(VERIFY, auth.headers);
  const scenario = parseScenario(
    new URL(request.url).searchParams.get("scenario"),
  );
  const [result, settled] = await Promise.all([
    sandboxAdapter(env, auth, scenario).lookup(auth.user.id),
    settledNotices(auth),
  ]);
  // Without our own payment records a paid fine would look unpaid.
  if (settled === null) throwStatus(503, auth.headers);
  const fine = fineById(result, params.id, settled);
  if (fine === null) throwStatus(404, auth.headers);
  return data(
    { csrf: context.security.csrfToken, fine },
    { headers: auth.headers },
  );
}

export async function action({ request, context, params }: Route.ActionArgs) {
  const env = context.cloudflare.env;
  if (!sandboxEnabled(env)) throwStatus(404);
  const auth = await requireSignedIn(request, context.security);
  if (!(await hasApprovedIdentity(auth))) throwRedirect(VERIFY, auth.headers);
  const form = await request.formData();
  const result = await sandboxAdapter(env, auth).lookup(auth.user.id);
  const fine = fineById(result, params.id);
  if (fine === null) throwStatus(404, auth.headers);
  if (!fine.payable)
    return data(
      { problem: "This notice can't be paid online. Contact the issuer." },
      { status: 400, headers: auth.headers },
    );
  const started = await startFinesCheckout(
    env,
    auth,
    [fine.id],
    shownCents(form.get("shown")),
  );
  return "url" in started
    ? redirect(started.url, { headers: auth.headers })
    : data(started, { status: 409, headers: auth.headers });
}

/** A refused payment (409) reloads the prices; by default it would not. */
export function shouldRevalidate({
  actionStatus,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  return actionStatus === 409 || defaultShouldRevalidate;
}

export function headers({ loaderHeaders, actionHeaders }: Route.HeadersArgs) {
  const headers = new Headers(loaderHeaders);
  for (const cookie of actionHeaders.getSetCookie())
    headers.append("Set-Cookie", cookie);
  headers.set("Cache-Control", "private, no-store");
  return headers;
}

export default function FineDetail({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { csrf, fine } = loaderData;
  // Only what the issuer gave: a missing field has no row.
  const details = [
    ["Type", fine.notice ?? fine.offence],
    ["When", dateAndTime(fine.issued)],
    ["Where", fine.location],
    ["Vehicle", fine.vehicle],
    ["Speed", fine.speed],
    [
      "Demerit points",
      fine.demeritPoints === null ? null : String(fine.demeritPoints),
    ],
  ].filter((row): row is [string, string] => row[1] !== null);
  return (
    <PublicShell signedIn>
      <section
        className="cx-fine-detail cx-mid cx-flow"
        aria-labelledby="fine-h"
      >
        <h1 id="fine-h" className="cx-h1">
          {fine.offence}
        </h1>
        <div className="cx-actions">
          {fine.settled === null ? (
            <span className={fine.payable ? "cx-badge warn" : "cx-badge err"}>
              {fine.payable ? "Payable" : "Not payable online"}
            </span>
          ) : null}
          <FineBadge fine={fine} />
          <span className="cx-small">
            <Link to={FINES_HOME}>All my fines</Link>
          </span>
        </div>
        {actionData?.problem ? (
          <StatusNote tone="err" title="That didn't work.">
            {actionData.problem}
          </StatusNote>
        ) : null}
        <div className="cx-fine-grid">
          <div className="cx-card cx-flow">
            <dl className="cx-kv">
              <dt>Issuer</dt>
              <dd>{fine.issuer}</dd>
              <dt>Notice number</dt>
              <dd>{fine.id}</dd>
              {details.map(([label, value]) => (
                <Fragment key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </Fragment>
              ))}
            </dl>
            {fine.payable && fine.settled === null ? (
              <StatusNote title="In plain words.">
                {plainWords(fine)}
              </StatusNote>
            ) : null}
          </div>
          {fine.settled !== null ? (
            <div className="cx-card cx-pay-box">
              <p>
                {fine.settled.paid
                  ? "You paid this fine here."
                  : "You paid this fine here. It shows as paid once the issuer confirms."}
              </p>
              <Link
                className="cx-btn outlined"
                to={paymentHref(fine.settled.payment)}
              >
                {fine.settled.paid ? "See the receipt" : "See the payment"}
              </Link>
            </div>
          ) : fine.payable ? (
            <Form method="post" className="cx-card cx-pay-box">
              <CsrfField token={csrf} />
              <input type="hidden" name="shown" value={fine.payCents} />
              <p className="cx-eyebrow">To pay</p>
              <p className="sum">{rand(fine.payCents)}</p>
              {fine.discounted && fine.discountUntil !== null ? (
                <p>
                  <s>{rand(fine.amountCents)}</s>{" "}
                  <span className="cx-badge info">
                    {percentOff(fine)} to {deadline(fine.discountUntil)}
                  </span>
                </p>
              ) : null}
              <dl className="cx-kv">
                <dt>Fine</dt>
                <dd>{rand(fine.payCents)}</dd>
                <dt>Partner fee</dt>
                <dd>{rand(0)}</dd>
                <dt className="tot">Total</dt>
                <dd className="tot">{rand(fine.payCents)}</dd>
              </dl>
              <Button type="submit" variant="primary" block>
                Pay {rand(fine.payCents)}
              </Button>
              <p className="cx-small">
                On our payment partner&apos;s secure checkout.
              </p>
            </Form>
          ) : (
            <div className="cx-flow">
              <StatusNote tone="warn" title="Not payable here.">
                {fine.reasonNotPayable ??
                  "Contact the issuer to settle this notice."}
              </StatusNote>
              <WhatToDo fine={fine} />
            </div>
          )}
        </div>
      </section>
    </PublicShell>
  );
}
