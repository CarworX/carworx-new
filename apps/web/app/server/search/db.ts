/**
 * Database access for P2-2 search through the scoped `catalogue_server` login
 * (D-081). Hosted: the connection string comes from the Hyperdrive binding
 * `CATALOGUE_DB`, so the Worker never holds a static password. The role can
 * only execute its `api` read functions; here that is `api.search_listings`
 * and `api.listings_hours`, each with bound parameters. Imported lazily, so
 * the Worker loads without a database driver path when the binding is absent.
 */
import { Client } from "pg";

import { readHours, type HoursRow } from "../../catalogue/hours";
import type { SearchArgs, SearchRow } from "./handler";

export const SEARCH_SQL =
  "select * from api.search_listings($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)";
export const LISTINGS_HOURS_SQL =
  "select public_id, day, opens, closes from api.listings_hours($1::uuid[])";
/** The function refuses more: the largest search page (20 + 20). */
export const HOURS_BATCH = 40;

/**
 * Hours per listing. A listing with no rows gets [] (none listed); one whose
 * rows don't read cleanly is left out (unknown).
 */
export function groupHours(
  ids: readonly string[],
  rows: readonly Record<string, unknown>[],
): Map<string, HoursRow[]> {
  const byId = new Map<string, unknown[]>(ids.map((id) => [id, []]));
  for (const { public_id, ...row } of rows) {
    const list = typeof public_id === "string" ? byId.get(public_id) : null;
    // A row we can't place means the answer isn't what we asked for.
    if (!list) return new Map();
    list.push(row);
  }
  const hours = new Map<string, HoursRow[]>();
  for (const [id, list] of byId) {
    const read = readHours(list);
    if (read) hours.set(id, read);
  }
  return hours;
}

/** Never throws: no function, a timeout or odd rows mean "hours unknown". */
async function queryHours(
  client: Client,
  listings: readonly string[],
): Promise<Map<string, HoursRow[]>> {
  const ids = [...new Set(listings)].slice(0, HOURS_BATCH);
  if (ids.length === 0) return new Map();
  try {
    const result = await client.query<Record<string, unknown>>(
      LISTINGS_HOURS_SQL,
      [ids],
    );
    return groupHours(ids, result.rows);
  } catch {
    return new Map();
  }
}

function connect(connectionString: string) {
  return new Client({
    connectionString,
    application_name: "carworx-search",
    connectionTimeoutMillis: 3_000,
    statement_timeout: 2_000,
    query_timeout: 2_500,
  });
}

/** Hours for cards on pages that don't search (Home and category pages). */
export function createListingsHours(connectionString: string) {
  return async (ids: readonly string[]): Promise<Map<string, HoursRow[]>> => {
    const client = connect(connectionString);
    await client.connect();
    try {
      return await queryHours(client, ids);
    } finally {
      await client.end().catch(() => undefined);
    }
  };
}

/** `withHours` adds each row's opening hours, for pages that show cards. */
export function createCatalogueSearch(
  connectionString: string,
  { withHours = false }: { withHours?: boolean } = {},
) {
  return async (args: SearchArgs): Promise<SearchRow[]> => {
    const client = connect(connectionString);
    await client.connect();
    try {
      const result = await client.query<SearchRow>(SEARCH_SQL, [
        args.lat,
        args.lng,
        args.service,
        args.category,
        args.radius,
        args.group,
        args.afterBucket,
        args.afterId,
        args.limit,
        args.q,
        args.comesToYou === true,
      ]);
      if (!withHours) return result.rows;
      const hours = await queryHours(
        client,
        result.rows.map((row) => row.public_id),
      );
      return result.rows.map((row) => ({
        ...row,
        hours: hours.get(row.public_id),
      }));
    } finally {
      await client.end().catch(() => undefined);
    }
  };
}
