/**
 * /my-business/quotes/:id: an owner or manager writes a priced quote. Each
 * one sent is a new version that never changes; sending again replaces the
 * last one and gives back any unpaid time held on it.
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
import {
  BOOKING_PROBLEM_TEXT,
  bookingProblem,
  expireDue,
  lengthText,
  parseIntIn,
  parseOptionalText,
  parseText,
  problemStatus,
  rpc,
  UUID,
  when,
  type BookingProblem,
} from "../server/bookings/shared";
import { Button } from "../ui/Button";
import { StatusLabel, type Tone } from "../ui/Chip";
import { TextField } from "../ui/Field";
import { StatusNote } from "../ui/Note";
import { PublicShell } from "../ui/public/PublicShell";
import type { Route } from "./+types/provider.quotes.$id";

export { privateNoStore as headers } from "../server/bookings/headers";
export const meta: Route.MetaFunction = () => [
  { title: "Quote · CarworX" },
  { name: "robots", content: "noindex" },
];

const LINES = 6;

interface Quote {
  id: string;
  organisation_id: string;
  customer_id: string | null;
  state: string;
  customer_note: string | null;
  enquiry_id: string | null;
  parent_booking_id: string | null;
  service_offers: { name: string; duration_minutes: number } | null;
}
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

const VERSION_STATE: Record<Version["state"], { tone: Tone; label: string }> = {
  issued: { tone: "warn", label: "Waiting for the customer" },
  superseded: { tone: "info", label: "Replaced" },
  approved: { tone: "ok", label: "Approved, not paid yet" },
  paid: { tone: "ok", label: "Paid" },
  expired: { tone: "err", label: "Expired" },
};

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const signedIn = await bookingPage(request, context.security);
  const { id } = params;
  if (!UUID.test(id)) throwStatus(404, signedIn.headers);
  const db = signedIn.supabase;
  await expireDue(db);
  const { orgs, needsMfa } = await managedBusinesses(signedIn);
  const [quote, versions] = await Promise.all([
    db
      .from("quotes")
      .select(
        "id, organisation_id, customer_id, state, customer_note, enquiry_id, parent_booking_id, service_offers(name, duration_minutes)",
      )
      .eq("id", id)
      .in("organisation_id", orgs)
      .maybeSingle()
      .overrideTypes<Quote, { merge: false }>(),
    db
      .from("quote_versions")
      .select(
        "id, version, lines, total_minor, duration_minutes, valid_until, note, state",
      )
      .eq("quote_id", id)
      .in("organisation_id", orgs)
      .order("version", { ascending: false })
      .overrideTypes<Version[], { merge: false }>(),
  ]);
  if (quote.error !== null || versions.error !== null)
    throwStatus(503, signedIn.headers);
  const q = quote.data;
  if (q === null)
    return hiddenOrMissing(signedIn, needsMfa, `/my-business/quotes/${id}`);
  const who = customerOf(
    await customerNames(signedIn, [q.organisation_id]),
    q.customer_id,
  );
  const now = Date.now();
  const latest = versions.data[0];
  return data(
    {
      csrf: context.security.csrfToken,
      service: q.service_offers?.name ?? "Service",
      first: who.first,
      parent: q.parent_booking_id,
      note: q.customer_note,
      enquiry: q.enquiry_id,
      state: q.state,
      open: ["requested", "quoted", "approved"].includes(q.state),
      sent: new URL(request.url).searchParams.has("sent"),
      versions: versions.data.map((v) => {
        const lapsed = v.state === "issued" && Date.parse(v.valid_until) <= now;
        return {
          id: v.id,
          version: v.version,
          state: VERSION_STATE[lapsed ? "expired" : v.state],
          lines: v.lines.map((l) => ({
            label: l.label,
            amount: randText(l.amount_minor),
          })),
          total: randText(v.total_minor),
          facts: `${lengthText(v.duration_minutes)} of work · open until ${when(v.valid_until)}`,
          note: v.note,
        };
      }),
      start: {
        lines: Array.from({ length: LINES }, (_, i) => {
          const line = latest?.lines[i];
          return line === undefined
            ? { label: "", amount: "" }
            : {
                label: line.label,
                amount: (line.amount_minor / 100).toFixed(2),
              };
        }),
        duration: String(
          latest?.duration_minutes ?? q.service_offers?.duration_minutes ?? 60,
        ),
      },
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
  if (field(form, "intent") === "decline") {
    const { error } = await rpc(signedIn.supabase, "decline_quote", {
      p_quote: id,
    });
    if (error !== null) return fail(bookingProblem(error));
    return throwRedirect(`/my-business/quotes/${id}`, signedIn.headers);
  }
  const lines: { label: string; amount_minor: number }[] = [];
  for (let i = 0; i < LINES; i++) {
    const n = String(i);
    const amount = field(form, `amount-${n}`).trim();
    if (field(form, `label-${n}`).trim() === "" && amount === "") continue;
    const label = parseText(form, `label-${n}`, 2, 80);
    const cents = parseRand(amount);
    if (label === null || cents === null) return fail("invalid_input");
    lines.push({ label, amount_minor: cents });
  }
  const duration = parseIntIn(form, "duration", 15, 1440);
  const days = parseIntIn(form, "days", 1, 30);
  const note = parseOptionalText(form, "note", 1000);
  if (
    lines.length === 0 ||
    duration === null ||
    duration % 15 !== 0 ||
    days === null ||
    note === false
  )
    return fail("invalid_input");
  const { error } = await rpc(signedIn.supabase, "issue_quote_version", {
    p_quote: id,
    p_lines: lines,
    p_duration: duration,
    p_valid_days: days,
    p_note: note,
  });
  if (error !== null) return fail(bookingProblem(error));
  return throwRedirect(`/my-business/quotes/${id}?sent=1`, signedIn.headers);
}

const CLOSED: Record<string, string> = {
  paid: "This quote is paid. You can find the job under Coming up.",
  withdrawn: "Your business turned this request down.",
  declined: "The customer said no to this quote.",
};

export default function ProviderQuote({
  loaderData: q,
  actionData,
}: Route.ComponentProps) {
  const busy = useNavigation().state !== "idle";
  const first = q.versions.length === 0;
  return (
    <PublicShell signedIn>
      <section
        className="cx-mid cx-flow"
        aria-labelledby="quote-h"
        data-quote-state={q.state}
      >
        <h1 id="quote-h" className="cx-h1">
          {q.parent === null ? "Quote" : "Quote extra work"}
        </h1>
        <p className="cx-sub">
          {q.service} for {q.first} ·{" "}
          {q.parent === null ? (
            q.enquiry === null ? (
              <a href="/my-business/bookings?tab=quotes">All quotes</a>
            ) : (
              <a href={`/my-business/enquiries/${q.enquiry}`}>Their enquiry</a>
            )
          ) : (
            <a href={`/my-business/bookings/${q.parent}`}>The main booking</a>
          )}
        </p>
        {actionData?.problem ? (
          <StatusNote tone="err" title="That didn't send.">
            {BOOKING_PROBLEM_TEXT[actionData.problem]}
          </StatusNote>
        ) : q.sent ? (
          <StatusNote tone="ok" title="Quote sent.">
            {q.first} can now approve it and pay.
          </StatusNote>
        ) : null}
        {q.note ? (
          <p className="type-body">
            <b>Their note:</b> &ldquo;{q.note}&rdquo;
          </p>
        ) : null}
        {q.versions.map((v) => (
          <article
            key={v.id}
            className="cx-card cx-flow"
            data-version={v.version}
          >
            <div className="cx-actions">
              <h2 className="cx-h3">Version {v.version}</h2>
              <StatusLabel tone={v.state.tone}>{v.state.label}</StatusLabel>
            </div>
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
        ))}
        {q.open ? (
          <Form method="post" className="cx-card cx-flow">
            <CsrfField token={q.csrf} />
            <h2 className="cx-h3">
              {first ? "Write your quote" : "Send a new version"}
            </h2>
            <p className="cx-small">
              {first
                ? "One line for each part of the work. We add up the total."
                : "It replaces the last one. If they had approved that one but not paid, they approve again."}
            </p>
            {q.start.lines.map((l, i) => (
              <div key={i} className="cx-enq-prices">
                <TextField
                  label={`Line ${String(i + 1)}`}
                  name={`label-${String(i)}`}
                  maxLength={80}
                  defaultValue={l.label}
                  required={i === 0}
                />
                <TextField
                  label={`Line ${String(i + 1)} amount in rand`}
                  name={`amount-${String(i)}`}
                  inputMode="decimal"
                  defaultValue={l.amount}
                  required={i === 0}
                />
              </div>
            ))}
            <div className="cx-enq-prices">
              <TextField
                label="Minutes it takes"
                name="duration"
                type="number"
                min={15}
                max={1440}
                step={15}
                defaultValue={q.start.duration}
                required
              />
              <TextField
                label="Days they have to approve"
                name="days"
                type="number"
                min={1}
                max={30}
                defaultValue="7"
                required
              />
            </div>
            <TextField
              label={`Note to ${q.first} (optional)`}
              name="note"
              maxLength={1000}
            />
            <div>
              <Button type="submit" variant="primary" busy={busy}>
                Send quote
              </Button>
            </div>
          </Form>
        ) : (
          <StatusNote title={CLOSED[q.state] ?? "This quote is closed."} />
        )}
        {/* A draft from an enquiry isn't a request: the customer never saw it. */}
        {(q.state === "requested" && q.enquiry === null) ||
        q.state === "quoted" ? (
          <details className="cx-edit">
            <summary>
              {first ? "Turn this request down" : "Withdraw this quote"}
            </summary>
            <Form method="post" className="cx-flow">
              <CsrfField token={q.csrf} />
              <input type="hidden" name="intent" value="decline" />
              <p className="cx-small">
                {q.first} will see that you can&rsquo;t help with this one.
              </p>
              <Button type="submit" variant="outline" size="sm" busy={busy}>
                Yes, close it
              </Button>
            </Form>
          </details>
        ) : null}
      </section>
    </PublicShell>
  );
}
