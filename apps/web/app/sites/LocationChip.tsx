import "./location-chip.css";
import { placeName, type Place } from "../catalogue/place";
import { LocationPicker } from "./LocationPicker";
import { UseMyLocation } from "./UseMyLocation";

export const LOCATION_CHIP_ID = "place";

/**
 * The location chip (redesign A3 and A4): where results are for, and one tap
 * to change it. It opens in place and works without JavaScript through the
 * picker's own link. The place goes into the page address, never into storage.
 */
export function LocationChip({
  place,
  action,
  keep = {},
}: {
  place: Place | null;
  /** The page to reload with the new place. */
  action: string;
  /** Filters that stay as they are. */
  keep?: Record<string, string | null | undefined>;
}) {
  const formId = `${LOCATION_CHIP_ID}-form`;
  return (
    <details className="cx-place" id={LOCATION_CHIP_ID}>
      <summary className={place ? "cx-loc" : "cx-loc unset"}>
        <svg
          className="cx-ic"
          viewBox="0 0 16 16"
          width="16"
          height="16"
          aria-hidden="true"
          focusable="false"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
        >
          <path d="M8 14.5S13 10 13 6.5a5 5 0 0 0-10 0C3 10 8 14.5 8 14.5Z" />
          <circle cx="8" cy="6.5" r="1.8" />
        </svg>
        {place ? (
          <>
            <span className="name">{place.near || "Your location"}</span>
            <span className="ch">Change</span>
          </>
        ) : (
          <span>Set your location</span>
        )}
      </summary>
      <form className="panel" id={formId} method="get" action={action}>
        <label htmlFor={`${LOCATION_CHIP_ID}-area`}>
          {place ? "Look somewhere else" : "Where should we look?"}
        </label>
        <LocationPicker id={`${LOCATION_CHIP_ID}-area`} />
        <UseMyLocation formId={formId} />
        <p>Only used to sort these results. We don&apos;t save it.</p>
        {place ? <a href={action}>Stop using {placeName(place)}</a> : null}
        <input type="hidden" name="lat" defaultValue="" />
        <input type="hidden" name="lng" defaultValue="" />
        <input type="hidden" name="near" defaultValue="" />
        {Object.entries(keep).map(([name, value]) =>
          value ? (
            <input key={name} type="hidden" name={name} value={value} />
          ) : null,
        )}
      </form>
    </details>
  );
}

/** Opens the chip from a button elsewhere on the page. */
export function openLocationChip(): void {
  const chip = document.getElementById(LOCATION_CHIP_ID);
  if (!(chip instanceof HTMLDetailsElement)) return;
  chip.open = true;
  chip.scrollIntoView({ block: "center" });
  document.getElementById(`${LOCATION_CHIP_ID}-area`)?.focus();
}
