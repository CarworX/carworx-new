/**
 * /account/bookings/:id: one booking of this customer's, where it stands and
 * what they can do. The database functions check the person, the state and the
 * refund rule again; this page words them beforehand.
 */
import { data, Form, useNavigation } from "react-router";

import { field } from "../auth/forms";
import { throwRedirect, throwStatus } from "../auth/http.server";
import { CsrfField } from "../auth/ui";
import { randText } from "../enquiries/view";
import { bookingPage, myBookings } from "../server/bookings/customer.server";
import {
  BOOKING_PROBLEM_TEXT,
  bookingProblem,
  clock,
  CUSTOMER_STATE,
  dayLabel,
  lastDay,
  lengthText,
  parseDay,
  parseInstant,
  problemStatus,
  refundOnCancel,
  rpc,
  startTimes,
  todayLocal,
  UUID,
  when,
  type BookingProblem,
  type DbError,
} from "../server/bookings/shared";
import { DayForm, TimeChoice } from "../ui/booking/TimePicker";
import { Button, ButtonLink } from "../ui/Button";
import { StatusLabel } from "../ui/Chip";
import { StatusNote } from "../ui/Note";
import { PublicShell } from "../ui/public/PublicShell";
import type { Route } from "./+types/account.bookings.$id";

export { privateNoStore as headers } from "../server/bookings/headers";
export const meta: Route.MetaFunction = () => [
  { title: "My booking · CarworX" },
  { name: "robots", content: "noindex" },
];

const DONE = {
  paid: "Paid. Your booking is confirmed.",
  sent: "Sent. They have two business hours to answer.",
  approve: "Approved. The time is held for you while you pay.",
  move: "Moved to the new time.",
  rebook: "Booked for the new time.",
  refund: "We'll send your money back.",
  cancel: "Cancelled.",
} as const;

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const signedIn = await bookingPage(request, context.security);
  const { id } = params;
  if (!UUID.test(id)) throwStatus(404, signedIn.headers);
  const all = await myBookings(signedIn, id);
  const b = all.find((x) => x.id === id);
  if (b === undefined) throwStatus(404, signedIn.headers);
  const main = b.parent_id === null;
  const ahead = Date.parse(b.starts_at) > Date.now();
  const refunding = b.refund_minor > 0;
  const canPick =
    main &&
    ((b.state === "confirmed" && ahead) ||
      (b.state === "paid_after_expiry" && !refunding));
  const query = new URL(request.url).searchParams;
  const day = canPick ? parseDay(query.get("day")) : null;
  const times =
    day === null
      ? null
      : await startTimes(signedIn.supabase, "move_slots", {
          p_booking: id,
          p_day: day,
        });
  const facts = [
    { label: "When", value: when(b.starts_at) },
    { label: "Takes about", value: lengthText(Math.max(b.minutes, 0)) },
    {
      label: "Where",
      value: b.mobile ? `Your place, ${b.suburb ?? ""}` : "Their workshop",
    },
    {
      label: "Price",
      value: b.amount_minor === null ? "Not set yet" : randText(b.amount_minor),
    },
  ];
  if (b.travel_charge_minor > 0)
    facts.push({
      label: "Travel, included",
      value: randText(b.travel_charge_minor),
    });
  if (refunding)
    facts.push({
      label: b.refund_done ? "Refunded" : "Refund on its way",
      value: randText(b.refund_minor),
    });
  // Paid: a receipt. Finished: a review, if they may write one.
  const after = [
    "confirmed",
    "paid_after_expiry",
    "cancelled",
    "completed",
  ].includes(b.state)
    ? (
        await rpc<{ receipt: string | null; review: string | null } | null>(
          signedIn.supabase,
          "booking_afterwards",
          { p_booking: id },
        )
      ).data
    : null;
  const done = query.get("done") ?? "";
  return data(
    {
      csrf: context.security.csrfToken,
      id: b.id,
      service: b.service,
      business: b.business,
      href: b.address === null ? null : `/business/${b.address}`,
      state: b.state,
      extra: !main,
      parent: b.parent_id,
      quote: b.quote_id,
      facts,
      note: b.customer_note,
      receipt: after?.receipt ?? null,
      review: after?.review ?? null,
      answerBy: when(b.accept_by),
      payBy: b.hold_expires_at === null ? null : clock(b.hold_expires_at),
      payable: b.state === "awaiting_payment" && b.hold_expires_at !== null,
      price: b.amount_minor === null ? "" : randText(b.amount_minor),
      cancelledBy: b.cancelled_by,
      refunding,
      refund: refundOnCancel(b),
      movedByBusiness: b.moved_by_business && b.state === "confirmed" && ahead,
      loseByMoving:
        b.state === "confirmed" &&
        !b.moved_by_business &&
        !b.moved_late &&
        Date.parse(b.starts_at) - Date.now() < 24 * 3_600_000,
      canCancel:
        b.state === "requested" ||
        b.state === "awaiting_payment" ||
        (b.state === "confirmed" && ahead),
      extras: all
        .filter((x) => x.parent_id === id)
        .map((x) => ({
          id: x.id,
          label: CUSTOMER_STATE[x.state].label,
          amount: x.amount_minor === null ? "" : randText(x.amount_minor),
        })),
      pick: canPick
        ? {
            min: todayLocal(),
            max: lastDay(),
            day,
            dayText: day === null ? "" : dayLabel(day),
            times,
          }
        : null,
      done: Object.hasOwn(DONE, done) ? DONE[done as keyof typeof DONE] : null,
    },
    { headers: signedIn.headers },
  );
}

export async function action({ request, params, context }: Route.ActionArgs) {
  const signedIn = await bookingPage(request, context.security);
  const { id } = params;
  if (!UUID.test(id)) throwStatus(404, signedIn.headers);
  // Only this person's own booking: someone who also runs the business acts
  // for it on /my-business/bookings.
  if (!(await myBookings(signedIn, id)).some((b) => b.id === id))
    throwStatus(404, signedIn.headers);
  const form = await request.formData();
  const fail = (problem: BookingProblem) =>
    data(
      { problem },
      { status: problemStatus(problem), headers: signedIn.headers },
    );
  const db = signedIn.supabase;
  const intent = field(form, "intent");
  let error: DbError | null;
  switch (intent) {
    case "cancel":
      ({ error } = await rpc(db, "cancel_booking", { p_booking: id }));
      break;
    case "refund":
      ({ error } = await rpc(db, "refund_late_payment", { p_booking: id }));
      break;
    case "move":
    case "rebook": {
      const starts = parseInstant(form, "starts");
      if (starts === null) return fail("invalid_input");
      ({ error } =
        intent === "move"
          ? await rpc(db, "reschedule_booking", {
              p_booking: id,
              p_new_starts_at: starts,
            })
          : await rpc(db, "rebook_at", {
              p_booking: id,
              p_starts_at: starts,
            }));
      break;
    }
    default:
      return fail("invalid_input");
  }
  if (error !== null) return fail(bookingProblem(error));
  return throwRedirect(
    `/account/bookings/${id}?done=${intent}`,
    signedIn.headers,
  );
}

const REFUND = {
  nothing_paid: "Nothing has been paid, so there is nothing to refund.",
  full: "You get all your money back, extra work included.",
  none: "It's less than 24 hours before the start, or you moved it that late, so there is no refund.",
} as const;

export default function MyBookingPage({
  loaderData: b,
  actionData,
}: Route.ComponentProps) {
  const busy = useNavigation().state !== "idle";
  const state = CUSTOMER_STATE[b.state];
  const late = b.state === "paid_after_expiry";
  const intent = (value: string) => (
    <>
      <CsrfField token={b.csrf} />
      <input type="hidden" name="intent" value={value} />
    </>
  );
  const picker =
    b.pick === null ? null : (
      <>
        <DayForm pick={b.pick} busy={busy} />
        <Form method="post" className="cx-flow" key={b.pick.day}>
          {intent(late ? "rebook" : "move")}
          <TimeChoice pick={b.pick} name="starts">
            <Button type="submit" size="sm" variant="primary" busy={busy}>
              {late ? "Book this time" : "Move my booking"}
            </Button>
          </TimeChoice>
        </Form>
      </>
    );
  return (
    <PublicShell signedIn>
      <section
        className="cx-enq cx-flow"
        aria-labelledby="booking-h"
        data-state={b.state}
      >
        <h1 id="booking-h" className="cx-h1">
          {b.extra ? `Extra work: ${b.service}` : b.service}
        </h1>
        <p className="cx-sub">
          With{" "}
          {b.href === null ? b.business : <a href={b.href}>{b.business}</a>} ·{" "}
          {b.parent === null ? (
            <a href="/account/bookings">My bookings</a>
          ) : (
            <a href={`/account/bookings/${b.parent}`}>The main booking</a>
          )}
        </p>
        {actionData?.problem ? (
          <StatusNote tone="err" title="That didn't work.">
            {actionData.problem === "outside_hours"
              ? "They're closed at that time. Pick another one."
              : BOOKING_PROBLEM_TEXT[actionData.problem]}
          </StatusNote>
        ) : b.done ? (
          <StatusNote tone="ok" title={b.done} />
        ) : null}
        <div className="cx-enq-two">
          <div className="cx-card cx-enq-talk">
            <div>
              <StatusLabel tone={state.tone}>{state.label}</StatusLabel>
            </div>
            {b.state === "requested" ? (
              <p className="cx-sub">
                {b.business} answers by {b.answerBy}, or the request closes by
                itself. You pay nothing until they accept.
              </p>
            ) : null}
            {b.state === "awaiting_payment" ? (
              <StatusNote
                tone="warn"
                title={
                  b.payBy === null
                    ? `Pay ${b.price} to confirm it.`
                    : `Pay ${b.price} by ${b.payBy} to confirm it.`
                }
              >
                The time is held for you until then.
              </StatusNote>
            ) : null}
            {b.payable ? (
              <div>
                <ButtonLink
                  href={`/account/bookings/${b.id}/pay`}
                  variant="primary"
                >
                  Pay {b.price}
                </ButtonLink>
              </div>
            ) : null}
            {b.state === "completed" ? (
              <p className="cx-sub">
                {b.business} marked this job as done. Not right?{" "}
                <a className="cx-tlink" href="/support">
                  Tell us
                </a>
                .
              </p>
            ) : null}
            {b.receipt !== null || b.review !== null ? (
              <div className="cx-actions">
                {b.review === null ? null : (
                  <ButtonLink
                    href={`/business/${b.review}/review`}
                    variant="primary"
                    size="sm"
                  >
                    Write a review
                  </ButtonLink>
                )}
                {b.receipt === null ? null : (
                  <ButtonLink
                    href={`/account/receipts/${b.receipt}.pdf`}
                    variant="outline"
                    size="sm"
                  >
                    Download receipt
                  </ButtonLink>
                )}
              </div>
            ) : null}
            {b.state === "payment_expired" ? (
              <p className="cx-sub">
                The 15 minutes to pay ran out, so the time opened again. Nothing
                was paid.
              </p>
            ) : null}
            {b.state === "declined" || b.state === "lapsed" ? (
              <p className="cx-sub">
                {b.state === "declined"
                  ? "They can't do this job at that time."
                  : "They didn't answer in time."}{" "}
                Nothing was paid.
              </p>
            ) : null}
            {["payment_expired", "declined", "lapsed"].includes(b.state) &&
            b.href !== null &&
            !b.extra ? (
              <div>
                <ButtonLink href={`${b.href}/book`} variant="primary" size="sm">
                  Pick another time
                </ButtonLink>
              </div>
            ) : null}
            {b.movedByBusiness ? (
              <StatusNote title="The business moved this booking.">
                If the new time doesn&rsquo;t suit you, cancel for a full refund
                before it starts.
              </StatusNote>
            ) : null}
            {late ? (
              b.refunding ? (
                <p className="cx-sub">Your money is on its way back.</p>
              ) : (
                <>
                  <p className="cx-sub">
                    Your payment came in after the time was no longer held.{" "}
                    {b.extra
                      ? "You can get all of it back."
                      : "Pick a new time, or get all of it back."}
                  </p>
                  {picker}
                  <Form method="post" className="cx-replybox">
                    {intent("refund")}
                    <h2 className="cx-h3">Rather have your money back?</h2>
                    <Button
                      type="submit"
                      size="sm"
                      variant="outline"
                      busy={busy}
                    >
                      Refund me
                    </Button>
                  </Form>
                </>
              )
            ) : null}
            {b.state === "cancelled" ? (
              <p className="cx-sub">
                {b.cancelledBy === "customer"
                  ? "You cancelled it."
                  : b.cancelledBy === "provider"
                    ? "The business cancelled it."
                    : "This booking was cancelled."}
              </p>
            ) : null}
            {b.extras.length > 0 ? (
              <section aria-labelledby="extras-h">
                <h2 id="extras-h" className="cx-h3">
                  Extra work
                </h2>
                <ul>
                  {b.extras.map((x) => (
                    <li key={x.id}>
                      <a
                        className="cx-tlink"
                        href={`/account/bookings/${x.id}`}
                      >
                        {x.amount} · {x.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            {b.pick !== null && !late ? (
              <details className="cx-edit" open={b.pick.day !== null}>
                <summary>Move to another time</summary>
                {b.loseByMoving ? (
                  <StatusNote tone="warn" title="It starts within 24 hours.">
                    You can still move it, but you won&rsquo;t get a refund if
                    you cancel afterwards.
                  </StatusNote>
                ) : null}
                {picker}
              </details>
            ) : null}
            {b.canCancel ? (
              <details className="cx-edit">
                <summary>
                  {b.state === "requested"
                    ? "Take back this request"
                    : "Cancel this booking"}
                </summary>
                <Form method="post" className="cx-replybox">
                  {intent("cancel")}
                  <p className="cx-small">{REFUND[b.refund]}</p>
                  <Button type="submit" size="sm" variant="outline" busy={busy}>
                    Yes, cancel it
                  </Button>
                </Form>
              </details>
            ) : null}
          </div>
          <aside className="cx-card cx-enq-facts" aria-labelledby="facts-h">
            <h2 id="facts-h" className="cx-h3">
              Your booking
            </h2>
            <dl className="cx-kv">
              {b.facts.flatMap((f) => [
                <dt key={`${f.label}-t`}>{f.label}</dt>,
                <dd key={`${f.label}-d`}>{f.value}</dd>,
              ])}
            </dl>
            {b.quote === null ? null : (
              <a className="cx-tlink" href={`/account/quotes/${b.quote}`}>
                See the quote
              </a>
            )}
            {b.note ? (
              <p className="type-body">
                <b>Your note:</b> &ldquo;{b.note}&rdquo;
              </p>
            ) : null}
          </aside>
        </div>
      </section>
    </PublicShell>
  );
}
