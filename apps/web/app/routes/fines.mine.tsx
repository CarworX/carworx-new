/**
 * /fines/mine: your traffic fines (A6). Shown only after the ID check is
 * approved (otherwise the verify page). The list comes from the fines adapter
 * (K3); a payment is "paid" only once the issuer has confirmed it, with its
 * receipt. Outside staging this page does not exist: no fines provider is live.
 */
import { useEffect, useRef, useState } from "react";
import {
  data,
  Form,
  Link,
  redirect,
  type ShouldRevalidateFunctionArgs,
} from "react-router";

import sentIll from "../../../../planning/design/brand/exports/studio/illustrations/carworx-ill-sent.svg?url";
import errorIll from "../../../../planning/design/brand/exports/studio/illustrations/carworx-ill-error.svg?url";
import { throwRedirect, throwStatus } from "../auth/http.server";
import { requireSignedIn, type SignedIn } from "../auth/session.server";
import { CsrfField } from "../auth/ui";
import { dispatchFinesCallback } from "./api.fines.callback";
import { FINES_HOME, VERIFY, fineHref, paymentHref } from "../fines/fine-links";
import { FineTile, FineWhat, WhatToDo } from "../fines/FineParts";
import {
  finesView,
  paymentView,
  rand,
  deadline,
  shownCents,
  sastTime,
  type FineRow,
  type FinesView,
  type PaymentView,
} from "../fines/fine-view";
import {
  settledNotices,
  startFinesCheckout,
} from "../server/fines/checkout.server";
import {
  approvedIdentity,
  hasApprovedIdentity,
  PAYMENT_ID,
  parseScenario,
  paymentStatus,
  sandboxAdapter,
  sandboxCallbackRequest,
  sandboxEnabled,
} from "../server/fines/sandbox.server";
import { PublicShell } from "../ui/public/PublicShell";
import { Lockup } from "../ui/brand/Lockup";
import { Button } from "../ui/Button";
import { StatusNote } from "../ui/Note";
import type { Route } from "./+types/fines.mine";

export const meta: Route.MetaFunction = () => [
  { title: "My fines · CarworX" },
  { name: "robots", content: "noindex" },
];

type Payment = {
  id: string;
  cents: number;
  status: string;
  receipt_number: string | null;
};

async function readPayment(
  auth: SignedIn,
  id: string | null,
): Promise<Payment | null> {
  if (!id || !PAYMENT_ID.test(id)) return null;
  const result: { data: unknown; error: unknown } = await auth.supabase
    .from("fines_payments")
    .select("id,cents,status,receipt_number")
    .eq("id", id)
    .eq("user_id", auth.user.id)
    .maybeSingle();
  if (result.error) throwStatus(503);
  return result.data as Payment | null;
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const env = context.cloudflare.env;
  if (!sandboxEnabled(env)) throwStatus(404);
  const auth = await requireSignedIn(request, context.security);
  auth.headers.set("Cache-Control", "private, no-store");
  const identity = await approvedIdentity(auth);
  if (identity === null) throwRedirect(VERIFY, auth.headers);
  const params = new URL(request.url).searchParams;
  const scenario = parseScenario(params.get("scenario"));
  const [found, settled] = await Promise.all([
    sandboxAdapter(env, auth, scenario).lookup(auth.user.id),
    settledNotices(auth),
  ]);
  // Without our own payment records a paid fine would look unpaid.
  const result = settled === null ? "unavailable" : found;
  const payment = await readPayment(auth, params.get("payment"));
  return data(
    {
      csrf: context.security.csrfToken,
      view: finesView(result, settled ?? undefined),
      last4: identity.last4,
      checkedAt: result === "unavailable" ? null : result.checkedAt,
      payment: payment
        ? {
            id: payment.id,
            amount: rand(payment.cents),
            view: paymentView(payment.status, payment.receipt_number),
          }
        : null,
    },
    { headers: auth.headers },
  );
}

export async function action({ request, context }: Route.ActionArgs) {
  const env = context.cloudflare.env;
  if (!sandboxEnabled(env)) throwStatus(404);
  const auth = await requireSignedIn(request, context.security);
  const form = await request.formData();
  const intent = form.get("intent");
  // Thrown, not returned: a returned action is followed by loader revalidation,
  // and the loader's redirect to /fines/confirm-id would replace this 403.
  if (!(await hasApprovedIdentity(auth))) throwStatus(403, auth.headers);
  if (intent === "checkout") {
    const notices = form.getAll("notice");
    if (
      notices.length === 0 ||
      notices.some((notice) => typeof notice !== "string")
    )
      return data(
        { problem: "Choose at least one fine to pay." },
        { status: 400, headers: auth.headers },
      );
    const ids = [...new Set(notices as string[])];
    const started = await startFinesCheckout(
      env,
      auth,
      ids,
      // The amounts the page showed, so a changed price stops the payment.
      ids.reduce((sum, id) => sum + shownCents(form.get(`shown:${id}`)), 0),
    );
    return "url" in started
      ? redirect(started.url, { headers: auth.headers })
      : data(started, { status: 409, headers: auth.headers });
  }
  if (intent !== "simulate")
    return data(
      { problem: "That action isn't available." },
      { status: 400, headers: auth.headers },
    );
  // Staging only: drive the signed callback the way the payment partner would.
  const paymentId = form.get("payment");
  const status = form.get("status");
  if (typeof paymentId !== "string" || !paymentStatus(status))
    return data(
      { problem: "Choose a valid outcome." },
      { status: 400, headers: auth.headers },
    );
  const payment = await readPayment(auth, paymentId);
  if (!payment) throwStatus(404);
  if (payment.status === "created" || payment.status === "pending_issuer") {
    const event = await sandboxCallbackRequest(env, auth.config.appOrigin, {
      paymentId,
      status,
    });
    const response = await dispatchFinesCallback(event, env);
    if (!response.ok) throwStatus(503);
  }
  return redirect(`${FINES_HOME}?payment=${paymentId}`, {
    headers: auth.headers,
  });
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

/** A payment's state, in plain words. Only a confirmed payment says "Paid". */
function PaymentBlock({
  payment,
  csrf,
}: {
  payment: NonNullable<Route.ComponentProps["loaderData"]["payment"]>;
  csrf: string;
}) {
  const view: PaymentView = payment.view;
  const paid = view.kind === "paid";
  return (
    <section
      aria-labelledby="payment-h"
      className="cx-payment cx-narrow cx-flow"
    >
      {view.kind === "paid" ? (
        <>
          <h2 id="payment-h" className="cx-h1">
            Paid <span className="grey">Here&apos;s your receipt.</span>
          </h2>
          <div className="cx-receipt-torn">
            <Lockup />
            <span className="stamp" aria-hidden="true">
              PAID
            </span>
            <dl className="cx-kv">
              <dt>Total paid</dt>
              <dd>{payment.amount}</dd>
            </dl>
          </div>
          <StatusNote tone="ok" title="Payment confirmed by the issuer.">
            Receipt {view.receipt}. Keep it for your records.
          </StatusNote>
        </>
      ) : null}
      {!paid ? (
        <div className="cx-status">
          <img
            src={view.kind === "stopped" ? errorIll : sentIll}
            alt=""
            width={180}
            height={128}
          />
          <div>
            <h2 id="payment-h">Your payment</h2>
            <p>{payment.amount}</p>
          </div>
          <div className="more">
            {view.kind === "checkout" ? (
              <StatusNote
                tone="info"
                title="Checkout started. Waiting for the payment outcome."
              >
                Nothing has been paid yet. Finish on the payment partner&apos;s
                page; this page updates once the outcome is in.
              </StatusNote>
            ) : view.kind === "awaiting" ? (
              <StatusNote
                tone="info"
                title="Payment received. Waiting for the issuer."
              >
                The issuer usually confirms within 1 to 3 business days. We mark
                the fine &quot;Paid&quot; only once it does.
              </StatusNote>
            ) : (
              <StatusNote tone="err" title="The payment didn't go through.">
                {view.text}
              </StatusNote>
            )}
            {view.kind === "awaiting" || view.kind === "checkout" ? (
              // Staging only: this form exists where the sandbox provider is on.
              <Form method="post" className="cx-simulate">
                <CsrfField token={csrf} />
                <input type="hidden" name="intent" value="simulate" />
                <input type="hidden" name="payment" value={payment.id} />
                <label className="cx-field">
                  Outcome (staging only)
                  <select name="status" className="cx-input wide">
                    <option value="paid">Issuer confirms settlement</option>
                    <option value="pending_issuer">
                      Still waiting for the issuer
                    </option>
                    <option value="cancelled">Checkout cancelled</option>
                    <option value="failed">Checkout failed</option>
                  </select>
                </label>
                <Button type="submit" variant="outline" size="sm">
                  Apply outcome
                </Button>
              </Form>
            ) : null}
          </div>
        </div>
      ) : null}
      <div className="cx-actions">
        <Link className="cx-btn outlined" to={FINES_HOME}>
          Back to my fines
        </Link>
      </div>
    </section>
  );
}

export default function MyFines({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { csrf, view, checkedAt, payment, last4 } = loaderData;
  return (
    <PublicShell signedIn>
      <section
        className="cx-fines-page cx-mid cx-flow"
        aria-labelledby="fines-h"
      >
        <h1 id="fines-h" className="cx-h1">
          My fines
        </h1>
        <div className="cx-actions">
          <span className="cx-badge ok">
            ID verified{last4 === null ? "" : ` · ending ${last4}`}
          </span>
          {payment === null &&
          view.kind !== "unavailable" &&
          checkedAt !== null ? (
            <span className="cx-small">
              Last checked today, {sastTime(checkedAt)} SAST.{" "}
              <a href={FINES_HOME}>Check again</a>
            </span>
          ) : null}
        </div>
        {actionData?.problem ? (
          <StatusNote tone="err" title="That didn't work.">
            {actionData.problem}
          </StatusNote>
        ) : null}
        {payment !== null ? (
          <PaymentBlock payment={payment} csrf={csrf} />
        ) : (
          <FinesBody view={view} csrf={csrf} />
        )}
        <p className="cx-small">
          Fines come from the issuers&apos; records through our payment partner.
          If something looks wrong, <a href="/support">tell us</a>.
        </p>
      </section>
    </PublicShell>
  );
}

function FinesBody({ view, csrf }: { view: FinesView; csrf: string }) {
  if (view.kind === "unavailable")
    return (
      <StatusNote
        tone="warn"
        title="We can't reach the fines records right now."
      >
        Try again in a moment.
      </StatusNote>
    );
  if (view.kind === "none")
    return (
      <section className="cx-empty center">
        <img src={sentIll} alt="" width={160} height={114} />
        <h2>No fines on your ID.</h2>
        <p>
          Nothing to pay right now. We check again each time you open this page.
        </p>
        <Link className="cx-btn outlined" to="/">
          Back to home
        </Link>
      </section>
    );
  const saving = view.payable.reduce(
    (sum, fine) => sum + (fine.amountCents - fine.payCents),
    0,
  );
  const discounts = view.payable.filter((fine) => fine.discounted);
  const until = discounts[0]?.discountUntil ?? null;
  const oneDeadline =
    until !== null && discounts.every((fine) => fine.discountUntil === until);
  return (
    <>
      <dl className="cx-fsum cx-fines-stats">
        <div className="cx-stat">
          <dt>To settle</dt>
          <dd>{rand(view.totalCents)}</dd>
        </div>
        <div className="cx-stat">
          <dt>Open fines</dt>
          <dd>{view.payable.length + view.notPayable.length}</dd>
        </div>
        {saving > 0 ? (
          <div className="cx-stat">
            <dt>
              {oneDeadline
                ? `Saving if paid by ${deadline(until)}`
                : "Discount saving"}
            </dt>
            <dd>{rand(saving)}</dd>
          </div>
        ) : null}
      </dl>
      {view.onlyNotPayable ? (
        <StatusNote
          tone="warn"
          title={`${String(view.notPayable.length)} fine${view.notPayable.length === 1 ? "" : "s"}, but ${view.notPayable.length === 1 ? "it" : "they"} can't be paid online.`}
        >
          Contact the issuer to settle{" "}
          {view.notPayable.length === 1 ? "it" : "them"}.
        </StatusNote>
      ) : null}
      {view.payable.length + view.notPayable.length === 0 ? (
        <StatusNote tone="ok" title="Nothing left to pay.">
          Every fine on your ID has a payment.
        </StatusNote>
      ) : null}
      {view.payable.length > 0 ? (
        <PayForm fines={view.payable} csrf={csrf} />
      ) : null}
      {view.notPayable.length > 0 ? (
        <section aria-labelledby="np-h" className="cx-flow">
          <h2 id="np-h" className="cx-h3">
            Not payable here
          </h2>
          <p className="cx-small">These need you to contact the issuer.</p>
          <ul className="cx-fine-list muted">
            {view.notPayable.map((fine) => (
              <FineItem key={fine.id} fine={fine} />
            ))}
          </ul>
          {view.onlyNotPayable
            ? view.notPayable.map((fine) => (
                <WhatToDo key={fine.id} fine={fine} />
              ))
            : null}
        </section>
      ) : null}
      {view.settled.length > 0 ? (
        <section aria-labelledby="settled-h" className="cx-flow">
          <h2 id="settled-h" className="cx-h3">
            Already paid here
          </h2>
          <ul className="cx-fine-list muted">
            {view.settled.map((fine) => (
              <FineItem key={fine.id} fine={fine} />
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

/** A fine with nothing to tick: its details, or the payment already made. */
function FineItem({ fine }: { fine: FineRow }) {
  return (
    <li className="cx-fine">
      <span className="pick">
        <FineTile fine={fine} />
        <FineWhat fine={fine} />
      </span>
      <span className="amt">
        {/* Today's price may not be what was paid: the payment has the amount. */}
        {fine.settled !== null ? (
          <Link to={paymentHref(fine.settled.payment)}>
            {fine.settled.paid ? "Receipt" : "Payment"}
          </Link>
        ) : (
          <>
            <b>{rand(fine.payCents)}</b>
            <Link to={fineHref(fine.id)}>Details</Link>
          </>
        )}
      </span>
    </li>
  );
}

/**
 * The payable fines with their ticks. The button names an amount only for what
 * is ticked; with nothing ticked, or without JavaScript, it names none.
 */
function PayForm({ fines, csrf }: { fines: FineRow[]; csrf: string }) {
  const form = useRef<HTMLFormElement>(null);
  const [ticked, setTicked] = useState<FormDataEntryValue[]>([]);
  const readTicks = () => {
    if (form.current) setTicked(new FormData(form.current).getAll("notice"));
  };
  // A box can be ticked before the page is interactive, or restored by the
  // browser on the way back.
  useEffect(readTicks, []);
  const cents = fines
    .filter((fine) => ticked.includes(fine.id))
    .reduce((sum, fine) => sum + fine.payCents, 0);
  return (
    <Form
      ref={form}
      method="post"
      aria-label="Fines to pay"
      className="cx-flow"
      onChange={readTicks}
    >
      <CsrfField token={csrf} />
      <input type="hidden" name="intent" value="checkout" />
      <ul className="cx-fine-list">
        {fines.map((fine) => (
          <li key={fine.id} className="cx-fine">
            <label className="pick">
              <input type="checkbox" name="notice" value={fine.id} />
              <input
                type="hidden"
                name={`shown:${fine.id}`}
                value={fine.payCents}
              />
              <FineTile fine={fine} />
              <FineWhat fine={fine} />
            </label>
            <span className="amt">
              <b>{rand(fine.payCents)}</b>
              {fine.discounted ? <s>{rand(fine.amountCents)}</s> : null}
              <Link to={fineHref(fine.id)}>Details</Link>
            </span>
          </li>
        ))}
      </ul>
      <Button type="submit" variant="primary" block>
        Pay {cents > 0 ? rand(cents) : "selected fines"} on a secure checkout
      </Button>
      <p className="cx-small">
        On our payment partner&apos;s secure checkout. CarworX never sees your
        card.
      </p>
    </Form>
  );
}
