/**
 * /business/:name/book: pick a service, where, a day and a free time, then
 * send a booking request; quoted work sends a quote request instead. Nothing
 * is paid here: the business accepts first (two business hours), then the time
 * is held for 15 minutes for payment. Every choice is a link or a form, so it
 * works without JavaScript.
 */
import { data, Form, Link, useNavigation } from "react-router";

import { businessHref } from "../addresses";
import { field } from "../auth/forms";
import { throwRedirect, throwStatus } from "../auth/http.server";
import { CsrfField } from "../auth/ui";
import { randText } from "../enquiries/view";
import { toRealAddress } from "../server/catalogue/address";
import {
  CatalogueUnavailable,
  listingByAddress,
} from "../server/catalogue/public";
import { bookingPage } from "../server/bookings/customer.server";
import {
  BOOKING_PROBLEM_TEXT,
  bookingProblem,
  dayLabel,
  lastDay,
  lengthText,
  nextDays,
  parseDay,
  parseInstant,
  parseOptionalText,
  parseText,
  problemStatus,
  rpc,
  startTimes,
  todayLocal,
  UUID,
  type BookingProblem,
} from "../server/bookings/shared";
import { geocodeArea } from "../server/geo/geocode";
import {
  checkQuota,
  checkSearchLimits,
  type LimiterNamespace,
} from "../server/search/limiter";
import type { SecurityContext } from "../server/security/boundary";
import { DayForm, TimeChoice } from "../ui/booking/TimePicker";
import { Button, ButtonLink } from "../ui/Button";
import { TextField } from "../ui/Field";
import { StatusNote } from "../ui/Note";
import { PublicShell } from "../ui/public/PublicShell";
import type { Route } from "./+types/p.$publicId.book";

export { privateNoStore as headers } from "../server/bookings/headers";
export const meta: Route.MetaFunction = () => [
  { title: "Book a time · CarworX" },
  { name: "robots", content: "noindex" },
];

interface MapEnv {
  MAPBOX_SERVER_TOKEN?: string;
  SEARCH_LIMITER?: LimiterNamespace;
  SEARCH_LIMITER_SALT?: string;
}
interface Offer {
  offer_id: string;
  name: string;
  pricing: "fixed" | "quote";
  price_minor: number | null;
  duration_minutes: number;
}
type Place = "workshop" | "you";
/** How far ahead to look for the first day with a free time. */
const LOOK_AHEAD = 7;

async function openPage(
  request: Request,
  security: SecurityContext,
  address: string,
) {
  const signedIn = await bookingPage(request, security);
  try {
    const listing = await listingByAddress(signedIn.config, address);
    if (listing === null) throwStatus(404, signedIn.headers);
    return { signedIn, listing };
  } catch (error) {
    if (error instanceof CatalogueUnavailable)
      throwStatus(503, signedIn.headers);
    throw error;
  }
}

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const { signedIn, listing } = await openPage(
    request,
    context.security,
    params.name,
  );
  toRealAddress(request, context, params.name, listing);
  const db = signedIn.supabase;
  const found = await rpc<Offer[]>(db, "bookable_offers", {
    p_listing: listing.public_id,
  });
  if (found.error !== null) throwStatus(503, signedIn.headers);
  // A mobile-only business prices quoted work in an enquiry.
  const offers = (found.data ?? []).filter(
    (o) => o.pricing === "fixed" || listing.mode !== "mobile",
  );
  const query = new URL(request.url).searchParams;
  const offer =
    offers.find((o) => o.offer_id === query.get("offer")) ??
    (offers.length === 1 ? offers[0] : undefined);
  const asked = query.get("place");
  const place: Place | null =
    listing.mode === "fixed" || offer?.pricing === "quote"
      ? "workshop"
      : listing.mode === "mobile"
        ? "you"
        : asked === "you" || asked === "workshop"
          ? asked
          : null;
  let day = parseDay(query.get("day"));
  let times = null;
  if (offer?.pricing === "fixed" && place !== null) {
    const on = (d: string) =>
      startTimes(db, "request_slots", {
        p_offer: offer.offer_id,
        p_day: d,
        p_mobile: place === "you",
      });
    if (day === null) {
      const days = nextDays(LOOK_AHEAD);
      const all = await Promise.all(days.map(on));
      const first = all.findIndex((t) => t !== null && t.length > 0);
      day = days[first === -1 ? 0 : first] ?? todayLocal();
      times = all[first === -1 ? 0 : first] ?? null;
    } else times = await on(day);
  }
  return data(
    {
      csrf: context.security.csrfToken,
      href: businessHref(listing),
      business: listing.display_name,
      both: listing.mode === "both",
      offers: offers.map((o) => ({
        id: o.offer_id,
        name: o.name,
        facts:
          o.pricing === "fixed" && o.price_minor !== null
            ? `${randText(o.price_minor)} · about ${lengthText(o.duration_minutes)}`
            : "Price after a quote",
      })),
      offer:
        offer === undefined
          ? null
          : { id: offer.offer_id, quote: offer.pricing === "quote" },
      place,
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
  const { signedIn, listing } = await openPage(
    request,
    context.security,
    params.name,
  );
  const db = signedIn.supabase;
  const form = await request.formData();
  const fail = (
    problem: BookingProblem | "area_unknown" | "too_many_lookups",
  ) =>
    data(
      { problem },
      {
        status:
          problem === "area_unknown"
            ? 400
            : problem === "too_many_lookups"
              ? 429
              : problemStatus(problem),
        headers: signedIn.headers,
      },
    );
  const offer = field(form, "offer");
  if (!UUID.test(offer)) return fail("invalid_input");
  // The form names a service; it must be one of this business's.
  const offers = await rpc<Offer[]>(db, "bookable_offers", {
    p_listing: listing.public_id,
  });
  if (offers.error !== null) return fail("unavailable");
  if (!(offers.data ?? []).some((o) => o.offer_id === offer))
    return fail("offer_unavailable");

  if (field(form, "intent") === "quote") {
    const note = parseText(form, "note", 10, 1000);
    if (note === null) return fail("invalid_input");
    const sent = await rpc<string>(db, "request_quote", {
      p_offer: offer,
      p_note: note,
    });
    if (sent.error !== null) return fail(bookingProblem(sent.error));
    return throwRedirect(
      `/account/quotes/${String(sent.data)}?done=sent`,
      signedIn.headers,
    );
  }

  const starts = parseInstant(form, "starts");
  const note = parseOptionalText(form, "note", 500);
  if (starts === null || note === false) return fail("invalid_input");
  let sent;
  if (field(form, "place") === "you") {
    const suburb = parseText(form, "suburb", 2, 80);
    const address = parseText(form, "address", 5, 300);
    const access = parseOptionalText(form, "access", 300);
    if (suburb === null || address === null || access === false)
      return fail("invalid_input");
    // The suburb alone is looked up, once, for the distance; the point is
    // dropped and the street address never leaves our database (D-082).
    // Each lookup counts against the same limits as search.
    const env = context.cloudflare.env as unknown as MapEnv;
    const limit = await checkSearchLimits(
      env.SEARCH_LIMITER,
      env.SEARCH_LIMITER_SALT,
      request.headers.get("CF-Connecting-IP") ?? "unknown",
      signedIn.user.id,
    );
    if (limit.kind === "limited") return fail("too_many_lookups");
    if (
      limit.kind !== "allowed" ||
      (await checkQuota(env.SEARCH_LIMITER, "geocode")).kind !== "allowed"
    )
      return fail("unavailable");
    const geo = await geocodeArea(suburb, env.MAPBOX_SERVER_TOKEN);
    if (geo.kind === "unavailable") return fail("unavailable");
    const point = geo.kind === "ok" ? geo.candidates[0] : undefined;
    if (point === undefined) return fail("area_unknown");
    sent = await rpc<string>(db, "request_mobile_booking", {
      p_offer: offer,
      p_starts_at: starts,
      p_suburb: suburb,
      p_address: address,
      p_latitude: point.lat,
      p_longitude: point.lng,
      p_access_notes: access,
      p_note: note,
    });
  } else
    sent = await rpc<string>(db, "request_booking", {
      p_offer: offer,
      p_starts_at: starts,
      p_note: note,
    });
  if (sent.error !== null) return fail(bookingProblem(sent.error));
  return throwRedirect(
    `/account/bookings/${String(sent.data)}?done=sent`,
    signedIn.headers,
  );
}

export default function Book({
  loaderData: d,
  actionData,
}: Route.ComponentProps) {
  const busy = useNavigation().state !== "idle";
  const { offer, place, pick } = d;
  const here = (change: Record<string, string>) =>
    `?${new URLSearchParams({
      ...(offer ? { offer: offer.id } : {}),
      ...(d.both && place ? { place } : {}),
      ...change,
    })}`;
  const problem = actionData?.problem;
  return (
    <PublicShell signedIn>
      <section className="cx-mid cx-flow" aria-labelledby="book-h">
        <h1 id="book-h" className="cx-h1">
          Book a time
        </h1>
        <p className="cx-sub">
          With <a href={d.href}>{d.business}</a>. You pay only after they
          accept.
        </p>
        {problem ? (
          <StatusNote tone="err" title="That didn't send.">
            {problem === "area_unknown"
              ? "We couldn't find that suburb. Check the spelling, or add the town."
              : problem === "too_many_lookups"
                ? "You've checked a lot of places in a short time. Wait a few minutes, then try again."
                : BOOKING_PROBLEM_TEXT[problem]}
          </StatusNote>
        ) : null}
        {d.offers.length === 0 ? (
          <div className="cx-empty center">
            <h2>They don&rsquo;t take online bookings yet.</h2>
            <p>Ask them for a price or a time instead.</p>
            <ButtonLink href={`${d.href}/enquiry`} variant="primary">
              Send an enquiry
            </ButtonLink>
          </div>
        ) : (
          <>
            <section className="cx-card cx-flow" aria-labelledby="service-h">
              <h2 id="service-h" className="cx-h3">
                What do you need?
              </h2>
              <ul className="cx-booklist">
                {d.offers.map((o) => (
                  <li key={o.id}>
                    <Link
                      to={here({ offer: o.id })}
                      preventScrollReset
                      aria-current={offer?.id === o.id ? "true" : undefined}
                    >
                      <b>{o.name}</b>
                      <small>{o.facts}</small>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
            {offer?.quote ? (
              <Form method="post" className="cx-card cx-flow">
                <CsrfField token={d.csrf} />
                <input type="hidden" name="intent" value="quote" />
                <input type="hidden" name="offer" value={offer.id} />
                <h2 className="cx-h3">Tell them about the work</h2>
                <p className="cx-small">
                  They send you a price. You choose a time once you approve it.
                </p>
                <TextField
                  label="What needs doing?"
                  name="note"
                  minLength={10}
                  maxLength={1000}
                  hint="At least 10 characters. Say which car it is."
                  required
                />
                <div>
                  <Button type="submit" variant="primary" busy={busy}>
                    Ask for a quote
                  </Button>
                </div>
              </Form>
            ) : null}
            {offer && !offer.quote && d.both ? (
              <section className="cx-card cx-flow" aria-labelledby="place-h">
                <h2 id="place-h" className="cx-h3">
                  Where?
                </h2>
                <ul className="cx-booklist two">
                  {(
                    [
                      [
                        "workshop",
                        "At their workshop",
                        "You take the car to them",
                      ],
                      [
                        "you",
                        "At your place",
                        "They come to you; travel may cost extra",
                      ],
                    ] as const
                  ).map(([value, title, text]) => (
                    <li key={value}>
                      <Link
                        to={here({ place: value })}
                        preventScrollReset
                        aria-current={place === value ? "true" : undefined}
                      >
                        <b>{title}</b>
                        <small>{text}</small>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            {offer && !offer.quote && place !== null ? (
              <section className="cx-card cx-flow" aria-labelledby="time-h">
                <h2 id="time-h" className="cx-h3">
                  When?
                </h2>
                <DayForm
                  pick={pick}
                  busy={busy}
                  keep={{ offer: offer.id, ...(d.both ? { place } : {}) }}
                  hint="Up to 60 days ahead. South African time."
                />
                <Form
                  method="post"
                  className="cx-flow"
                  key={`${offer.id}-${place}-${pick.day ?? ""}`}
                >
                  <CsrfField token={d.csrf} />
                  <input type="hidden" name="intent" value="book" />
                  <input type="hidden" name="offer" value={offer.id} />
                  <input type="hidden" name="place" value={place} />
                  <TimeChoice pick={pick} name="starts">
                    {place === "you" ? (
                      <>
                        <TextField
                          label="Suburb"
                          name="suburb"
                          minLength={2}
                          maxLength={80}
                          autoComplete="address-level2"
                          hint="They see this before they accept."
                          required
                        />
                        <TextField
                          label="Street address"
                          name="address"
                          minLength={5}
                          maxLength={300}
                          autoComplete="street-address"
                          hint="The person doing the job sees this once you've paid. CarworX support can open it for a problem, and each time is logged."
                          required
                        />
                        <TextField
                          label="Getting in (optional)"
                          name="access"
                          maxLength={300}
                          hint="For example a gate or a complex name. Kept as private as the address."
                        />
                      </>
                    ) : null}
                    <TextField
                      label="Note to the business (optional)"
                      name="note"
                      maxLength={500}
                      hint="Say which car it is."
                    />
                    <p className="cx-small">
                      They have two business hours to answer. Then you have 15
                      minutes to pay, and the time is yours. Cancel 24 hours or
                      more before the start for a full refund.
                    </p>
                    <div>
                      <Button type="submit" variant="primary" busy={busy}>
                        Ask for this time
                      </Button>
                    </div>
                  </TimeChoice>
                </Form>
              </section>
            ) : null}
          </>
        )}
      </section>
    </PublicShell>
  );
}
