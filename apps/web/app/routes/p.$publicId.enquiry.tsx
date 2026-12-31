/**
 * /business/:name/enquiry: ask one business for a price (approved screen 1,
 * D-103). Anyone can fill it in; sending needs an account (D-097), so a
 * signed-out visitor gets the sign-in step with everything they wrote kept.
 */
import { useEffect, useRef, useState } from "react";
import { data, redirect } from "react-router";

import { getSignedIn, hasSessionCookie } from "../auth/session.server";
import { CsrfField } from "../auth/ui";
import { draftFromForm, type EnquiryDraft } from "../enquiries/draft";
import { useEnquiryDraft } from "../enquiries/useEnquiryDraft";
import { TIMING } from "../enquiries/view";
import { businessHref } from "../addresses";
import { toRealAddress } from "../server/catalogue/address";
import {
  CatalogueUnavailable,
  listingByAddress,
} from "../server/catalogue/public";
import { forgetDraft, keepDraft, readDraft } from "../server/forms/draft";
import { NOTICE_VERSION, parseEnquiry } from "../server/forms/parse";
import { formAction, formHeaders } from "../server/forms/route.server";
import {
  PROBLEM_TEXT,
  siteKeyFor,
  type FormsEnv,
  type Problem,
} from "../server/forms/submit";
import { EnquiryGate } from "../sites/EnquiryGate";
import gateCss from "../sites/gate.css?url";
import { Button } from "../ui/Button";
import { PickChips } from "../ui/Choice";
import { ConsentCheckbox, TextField } from "../ui/Field";
import { StatusNote } from "../ui/Note";
import { HumanCheck } from "../ui/public/HumanCheck";
import { PublicShell } from "../ui/public/PublicShell";
import type { Route } from "./+types/p.$publicId.enquiry";

async function liveListing(
  config: Parameters<typeof listingByAddress>[0] | undefined,
  address: string,
) {
  const closed = { status: 503, headers: { "Cache-Control": "no-store" } };
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- React Router control flow
  if (!config) throw data(null, closed);
  let listing;
  try {
    listing = await listingByAddress(config, address);
  } catch (error) {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- React Router control flow
    if (error instanceof CatalogueUnavailable) throw data(null, closed);
    throw error;
  }
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- React Router control flow
  if (!listing) throw data(null, { status: 404 });
  return listing;
}

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const config = context.security.config;
  const listing = await liveListing(config, params.name);
  toRealAddress(request, context, params.name, listing);
  const signedIn = hasSessionCookie(request)
    ? await getSignedIn(request, context.security)
    : null;
  const headers = new Headers(signedIn?.headers);
  headers.set("Cache-Control", "private, no-store");
  return data(
    {
      id: listing.public_id,
      href: businessHref(listing),
      business: listing.display_name,
      service: { slug: listing.service_slug, name: listing.service_name },
      csrf: context.security.csrfToken,
      siteKey: config
        ? siteKeyFor(context.cloudflare.env as FormsEnv, config)
        : null,
      signedIn: signedIn !== null,
      // Kept through sign-in without JavaScript (server/forms/draft).
      draft: readDraft(request, listing.public_id),
    },
    { headers },
  );
}

/**
 * Account -> limiter -> parse -> Turnstile -> forms_server (P2-5, D-097). The
 * sender is the account the Auth server just validated; its id goes to the
 * database explicitly (forms_server has no auth.uid()). Signed out, nothing
 * is written and the page shows the sign-in step.
 */
export async function action({ request, params, context }: Route.ActionArgs) {
  const listing = await liveListing(context.security.config, params.name);
  const signedIn = await getSignedIn(request, context.security);
  const values = draftFromForm(await request.clone().formData());
  if (signedIn === null) {
    const problem: Problem = "account_required";
    const headers = new Headers({ "Cache-Control": "private, no-store" });
    const kept = keepDraft(listing.public_id, values);
    if (kept) headers.append("Set-Cookie", kept);
    return data({ problem, values }, { status: 401, headers });
  }
  const userId = signedIn.user.id;
  const sent: { id: string | null } = { id: null };
  const refused = await formAction(
    request,
    context,
    "enquiry",
    parseEnquiry,
    async (db, enquiry) => {
      const saved = await db.enquiry(
        listing.public_id,
        userId,
        enquiry,
        NOTICE_VERSION,
      );
      sent.id = saved.id;
      return saved.outcome;
    },
  );
  // Keep any session cookies the Auth check refreshed.
  if (refused) {
    const headers = new Headers(refused.init?.headers);
    for (const cookie of signedIn.headers.getSetCookie())
      headers.append("Set-Cookie", cookie);
    return data(
      { problem: refused.data.problem, values },
      { ...refused.init, headers },
    );
  }
  // Sent: the kept draft is no longer needed.
  signedIn.headers.append("Set-Cookie", forgetDraft());
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- React Router control flow
  throw redirect(
    sent.id === null
      ? "/account/enquiries"
      : `/account/enquiries/${sent.id}/sent`,
    { headers: signedIn.headers },
  );
}

export function headers(args: Route.HeadersArgs) {
  const headers = formHeaders(args);
  for (const from of [args.loaderHeaders, args.actionHeaders])
    for (const cookie of from.getSetCookie())
      headers.append("Set-Cookie", cookie);
  return headers;
}

export const meta: Route.MetaFunction = () => [
  { title: "Ask for a price · CarworX" },
  { name: "robots", content: "noindex" },
];

export const links: Route.LinksFunction = () => [
  { rel: "stylesheet", href: gateCss },
];

const TIMING_OPTIONS = Object.entries(TIMING).map(([value, label]) => ({
  value,
  label,
}));

/** Puts a kept draft back into the form's own (uncontrolled) fields. */
function fill(form: HTMLFormElement, draft: EnquiryDraft) {
  for (const [name, value] of Object.entries(draft)) {
    const target = form.elements.namedItem(name);
    if (
      target instanceof RadioNodeList ||
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement
    )
      target.value = value as string;
    else if (
      target instanceof HTMLSelectElement &&
      Array.from(target.options).some((o) => o.value === value)
    )
      target.value = value as string;
  }
}

export default function AskPage({
  loaderData: e,
  actionData,
}: Route.ComponentProps) {
  const problem = actionData?.problem;
  const asked = problem === "account_required";
  const posted = actionData?.values;
  const values = posted ?? e.draft;
  const form = useRef<HTMLFormElement>(null);
  const { save, restore, waiting } = useEnquiryDraft(e.id);
  const [gate, setGate] = useState(asked);
  const kept = e.signedIn && !posted && (e.draft !== null || waiting);
  useEffect(() => {
    if (!form.current) return;
    // Just answered a post: that text is the newest, so keep it here too.
    if (posted) {
      save(posted);
      return;
    }
    // Otherwise this browser's draft (saved on every send) is newer than any
    // the server kept from an earlier post without JavaScript.
    const local = restore();
    if (local) fill(form.current, local);
  }, [save, restore, posted]);
  return (
    <PublicShell>
      <section className="cx-ask cx-flow" aria-labelledby="ask-h">
        <h1 id="ask-h" className="cx-h1">
          What do you need?
        </h1>
        <p className="cx-sub">
          Free to ask. <a href={e.href}>{e.business}</a> replies here with a
          price range or a question.
        </p>
        {e.siteKey === null ? (
          <StatusNote title="Enquiries aren't available right now.">
            Please try again later.
          </StatusNote>
        ) : (
          <form
            ref={form}
            method="post"
            className="cx-card cx-ask-form"
            data-form="enquiry"
            onSubmit={(event) => {
              save(draftFromForm(new FormData(event.currentTarget)));
              if (e.signedIn) return;
              event.preventDefault();
              setGate(true);
            }}
          >
            <CsrfField token={e.csrf} />
            {problem && !asked ? (
              <div data-problem={problem}>
                <StatusNote tone="err" title="We couldn't send your enquiry.">
                  {PROBLEM_TEXT[problem]}
                </StatusNote>
              </div>
            ) : kept ? (
              <StatusNote title="Your message is kept.">
                Check it and send.
              </StatusNote>
            ) : null}
            <div className="cx-field">
              <label htmlFor="ask-service">Service</label>
              <select
                id="ask-service"
                name="service"
                className="cx-input wide"
                defaultValue={values?.service ?? e.service.slug}
              >
                <option value={e.service.slug}>{e.service.name}</option>
                <option value="">Something else</option>
              </select>
            </div>
            <TextField
              label="Your car (optional)"
              name="car"
              hint="Make, model and year help them give a closer price."
              maxLength={80}
              autoComplete="off"
              defaultValue={values?.car}
            />
            <PickChips
              legend="When suits you?"
              name="timing"
              options={TIMING_OPTIONS}
              defaultValue={values?.timing}
            />
            <div className="cx-field">
              <label htmlFor="ask-message">Your message</label>
              <textarea
                id="ask-message"
                name="message"
                className="cx-input wide"
                required
                minLength={10}
                maxLength={1000}
                rows={4}
                defaultValue={values?.message}
                aria-describedby="ask-message-hint"
              />
              <span id="ask-message-hint" className="hint">
                Don&rsquo;t include ID numbers or bank details.
              </span>
            </div>
            {e.signedIn ? (
              <>
                <ConsentCheckbox name="consent" required>
                  Share my name and this enquiry with {e.business} so they can
                  reply. CarworX keeps a copy for 12 months, on servers outside
                  South Africa.
                </ConsentCheckbox>
                <HumanCheck siteKey={e.siteKey} action="enquiry" />
              </>
            ) : null}
            <Button type="submit" variant="primary" block>
              Send enquiry
            </Button>
            {e.signedIn ? null : (
              <p className="cx-small">
                A free account is needed to send an enquiry.
              </p>
            )}
          </form>
        )}
        {e.signedIn || e.siteKey === null ? null : (
          <EnquiryGate
            open={gate}
            onClose={() => {
              setGate(false);
            }}
            provider={e.business}
            returnTo={`${e.href}/enquiry`}
          />
        )}
      </section>
    </PublicShell>
  );
}
