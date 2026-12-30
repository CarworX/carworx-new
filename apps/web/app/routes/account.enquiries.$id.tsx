/**
 * /account/enquiries/:id: the customer's side of one conversation (approved
 * screen 4, D-103). The RPCs check the sender, the state and the daily limit
 * again; this page only words the outcome.
 */
import { data, Form, useNavigation } from "react-router";

import { field } from "../auth/forms";
import { throwRedirect, throwStatus } from "../auth/http.server";
import { requireSignedIn } from "../auth/session.server";
import { CsrfField } from "../auth/ui";
import { Messages, type MessageView } from "../enquiries/Messages";
import { myEnquiries } from "../enquiries/mine.server";
import { Steps, type Step } from "../enquiries/Steps";
import { priceText, whenText } from "../enquiries/view";
import { UUID } from "../server/providers/forms";
import { Button, ButtonLink } from "../ui/Button";
import { Crumbs } from "../ui/Crumbs";
import { StatusNote } from "../ui/Note";
import { PublicShell } from "../ui/public/PublicShell";
import type { Route } from "./+types/account.enquiries.$id";

export const meta: Route.MetaFunction = () => [
  { title: "My enquiry · CarworX" },
  { name: "robots", content: "noindex" },
];

const BODY_MIN = 2;
const BODY_MAX = 1000;
/** Far more than a conversation needs; the newest are kept if it is passed. */
const MESSAGES_MAX = 200;

interface Row {
  id: string;
  side: "customer" | "business";
  kind: MessageView["kind"];
  body: string;
  price_from_cents: number | null;
  price_to_cents: number | null;
  created_at: string;
}

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const signedIn = await requireSignedIn(request, context.security);
  const db = signedIn.supabase;
  const id = params.id;
  if (!UUID.test(id)) throwStatus(404, signedIn.headers);
  // Whose enquiry it is comes first: a business member could read the
  // messages of one sent to them, but not on this page.
  const found = await myEnquiries(db, { id });
  if (found === null) throwStatus(503, signedIn.headers);
  const enquiry = found[0];
  if (enquiry === undefined) throwStatus(404, signedIn.headers);
  const messages = await db
    .from("enquiry_messages")
    .select(
      "id, side, kind, body, price_from_cents, price_to_cents, created_at",
    )
    .eq("enquiry_id", id)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(MESSAGES_MAX)
    .overrideTypes<Row[], { merge: false }>();
  if (messages.error !== null) throwStatus(503, signedIn.headers);
  const now = Date.now();
  const talk = messages.data.reverse();
  const answer = talk.find((m) => m.side === "business");
  return data(
    {
      csrf: context.security.csrfToken,
      listing: enquiry.listing_public_id,
      business: enquiry.listing_name,
      facts: [enquiry.service_name, enquiry.car]
        .filter((fact) => fact !== null)
        .join(" · "),
      message: enquiry.message,
      sent: whenText(enquiry.created_at, now),
      answered: answer === undefined ? null : whenText(answer.created_at, now),
      state: enquiry.state,
      closedBy: enquiry.closed_by,
      declined: enquiry.last_kind === "decline",
      messages: talk.map((m) => ({
        id: m.id,
        mine: m.side === "customer",
        kind: m.kind,
        body: m.body,
        price: priceText(m),
        when: whenText(m.created_at, now),
      })),
      justSent: new URL(request.url).searchParams.get("sent") === "1",
    },
    { headers: signedIn.headers },
  );
}

/** The RPCs' error names, in plain words. */
function failureText(error: { code?: string; message?: string }): {
  problem: string;
  status: 400 | 403 | 409 | 503;
} {
  if (error.message === "enquiry_closed")
    return { problem: "This enquiry is already closed.", status: 409 };
  if (error.message === "too_many_messages")
    return {
      problem:
        "You've sent 20 messages here in the last day. Try again tomorrow.",
      status: 409,
    };
  if (error.code === "42501")
    return { problem: "You can't add to this enquiry.", status: 403 };
  if (error.code === "22023")
    return { problem: "Check your message, then send it again.", status: 400 };
  return { problem: "We couldn't do that. Please try again.", status: 503 };
}

export async function action({ request, params, context }: Route.ActionArgs) {
  const signedIn = await requireSignedIn(request, context.security);
  const id = params.id;
  if (!UUID.test(id)) throwStatus(404, signedIn.headers);
  const form = await request.formData();
  // Browsers send line breaks as CRLF; count each once, as they do.
  const body = field(form, "body").replace(/\r\n?/g, "\n").trim();
  const refuse = (
    status: number,
    problem: string | null,
    error: string | null = null,
  ) => data({ problem, error, body }, { status, headers: signedIn.headers });
  const intent = field(form, "intent");
  if (intent === "close") {
    const closed = await signedIn.supabase.rpc("close_enquiry", {
      p_enquiry: id,
      p_side: "customer",
    });
    if (closed.error !== null) {
      const { problem, status } = failureText(closed.error);
      return refuse(status, problem);
    }
    throwRedirect(`/account/enquiries/${id}`, signedIn.headers);
  }
  if (intent !== "reply")
    return refuse(400, "We couldn't do that. Please try again.");
  if (body.length < BODY_MIN || body.length > BODY_MAX)
    return refuse(
      400,
      null,
      `Write ${String(BODY_MIN)} to ${String(BODY_MAX)} characters.`,
    );
  const saved = await signedIn.supabase.rpc("enquiry_customer_reply", {
    p_enquiry: id,
    p_body: body,
  });
  if (saved.error !== null) {
    const { problem, status } = failureText(saved.error);
    return refuse(status, problem);
  }
  throwRedirect(`/account/enquiries/${id}?sent=1`, signedIn.headers);
}

export function headers({ loaderHeaders, actionHeaders }: Route.HeadersArgs) {
  const headers = new Headers(loaderHeaders);
  for (const cookie of actionHeaders.getSetCookie())
    headers.append("Set-Cookie", cookie);
  headers.set("Cache-Control", "private, no-store");
  return headers;
}

export default function MyEnquiryPage({
  loaderData: e,
  actionData,
}: Route.ComponentProps) {
  const busy = useNavigation().state !== "idle";
  const closed = e.state === "closed";
  const answered = e.answered !== null;
  const steps: Step[] = [
    { title: "Enquiry sent", note: e.sent, state: "done" },
    answered
      ? { title: "Business replied", note: e.answered ?? "", state: "done" }
      : {
          title: `${e.business} replies`,
          note: "With a price range or a question",
          state: closed ? "next" : "now",
        },
    {
      title: "You decide",
      note: "Visit, ask more, or close",
      // Only the customer closing it is the customer deciding.
      state: closed
        ? e.closedBy === "customer"
          ? "done"
          : "next"
        : answered
          ? "now"
          : "next",
    },
    { title: "Leave a review", note: "After your visit", state: "next" },
  ];
  return (
    <PublicShell>
      <section className="cx-enq cx-flow" aria-labelledby="mine-h">
        <Crumbs
          items={[
            { label: "My enquiries", href: "/account/enquiries" },
            { label: e.business },
          ]}
        />
        <h1 id="mine-h" className="cx-h1">
          {e.state === "customer"
            ? `${e.business} replied`
            : `Your enquiry to ${e.business}`}
        </h1>
        {e.facts === "" ? null : <p className="cx-sub">{e.facts}</p>}
        {actionData?.problem ? (
          <StatusNote tone="err" title="That didn't work.">
            {actionData.problem}
          </StatusNote>
        ) : e.justSent && e.state === "business" ? (
          <StatusNote tone="ok" title="Your message is sent.">
            It&rsquo;s {e.business}&rsquo;s turn now. You can still add to it.
          </StatusNote>
        ) : null}
        {closed ? (
          <StatusNote
            title={
              e.declined
                ? `${e.business} can't help with this one.`
                : "This enquiry is closed."
            }
          >
            {e.closedBy === "customer"
              ? "You closed it."
              : e.declined
                ? "Try another business near you."
                : `${e.business} closed it.`}
          </StatusNote>
        ) : null}
        <div className="cx-enq-two">
          <div className="cx-card cx-enq-talk">
            <Messages
              them={e.business}
              priceNote="An estimate. The final price comes after they see the car."
              opening={{ body: e.message, mine: true, when: e.sent }}
              messages={e.messages}
            />
            {closed ? (
              <div className="cx-actions">
                <ButtonLink href="/search" variant="primary">
                  Find another business
                </ButtonLink>
              </div>
            ) : (
              <>
                {/* A sent message starts a new, empty form. */}
                <Form
                  method="post"
                  className="cx-replybox cx-enq-reply"
                  key={e.messages.length}
                >
                  <CsrfField token={e.csrf} />
                  <input type="hidden" name="intent" value="reply" />
                  <div className="cx-field">
                    <label htmlFor="reply-body">Your message</label>
                    <textarea
                      id="reply-body"
                      className="cx-input wide"
                      name="body"
                      required
                      minLength={BODY_MIN}
                      maxLength={BODY_MAX}
                      rows={3}
                      placeholder="Ask a question or agree on a time…"
                      defaultValue={actionData?.body}
                      {...(actionData?.error
                        ? {
                            "aria-invalid": true,
                            "aria-describedby": "reply-err",
                          }
                        : {})}
                    />
                    {actionData?.error ? (
                      <span id="reply-err" className="error" role="alert">
                        {actionData.error}
                      </span>
                    ) : null}
                  </div>
                  <Button type="submit" variant="primary" busy={busy}>
                    Send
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
          <aside className="cx-card cx-enq-facts" aria-labelledby="stands-h">
            <h2 id="stands-h" className="cx-h3">
              Where it stands
            </h2>
            <Steps steps={steps} />
            {answered && !e.declined ? (
              <ButtonLink
                href={`/p/${e.listing}/review`}
                variant="outline"
                size="sm"
              >
                Leave a review
              </ButtonLink>
            ) : null}
          </aside>
        </div>
      </section>
    </PublicShell>
  );
}
