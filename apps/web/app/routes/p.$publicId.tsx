import { useEffect } from "react";
import { data } from "react-router";

import {
  dayName,
  localClock,
  openStatus,
  statusText,
  timeLabel,
  type HoursRow,
} from "../catalogue/hours";
import { topCategoryOf } from "../catalogue/taxonomy";
import { businessHref } from "../addresses";
import { toRealAddress } from "../server/catalogue/address";
import { createRequestSupabase } from "../auth/supabase.server";
import { getSignedIn, hasSessionCookie } from "../auth/session.server";
import {
  canReview,
  listReviews,
  parseReviewSort,
  sortReviews,
} from "../server/reviews/reviews.server";
import { ReviewsSection } from "../sites/Reviews";
import {
  CatalogueUnavailable,
  listingByAddress,
} from "../server/catalogue/public";
import { siteKeyFor, type FormsEnv } from "../server/forms/submit";
import { bookingsOpen } from "../server/bookings/open";
import { UUID } from "../server/providers/forms";
import coverCss from "../sites/cover.css?url";
import { SITES_LINKS, SitesShell } from "../sites/SitesShell";
import { SaveButton } from "../sites/saved";
import { RatingLine, reviewRatingText } from "../ui/public/ListingResult";
import { rememberView } from "../home/recent";
import type { Route } from "./+types/p.$publicId";

function unavailable(): never {
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- React Router control flow
  throw data(null, { status: 503, headers: { "Cache-Control": "no-store" } });
}

interface HoursEnv {
  CATALOGUE_DB?: { connectionString?: unknown };
}

/**
 * Opening hours through the scoped catalogue_server login. Never fails the
 * page: no binding, a slow database or odd rows all mean "not available
 * right now" (null), which is different from "not provided" ([]).
 */
async function hoursFor(env: HoursEnv, id: string): Promise<HoursRow[] | null> {
  const connection = env.CATALOGUE_DB?.connectionString;
  if (typeof connection !== "string" || !connection || !UUID.test(id))
    return null;
  try {
    const { createHoursReader } = await import("../server/catalogue/hours");
    return await createHoursReader(connection)(id);
  } catch {
    return null;
  }
}

/** Can this business be booked online? Any trouble finding out means no. */
async function bookableFor(env: HoursEnv, id: string): Promise<boolean> {
  const connection = env.CATALOGUE_DB?.connectionString;
  if (typeof connection !== "string" || !connection || !UUID.test(id))
    return false;
  try {
    const { readBookable } = await import("../server/catalogue/hours");
    return await readBookable(connection, id);
  } catch {
    return false;
  }
}

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const config = context.security.config;
  if (!config) unavailable();
  let listing;
  try {
    listing = await listingByAddress(config, params.name);
  } catch (error) {
    if (error instanceof CatalogueUnavailable) unavailable();
    throw error;
  }
  if (!listing) {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- React Router control flow
    throw data(null, { status: 404 });
  }
  toRealAddress(request, context, params.name, listing);
  const hours = hoursFor(context.cloudflare.env, listing.public_id);
  const bookable = bookingsOpen(config)
    ? bookableFor(context.cloudflare.env, listing.public_id)
    : false;
  // The page carries a CSRF token in its review forms, so it is never cached,
  // and the open-now line is worked out fresh, in South African time.
  const now = new Date();
  const opening = await hours;
  // Only a request with a session cookie costs an Auth round trip.
  const signedIn = hasSessionCookie(request)
    ? await getSignedIn(request, context.security)
    : null;
  // Reviews (B-23): read through RLS as the visitor. Signed out, the anonymous
  // client sees only visible reviews; signed in, the account's client does.
  const sort = parseReviewSort(new URL(request.url).searchParams.get("sort"));
  // The anonymous one carries no cookies: a half-finished sign-in (a password,
  // before the second step) would be refused.
  const reviewClient =
    signedIn?.supabase ??
    createRequestSupabase(new Request(request.url), config).supabase;
  const loaded = await listReviews(reviewClient, listing.public_id, sort);
  const reviews = loaded.ok ? sortReviews(loaded.value, sort) : null;
  let eligibility: "write" | "message_first" | "sign_in" | "unavailable" =
    "sign_in";
  if (signedIn) {
    const can = await canReview(signedIn.supabase, listing.public_id);
    eligibility = can.ok
      ? can.value
        ? "write"
        : "message_first"
      : "unavailable";
  }
  return data(
    {
      reviews,
      sort,
      eligibility,
      aggregate: {
        average: listing.rating_avg ?? null,
        count: listing.rating_count ?? 0,
      },
      listing,
      hours: opening,
      bookable: await bookable,
      today: localClock(now).day,
      status: openStatus(opening ?? [], now),
      csrf: context.security.csrfToken,
      canMessage:
        siteKeyFor(context.cloudflare.env as FormsEnv, config) !== null,
    },
    {
      headers: (() => {
        const h = new Headers(signedIn?.headers);
        h.set("Cache-Control", "private, no-store");
        return h;
      })(),
    },
  );
}

export const headers: Route.HeadersFunction = ({ loaderHeaders }) =>
  loaderHeaders;

export function meta({ loaderData }: Route.MetaArgs) {
  return [
    {
      title: `${loaderData.listing.display_name} · CarworX`,
    },
  ];
}

export const links: Route.LinksFunction = () => [
  ...SITES_LINKS,
  { rel: "stylesheet", href: coverCss },
];

/** The preview's listing view (app.js `listing()`), with the real listing. */
export default function ListingPage({ loaderData }: Route.ComponentProps) {
  const {
    listing,
    hours,
    today,
    status,
    reviews,
    sort,
    eligibility,
    aggregate,
  } = loaderData;
  const category = topCategoryOf(listing.category_slug);
  const mode =
    listing.mode === "fixed"
      ? "Workshop you visit"
      : listing.mode === "both"
        ? "Workshop · also comes to you"
        : "Comes to you";
  const now = statusText(status);
  const rating = reviewRatingText(listing);
  // Without a site key the enquiry form isn't offered, so nothing invites it.
  const { canMessage, bookable } = loaderData;
  return (
    <SitesShell>
      <RecordView
        id={listing.public_id}
        slug={listing.slug ?? undefined}
        name={listing.display_name}
        service={listing.service_name}
      />
      <h1 className="cx-h1">{listing.display_name}</h1>
      <p className="cx-sub cx-place">
        {category ? (
          <>
            <a href={`/services/${category.slug}`}>{category.label}</a>
            {" · "}
          </>
        ) : null}
        {listing.metro}
      </p>
      {listing.cover_key ? (
        <img
          className="cover-photo"
          src={`/media/${listing.cover_key}`}
          alt={`Cover photo of ${listing.display_name}`}
          data-cover
        />
      ) : null}
      <p className="lead">{listing.description}</p>
      {rating && (
        <p className="muted">
          <RatingLine listing={listing} />
          {listing.rating_count ? (
            <>
              {" · "}
              <a href="#reviews">Read reviews</a>
            </>
          ) : null}
        </p>
      )}
      <div className="bar">
        {listing.verification_labels.map((label) => (
          <span key={label} className="tag green">
            {label}
          </span>
        ))}
        <span className="tag gray">{mode}</span>
        {now ? <span className="tag gray">{now}</span> : null}
        <SaveButton id={listing.public_id} name={listing.display_name} words />
      </div>
      <div className="layout">
        <div className="stack">
          <article className="card">
            <h2>Services</h2>
            <p className="muted">
              Ask the business for a price. You agree it with them directly.
            </p>
            <hr className="rule" />
            <div className="between">
              <div>
                <h3>{listing.service_name}</h3>
                <p className="muted small">
                  {category ? category.label : "Car service"}
                </p>
              </div>
              <strong>Ask for a price</strong>
            </div>
          </article>
          <article className="card">
            <h2>Where</h2>
            {listing.mode === "fixed" ? (
              <p>
                <strong>Visit the workshop.</strong> {listing.public_address} ·{" "}
                {listing.metro}
              </p>
            ) : listing.mode === "both" ? (
              <p>
                <strong>Visit the workshop, or it comes to you.</strong>{" "}
                {listing.public_address} · {listing.metro}. It also serves an
                area nearby; the provider confirms your exact address before any
                booking.
              </p>
            ) : (
              <p>
                <strong>Comes to you.</strong> Serves an area in {listing.metro}
                . Coverage is approximate; the provider confirms your exact
                address before any booking.
              </p>
            )}
          </article>
          <article
            className="card summary"
            id="hours"
            aria-labelledby="hours-h"
          >
            <h2 id="hours-h">Opening hours</h2>
            {hours === null ? (
              <p>Opening hours aren't available right now.</p>
            ) : hours.length === 0 ? (
              <p>Hours not provided.</p>
            ) : (
              <>
                {now ? (
                  <p data-open-status={status.kind}>
                    <strong>{now}</strong>
                  </p>
                ) : null}
                <table className="hours-table">
                  <caption className="cx-vh">Opening hours by day</caption>
                  <tbody>
                    {[1, 2, 3, 4, 5, 6, 7].map((day) => {
                      const row = hours.find((h) => h.day === day);
                      const isToday = day === today;
                      return (
                        <tr
                          key={day}
                          {...(isToday
                            ? { "aria-current": "date" as const }
                            : {})}
                        >
                          <th scope="row">
                            {dayName(day)}
                            {isToday ? (
                              <>
                                {" "}
                                <span className="tag">Today</span>
                              </>
                            ) : null}
                          </th>
                          <td>
                            {row
                              ? `${row.opens} – ${timeLabel(row.closes)}`
                              : "Closed"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <hr className="rule" />
                <p className="muted small">
                  Times are South African time. Public holiday hours may differ;
                  check with the business before you travel.
                </p>
              </>
            )}
          </article>
          <article className="card">
            <h2>What CarworX checked</h2>
            {listing.verification_labels.length > 0 ? (
              <div className="bar">
                {listing.verification_labels.map((label) => (
                  <span key={label} className="tag green">
                    {label}
                  </span>
                ))}
              </div>
            ) : (
              <p>No checks are recorded for this listing yet.</p>
            )}
            <p className="muted small">
              We only show a label for a check we actually did.
            </p>
          </article>
          <article className="card">
            <h2>What happens next?</h2>
            <p>
              {canMessage
                ? "Send an enquiry from your free account. The business replies in My enquiries. "
                : null}
              {bookable
                ? "To book a time, you pay only after the business accepts."
                : "Nothing is booked or paid through CarworX."}
            </p>
          </article>
          {reviews === null ? (
            <section id="reviews" className="card" aria-labelledby="reviews-h">
              <h2 id="reviews-h">Reviews</h2>
              <p role="alert">We couldn&apos;t load the reviews just now.</p>
            </section>
          ) : (
            <ReviewsSection
              reviews={reviews}
              csrf={loaderData.csrf}
              aggregate={aggregate}
              business={listing.display_name}
              sort={sort}
              pathname={businessHref(listing)}
              eligibility={eligibility}
              canMessage={canMessage}
            />
          )}
        </div>
        <aside className="card" id="enquiry" aria-labelledby="enquiry-h">
          <span className="eyebrow">Free to ask</span>
          <h2 id="enquiry-h">Ask {listing.display_name} for a price</h2>
          {bookable ? (
            <a className="btn" href={`${businessHref(listing)}/book`}>
              Book a time →
            </a>
          ) : null}
          {canMessage ? (
            <>
              <p className="muted">
                Say what you need. They reply on CarworX with a price range or a
                question.
              </p>
              <a className="btn" href={`${businessHref(listing)}/enquiry`}>
                Send an enquiry →
              </a>
              <p className="small muted">
                Free to browse. A free account is needed to send an enquiry.
              </p>
            </>
          ) : (
            <div className="notice" role="status">
              <strong>Messages aren't available right now.</strong> Please try
              again later.
            </div>
          )}
        </aside>
      </div>
    </SitesShell>
  );
}

/** Notes this listing in "Recently viewed" (this browser only, C3). */
function RecordView({
  id,
  slug,
  name,
  service,
}: {
  id: string;
  slug: string | undefined;
  name: string;
  service: string;
}) {
  useEffect(() => {
    rememberView({ id, slug, name, service });
  }, [id, slug, name, service]);
  return null;
}
