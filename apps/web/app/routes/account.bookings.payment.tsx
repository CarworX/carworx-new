/**
 * /account/bookings/payment?reference=: where Paystack sends the customer
 * back to. It asks Paystack from the server and moves on to the booking once
 * the money is confirmed; coming back proves nothing by itself.
 */
import { useEffect, useState } from "react";
import { data, useRevalidator } from "react-router";

import { throwRedirect, throwStatus } from "../auth/http.server";
import { bookingPage, myBookings } from "../server/bookings/customer.server";
import { rpc } from "../server/bookings/shared";
import { checkPayment } from "../server/payments/runtime.server";
import { Mark } from "../ui/brand/Lockup";
import { ButtonLink } from "../ui/Button";
import { PublicShell } from "../ui/public/PublicShell";
import type { Route } from "./+types/account.bookings.payment";

export { privateNoStore as headers } from "../server/bookings/headers";
export const meta: Route.MetaFunction = () => [
  { title: "Checking your payment · CarworX" },
  { name: "robots", content: "noindex" },
];

const REFERENCE = /^cx_[a-f0-9]{32}$/;
const POLL_MS = 4000;
const POLLS = 15;

export async function loader({ request, context }: Route.LoaderArgs) {
  const signedIn = await bookingPage(request, context.security);
  const reference = new URL(request.url).searchParams.get("reference") ?? "";
  if (!REFERENCE.test(reference)) throwStatus(404, signedIn.headers);
  const { data: payment } = await rpc<{
    booking_id: string;
    amount_minor: number;
    state: string;
  } | null>(signedIn.supabase, "payment_details", { p_reference: reference });
  if (!payment) throwStatus(404, signedIn.headers);
  const { booking_id: id } = payment;
  // The business and admins may read a payment too; this page is the payer's.
  const mine = async () =>
    (await myBookings(signedIn, id)).find((b) => b.id === id);
  let booking = await mine();
  if (booking === undefined) throwStatus(404, signedIn.headers);
  if (
    payment.state === "pending" &&
    (await checkPayment(
      context.cloudflare.env,
      reference,
      payment.amount_minor,
    ))
  )
    booking = await mine();
  else if (payment.state === "pending")
    return data({ id }, { headers: signedIn.headers });
  return throwRedirect(
    `/account/bookings/${id}${booking?.state === "confirmed" ? "?done=paid" : ""}`,
    signedIn.headers,
  );
}

export default function PaymentCheck({ loaderData }: Route.ComponentProps) {
  const { revalidate, state } = useRevalidator();
  const [polls, setPolls] = useState(0);
  const waiting = polls < POLLS;
  useEffect(() => {
    if (!waiting || state !== "idle") return;
    const timer = setTimeout(() => {
      setPolls((n) => n + 1);
      void revalidate();
    }, POLL_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [waiting, state, polls, revalidate]);
  return (
    <PublicShell signedIn>
      <section className="cx-mid cx-flow" aria-labelledby="check-h">
        <h1 id="check-h" className="cx-h1">
          {waiting ? "Checking your payment" : "No payment seen yet"}
        </h1>
        <div className="cx-card cx-held" role="status">
          <span className={waiting ? "mark turning" : "mark"}>
            <Mark />
          </span>
          <p>
            {waiting ? (
              <>
                We&rsquo;re waiting for the payment partner to confirm.{" "}
                <b>Please don&rsquo;t pay again.</b> This page updates by
                itself.
              </>
            ) : (
              <>
                If you paid, we&rsquo;ll pick it up on your booking, so{" "}
                <b>please don&rsquo;t pay twice.</b> If you left before paying,
                nothing was taken.
              </>
            )}
          </p>
        </div>
        <div>
          <ButtonLink
            href={`/account/bookings/${loaderData.id}`}
            variant="outline"
          >
            Go to my booking
          </ButtonLink>
        </div>
      </section>
    </PublicShell>
  );
}
