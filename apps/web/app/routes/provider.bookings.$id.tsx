/**
 * /my-business/bookings/:id: one booking, and what its business can do with
 * it. Every action is a database function that checks the role, two-step
 * sign-in and the booking's state again; this page only words the outcome.
 * The full address of a mobile job is never here: only the person doing the
 * job can open it, on /my-business/jobs.
 */
import { data, Form, useNavigation } from "react-router";

import { field } from "../auth/forms";
import { throwRedirect, throwStatus } from "../auth/http.server";
import { CsrfField } from "../auth/ui";
import { parseRand, randText } from "../enquiries/view";
import {
  bookingPage,
  customerNames,
  customerOf,
  hiddenOrMissing,
  managedBusinesses,
} from "../server/bookings/business.server";
import { trailText } from "../server/bookings/history";
import {
  BOOKING_PROBLEM_TEXT,
  BUSINESS_STATE,
  bookingProblem,
  dayLabel,
  expireDue,
  lastDay,
  lengthText,
  parseDay,
  parseInstant,
  parseIntIn,
  parseOptionalText,
  parseRange,
  problemStatus,
  rpc,
  startTimes,
  todayLocal,
  UUID,
  when,
  whenRange,
  type BookingProblem,
  type BookingState,
  type DbError,
} from "../server/bookings/shared";
import { teamMembers } from "../team/server";
import "../ui/money/money.css";
import { Button } from "../ui/Button";
import { StatusLabel } from "../ui/Chip";
import { TextField } from "../ui/Field";
import { StatusNote } from "../ui/Note";
import { PublicShell } from "../ui/public/PublicShell";
import type { Route } from "./+types/provider.bookings.$id";

export { privateNoStore as headers } from "../server/bookings/headers";
export const meta: Route.MetaFunction = () => [
  { title: "Booking · CarworX" },
  { name: "robots", content: "noindex" },
];

interface Event {
  kind: string;
  occurred_at: string;
  by_side: string | null;
  member: string | null;
  refund_minor: number | null;
}
interface Booking {
  id: string;
  organisation_id: string;
  customer_id: string | null;
  state: BookingState;
  during: string;
  amount_minor: number | null;
  mobile: boolean;
  suburb: string | null;
  travel_minutes: number;
  travel_charge_minor: number;
  travel_confirmed_at: string | null;
  distance_km: number | null;
  accept_by: string;
  customer_note: string | null;
  cancelled_by: string | null;
  parent_booking_id: string | null;
  service_offers: { name: string } | null;
}

const DONE = {
  accept: "Accepted. The customer has 15 minutes to pay.",
  decline: "You declined this request.",
  travel: "Travel time saved. You can accept the job now.",
  assign: "Added to the job.",
  unassign: "Taken off the job.",
  complete: "Marked as done.",
  move: "Moved to the new time.",
  cancel: "Cancelled. A paid booking is refunded in full.",
} as const;

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const signedIn = await bookingPage(request, context.security);
  const { id } = params;
  if (!UUID.test(id)) throwStatus(404, signedIn.headers);
  const db = signedIn.supabase;
  await expireDue(db);
  const { orgs, needsMfa } = await managedBusinesses(signedIn);
  const found = await db
    .from("bookings")
    .select(
      "id, organisation_id, customer_id, state, during, amount_minor, mobile, suburb, travel_minutes, travel_charge_minor, travel_confirmed_at, distance_km, accept_by, customer_note, cancelled_by, parent_booking_id, service_offers(name)",
    )
    .eq("id", id)
    .in("organisation_id", orgs)
    .maybeSingle()
    .overrideTypes<Booking, { merge: false }>();
  if (found.error !== null) throwStatus(503, signedIn.headers);
  const b = found.data;
  if (b === null)
    return hiddenOrMissing(signedIn, needsMfa, `/my-business/bookings/${id}`);

  const { start, end } = parseRange(b.during);
  const now = Date.now();
  const job = b.parent_booking_id === null;
  const canMove = job && b.state === "confirmed" && Date.parse(start) > now;
  const query = new URL(request.url).searchParams;
  const day = canMove ? parseDay(query.get("day")) : null;
  const [names, team, assigned, extras, slots, trail] = await Promise.all([
    customerNames(signedIn, [b.organisation_id]),
    job && b.state === "confirmed"
      ? teamMembers(signedIn, b.organisation_id)
      : [],
    db
      .from("booking_assignments")
      .select("membership_id")
      .eq("booking_id", id)
      .overrideTypes<{ membership_id: string }[], { merge: false }>(),
    db
      .from("bookings")
      .select("id, state, amount_minor")
      .eq("parent_booking_id", id)
      .order("created_at")
      .overrideTypes<
        { id: string; state: BookingState; amount_minor: number | null }[],
        { merge: false }
      >(),
    day === null
      ? null
      : startTimes(db, "move_slots", { p_booking: id, p_day: day }),
    rpc<Event[]>(db, "booking_timeline", { p_booking: id }),
  ]);
  if (assigned.error !== null || extras.error !== null || trail.error !== null)
    throwStatus(503, signedIn.headers);
  const who = customerOf(names, b.customer_id);
  const on = new Set(assigned.data.map((a) => a.membership_id));
  const facts: { label: string; value: string }[] = [
    { label: "When", value: whenRange(start, end) },
    { label: "Customer", value: who.short },
    {
      label: "Price",
      value: b.amount_minor === null ? "Not set" : randText(b.amount_minor),
    },
    {
      label: "Where",
      value: b.mobile
        ? `${b.suburb ?? "Their address"}, about ${String(b.distance_km ?? "?")} km away`
        : "At your workshop",
    },
  ];
  if (b.mobile)
    facts.push({
      label: "Travel",
      value: `${lengthText(b.travel_minutes)}, ${b.travel_charge_minor === 0 ? "no charge" : randText(b.travel_charge_minor)}`,
    });
  const done = query.get("done") ?? "";
  return data(
    {
      csrf: context.security.csrfToken,
      id: b.id,
      service: b.service_offers?.name ?? "Service",
      first: who.first,
      state: b.state,
      extra: !job,
      parent: b.parent_booking_id,
      cancelledBy: b.cancelled_by,
      facts,
      note: b.customer_note,
      trail: (trail.data ?? []).flatMap((e) => {
        const text = trailText(e);
        return text === null ? [] : [{ text, when: when(e.occurred_at) }];
      }),
      answerBy: when(b.accept_by),
      travel:
        b.mobile && b.state === "requested"
          ? {
              minutes: String(b.travel_minutes),
              charge:
                b.travel_charge_minor === 0
                  ? ""
                  : (b.travel_charge_minor / 100).toFixed(2),
              confirmed: b.travel_confirmed_at !== null,
            }
          : null,
      started: Date.parse(start) <= now,
      team: team.map((m) => ({
        id: m.id,
        name: m.display_name ?? "Name not set yet",
        on: on.has(m.id),
      })),
      extras: extras.data.map((x) => ({
        id: x.id,
        label: BUSINESS_STATE[x.state].label,
        amount: x.amount_minor === null ? "" : randText(x.amount_minor),
      })),
      move: canMove
        ? {
            min: todayLocal(),
            max: lastDay(),
            day,
            dayText: day === null ? "" : dayLabel(day),
            failed: day !== null && slots === null,
            slots: slots ?? [],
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
    case "accept":
      ({ error } = await rpc(db, "accept_booking", { p_booking: id }));
      break;
    case "decline":
      ({ error } = await rpc(db, "decline_booking", { p_booking: id }));
      break;
    case "complete":
      ({ error } = await rpc(db, "complete_booking", { p_booking: id }));
      break;
    case "travel": {
      const minutes = parseIntIn(form, "minutes", 0, 240);
      const typed = field(form, "charge").trim();
      const charge =
        typed === "" || /^R?\s*0+$/i.test(typed) ? 0 : parseRand(typed);
      if (minutes === null || minutes % 5 !== 0 || charge === null)
        return fail("invalid_input");
      ({ error } = await rpc(db, "set_travel_buffer", {
        p_booking: id,
        p_travel_minutes: minutes,
        p_charge_minor: charge,
      }));
      break;
    }
    case "assign":
    case "unassign": {
      const member = field(form, "member");
      if (!UUID.test(member)) return fail("invalid_input");
      ({ error } = await rpc(
        db,
        intent === "assign" ? "assign_staff" : "unassign_staff",
        { p_booking: id, p_membership: member },
      ));
      break;
    }
    case "move": {
      const starts = parseInstant(form, "starts");
      if (starts === null) return fail("invalid_input");
      ({ error } = await rpc(db, "reschedule_booking", {
        p_booking: id,
        p_new_starts_at: starts,
      }));
      break;
    }
    case "cancel": {
      const reason = parseOptionalText(form, "reason", 200);
      if (reason === false) return fail("invalid_input");
      ({ error } = await rpc(db, "cancel_booking", {
        p_booking: id,
        p_reason: reason,
      }));
      break;
    }
    case "extra": {
      const quote = await rpc<string>(db, "start_change_quote", {
        p_booking: id,
      });
      if (quote.error !== null) return fail(bookingProblem(quote.error));
      return throwRedirect(
        `/my-business/quotes/${String(quote.data)}`,
        signedIn.headers,
      );
    }
    default:
      return fail("invalid_input");
  }
  if (error !== null) return fail(bookingProblem(error));
  return throwRedirect(
    `/my-business/bookings/${id}?done=${intent}`,
    signedIn.headers,
  );
}

export default function ProviderBooking({
  loaderData: b,
  actionData,
}: Route.ComponentProps) {
  const busy = useNavigation().state !== "idle";
  const state = BUSINESS_STATE[b.state];
  const intent = (value: string) => (
    <>
      <CsrfField token={b.csrf} />
      <input type="hidden" name="intent" value={value} />
    </>
  );
  const open = !b.extra && b.state === "confirmed";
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
          For {b.first} ·{" "}
          {b.parent === null ? (
            <a href="/my-business/bookings">All bookings</a>
          ) : (
            <a href={`/my-business/bookings/${b.parent}`}>The main booking</a>
          )}
        </p>
        {actionData?.problem ? (
          <StatusNote tone="err" title="That didn't work.">
            {BOOKING_PROBLEM_TEXT[actionData.problem]}
          </StatusNote>
        ) : b.done ? (
          <StatusNote tone="ok" title={b.done} />
        ) : null}
        <div className="cx-enq-two">
          <div className="cx-card cx-enq-talk">
            <div>
              <StatusLabel tone={state.tone}>{state.label}</StatusLabel>
            </div>
            {b.state === "requested" && !b.extra ? (
              <>
                <h2 className="cx-h3">Can you do this job?</h2>
                <p className="cx-sub">
                  Answer by {b.answerBy}, or the request closes by itself. If
                  you accept, the time is held for 15 minutes while {b.first}{" "}
                  pays.
                </p>
                {b.travel ? (
                  <Form method="post" className="cx-replybox">
                    {intent("travel")}
                    <h3 className="cx-h3">
                      {b.travel.confirmed
                        ? "Travel is confirmed"
                        : "First, confirm the travel"}
                    </h3>
                    <p className="cx-small">
                      We only know the straight-line distance. Allow for the
                      real road and traffic, there and back.
                    </p>
                    <div className="cx-enq-prices">
                      <TextField
                        label="Travel time in minutes"
                        name="minutes"
                        type="number"
                        min={0}
                        max={240}
                        step={5}
                        defaultValue={b.travel.minutes}
                        required
                      />
                      <TextField
                        label="Travel charge in rand"
                        name="charge"
                        inputMode="decimal"
                        placeholder="0"
                        defaultValue={b.travel.charge}
                      />
                    </div>
                    <Button
                      type="submit"
                      variant={b.travel.confirmed ? "outline" : "primary"}
                      size="sm"
                      busy={busy}
                    >
                      {b.travel.confirmed ? "Change travel" : "Confirm travel"}
                    </Button>
                  </Form>
                ) : null}
                <div className="cx-actions">
                  <Form method="post">
                    {intent("accept")}
                    <Button
                      type="submit"
                      variant="primary"
                      busy={busy}
                      disabled={b.travel !== null && !b.travel.confirmed}
                    >
                      Accept
                    </Button>
                  </Form>
                  <Form method="post">
                    {intent("decline")}
                    <Button type="submit" variant="outline" busy={busy}>
                      Decline
                    </Button>
                  </Form>
                </div>
              </>
            ) : null}
            {b.state === "awaiting_payment" ? (
              <p className="cx-sub">
                {b.first} has 15 minutes to pay from the moment you accepted. If
                they don&rsquo;t, the time opens again.
              </p>
            ) : null}
            {b.state === "paid_after_expiry" ? (
              <p className="cx-sub">
                The payment came after the held time ended. {b.first} can pick a
                new time or get the money back.
              </p>
            ) : null}
            {b.state === "cancelled" ? (
              <p className="cx-sub">
                {b.cancelledBy === "customer"
                  ? "The customer cancelled it."
                  : b.cancelledBy === "provider"
                    ? "Your business cancelled it."
                    : "This booking was cancelled."}
              </p>
            ) : null}
            {b.state === "confirmed" && b.started ? (
              <Form method="post" className="cx-replybox">
                {intent("complete")}
                <h2 className="cx-h3">
                  {b.extra ? "Finished the extra work?" : "Finished the job?"}
                </h2>
                {b.extras.length > 0 ? (
                  <p className="cx-small">
                    This also finishes the extra work that is paid.
                  </p>
                ) : null}
                <Button type="submit" variant="primary" busy={busy}>
                  Mark as done
                </Button>
              </Form>
            ) : null}
            {open ? (
              <>
                <section className="cx-replybox" aria-labelledby="team-h">
                  <h2 id="team-h" className="cx-h3">
                    Who does this job
                  </h2>
                  <p className="cx-small">
                    Only the people here can open a mobile job&rsquo;s address.
                  </p>
                  {b.team.map((m) => (
                    <Form key={m.id} method="post" className="cx-actions">
                      {intent(m.on ? "unassign" : "assign")}
                      <input type="hidden" name="member" value={m.id} />
                      <span>{m.name}</span>
                      <Button
                        type="submit"
                        size="sm"
                        variant="outline"
                        busy={busy}
                      >
                        {m.on ? "Take off" : "Add"}
                        <span className="cx-vh"> {m.name}</span>
                      </Button>
                    </Form>
                  ))}
                </section>
                <Form method="post" className="cx-replybox">
                  {intent("extra")}
                  <h2 className="cx-h3">Found more work?</h2>
                  <p className="cx-small">
                    Send a price for it. You only start once {b.first} approves
                    and pays.
                  </p>
                  <Button type="submit" size="sm" variant="outline" busy={busy}>
                    Quote extra work
                  </Button>
                </Form>
              </>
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
                        href={`/my-business/bookings/${x.id}`}
                      >
                        {x.amount} · {x.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            {b.move ? (
              <details className="cx-edit" open={b.move.day !== null}>
                <summary>Move to another time</summary>
                <Form method="get" className="cx-replybox">
                  <TextField
                    label="New day"
                    name="day"
                    type="date"
                    min={b.move.min}
                    max={b.move.max}
                    defaultValue={b.move.day ?? ""}
                    hint="Agree it with the customer first."
                    required
                  />
                  <Button type="submit" size="sm" variant="outline" busy={busy}>
                    Show free times
                  </Button>
                </Form>
                {b.move.day === null ? null : b.move.failed ? (
                  <StatusNote tone="err" title="We couldn't load the times.">
                    Try again in a minute.
                  </StatusNote>
                ) : b.move.slots.length === 0 ? (
                  <StatusNote title={`No free times on ${b.move.dayText}.`}>
                    Pick another day.
                  </StatusNote>
                ) : (
                  <Form method="post" className="cx-replybox">
                    {intent("move")}
                    <fieldset className="cx-slots">
                      <legend>Free times on {b.move.dayText}</legend>
                      {b.move.slots.map((s) => (
                        <label key={s.iso} className="cx-slot">
                          <input
                            type="radio"
                            name="starts"
                            value={s.iso}
                            required
                          />
                          {s.time}
                        </label>
                      ))}
                    </fieldset>
                    <Button
                      type="submit"
                      size="sm"
                      variant="primary"
                      busy={busy}
                    >
                      Move the booking
                    </Button>
                  </Form>
                )}
              </details>
            ) : null}
            {!b.extra &&
            (b.state === "confirmed" || b.state === "awaiting_payment") ? (
              <details className="cx-edit">
                <summary>Cancel this booking</summary>
                <Form method="post" className="cx-replybox">
                  {intent("cancel")}
                  <p className="cx-small">
                    {b.state === "confirmed"
                      ? `${b.first} gets all their money back, extra work included.`
                      : "Nothing has been paid yet, so there is nothing to refund."}
                  </p>
                  <TextField
                    label="Reason (optional)"
                    name="reason"
                    maxLength={200}
                  />
                  <Button type="submit" size="sm" variant="outline" busy={busy}>
                    Yes, cancel it
                  </Button>
                </Form>
              </details>
            ) : null}
          </div>
          <aside className="cx-card cx-enq-facts" aria-labelledby="facts-h">
            <h2 id="facts-h" className="cx-h3">
              The booking
            </h2>
            <dl className="cx-kv">
              {b.facts.flatMap((f) => [
                <dt key={`${f.label}-t`}>{f.label}</dt>,
                <dd key={`${f.label}-d`}>{f.value}</dd>,
              ])}
            </dl>
            {b.note ? (
              <p className="type-body">
                <b>Their note:</b> &ldquo;{b.note}&rdquo;
              </p>
            ) : null}
            {b.trail.length === 0 ? null : (
              <section className="cx-flow" aria-labelledby="trail-h">
                <h2 id="trail-h" className="cx-h3">
                  What happened
                </h2>
                <ol className="mn-trail">
                  {b.trail.map((e, i) => (
                    <li key={String(i)}>
                      <span className="type-body">{e.text}</span>
                      <small className="cx-small">{e.when}</small>
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </aside>
        </div>
      </section>
    </PublicShell>
  );
}
