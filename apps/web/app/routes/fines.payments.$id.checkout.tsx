/**
 * /fines/mine/payments/:id/checkout: where the payment partner's own page will
 * be. On staging this stands in for it, and answers over the same signed
 * callback. No card details are asked for and no money moves.
 */
import { data, Form, Link, redirect } from "react-router";

import { throwRedirect, throwStatus } from "../auth/http.server";
import { requireSignedIn } from "../auth/session.server";
import { CsrfField } from "../auth/ui";
import { FINES_HOME, paymentHref } from "../fines/fine-links";
import { rand } from "../fines/fine-view";
import { ownPayment } from "../server/fines/payments.server";
import {
  sandboxCallbackRequest,
  sandboxEnabled,
} from "../server/fines/sandbox.server";
import { Button } from "../ui/Button";
import { StatusNote } from "../ui/Note";
import { PublicShell } from "../ui/public/PublicShell";
import { dispatchFinesCallback } from "./api.fines.callback";
import type { Route } from "./+types/fines.payments.$id.checkout";

export const meta: Route.MetaFunction = () => [
  { title: "Secure checkout · CarworX" },
  { name: "robots", content: "noindex" },
];

const OUTCOMES = {
  pay: "pending_issuer",
  cancel: "cancelled",
  fail: "failed",
} as const;

export async function loader({ request, context, params }: Route.LoaderArgs) {
  if (!sandboxEnabled(context.cloudflare.env)) throwStatus(404);
  const auth = await requireSignedIn(request, context.security);
  auth.headers.set("Cache-Control", "private, no-store");
  const payment = await ownPayment(auth, params.id);
  if (payment.state !== "ready")
    throwRedirect(paymentHref(payment.id), auth.headers);
  return data(
    { csrf: context.security.csrfToken, id: payment.id, cents: payment.cents },
    { headers: auth.headers },
  );
}

export async function action({ request, context, params }: Route.ActionArgs) {
  const env = context.cloudflare.env;
  if (!sandboxEnabled(env)) throwStatus(404);
  const auth = await requireSignedIn(request, context.security);
  const outcome = (await request.formData()).get("outcome");
  const payment = await ownPayment(auth, params.id);
  if (outcome !== "pay" && outcome !== "cancel" && outcome !== "fail")
    throwStatus(403, auth.headers);
  if (payment.state === "ready") {
    const response = await dispatchFinesCallback(
      await sandboxCallbackRequest(env, auth.config.appOrigin, {
        paymentId: payment.id,
        status: OUTCOMES[outcome],
      }),
      env,
    );
    if (!response.ok) throwStatus(503, auth.headers);
  }
  return redirect(paymentHref(payment.id), { headers: auth.headers });
}

export function headers({ loaderHeaders, actionHeaders }: Route.HeadersArgs) {
  const headers = new Headers(loaderHeaders);
  for (const cookie of actionHeaders.getSetCookie())
    headers.append("Set-Cookie", cookie);
  headers.set("Cache-Control", "private, no-store");
  return headers;
}

export default function FinesCheckout({ loaderData }: Route.ComponentProps) {
  const { csrf, id, cents } = loaderData;
  return (
    <PublicShell signedIn>
      <section
        className="cx-payment cx-narrow cx-flow"
        aria-labelledby="checkout-h"
      >
        <h1 id="checkout-h" className="cx-h1">
          Secure checkout
        </h1>
        <StatusNote title="Staging only.">
          Our payment partner&apos;s page opens here later. Nothing is charged
          and no card is needed: choose how the payment ends.
        </StatusNote>
        <Form method="post" className="cx-card cx-flow">
          <CsrfField token={csrf} />
          <Button
            type="submit"
            name="outcome"
            value="pay"
            variant="primary"
            block
          >
            Pay {rand(cents)}
          </Button>
          <Button
            type="submit"
            name="outcome"
            value="fail"
            variant="outline"
            block
          >
            The payment fails
          </Button>
          <Button
            type="submit"
            name="outcome"
            value="cancel"
            variant="outline"
            block
          >
            Cancel the checkout
          </Button>
        </Form>
        <p className="cx-small">
          <Link to={paymentHref(id)}>Back</Link> ·{" "}
          <Link to={FINES_HOME}>My fines</Link>
        </p>
      </section>
    </PublicShell>
  );
}
