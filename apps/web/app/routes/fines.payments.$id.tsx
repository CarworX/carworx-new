/**
 * /fines/mine/payments/:id: one payment, from "Pay" to the receipt (a6-11 to
 * a6-13). The page only reports: the partner's signed callback moves a payment
 * on, never the browser coming back.
 */
import { data, Form, Link, redirect } from "react-router";

import errorIll from "../../../../planning/design/brand/exports/studio/illustrations/carworx-ill-error.svg?url";
import sentIll from "../../../../planning/design/brand/exports/studio/illustrations/carworx-ill-sent.svg?url";
import { throwStatus } from "../auth/http.server";
import { requireSignedIn } from "../auth/session.server";
import { CsrfField } from "../auth/ui";
import { FINES_HOME, PAYMENTS, paymentHref } from "../fines/fine-links";
import { dateAndTime, rand } from "../fines/fine-view";
import type { Payment } from "../fines/payment-view";
import { ownPayment, paidBy } from "../server/fines/payments.server";
import {
  sandboxCallbackRequest,
  sandboxEnabled,
} from "../server/fines/sandbox.server";
import { Lockup } from "../ui/brand/Lockup";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { StatusNote } from "../ui/Note";
import { PublicShell } from "../ui/public/PublicShell";
import { dispatchFinesCallback } from "./api.fines.callback";
import "../fines/payment.css";
import type { Route } from "./+types/fines.payments.$id";

export const meta: Route.MetaFunction = () => [
  { title: "Your payment · CarworX" },
  { name: "robots", content: "noindex" },
];

type Emailed = "yes" | "limit" | "failed";

export async function loader({ request, context, params }: Route.LoaderArgs) {
  const env = context.cloudflare.env;
  if (!sandboxEnabled(env)) throwStatus(404);
  const auth = await requireSignedIn(request, context.security);
  auth.headers.set("Cache-Control", "private, no-store");
  const payment = await ownPayment(auth, params.id);
  return data(
    {
      csrf: context.security.csrfToken,
      payment,
      paidBy: payment.state === "paid" ? await paidBy(auth) : null,
    },
    { headers: auth.headers },
  );
}

export async function action({ request, context, params }: Route.ActionArgs) {
  const env = context.cloudflare.env;
  if (!sandboxEnabled(env)) throwStatus(404);
  const auth = await requireSignedIn(request, context.security);
  const intent = (await request.formData()).get("intent");
  const payment = await ownPayment(auth, params.id);
  if (intent === "email" && payment.state === "paid") {
    const asked: { data: unknown; error: unknown } = await auth.supabase.rpc(
      "email_fines_receipt",
      { p_payment: payment.id },
    );
    const emailed: Emailed =
      asked.error !== null ? "failed" : asked.data === true ? "yes" : "limit";
    return data(
      { emailed },
      {
        status: { yes: 200, limit: 429, failed: 503 }[emailed],
        headers: auth.headers,
      },
    );
  }
  // Staging only: the issuer's answer, over the same signed callback.
  if (intent === "confirm" && payment.state === "waiting") {
    const response = await dispatchFinesCallback(
      await sandboxCallbackRequest(env, auth.config.appOrigin, {
        paymentId: payment.id,
        status: "paid",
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

export default function FinesPayment({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { csrf, payment } = loaderData;
  return (
    <PublicShell signedIn>
      <section
        className="cx-payment cx-narrow cx-flow"
        aria-labelledby="payment-h"
      >
        {payment.state === "ready" ? (
          <Handoff payment={payment} />
        ) : payment.state === "waiting" ? (
          <Waiting payment={payment} csrf={csrf} />
        ) : payment.state === "paid" ? (
          <Receipt
            payment={payment}
            payer={loaderData.paidBy}
            csrf={csrf}
            emailed={actionData?.emailed}
          />
        ) : (
          <Stopped state={payment.state} />
        )}
      </section>
    </PublicShell>
  );
}

function Lines({ payment }: { payment: Payment }) {
  return payment.lines.map((line) => (
    <div key={line.id} className="cx-kv-row">
      <dt>Fine</dt>
      <dd>
        {[line.offence, line.issuer, line.id]
          .filter((part) => part !== null)
          .join(" · ")}
      </dd>
    </div>
  ));
}

/** a6-11: what happens next, before leaving for the partner's page. */
function Handoff({ payment }: { payment: Payment }) {
  return (
    <>
      <h1 id="payment-h" className="cx-h1">
        Pay {rand(payment.cents)}{" "}
        <span className="grey">On a secure checkout.</span>
      </h1>
      <div className="cx-card cx-flow">
        <div className="cx-handoff">
          <div className="end">
            <span className="b">
              <Icon name="doc" />
            </span>
            CarworX
            <small>
              {payment.lines.length === 1 ? "Your fine" : "Your fines"}
            </small>
          </div>
          <div className="dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </div>
          <div className="end">
            <span className="b">
              <Icon name="lock" />
            </span>
            Payment partner
            <small>Secure checkout</small>
          </div>
        </div>
        <dl className="cx-kv">
          <Lines payment={payment} />
          <div className="cx-kv-row">
            <dt className="tot">Total</dt>
            <dd className="tot">{rand(payment.cents)}</dd>
          </div>
        </dl>
        <div className="cx-note">
          <Icon name="shield" />
          <div>
            <b>What happens next</b>
            <ul>
              <li>
                We open our payment partner&apos;s checkout. You pay there;
                CarworX never sees your card.
              </li>
              <li>When you&apos;re done, you come back here.</li>
              <li>
                We mark the {payment.lines.length === 1 ? "fine" : "fines"}{" "}
                &quot;Paid&quot; only once the issuer confirms it, usually
                within 1 to 3 business days.
              </li>
            </ul>
          </div>
        </div>
        <Link
          className="cx-btn primary wide"
          to={`${paymentHref(payment.id)}/checkout`}
        >
          Continue to secure checkout
        </Link>
        <Link className="cx-btn outlined wide" to={FINES_HOME}>
          Cancel
        </Link>
      </div>
    </>
  );
}

/** a6-12: the money went through; only the issuer can say it's settled. */
function Waiting({ payment, csrf }: { payment: Payment; csrf: string }) {
  const issuer = payment.issuer ?? "the issuer";
  return (
    <>
      <div className="cx-card cx-flow">
        <div className="cx-status">
          <img src={sentIll} alt="" width={180} height={128} />
          <div>
            <h1 id="payment-h">Payment received. Waiting for {issuer}.</h1>
            <p>
              Your payment went through. The issuer usually confirms within 1 to
              3 business days.
            </p>
          </div>
        </div>
        <ol className="cx-steps timeline">
          <li className="done">
            <span className="k" aria-hidden="true">
              ✓
            </span>
            <div>
              <strong>You paid {rand(payment.cents)}</strong>
              {payment.paidAt === null ? null : (
                <span>{dateAndTime(payment.paidAt)}</span>
              )}
            </div>
          </li>
          <li className="done">
            <span className="k" aria-hidden="true">
              ✓
            </span>
            <div>
              <strong>Payment partner confirmed</strong>
              <span className="cx-ref">Reference {payment.reference}</span>
            </div>
          </li>
          <li className="now">
            <span className="k" aria-hidden="true">
              3
            </span>
            <div>
              <strong>
                {issuer.charAt(0).toUpperCase() + issuer.slice(1)} confirms the{" "}
                {payment.lines.length === 1 ? "fine is" : "fines are"} settled
              </strong>
              <span>We&apos;ll email you and show &quot;Paid&quot; here</span>
            </div>
          </li>
        </ol>
        <StatusNote title="Keep the partner reference until then.">
          If it takes longer than 3 business days,{" "}
          <Link to="/support">tell us</Link> and give us the reference.
        </StatusNote>
        <Form method="post" className="cx-simulate">
          <CsrfField token={csrf} />
          <input type="hidden" name="intent" value="confirm" />
          <Button type="submit" variant="outline" size="sm">
            Issuer confirms (staging only)
          </Button>
        </Form>
      </div>
      <div className="cx-actions">
        <Link className="cx-btn outlined" to={FINES_HOME}>
          Back to my fines
        </Link>
      </div>
    </>
  );
}

/** a6-13: the receipt, only for a payment the issuer confirmed. */
function Receipt({
  payment,
  payer,
  csrf,
  emailed,
}: {
  payment: Payment;
  payer: string | null;
  csrf: string;
  emailed: Emailed | undefined;
}) {
  const single = payment.lines.length === 1;
  const facts: [string, string][] = [
    ...(payer === null ? [] : [["Paid by", payer] as [string, string]]),
    ...payment.lines.flatMap((line): [string, string][] => [
      ["Fine", line.offence ?? "Traffic fine"],
      ...(line.issuer === null
        ? []
        : [["Issuer", line.issuer] as [string, string]]),
      ["Notice number", line.id],
      ...(line.cents === null || single
        ? []
        : [["Fine amount", rand(line.cents)] as [string, string]]),
    ]),
    ...(payment.paidAt === null
      ? []
      : [["Paid", dateAndTime(payment.paidAt)] as [string, string]]),
    ...(payment.confirmedAt === null
      ? []
      : [
          ["Confirmed by issuer", dateAndTime(payment.confirmedAt)] as [
            string,
            string,
          ],
        ]),
    ["Partner reference", payment.reference],
    ...(single
      ? [["Fine amount", rand(payment.cents)] as [string, string]]
      : []),
    ["Partner fee", rand(0)],
  ];
  return (
    <>
      <h1 id="payment-h" className="cx-h1">
        Paid. <span className="grey">Here&apos;s your receipt.</span>
      </h1>
      <div className="cx-receipt-torn">
        <Lockup />
        <span className="stamp" aria-hidden="true">
          PAID
        </span>
        <p className="cx-ref">Receipt {payment.receipt}</p>
        <dl className="cx-kv">
          {facts.map(([label, value], i) => (
            <div key={i} className="cx-kv-row">
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
          <div className="cx-kv-row">
            <dt className="tot">Total paid</dt>
            <dd className="tot">{rand(payment.cents)}</dd>
          </div>
        </dl>
      </div>
      {emailed === undefined ? null : emailed === "yes" ? (
        <StatusNote tone="ok" title="On its way.">
          We&apos;re sending a link to this receipt to your account&apos;s email
          address.
        </StatusNote>
      ) : emailed === "limit" ? (
        <StatusNote tone="info" title="No new email this time.">
          We send each receipt once a day, and at most three a day. Look in your
          inbox, or download the PDF.
        </StatusNote>
      ) : (
        <StatusNote tone="err" title="We couldn't send it.">
          Try again in a moment, or download the PDF.
        </StatusNote>
      )}
      <div className="cx-actions">
        {/* A file, not a page: the browser fetches it itself. */}
        <a
          className="cx-btn primary"
          href={`${paymentHref(payment.id)}/receipt.pdf`}
        >
          Download PDF
        </a>
        <Form method="post">
          <CsrfField token={csrf} />
          <input type="hidden" name="intent" value="email" />
          <Button type="submit" variant="outline">
            Email it to me
          </Button>
        </Form>
        <Link to={PAYMENTS}>All payments</Link>
        <Link to={FINES_HOME}>Back to my fines</Link>
      </div>
    </>
  );
}

const STOPPED = {
  expired: {
    title: "This checkout has closed.",
    text: "It stays open for 24 hours. Nothing was paid. Start again to pay today's price.",
  },
  cancelled: {
    title: "The checkout was cancelled.",
    text: "Nothing was paid. You can start again from your fines.",
  },
  failed: {
    title: "The payment didn't go through.",
    text: "No payment was confirmed. You can try again from your fines.",
  },
};

function Stopped({ state }: { state: keyof typeof STOPPED }) {
  const { title, text } = STOPPED[state];
  return (
    <div className="cx-card cx-status">
      <img src={errorIll} alt="" width={180} height={128} />
      <div>
        <h1 id="payment-h">{title}</h1>
        <p>{text}</p>
      </div>
      <div className="more">
        <Link className="cx-btn secondary" to={FINES_HOME}>
          Back to my fines
        </Link>
      </div>
    </div>
  );
}
