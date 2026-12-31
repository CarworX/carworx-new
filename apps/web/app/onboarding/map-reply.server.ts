import { field } from "../auth/forms";
import {
  checkQuota,
  checkSearchLimits,
  type LimiterNamespace,
} from "../server/search/limiter";
import { lookupPlace, pickerImage } from "./geo.server";
import { inSouthAfrica } from "./map";
import type { GeoReply } from "./PinPicker";

interface MapEnv {
  MAPBOX_SERVER_TOKEN?: string;
  SEARCH_LIMITER?: LimiterNamespace;
  SEARCH_LIMITER_SALT?: string;
}

const tokenOf = (env: unknown) => {
  const token = (env as MapEnv).MAPBOX_SERVER_TOKEN;
  return typeof token === "string" && token.length >= 20 ? token : null;
};
export const mapEnabled = (env: unknown) => tokenOf(env) !== null;

/** The pin picker's two lookups (find a place, draw the map), rate limited. */
export async function mapReply(
  request: Request,
  bindings: unknown,
  userId: string,
  form: FormData,
): Promise<{ reply: GeoReply; status: number }> {
  const problem = (text: string, status: number) => ({
    reply: { problem: text, candidates: null, map: null },
    status,
  });
  const env = bindings as MapEnv;
  const token = tokenOf(env);
  const locate = field(form, "intent") === "locate";
  if (token === null)
    return problem(
      "Map search is temporarily unavailable. Use your device location or try again later.",
      503,
    );
  const limit = await checkSearchLimits(
    env.SEARCH_LIMITER,
    env.SEARCH_LIMITER_SALT,
    request.headers.get("CF-Connecting-IP") ?? "unknown",
    userId,
  );
  if (limit.kind !== "allowed")
    return problem(
      "Map search is temporarily unavailable. Try again shortly.",
      limit.kind === "limited" ? 429 : 503,
    );
  const quota = await checkQuota(
    env.SEARCH_LIMITER,
    locate ? "geocode" : "map",
  );
  if (quota.kind !== "allowed")
    return problem(
      "Map search is temporarily unavailable. Try again later.",
      503,
    );
  if (locate) {
    const candidates = await lookupPlace(field(form, "place"), token);
    return candidates
      ? { reply: { problem: null, candidates, map: null }, status: 200 }
      : problem(
          "We couldn't find that place just now. Try again or use your device location.",
          503,
        );
  }
  const lat = field(form, "lat");
  const lng = field(form, "lng");
  const centre = { lat: Number(lat), lng: Number(lng) };
  if (!lat.trim() || !lng.trim() || !inSouthAfrica(centre))
    return problem("Choose a location in South Africa.", 400);
  const image = await pickerImage(centre, token);
  return image
    ? {
        reply: { problem: null, candidates: null, map: { image, centre } },
        status: 200,
      }
    : problem(
        "The map couldn't load. Try again or use your device location.",
        503,
      );
}
