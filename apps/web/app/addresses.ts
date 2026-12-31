/**
 * Page addresses that need more than a fixed path. Safe in the browser.
 *
 * A live business has one public address, /business/<name-and-town>, made by
 * the database (migration 20261231020000). Until a row carries it, the public
 * ID works in its place and the page forwards to the real address.
 */
export function businessHref(listing: {
  public_id: string;
  slug?: string | null | undefined;
}): string {
  return `/business/${listing.slug ?? listing.public_id}`;
}

/** Public pages a search engine should know by exactly one address. */
const INDEXED =
  /^\/(?:$|fines$|support$|privacy$|terms$|notify-me$|(?:business|services)\/[a-z0-9-]+$)/;

/**
 * The official path for a public page, without filters, sorting or tracking,
 * or null for pages that declare none. A later page of a category is its own
 * page, so it keeps its cursor.
 */
export function canonicalPath(pathname: string, search: string): string | null {
  if (!INDEXED.test(pathname)) return null;
  const after = new URLSearchParams(search).get("after");
  return after !== null && pathname.startsWith("/services/")
    ? `${pathname}?${new URLSearchParams({ after })}`
    : pathname;
}
