/**
 * /fines/mine/payments: every fines payment this person made, newest first.
 * A checkout that wasn't finished moved no money, so it isn't here.
 */
import { data, Link } from "react-router";

import sentIll from "../../../../planning/design/brand/exports/studio/illustrations/carworx-ill-sent.svg?url";
import { throwStatus } from "../auth/http.server";
import { requireSignedIn } from "../auth/session.server";
import { FINES_HOME, paymentHref } from "../fines/fine-links";
import { longDate, rand } from "../fines/fine-view";
import { paymentTitle } from "../fines/payment-view";
import { madePayments } from "../server/fines/payments.server";
import { sandboxEnabled } from "../server/fines/sandbox.server";
import { Icon } from "../ui/Icon";
import { PublicShell } from "../ui/public/PublicShell";
import type { Route } from "./+types/fines.payments";

export const meta: Route.MetaFunction = () => [
  { title: "Your fines payments · CarworX" },
  { name: "robots", content: "noindex" },
];

export async function loader({ request, context }: Route.LoaderArgs) {
  if (!sandboxEnabled(context.cloudflare.env)) throwStatus(404);
  const auth = await requireSignedIn(request, context.security);
  auth.headers.set("Cache-Control", "private, no-store");
  return data(
    { payments: await madePayments(auth) },
    { headers: auth.headers },
  );
}

export function headers({ loaderHeaders }: Route.HeadersArgs) {
  return loaderHeaders;
}

export default function FinesPayments({ loaderData }: Route.ComponentProps) {
  const { payments } = loaderData;
  return (
    <PublicShell signedIn>
      <section
        className="cx-fines-page cx-mid cx-flow"
        aria-labelledby="payments-h"
      >
        <h1 id="payments-h" className="cx-h1">
          Your payments
        </h1>
        <p className="cx-small">
          Fines you paid here. <Link to={FINES_HOME}>All my fines</Link>
        </p>
        {payments.length === 0 ? (
          <section className="cx-empty center">
            <img src={sentIll} alt="" width={160} height={114} />
            <h2>No payments yet.</h2>
            <p>When you pay a fine here, its receipt stays on this page.</p>
          </section>
        ) : (
          <ul className="cx-fine-list">
            {payments.map((payment) => (
              <li key={payment.id} className="cx-fine">
                <span className="pick">
                  <span className="tile" aria-hidden="true">
                    <Icon name="doc" />
                  </span>
                  <span className="what">
                    <strong>{paymentTitle(payment)}</strong>
                    <span>
                      {[
                        payment.issuer,
                        payment.paidAt === null
                          ? null
                          : `Paid ${longDate(payment.paidAt)}`,
                        payment.receipt,
                      ]
                        .filter((part) => part !== null)
                        .join(" · ")}
                    </span>
                    {payment.state === "paid" ? (
                      <span className="cx-badge ok">Paid</span>
                    ) : (
                      <span className="cx-badge info">
                        Waiting for the issuer
                      </span>
                    )}
                  </span>
                </span>
                <span className="amt">
                  <b>{rand(payment.cents)}</b>
                  <Link to={paymentHref(payment.id)}>
                    {payment.state === "paid" ? "Receipt" : "Payment"}
                  </Link>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </PublicShell>
  );
}
