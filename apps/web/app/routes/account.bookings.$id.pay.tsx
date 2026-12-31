/**
 * /account/bookings/:id/pay: what is held, what it costs, and the button to
 * the payment partner's page. Test money only (Paystack test mode). Paying is
 * confirmed by Paystack's answer to the server, never by coming back here.
 */
import { useEffect, useState } from "react";
import { data, Form, redirect, useNavigation } from "react-router";

import { throwRedirect, throwStatus } from "../auth/http.server";
import { CsrfField } from "../auth/ui";
import { randText } from "../enquiries/view";
import { bookingPage, myBookings } from "../server/bookings/customer.server";
import { clock, UUID, when } from "../server/bookings/shared";
import { paymentRuntime } from "../server/payments/runtime.server";
import { payableHold } from "../server/payments/snapshot.server";
import type { SignedIn } from "../auth/session.server";
import { Button } from "../ui/Button";
import { HoldDial } from "../ui/HoldDial";
import { StatusNote } from "../ui/Note";
import { PublicShell } from "../ui/public/PublicShell";
import type { Route } from "./+types/account.bookings.$id.pay";

export { privateNoStore as headers } from "../server/bookings/headers";
export const meta: Route.MetaFunction = () => [
  { title: "Pay to confirm · CarworX" },
  { name: "robots", content: "noindex" },
];

/** This customer's booking with a live hold, or off to where it stands now. */
async function heldBooking(signedIn: SignedIn, id: string) {
  if (!UUID.test(id)) throwStatus(404, signedIn.headers);
  const b = (await myBookings(signedIn, id)).find((x) => x.id === id);
  if (b === undefined) throwStatus(404, signedIn.headers);
  if (
    b.state !== "awaiting_payment" ||
    b.hold_id === null ||
    b.hold_expires_at === null ||
    b.amount_minor === null
  )
    throwRedirect(`/account/bookings/${id}`, signedIn.headers);
  return {
    ...b,
    hold_id: b.hold_id,
    hold_expires_at: b.hold_expires_at,
    amount_minor: b.amount_minor,
  };
}

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const signedIn = await bookingPage(request, context.security);
  const b = await heldBooking(signedIn, params.id);
  return data(
    {
      csrf: context.security.csrfToken,
      id: b.id,
      open: paymentRuntime(context.cloudflare.env) !== null,
      business: b.business,
      line: `${when(b.starts_at)} · ${b.mobile ? `at your place${b.suburb === null ? "" : ` in ${b.suburb}`}` : "at their workshop"}`,
      service: b.service,
      work: randText(b.amount_minor - b.travel_charge_minor),
      travel:
        b.travel_charge_minor > 0 ? randText(b.travel_charge_minor) : null,
      total: randText(b.amount_minor),
      until: b.hold_expires_at,
      untilText: clock(b.hold_expires_at),
      seconds: Math.max(
        0,
        Math.round((Date.parse(b.hold_expires_at) - Date.now()) / 1000),
      ),
    },
    { headers: signedIn.headers },
  );
}

const PROBLEM = {
  off: "You can't pay for this booking online right now. Nothing was taken.",
  opening:
    "The payment page is already being opened. Wait half a minute, then try again.",
  stuck:
    "The payment page didn't open, so please don't try again for this booking. When its time runs out, ask for a new time.",
} as const;

export async function action({ request, params, context }: Route.ActionArgs) {
  const signedIn = await bookingPage(request, context.security);
  const b = await heldBooking(signedIn, params.id);
  const fail = (problem: keyof typeof PROBLEM, status: 409 | 503) =>
    data({ problem }, { status, headers: signedIn.headers });
  const ready = paymentRuntime(context.cloudflare.env);
  const hold = await payableHold(signedIn.supabase, b.hold_id);
  const { email } = signedIn.user;
  if (ready === null || hold === null || !email) return fail("off", 503);
  try {
    const attempt = await ready.db.prepare(hold.holdId, signedIn.user.id);
    if (
      Number(attempt.amount_minor) !== hold.amountMinor ||
      attempt.booking_id !== hold.bookingId
    )
      return fail("off", 409);
    if (attempt.dispatch) {
      const checkout = await ready.provider.initialise(
        hold,
        email,
        attempt.reference,
        attempt.subaccount,
      );
      await ready.db.saveCheckout(attempt.id, checkout.url);
      return redirect(checkout.url, { headers: signedIn.headers });
    }
    // Opened before: the same payment page again, never a second payment.
    if (
      attempt.state === "ready" &&
      attempt.checkout_url !== null &&
      new URL(attempt.checkout_url).origin === "https://checkout.paystack.com"
    )
      return redirect(attempt.checkout_url, { headers: signedIn.headers });
    if (attempt.state === "paid")
      return redirect(`/account/bookings/${b.id}`, {
        headers: signedIn.headers,
      });
    return attempt.state === "initialising"
      ? fail("opening", 409)
      : fail("stuck", 409);
  } catch {
    return fail("off", 503);
  }
}

/** Counts down in the browser; the server's number until then. */
function useSecondsLeft(until: string, first: number): number {
  const [left, setLeft] = useState(first);
  useEffect(() => {
    const timer = setInterval(() => {
      setLeft(Math.max(0, Math.round((Date.parse(until) - Date.now()) / 1000)));
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [until]);
  return left;
}

export default function PayPage({
  loaderData: b,
  actionData,
}: Route.ComponentProps) {
  const busy = useNavigation().state !== "idle";
  const left = useSecondsLeft(b.until, b.seconds);
  return (
    <PublicShell signedIn>
      <section className="cx-mid cx-flow" aria-labelledby="pay-h">
        <h1 id="pay-h" className="cx-h1">
          Pay to confirm
        </h1>
        <p className="cx-sub">
          {b.line} ·{" "}
          <a href={`/account/bookings/${b.id}`}>Back to my booking</a>
        </p>
        {actionData?.problem ? (
          <StatusNote tone="err" title="We couldn't open the payment page.">
            {PROBLEM[actionData.problem]}
          </StatusNote>
        ) : null}
        {left === 0 ? (
          <StatusNote tone="warn" title="Your 15 minutes ran out.">
            The time opened again.{" "}
            <a href={`/account/bookings/${b.id}`}>
              Check your booking before you try again.
            </a>
          </StatusNote>
        ) : (
          <div className="cx-card cx-held">
            <HoldDial secondsLeft={left} size={120} caption="Held" />
            <div>
              <h2 className="cx-h3">Your time is held</h2>
              <p className="cx-small">
                Until {b.untilText}. If a payment arrives after that, you choose
                a new time or get your money back.
              </p>
            </div>
          </div>
        )}
        <div className="cx-card cx-flow">
          <h2 className="cx-h3">{b.business}</h2>
          <dl className="cx-kv">
            <dt>{b.service}</dt>
            <dd>{b.work}</dd>
            {b.travel === null ? null : (
              <>
                <dt>Travel</dt>
                <dd>{b.travel}</dd>
              </>
            )}
            <dt>CarworX fee (free pilot)</dt>
            <dd>R 0</dd>
            <dt className="tot">Total</dt>
            <dd className="tot">{b.total}</dd>
          </dl>
          {b.open ? (
            <Form method="post" reloadDocument>
              <CsrfField token={b.csrf} />
              <Button
                type="submit"
                variant="primary"
                block
                busy={busy}
                disabled={left === 0}
              >
                Pay {b.total} securely
              </Button>
            </Form>
          ) : (
            <StatusNote title="Online payment isn't switched on here yet." />
          )}
          <p className="cx-small">
            You&rsquo;ll go to our payment partner Paystack&rsquo;s page to pay.
            The money goes to {b.business}. Cancel 24 hours or more before the
            start for a full refund. This is a test: use a test card, no real
            money moves.
          </p>
        </div>
      </section>
    </PublicShell>
  );
}
