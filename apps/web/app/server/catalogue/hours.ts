/**
 * Public opening hours (Claude 26 §5) through the scoped `catalogue_server`
 * login (Hyperdrive `CATALOGUE_DB`, D-081). The role can execute
 * `api.listing_hours`, which returns rows for live listings only; anon still
 * has no access to `listing_hours`. One bound-parameter call per page view.
 * Imported lazily, like search/db.ts.
 */
import { Client } from "pg";

import { readHours, type HoursRow } from "../../catalogue/hours";

export const HOURS_SQL = "select day, opens, closes from api.listing_hours($1)";

export const BOOKABLE_SQL = "select api.takes_bookings($1) as bookable";

/** One call as `catalogue_server`, on its own short-lived connection. */
async function readRows(
  connectionString: string,
  sql: string,
  listing: string,
): Promise<unknown[]> {
  const client = new Client({
    connectionString,
    application_name: "carworx-hours",
    connectionTimeoutMillis: 3_000,
    statement_timeout: 2_000,
    query_timeout: 2_500,
  });
  await client.connect();
  try {
    return (await client.query(sql, [listing])).rows as unknown[];
  } finally {
    await client.end().catch(() => undefined);
  }
}

export function createHoursReader(connectionString: string) {
  return async (listing: string): Promise<HoursRow[] | null> =>
    readHours(await readRows(connectionString, HOURS_SQL, listing));
}

/** Whether a live listing has a service that can be booked (B4). */
export async function readBookable(
  connectionString: string,
  listing: string,
): Promise<boolean> {
  const [row] = await readRows(connectionString, BOOKABLE_SQL, listing);
  return (row as { bookable?: unknown } | undefined)?.bookable === true;
}
