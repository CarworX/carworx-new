/**
 * /fines/:id: one notice on this ID (A6). Its details, and a single payment
 * when the issuer takes payment here. Staging only, like the list it comes from.
 */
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
import { FINES_HOME, VERIFY } from "../fines/fine-links";
import {
  fineById,
  PRICE_CHANGED_TEXT,
  rand,
  shortDate,
  shownCents,
} from "../fines/fine-view";
import { PRICE_CHANGED } from "../server/fines/adapter";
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
  const result = await sandboxAdapter(env, auth, scenario).lookup(auth.user.id);
  const fine = fineById(result, params.id);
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
  try {
    const { url } = await sandboxAdapter(env, auth).startCheckout(
      auth.user.id,
      [fine.id],
      shownCents(form.get("shown")),
    );
    return redirect(url, { headers: auth.headers });
  } catch (error) {
    if (error instanceof Error && error.message === PRICE_CHANGED)
      return data(
        { problem: PRICE_CHANGED_TEXT },
        { status: 409, headers: auth.headers },
      );
    return data(
      { problem: "We couldn't start the payment. Nothing was charged." },
      { status: 409, headers: auth.headers },
    );
  }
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
          <span className={fine.payable ? "cx-badge warn" : "cx-badge err"}>
            {fine.payable ? "Payable" : "Not payable online"}
          </span>
          {fine.discounted ? (
            <span className="cx-badge info">Discount</span>
          ) : null}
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
          <div className="cx-card">
            <dl className="cx-kv">
              <dt>Issuer</dt>
              <dd>{fine.issuer}</dd>
              <dt>Notice number</dt>
              <dd>{fine.id}</dd>
              <dt>Type</dt>
              <dd>{fine.offence}</dd>
              <dt>When</dt>
              <dd>{shortDate(fine.issued)}</dd>
            </dl>
          </div>
          {fine.payable ? (
            <Form method="post" className="cx-card cx-pay-box">
              <CsrfField token={csrf} />
              <input type="hidden" name="shown" value={fine.payCents} />
              <p className="cx-eyebrow">To pay</p>
              {fine.discounted ? (
                <>
                  <p>
                    <s className="sum">{rand(fine.amountCents)}</s>
                  </p>
                  <p>{rand(fine.payCents)} with the discount</p>
                </>
              ) : (
                <p className="sum">{rand(fine.amountCents)}</p>
              )}
              <Button type="submit" variant="primary" block>
                Pay {rand(fine.payCents)}
              </Button>
              <p className="cx-small">
                On our payment partner&apos;s secure checkout.
              </p>
            </Form>
          ) : (
            <StatusNote tone="warn" title="Not payable here.">
              {fine.reasonNotPayable ??
                "Contact the issuer to settle this notice."}
            </StatusNote>
          )}
        </div>
      </section>
    </PublicShell>
  );
}
