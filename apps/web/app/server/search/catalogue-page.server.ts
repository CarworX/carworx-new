import { geocodeArea } from "../geo/geocode";
import {
  checkQuota,
  checkSearchLimits,
  type LimiterNamespace,
} from "./limiter";
import type { SearchDeps } from "./handler";
import { buildSearchPage } from "./page";

interface SearchEnv {
  CATALOGUE_DB?: { connectionString?: unknown };
  SEARCH_LIMITER?: LimiterNamespace;
  SEARCH_LIMITER_SALT?: string;
  SEARCH_CURSOR_KEY?: string;
  MAPBOX_SERVER_TOKEN?: string;
}

/**
 * The rate limit, cursor key and database read every search uses. `withHours`
 * reads opening hours too, for pages that show listing cards.
 */
export async function catalogueSearchDeps(
  bindings: unknown,
  { withHours = false }: { withHours?: boolean } = {},
): Promise<SearchDeps> {
  const env = bindings as SearchEnv;
  const connection = env.CATALOGUE_DB?.connectionString;
  return {
    cursorKey: env.SEARCH_CURSOR_KEY,
    limits: (ip, session) =>
      checkSearchLimits(
        env.SEARCH_LIMITER,
        env.SEARCH_LIMITER_SALT,
        ip,
        session,
      ),
    search:
      typeof connection === "string" && connection.length > 0
        ? (await import("./db")).createCatalogueSearch(connection, {
            withHours,
          })
        : undefined,
  };
}

export async function cataloguePage(
  request: Request,
  bindings: unknown,
  options: { withHours?: boolean } = {},
) {
  const env = bindings as SearchEnv;
  return buildSearchPage(request, {
    ...(await catalogueSearchDeps(bindings, options)),
    quota: () => checkQuota(env.SEARCH_LIMITER, "geocode"),
    geocode: (area) => geocodeArea(area, env.MAPBOX_SERVER_TOKEN),
    mapEnabled:
      typeof env.MAPBOX_SERVER_TOKEN === "string" &&
      env.MAPBOX_SERVER_TOKEN.length >= 20,
  });
}
