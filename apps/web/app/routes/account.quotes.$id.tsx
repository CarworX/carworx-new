/**
 * /account/quotes/:id: a quote for this customer. They approve the newest
 * version (picking a time, unless it's extra work on a booked job), or say no.
 * Approving holds the time for 15 minutes for payment.
 */
import { data, Form, useNavigation } from "react-router";

import { field } from "../auth/forms";
import { throwRedirect, throwStatus } from "../auth/http.server";
import { CsrfField } from "../auth/ui";
import { randText } from "../enquiries/view";
import { bookingPage, myQuotes } from "../server/bookings/customer.server";
import {
  BOOKING_PROBLEM_TEXT,
  bookingProblem,
  dayLabel,
  expireDue,
  lastDay,
  lengthText,
  parseDay,
  parseInstant,
  problemStatus,
  rpc,
  startTimes,
  todayLocal,
  UUID,
  when,
  type BookingProblem,
} from "../server/bookings/shared";
import { DayForm, TimeChoice } from "../ui/booking/TimePicker";
import { Button, ButtonLink } from "../ui/Button";
import { StatusNote } from "../ui/Note";
import { PublicShell } from "../ui/public/PublicShell";
import type { Route } from "./+types/account.quotes.$id";

export { privateNoStore as headers } from "../server/bookings/headers";
export const meta: Route.MetaFunction = () => [
  { title: "My quote · CarworX" },
  { name: "robots", content: "noindex" },
];

interface Version {
  id: string;
  version: number;
  lines: { label: string; amount_minor: number }[];
  total_minor: number;
  duration_minutes: number;
  valid_until: string;
  note: string | null;
  state: "issued" | "superseded" | "approved" | "paid" | "expired";
}

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const signedIn = await bookingPage(request, context.security);
  const { id } = params;
  if (!UUID.test(id)) throwStatus(404, signedIn.headers);
  const db = signedIn.supabase;
  await expireDue(db);
  const q = (await myQuotes(signedIn, id))[0];
  if (q === undefined) throwStatus(404, signedIn.headers);
  const versions = await db
    .from("quote_versions")
    .select(
      "id, version, lines, total_minor, duration_minutes, valid_until, note, state",
    )
    .eq("quote_id", id)
    .order("version", { ascending: false })
    .limit(1)
    .overrideTypes<Version[], { merge: false }>();
  if (versions.error !== null) throwStatus(503, signedIn.headers);
  const v = versions.data[0];
  const lapsed =
    v !== undefined &&
    (v.state === "expired" ||
      (v.state === "issued" && Date.parse(v.valid_until) <= Date.now()));
  const canApprove = q.state === "quoted" && v?.state === "issued" && !lapsed;
  const query = new URL(request.url).searchParams;
  const day =
    canApprove && q.parent_id === null ? parseDay(query.get("day")) : null;
  const times =
    day === null || v === undefined
      ? null
      : await startTimes(db, "quote_slots", { p_version: v.id, p_day: day });
  return data(
    {
      csrf: context.security.csrfToken,
      service: q.service,
      business: q.business,
      href: q.address === null ? null : `/business/${q.address}`,
      state: q.state,
      note: q.customer_note,
      parent: q.parent_id,
      booking: q.booking_id,
      canApprove,
      lapsed: lapsed && q.state === "quoted",
      open: q.state === "requested" || q.state === "quoted",
      sent: query.get("done") === "sent",
      version:
        v === undefined
          ? null
          : {
              id: v.id,
              number: v.version,
              lines: v.lines.map((l) => ({
                label: l.label,
                amount: randText(l.amount_minor),
              })),
              total: randText(v.total_minor),
              facts: `${lengthText(v.duration_minutes)} of work · open until ${when(v.valid_until)}`,
              note: v.note,
            },
      pick: {
        min: todayLocal(),
        max: lastDay(),
        day,
        dayText: day === null ? "" : dayLabel(day),
        times,
      },
    },
    { headers: signedIn.headers },
  );
}

export async function action({ request, params, context }: Route.ActionArgs) {
  const signedIn = await bookingPage(request, context.security);
  const { id } = params;
  if (!UUID.test(id)) throwStatus(404, signedIn.headers);
  const q = (await myQuotes(signedIn, id))[0];
  if (q === undefined) throwStatus(404, signedIn.headers);
  const form = await request.formData();
  const fail = (problem: BookingProblem) =>
    data(
      { problem },
      { status: problemStatus(problem), headers: signedIn.headers },
    );
  const db = signedIn.supabase;
  if (field(form, "intent") === "decline") {
    const { error } = await rpc(db, "decline_quote", { p_quote: id });
    if (error !== null) return fail(bookingProblem(error));
    return throwRedirect(`/account/quotes/${id}`, signedIn.headers);
  }
  if (field(form, "intent") !== "approve") return fail("invalid_input");
  // The version on the page, so a newer one is never approved unseen.
  const version = field(form, "version");
  const starts = q.parent_id === null ? parseInstant(form, "starts") : null;
  if (!UUID.test(version) || (q.parent_id === null && starts === null))
    return fail("invalid_input");
  const made = await rpc<string>(db, "approve_quote_version", {
    p_version: version,
    p_starts_at: starts,
  });
  if (made.error !== null) return fail(bookingProblem(made.error));
  return throwRedirect(
    `/account/bookings/${String(made.data)}?done=approve`,
    signedIn.headers,
  );
}

const CLOSED: Record<string, string> = {
  approved: "You approved this quote.",
  paid: "You approved and paid this quote.",
  declined: "You said no to this quote.",
  withdrawn: "The business closed this quote.",
};

export default function MyQuotePage({
  loaderData: q,
  actionData,
}: Route.ComponentProps) {
  const busy = useNavigation().state !== "idle";
  const v = q.version;
  const intent = (value: string) => (
    <>
      <CsrfField token={q.csrf} />
      <input type="hidden" name="intent" value={value} />
    </>
  );
  return (
    <PublicShell signedIn>
      <section
        className="cx-mid cx-flow"
        aria-labelledby="quote-h"
        data-quote-state={q.state}
      >
        <h1 id="quote-h" className="cx-h1">
          {q.parent === null ? "Your quote" : "Quote for extra work"}
        </h1>
        <p className="cx-sub">
          {q.service} with{" "}
          {q.href === null ? q.business : <a href={q.href}>{q.business}</a>} ·{" "}
          {q.parent === null ? (
            <a href="/account/bookings">My bookings</a>
          ) : (
            <a href={`/account/bookings/${q.parent}`}>The main booking</a>
          )}
        </p>
        {actionData?.problem ? (
          <StatusNote tone="err" title="That didn't work.">
            {BOOKING_PROBLEM_TEXT[actionData.problem]}
          </StatusNote>
        ) : q.sent && v === null ? (
          <StatusNote tone="ok" title="Sent. They'll answer with a price.">
            You&rsquo;ll find it under My bookings.
          </StatusNote>
        ) : null}
        {q.note ? (
          <p className="type-body">
            <b>{q.parent === null ? "You asked:" : "The business said:"}</b>{" "}
            &ldquo;{q.note}&rdquo;
          </p>
        ) : null}
        {v === null ? (
          q.open ? (
            <StatusNote title="Waiting for their price.">
              You pay nothing until you approve it.
            </StatusNote>
          ) : null
        ) : (
          <article className="cx-card cx-flow" data-version={v.number}>
            <h2 className="cx-h3">
              {v.number === 1
                ? "The price"
                : `The price, version ${String(v.number)}`}
            </h2>
            <dl className="cx-kv">
              {v.lines.flatMap((l, i) => [
                <dt key={`${String(i)}-t`}>{l.label}</dt>,
                <dd key={`${String(i)}-d`}>{l.amount}</dd>,
              ])}
              <dt>
                <b>Total</b>
              </dt>
              <dd>
                <b>{v.total}</b>
              </dd>
            </dl>
            <p className="cx-small">{v.facts}</p>
            {v.note ? <p className="type-body">{v.note}</p> : null}
          </article>
        )}
        {q.lapsed ? (
          <StatusNote tone="warn" title="This quote has expired.">
            The business can send you a new one.
          </StatusNote>
        ) : null}
        {q.canApprove && v !== null ? (
          <section className="cx-card cx-flow" aria-labelledby="approve-h">
            <h2 id="approve-h" className="cx-h3">
              {q.parent === null
                ? "Happy with it? Pick a time"
                : "Happy with it?"}
            </h2>
            <p className="cx-small">
              {q.parent === null
                ? "The time is held for 15 minutes while you pay."
                : "They start on it once you've paid. You have 15 minutes to pay."}
            </p>
            {q.parent === null ? (
              <>
                <DayForm pick={q.pick} busy={busy} />
                <Form method="post" className="cx-flow" key={q.pick.day}>
                  {intent("approve")}
                  <input type="hidden" name="version" value={v.id} />
                  <TimeChoice pick={q.pick} name="starts">
                    <div>
                      <Button type="submit" variant="primary" busy={busy}>
                        Approve {v.total}
                      </Button>
                    </div>
                  </TimeChoice>
                </Form>
              </>
            ) : (
              <Form method="post">
                {intent("approve")}
                <input type="hidden" name="version" value={v.id} />
                <Button type="submit" variant="primary" busy={busy}>
                  Approve {v.total}
                </Button>
              </Form>
            )}
          </section>
        ) : null}
        {q.open ? (
          <details className="cx-edit">
            <summary>
              {v === null ? "Take back this request" : "Say no to this quote"}
            </summary>
            <Form method="post" className="cx-replybox">
              {intent("decline")}
              <p className="cx-small">Nothing has been paid.</p>
              <Button type="submit" size="sm" variant="outline" busy={busy}>
                {v === null ? "Yes, take it back" : "No, thank you"}
              </Button>
            </Form>
          </details>
        ) : (
          <>
            <StatusNote title={CLOSED[q.state] ?? "This quote is closed."} />
            {q.booking !== null &&
            (q.state === "approved" || q.state === "paid") ? (
              <div>
                <ButtonLink
                  href={`/account/bookings/${q.booking}`}
                  variant="primary"
                  size="sm"
                >
                  Open the booking
                </ButtonLink>
              </div>
            ) : null}
          </>
        )}
      </section>
    </PublicShell>
  );
}
