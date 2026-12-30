/**
 * Opening hours for listing cards on Home and category pages. Never fails the
 * page: no binding, a slow database or a missing function give an empty map,
 * and those cards show no status at all.
 */
import type { HoursRow } from "../../catalogue/hours";

export async function cardHours(
  bindings: unknown,
  ids: readonly string[],
): Promise<Map<string, HoursRow[]>> {
  const connection = (
    bindings as { CATALOGUE_DB?: { connectionString?: unknown } } | undefined
  )?.CATALOGUE_DB?.connectionString;
  if (typeof connection !== "string" || !connection || ids.length === 0)
    return new Map();
  try {
    const { createListingsHours } = await import("../search/db");
    return await createListingsHours(connection)(ids);
  } catch {
    return new Map();
  }
}
