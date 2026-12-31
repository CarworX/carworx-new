/**
 * The place a visitor is looking from. It travels in the page address only:
 * CarworX stores no location, on the server or in the browser. Safe in both.
 */
export interface Place {
  lat: string;
  lng: string;
  /** The name to show, or "" for "Use my location". */
  near: string;
}

const DECIMAL = /^-?\d{1,2}(?:\.\d{1,8})?$/;
const NEAR = /^[\p{L}\p{N} .,'’()-]{1,120}$/u;

/** A South African point from the address, or null. */
export function readPlace(params: URLSearchParams): Place | null {
  const lat = params.get("lat") ?? "";
  const lng = params.get("lng") ?? "";
  if (!DECIMAL.test(lat) || !DECIMAL.test(lng)) return null;
  const [y, x] = [Number(lat), Number(lng)];
  if (!(y >= -35 && y <= -22 && x >= 16 && x <= 33)) return null;
  const near = params.get("near") ?? "";
  return { lat, lng, near: NEAR.test(near) ? near : "" };
}

/** `path` with this place and any other non-empty values. */
export function placeHref(
  path: string,
  place: Place | null,
  extra: Record<string, string | null | undefined> = {},
): string {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries({ ...place, ...extra }))
    if (value) query.set(name, value);
  const text = query.toString();
  return text ? `${path}?${text}` : path;
}

export function placeName(place: Place): string {
  return place.near || "your location";
}
