import type { Place } from "../../catalogue/place";
import {
  listingCardDetails,
  type CatalogueConfig,
  type PublicListing,
} from "../catalogue/public";
import { catalogueSearchDeps } from "./catalogue-page.server";
import { runSearch, type SearchDeps } from "./handler";

/** A card near a place: premises carry a distance, mobile teams never do. */
export type NearbyListing = Omit<
  PublicListing,
  "public_address" | "public_latitude" | "public_longitude"
> & { distance_km?: number };

export interface Nearby {
  fixed: NearbyListing[];
  mobile: NearbyListing[];
  nextFixed: string | null;
  nextMobile: string | null;
}
export type NearbyOutcome = (
  | ({ kind: "found" } & Nearby)
  | { kind: "limited"; retryAfterSeconds: number }
  | { kind: "bad_link" }
  | { kind: "unavailable" }
) & {
  /** A new search-session cookie to set, if one was issued. */
  cookie?: string | undefined;
};

/**
 * Cards near a place for the category page and the customer home, through the
 * same rate limit, checks and database function as /search. The answer
 * depends on where someone is, so the page must never be cached.
 */
export async function nearby(
  request: Request,
  bindings: unknown,
  config: CatalogueConfig,
  place: Place,
  options: {
    category?: string;
    radius?: string | null;
    comesToYou?: boolean;
    fixedCursor?: string | null;
    mobileCursor?: string | null;
  } = {},
  deps?: SearchDeps,
): Promise<NearbyOutcome> {
  const params = new URLSearchParams({ lat: place.lat, lng: place.lng });
  if (options.category) params.set("category", options.category);
  if (options.radius) params.set("radius", options.radius);
  if (options.comesToYou) params.set("comes_to_you", "1");
  if (options.fixedCursor) params.set("fixed_cursor", options.fixedCursor);
  if (options.mobileCursor) params.set("mobile_cursor", options.mobileCursor);
  const outcome = await runSearch(
    request,
    params,
    deps ?? (await catalogueSearchDeps(bindings, { withHours: true })),
  );
  const { cookie } = outcome;
  if (outcome.status === 429)
    return {
      kind: "limited",
      retryAfterSeconds: outcome.retryAfterSeconds ?? 60,
      cookie,
    };
  if (outcome.status === 400) return { kind: "bad_link", cookie };
  if (outcome.status !== 200) return { kind: "unavailable", cookie };
  const { fixed, mobile } = outcome.body;
  const details = await listingCardDetails(
    config,
    [...(fixed?.items ?? []), ...(mobile?.items ?? [])].map((i) => i.public_id),
  );
  return {
    kind: "found",
    fixed: (fixed?.items ?? []).map((i) => ({
      ...i,
      mode: "fixed" as const,
      ...details.get(i.public_id),
    })),
    mobile: (mobile?.items ?? []).map(({ also_premises, ...i }) => ({
      ...i,
      mode: also_premises ? ("both" as const) : ("mobile" as const),
      ...details.get(i.public_id),
    })),
    nextFixed: fixed?.next ?? null,
    nextMobile: mobile?.next ?? null,
    cookie,
  };
}
