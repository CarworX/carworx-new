import { data } from "react-router";

import { openStatus } from "../catalogue/hours";
import { placeHref, placeName, readPlace } from "../catalogue/place";
import {
  CATEGORIES,
  findCategory,
  slugsFor,
  topCategoryOf,
} from "../catalogue/taxonomy";
import { cardHours } from "../server/catalogue/card-hours";
import {
  CatalogueUnavailable,
  listingsInCategories,
  type PublicListing,
} from "../server/catalogue/public";
import { nearby, type NearbyListing } from "../server/search/nearby.server";
import { ListingCard } from "../sites/ListingCard";
import { LocationChip, openLocationChip } from "../sites/LocationChip";
import { SITES_LINKS, SitesShell } from "../sites/SitesShell";
import { SERVICES } from "../ui/services";
import { useFinesOpen } from "../ui/site/useSiteViewer";
import type { Route } from "./+types/c.$category";

const WIDEST = "50";
type Card = PublicListing | NearbyListing;
type Problem = "unavailable" | "limited" | "bad_link" | null;

/**
 * /services/:category. Without a place: every live business, the same for
 * everyone, so it may be cached. With one (?lat&lng&near): nearest first,
 * through the rate-limited search, and never cached. `type` is a kind of
 * service, `comes_to_you` and `open` are the filter chips.
 */
export async function loader({ params, request, context }: Route.LoaderArgs) {
  const category = findCategory(params.category);
  if (!category) {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- React Router control flow
    throw data(null, { status: 404 });
  }
  const config = context.security.config;
  const env = context.cloudflare.env;
  const query = new URL(request.url).searchParams;
  const place = readPlace(query);
  const type = category.children.find((c) => c.slug === query.get("type"));
  const comesToYou = query.get("comes_to_you") === "1";
  const open = query.get("open") === "1";
  const radius = query.get("radius") === WIDEST ? WIDEST : "25";
  const now = new Date();
  const headers = new Headers({
    // Even a place we can't use says where somebody is.
    "Cache-Control":
      place || query.has("lat") || query.has("lng") || query.has("near")
        ? "private, no-store"
        : "public, max-age=60",
  });
  const filters = {
    type: type?.slug ?? null,
    comes_to_you: comesToYou ? "1" : null,
    open: open ? "1" : null,
    radius: place && radius === WIDEST ? radius : null,
  };
  const answer = (
    items: Card[],
    next: Record<string, string | null> | null,
    problem: Problem = null,
  ) => {
    if (problem === "unavailable") headers.set("Cache-Control", "no-store");
    const shown = open
      ? items.filter((i) => i.hours && openStatus(i.hours, now).kind === "open")
      : items;
    return data(
      {
        category,
        place,
        filters,
        radius,
        items: shown,
        more: next
          ? placeHref(`/services/${category.slug}`, place, {
              ...filters,
              ...next,
            })
          : null,
        now: now.toISOString(),
        problem,
      },
      {
        headers,
        status:
          problem === null
            ? 200
            : { unavailable: 503, limited: 429, bad_link: 400 }[problem],
      },
    );
  };
  if (!config) return answer([], null, "unavailable");
  if (place) {
    const found = await nearby(request, env, config, place, {
      category: type?.slug ?? category.slug,
      radius,
      comesToYou,
      fixedCursor: comesToYou ? null : query.get("fixed_cursor"),
      mobileCursor: query.get("mobile_cursor"),
    });
    if (found.cookie) headers.append("Set-Cookie", found.cookie);
    if (found.kind === "limited")
      headers.set("Retry-After", String(found.retryAfterSeconds));
    if (found.kind !== "found") return answer([], null, found.kind);
    return answer(
      // Nearest first; teams that come to you have no distance, so they follow.
      [...found.fixed, ...found.mobile],
      found.nextFixed || found.nextMobile
        ? { fixed_cursor: found.nextFixed, mobile_cursor: found.nextMobile }
        : null,
    );
  }
  try {
    const page = await listingsInCategories(
      config,
      type ? [type.slug] : slugsFor(category),
      query.get("after"),
      comesToYou,
    );
    const hours = await cardHours(
      env,
      page.items.map((item) => item.public_id),
    );
    return answer(
      page.items.map((item) => ({ ...item, hours: hours.get(item.public_id) })),
      page.next ? { after: page.next } : null,
    );
  } catch (error) {
    if (!(error instanceof CatalogueUnavailable)) throw error;
    return answer([], null, "unavailable");
  }
}

export const headers: Route.HeadersFunction = ({ loaderHeaders }) => ({
  "Cache-Control": loaderHeaders.get("Cache-Control") ?? "no-store",
  ...(loaderHeaders.has("Retry-After")
    ? { "Retry-After": loaderHeaders.get("Retry-After") ?? "" }
    : {}),
});

export function meta({ loaderData }: Route.MetaArgs) {
  return [
    {
      title: `${loaderData.category.label} · CarworX`,
    },
  ];
}

const SUB: Record<string, string> = {
  "wash-and-detailing": "A little care goes a long way.",
  "repairs-and-maintenance": "Keep your car moving.",
  "glass-repair-and-replacement": "Clear answers for chips and cracks.",
  "tyres-and-wheel-alignment": "A smoother, safer drive.",
};

export const links: Route.LinksFunction = () => [...SITES_LINKS];

const PROBLEM: Record<Exclude<Problem, null>, [string, string]> = {
  unavailable: ["Listings can't load right now.", "Please try again soon."],
  limited: ["Too many searches.", "Please wait a minute and try again."],
  bad_link: ["That link has expired.", "Pick a filter to start again."],
};

/** A category page (redesign A3, B-06): the hero with the place, filter chips, one grid. */
export default function CategoryPage({ loaderData }: Route.ComponentProps) {
  const { category, place, filters, radius, items, more, now, problem } =
    loaderData;
  const path = `/services/${category.slug}`;
  const icon =
    SERVICES.find((s) => s.key === topCategoryOf(category.slug)?.key)?.object ??
    "";
  const link = (change: Partial<typeof filters>) =>
    placeHref(path, place, { ...filters, ...change });
  const chip = (
    label: string,
    on: boolean,
    change: Partial<typeof filters>,
  ) => (
    <a
      key={label}
      className="cx-chip"
      href={link(change)}
      aria-current={on ? "true" : undefined}
    >
      {label}
    </a>
  );
  const filtered = Boolean(
    filters.type ?? filters.comes_to_you ?? filters.open,
  );
  const count = `${String(items.length)}${more ? "+" : ""} ${items.length === 1 && !more ? "business" : "businesses"}`;
  return (
    <SitesShell>
      <section className="cx-cathero">
        <span className="keyobj" aria-hidden="true">
          <img src={icon} alt="" />
        </span>
        <div>
          <h1 className="cx-h1">{category.label}</h1>
          <p>{SUB[category.slug] ?? ""}</p>
        </div>
        <LocationChip place={place} action={path} keep={filters} />
      </section>
      <nav className="service-tabs" aria-label="Service categories">
        {CATEGORIES.map((c) => (
          <a
            key={c.slug}
            className={c.slug === category.slug ? "chip active" : "chip"}
            href={placeHref(`/services/${c.slug}`, place)}
            aria-current={c.slug === category.slug ? "page" : undefined}
          >
            {c.label}
          </a>
        ))}
        <FinesChip />
      </nav>
      <nav className="cx-filterbar" aria-label="Filters">
        {chip("All", !filtered, { type: null, comes_to_you: null, open: null })}
        {category.children.map((c) =>
          chip(c.label, filters.type === c.slug, {
            type: filters.type === c.slug ? null : c.slug,
          }),
        )}
        {chip("Comes to you", filters.comes_to_you !== null, {
          comes_to_you: filters.comes_to_you ? null : "1",
        })}
        {chip("Open now", filters.open !== null, {
          open: filters.open ? null : "1",
        })}
        {problem || (items.length === 0 && more) ? null : (
          <span className="count" role="status">
            {items.length === 0 && place && !filters.open
              ? `0 businesses within ${radius} km`
              : `${count}${items.some((i) => "distance_km" in i && i.distance_km !== undefined) ? " · nearest first" : ""}`}
          </span>
        )}
      </nav>
      {problem ? (
        <div className="notice" role="status">
          <strong>{PROBLEM[problem][0]}</strong> {PROBLEM[problem][1]}
        </div>
      ) : items.length === 0 ? (
        <div className="cx-empty">
          <h2>
            {filters.open
              ? more
                ? "None of these are open right now."
                : "Nothing here is open right now."
              : place
                ? `Nothing near ${placeName(place)} yet.`
                : filtered
                  ? "Nothing matches these filters yet."
                  : "No businesses listed here yet."}
          </h2>
          <p>
            {filters.open
              ? "Hours change through the day, and some businesses haven't listed theirs."
              : "We're adding businesses every week. Try a wider area, or look at a nearby town."}
          </p>
          <div className="cx-actions">
            {filters.open ? (
              <a className="cx-btn primary" href={link({ open: null })}>
                Show closed ones too
              </a>
            ) : null}
            {place && radius !== WIDEST ? (
              <a className="cx-btn secondary" href={link({ radius: WIDEST })}>
                Search within {WIDEST} km
              </a>
            ) : null}
            <button
              type="button"
              className="cx-btn secondary"
              onClick={openLocationChip}
            >
              {place ? "Change location" : "Set your location"}
            </button>
          </div>
        </div>
      ) : (
        <div className="cx-lgrid">
          {items.map((listing) => (
            <ListingCard
              key={listing.public_id}
              listing={listing}
              hours={listing.hours}
              now={new Date(now)}
              matched={place !== null}
            />
          ))}
        </div>
      )}
      {more ? (
        <a className="cx-btn secondary" href={more}>
          Show more businesses
        </a>
      ) : null}
    </SitesShell>
  );
}

/** Fines beside the service categories, where My fines is open. */
function FinesChip() {
  return useFinesOpen() ? (
    <a className="chip" href="/fines">
      Fines &amp; Vehicle Admin
    </a>
  ) : null;
}
