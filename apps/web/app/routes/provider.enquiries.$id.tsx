/**
 * /my-business/enquiries/:id: one conversation, and the business's reply to it
 * (D-103). The reply and close RPCs check the role, two-step sign-in, the
 * state and the daily limit again; this page only words the outcome.
 */
import { data, Form, useNavigation } from "react-router";

import { field } from "../auth/forms";
import { throwRedirect, throwStatus } from "../auth/http.server";
import { requireSignedIn, type SignedIn } from "../auth/session.server";
import { CsrfField } from "../auth/ui";
import { enquiryBusinesses } from "../enquiries/businesses.server";
import { Messages } from "../enquiries/Messages";
import {
  parseRand,
  priceText,
  senderOf,
  serviceText,
  timingText,
  whenText,
} from "../enquiries/view";
import { bookingsOpen } from "../server/bookings/open";
import { UUID } from "../server/providers/forms";
import { Button, ButtonLink } from "../ui/Button";
import { PickChips } from "../ui/Choice";
import { TextField } from "../ui/Field";
import { StatusNote } from "../ui/Note";
import { PublicShell } from "../ui/public/PublicShell";
import type { Route } from "./+types/provider.enquiries.$id";

export const meta: Route.MetaFunction = () => [
  { title: "Enquiry · CarworX" },
  { name: "robots", content: "noindex" },
];

const REPLY_MIN = 2;
const REPLY_MAX = 1000;
/** Far more than a conversation needs; the newest are kept if it is passed. */
const MESSAGES_MAX = 200;

const KINDS = [
  { value: "price_range", label: "A price range" },
  { value: "message", label: "A question" },
  { value: "decline", label: "We can't help" },
] as const;

interface Row {
  id: string;
  listing_public_id: string;
  sender_name: string;
  service_slug: string | null;
  car: string | null;
  timing: string | null;
  message: string;
  state: "business" | "customer" | "closed";
  closed_by: "customer" | "business" | null;
  created_at: string;
}
interface Message {
  id: string;
  side: "customer" | "business";
  kind: "message" | "price_range" | "decline";
  body: string;
  price_from_cents: number | null;
  price_to_cents: number | null;
  created_at: string;
}

/** The formal quote for this enquiry, or the services one can be started for. */
async function formalQuote(
  db: SignedIn["supabase"],
  enquiry: { id: string; listing_public_id: string; state: string },
) {
  const [quote, offers] = await Promise.all([
    db
      .from("quotes")
      .select("id, state")
      .eq("enquiry_id", enquiry.id)
      .maybeSingle()
      .overrideTypes<{ id: string; state: string }, { merge: false }>(),
    db
      .from("service_offers")
      .select("id, name")
      .eq("listing_public_id", enquiry.listing_public_id)
      .eq("pricing", "quote")
      .eq("active", true)
      .order("name")
      .limit(50)
      .overrideTypes<{ id: string; name: string }[], { merge: false }>(),
  ]);
  if (quote.error !== null || offers.error !== null) return null;
  if (quote.data !== null)
    return {
      id: quote.data.id,
      sent: quote.data.state !== "requested",
      offers: [],
    };
  return enquiry.state === "closed"
    ? null
    : { id: null, sent: false, offers: offers.data };
}

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const signedIn = await requireSignedIn(request, context.security);
  const db = signedIn.supabase;
  const id = params.id;
  if (!UUID.test(id)) throwStatus(404, signedIn.headers);
  const mine = await enquiryBusinesses(db);
  if (mine === null) throwStatus(503, signedIn.headers);
  // Only as this business: an admin's wider read has no place on this page.
  const found = await db
    .from("enquiries")
    .select(
      "id, listing_public_id, sender_name, service_slug, car, timing, message, state, closed_by, created_at",
    )
    .eq("id", id)
    .in("organisation_id", mine.orgs)
    .maybeSingle()
    .overrideTypes<Row, { merge: false }>();
  if (found.error !== null) throwStatus(503, signedIn.headers);
  const enquiry = found.data;
  if (enquiry === null) {
    // Their business may hide it until they finish two-step sign-in.
    if (mine.needsMfa)
      throwRedirect(
        `/sign-in/security-code?returnTo=${encodeURIComponent(`/my-business/enquiries/${id}`)}`,
        signedIn.headers,
      );
    throwStatus(404, signedIn.headers);
  }
  const [messages, listing] = await Promise.all([
    db
      .from("enquiry_messages")
      .select(
        "id, side, kind, body, price_from_cents, price_to_cents, created_at",
      )
      .eq("enquiry_id", id)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(MESSAGES_MAX)
      .overrideTypes<Message[], { merge: false }>(),
    db
      .from("listings")
      .select("display_name")
      .eq("public_id", enquiry.listing_public_id)
      .maybeSingle()
      .overrideTypes<{ display_name: string }, { merge: false }>(),
  ]);
  if (messages.error !== null) throwStatus(503, signedIn.headers);
  const formal = bookingsOpen(context.security.config)
    ? await formalQuote(db, enquiry)
    : null;
  const now = Date.now();
  const sender = senderOf(enquiry.sender_name);
  const service = serviceText(enquiry.service_slug);
  const facts: { label: string; value: string }[] = [];
  for (const [label, value] of [
    ["Service", service],
    ["Car", enquiry.car],
    ["When", timingText(enquiry.timing)],
    ["Listing", listing.data?.display_name ?? null],
  ] as const)
    if (value !== null) facts.push({ label, value });
  const sent = new URL(request.url).searchParams.get("sent");
  return data(
    {
      csrf: context.security.csrfToken,
      id: enquiry.id,
      name: sender.short,
      first: sender.first,
      label: sender.label,
      service,
      received: whenText(enquiry.created_at, now),
      message: enquiry.message,
      state: enquiry.state,
      closedBy: enquiry.closed_by,
      messages: messages.data.reverse().map((m) => ({
        id: m.id,
        mine: m.side === "business",
        kind: m.kind,
        body: m.body,
        price: priceText(m),
        when: whenText(m.created_at, now),
      })),
      facts,
      formal,
      justSent: sent === "1",
    },
    { headers: signedIn.headers },
  );
}

/** The RPCs' error names, in plain words. */
function failureText(error: { code?: string; message?: string }): {
  problem: string;
  status: 403 | 409 | 503;
} {
  switch (error.message) {
    case "enquiry_closed":
      return { problem: "This enquiry is already closed.", status: 409 };
    case "sender_unavailable":
      return {
        problem:
          "This person doesn't have a CarworX account, so a reply can't reach them. You can close the enquiry.",
        status: 409,
      };
    case "offer_unavailable":
      return {
        problem: "That service can't be quoted right now. Check your services.",
        status: 409,
      };
    case "mobile_quote_unavailable":
      return {
        problem:
          "Formal quotes aren't available for businesses that only travel to the customer. Reply with a price range instead.",
        status: 409,
      };
    case "too_many_requests":
      return {
        problem:
          "This customer already has 10 quotes waiting. Try again later.",
        status: 409,
      };
    case "too_many_messages":
      return {
        problem:
          "You've sent 20 messages here in the last day. Try again tomorrow.",
        status: 409,
      };
    case "mfa_required":
      return {
        problem:
          "This business needs two-step sign-in. Finish it, then try again.",
        status: 403,
      };
  }
  if (error.code === "42501")
    return {
      problem: "Only the business's owners and managers can do that.",
      status: 403,
    };
  if (error.code === "22023")
    return {
      problem: "Check your message and prices, then send it again.",
      status: 409,
    };
  return {
    problem: "We couldn't do that. Please try again.",
    status: 503,
  };
}

interface Errors {
  kind?: string;
  from?: string;
  to?: string;
  body?: string;
}

export async function action({ request, params, context }: Route.ActionArgs) {
  const signedIn = await requireSignedIn(request, context.security);
  const id = params.id;
  if (!UUID.test(id)) throwStatus(404, signedIn.headers);
  const form = await request.formData();
  const values = {
    kind: field(form, "kind"),
    from: field(form, "from"),
    to: field(form, "to"),
    // Browsers send line breaks as CRLF; count each once, as they do.
    body: field(form, "body").replace(/\r\n?/g, "\n").trim(),
  };
  const refuse = (
    status: number,
    problem: string | null,
    errors: Errors = {},
  ) => data({ problem, errors, values }, { status, headers: signedIn.headers });

  const intent = field(form, "intent");
  if (intent === "close") {
    const closed = await signedIn.supabase.rpc("close_enquiry", {
      p_enquiry: id,
      p_side: "business",
    });
    if (closed.error !== null) {
      const { problem, status } = failureText(closed.error);
      return refuse(status, problem);
    }
    throwRedirect(`/my-business/enquiries/${id}`, signedIn.headers);
  }
  if (intent === "quote") {
    const offer = field(form, "offer");
    if (!bookingsOpen(context.security.config) || !UUID.test(offer))
      return refuse(400, "Choose the service to quote for.");
    const started = await signedIn.supabase.rpc("quote_from_enquiry", {
      p_enquiry: id,
      p_offer: offer,
    });
    if (started.error !== null) {
      const { problem, status } = failureText(started.error);
      return refuse(status, problem);
    }
    throwRedirect(
      `/my-business/quotes/${String(started.data)}`,
      signedIn.headers,
    );
  }
  if (intent !== "reply")
    return refuse(400, "We couldn't do that. Please try again.");

  const errors: Errors = {};
  const kind = KINDS.find((k) => k.value === values.kind)?.value;
  if (kind === undefined) errors.kind = "Choose how you want to reply.";
  if (values.body.length < REPLY_MIN || values.body.length > REPLY_MAX)
    errors.body = `Write ${String(REPLY_MIN)} to ${String(REPLY_MAX)} characters.`;
  let from: number | null = null;
  let to: number | null = null;
  if (kind === "price_range") {
    from = parseRand(values.from);
    to = parseRand(values.to);
    if (from === null) errors.from = "Enter an amount in rand, like 850.";
    if (to === null) errors.to = "Enter an amount in rand, like 1400.";
    else if (from !== null && to < from)
      errors.to = "This should be the same as the first amount, or more.";
  }
  if (Object.keys(errors).length > 0) return refuse(400, null, errors);

  const saved = await signedIn.supabase.rpc("enquiry_business_reply", {
    p_enquiry: id,
    p_kind: kind,
    p_body: values.body,
    p_from_cents: from,
    p_to_cents: to,
  });
  if (saved.error !== null) {
    const { problem, status } = failureText(saved.error);
    return refuse(status, problem);
  }
  throwRedirect(`/my-business/enquiries/${id}?sent=1`, signedIn.headers);
}

export function headers({ loaderHeaders, actionHeaders }: Route.HeadersArgs) {
  const headers = new Headers(loaderHeaders);
  for (const cookie of actionHeaders.getSetCookie())
    headers.append("Set-Cookie", cookie);
  headers.set("Cache-Control", "private, no-store");
  return headers;
}

/** The step after an estimate: exact prices the customer can approve and pay. */
function FormalQuote({
  formal,
  csrf,
  busy,
}: {
  formal: {
    id: string | null;
    sent: boolean;
    offers: { id: string; name: string }[];
  };
  csrf: string;
  busy: boolean;
}) {
  return (
    <section className="cx-flow" aria-labelledby="formal-h">
      <h2 id="formal-h" className="cx-h3">
        Formal quote
      </h2>
      {formal.id !== null ? (
        <div>
          <ButtonLink
            href={`/my-business/quotes/${formal.id}`}
            variant="outline"
            size="sm"
          >
            {formal.sent ? "Open the quote" : "Finish the quote"}
          </ButtonLink>
        </div>
      ) : formal.offers.length === 0 ? (
        <p className="cx-small">
          To send exact prices the customer can approve, first{" "}
          <a className="cx-tlink" href="/my-business/bookings/setup">
            add a service priced by quote
          </a>
          .
        </p>
      ) : (
        <Form method="post" className="cx-replybox">
          <CsrfField token={csrf} />
          <input type="hidden" name="intent" value="quote" />
          <p className="cx-small">
            Exact prices the customer can approve, then book and pay.
          </p>
          <div className="cx-field">
            <label htmlFor="formal-offer">Service</label>
            <select id="formal-offer" name="offer" className="cx-input wide">
              {formal.offers.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </div>
          <Button type="submit" variant="outline" size="sm" busy={busy}>
            Start a formal quote
          </Button>
        </Form>
      )}
    </section>
  );
}

export default function ProviderEnquiry({
  loaderData: e,
  actionData,
}: Route.ComponentProps) {
  const busy = useNavigation().state !== "idle";
  const errors: Errors = actionData?.errors ?? {};
  const values = actionData?.values;
  const closed = e.state === "closed";
  return (
    <PublicShell signedIn>
      <section className="cx-enq cx-flow" aria-labelledby="enquiry-h">
        <h1 id="enquiry-h" className="cx-h1">
          {closed ? `Enquiry from ${e.first}` : `Reply to ${e.first}`}
        </h1>
        <p className="cx-sub">
          {e.service === null ? "Received" : `${e.service} · received`}{" "}
          {e.received} · <a href="/my-business/enquiries">All enquiries</a>
        </p>
        {actionData?.problem ? (
          <StatusNote tone="err" title="That didn't work.">
            {actionData.problem}
          </StatusNote>
        ) : e.justSent && e.state === "customer" ? (
          <StatusNote tone="ok" title="Your reply is sent.">
            It&rsquo;s {e.first}&rsquo;s turn now. You can still add to it.
          </StatusNote>
        ) : null}
        {closed ? (
          <StatusNote title="This enquiry is closed.">
            {e.closedBy === "business"
              ? "Your business closed it."
              : "The customer closed it."}
          </StatusNote>
        ) : null}
        <div className="cx-enq-two">
          <div className="cx-card cx-enq-talk">
            <Messages
              them={e.label}
              priceNote="An estimate. The final price comes after you see the car."
              opening={{ body: e.message, mine: false, when: e.received }}
              messages={e.messages}
            />
            {closed ? null : (
              <>
                {/* A sent reply starts a new, empty form. */}
                <Form
                  method="post"
                  className="cx-replybox cx-enq-reply"
                  key={e.messages.length}
                >
                  <CsrfField token={e.csrf} />
                  <input type="hidden" name="intent" value="reply" />
                  <PickChips
                    legend="Reply with"
                    name="kind"
                    options={KINDS}
                    defaultValue={values?.kind ?? "price_range"}
                    error={errors.kind}
                    required
                  />
                  <div className="cx-enq-prices">
                    <TextField
                      label="From"
                      name="from"
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="R 850"
                      maxLength={16}
                      defaultValue={values?.from}
                      error={errors.from}
                    />
                    <TextField
                      label="To"
                      name="to"
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="R 1 400"
                      maxLength={16}
                      defaultValue={values?.to}
                      error={errors.to}
                    />
                  </div>
                  <div className="cx-field">
                    <label htmlFor="reply-body">Your message</label>
                    <textarea
                      id="reply-body"
                      className="cx-input wide"
                      name="body"
                      required
                      minLength={REPLY_MIN}
                      maxLength={REPLY_MAX}
                      rows={4}
                      defaultValue={values?.body}
                      aria-describedby={
                        errors.body ? "reply-hint reply-err" : "reply-hint"
                      }
                      {...(errors.body ? { "aria-invalid": true } : {})}
                    />
                    <span id="reply-hint" className="hint">
                      <span className="for-price">
                        Shown as an estimate, not a final quote.
                      </span>
                      <span className="for-decline">
                        This closes the enquiry. A short reason helps them look
                        elsewhere.
                      </span>
                    </span>
                    {errors.body ? (
                      <span id="reply-err" className="error" role="alert">
                        {errors.body}
                      </span>
                    ) : null}
                  </div>
                  <Button type="submit" variant="primary" busy={busy}>
                    Send reply
                  </Button>
                </Form>
                <details className="cx-edit">
                  <summary>Close enquiry</summary>
                  <Form method="post" className="cx-replybox">
                    <CsrfField token={e.csrf} />
                    <input type="hidden" name="intent" value="close" />
                    <p className="cx-small">
                      Nobody can add to it afterwards, and it can&rsquo;t be
                      opened again.
                    </p>
                    <Button
                      type="submit"
                      variant="outline"
                      size="sm"
                      busy={busy}
                    >
                      Yes, close it
                    </Button>
                  </Form>
                </details>
              </>
            )}
          </div>
          <aside className="cx-card cx-enq-facts" aria-labelledby="facts-h">
            <h2 id="facts-h" className="cx-h3">
              What they told you
            </h2>
            <dl className="cx-kv">
              {e.facts.flatMap((f) => [
                <dt key={`${f.label}-t`}>{f.label}</dt>,
                <dd key={`${f.label}-d`}>{f.value}</dd>,
              ])}
            </dl>
            <p className="cx-small">
              Their email stays private. We send them your reply.
            </p>
            {e.formal === null ? null : (
              <FormalQuote formal={e.formal} csrf={e.csrf} busy={busy} />
            )}
          </aside>
        </div>
      </section>
    </PublicShell>
  );
}
