/**
 * Public catalogue reads for category and listing pages (P2-3). These use the
 * publishable key against `listing_public`, the exact public projection that
 * anon may read (P2-1, A10). No location filter happens here: radius search
 * always goes through the scoped P2-2 wrapper.
 */
import type { HoursRow } from "../../catalogue/hours";

export interface PublicListing {
  public_id: string;
  display_name: string;
  description: string;
  metro: string;
  mode: "fixed" | "mobile" | "both";
  service_slug: string;
  service_name: string;
  category_slug: string;
  category_name: string;
  public_address: string | null;
  public_latitude: number | null;
  public_longitude: number | null;
  verification_labels: string[];
  /** R2 key of the listing's cover photo (D-098), or null. */
  cover_key?: string | null;
  rating_avg?: number | null;
  rating_count?: number;
  /** The page address, /business/<slug>. */
  slug?: string | null;
  /** Added for cards from the scoped read; absent when unknown. */
  hours?: HoursRow[] | undefined;
}

export interface CatalogueConfig {
  supabaseUrl: string;
  supabasePublishableKey: string;
}

const COLUMNS =
  "public_id,display_name,description,metro,mode,service_slug,service_name,category_slug,category_name,public_address,public_latitude,public_longitude,verification_labels,cover_key,rating_avg,rating_count,slug";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SLUG = /^[a-z][a-z0-9-]{0,79}$/;
export const PAGE_SIZE = 20;

export class CatalogueUnavailable extends Error {}

async function read(
  config: CatalogueConfig,
  query: URLSearchParams,
  send: typeof fetch,
): Promise<PublicListing[]> {
  const url = new URL("/rest/v1/listing_public", config.supabaseUrl);
  url.search = query.toString();
  try {
    const response = await send(url, {
      headers: {
        apikey: config.supabasePublishableKey,
        Authorization: `Bearer ${config.supabasePublishableKey}`,
        Accept: "application/json",
      },
      redirect: "manual", // Workers reject "error"; a 3xx is !ok and fails closed below.
      signal: AbortSignal.timeout(3_000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new CatalogueUnavailable();
    }
    return await response.json<PublicListing[]>();
  } catch {
    throw new CatalogueUnavailable();
  }
}

/** A page of live listings in the given category slugs, by public ID. */
export async function listingsInCategories(
  config: CatalogueConfig,
  slugs: readonly string[],
  after: string | null,
  comesToYou = false,
  send: typeof fetch = fetch,
): Promise<{ items: PublicListing[]; next: string | null }> {
  if (slugs.length === 0 || !slugs.every((s) => SLUG.test(s)))
    return { items: [], next: null };
  const query = new URLSearchParams({
    select: COLUMNS,
    category_slug: `in.(${slugs.join(",")})`,
    order: "public_id.asc",
    limit: String(PAGE_SIZE + 1),
  });
  if (comesToYou) query.set("mode", "in.(mobile,both)");
  if (after !== null && UUID.test(after)) query.set("public_id", `gt.${after}`);
  const rows = await read(config, query, send);
  const items = rows.slice(0, PAGE_SIZE);
  return {
    items,
    next: rows.length > PAGE_SIZE ? (items.at(-1)?.public_id ?? null) : null,
  };
}

/** The live listings among these public IDs, in the order asked. */
export async function listingsByIds(
  config: CatalogueConfig,
  ids: readonly string[],
  send: typeof fetch = fetch,
): Promise<PublicListing[]> {
  const wanted = ids.filter((id) => UUID.test(id));
  if (wanted.length === 0) return [];
  // In parts, so the address stays short.
  const parts = [];
  for (let i = 0; i < wanted.length; i += 50)
    parts.push(
      read(
        config,
        new URLSearchParams({
          select: COLUMNS,
          public_id: `in.(${wanted.slice(i, i + 50).join(",")})`,
        }),
        send,
      ),
    );
  const rows = (await Promise.all(parts)).flat();
  const found = new Map(rows.map((row) => [row.public_id, row]));
  return wanted.flatMap((id) => found.get(id) ?? []);
}

const ADDRESS = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * One live listing by its page address, or null. A former address or the
 * public ID finds it too; the page then forwards to `slug`.
 */
export async function listingByAddress(
  config: CatalogueConfig,
  address: string,
  send: typeof fetch = fetch,
): Promise<PublicListing | null> {
  if (address.length > 90 || !ADDRESS.test(address)) return null;
  const one = async (column: string, filter: string) => {
    const query = new URLSearchParams({ select: COLUMNS, limit: "1" });
    query.set(column, filter);
    return (await read(config, query, send))[0] ?? null;
  };
  if (UUID.test(address)) return one("public_id", `eq.${address}`);
  return (
    (await one("slug", `eq.${address}`)) ??
    (await one("former_slugs", `cs.{${address}}`))
  );
}

/** A live listing's page address by public ID, or null. */
export async function listingSlug(
  config: CatalogueConfig,
  id: string,
  send: typeof fetch = fetch,
): Promise<string | null> {
  if (!UUID.test(id)) return null;
  const query = new URLSearchParams({
    select: "slug",
    public_id: `eq.${id}`,
    limit: "1",
  });
  return (await read(config, query, send))[0]?.slug ?? null;
}

const COVER = /^covers\/[0-9a-f]{32}\.(?:jpg|png|webp)$/;

type CardDetails = Pick<
  PublicListing,
  "cover_key" | "rating_avg" | "rating_count" | "slug"
>;

/** Add photo and review summaries to search cards in one bounded public read. */
export async function listingCardDetails(
  config: CatalogueConfig,
  ids: readonly string[],
  send: typeof fetch = fetch,
): Promise<Map<string, CardDetails>> {
  const wanted = [...new Set(ids.filter((id) => UUID.test(id)))].slice(0, 100);
  if (wanted.length === 0) return new Map();
  try {
    const rows = await read(
      config,
      new URLSearchParams({
        select: "public_id,cover_key,rating_avg,rating_count,slug",
        public_id: `in.(${wanted.join(",")})`,
      }),
      send,
    );
    return new Map(
      rows.map((r) => [
        r.public_id,
        {
          cover_key:
            r.cover_key && COVER.test(r.cover_key) ? r.cover_key : null,
          rating_avg: r.rating_avg,
          rating_count: r.rating_count,
          slug: r.slug,
        },
      ]),
    );
  } catch {
    return new Map();
  }
}

/** True when this key is the current cover of a live listing. */
export async function isPublicCover(
  config: CatalogueConfig,
  key: string,
  send: typeof fetch = fetch,
): Promise<boolean> {
  if (!COVER.test(key)) return false;
  const rows = await read(
    config,
    new URLSearchParams({
      select: "public_id",
      cover_key: `eq.${key}`,
      limit: "1",
    }),
    send,
  );
  return rows.length === 1;
}

/** Every live business's address, for the sitemap. */
export async function liveSlugs(
  config: CatalogueConfig,
  send: typeof fetch = fetch,
): Promise<string[]> {
  const slugs: string[] = [];
  // The API returns at most 1,000 rows; a sitemap holds at most 50,000.
  for (let offset = 0; offset < 49_000; offset += 1000) {
    const query = new URLSearchParams({
      select: "slug",
      order: "slug.asc",
      limit: "1000",
      offset: String(offset),
    });
    const rows = await read(config, query, send);
    slugs.push(...rows.flatMap((r) => (r.slug ? [r.slug] : [])));
    if (rows.length < 1000) break;
  }
  return slugs;
}
