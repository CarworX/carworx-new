import { useMemo, useSyncExternalStore } from "react";
import { Link } from "react-router";

import { businessHref } from "../addresses";
import { placeHref, placeName, type Place } from "../catalogue/place";
import type { PublicListing } from "../server/catalogue/public";
import type { NearbyListing } from "../server/search/nearby.server";
import { Button } from "../ui/Button";
import { ListingCard } from "../sites/ListingCard";
import { LocationChip, openLocationChip } from "../sites/LocationChip";
import { SiteFooter } from "../ui/site/SiteFooter";
import { AnnouncementBar } from "../ui/site/AnnouncementBar";
import { SiteHeader } from "../ui/site/SiteHeader";
import { SERVICES } from "../ui/services";
import { useFinesOpen } from "../ui/site/useSiteViewer";
import {
  clearRecent,
  parseRecent,
  snapshotRecent,
  subscribeRecent,
} from "./recent";

/** Good morning / afternoon / evening, by South African time (UTC+2). */
export function greetingFor(now: Date): string {
  const sastHour = (now.getUTCHours() + 2) % 24;
  if (sastHour < 12) return "Good morning";
  if (sastHour < 17) return "Good afternoon";
  return "Good evening";
}

/** The service row: the four categories, then fines. */
const ROW = [
  { key: "wash", label: "Wash", to: "/services/wash-and-detailing" },
  { key: "repairs", label: "Repairs", to: "/services/repairs-and-maintenance" },
  {
    key: "glass",
    label: "Glass",
    to: "/services/glass-repair-and-replacement",
  },
  { key: "tyres", label: "Tyres", to: "/services/tyres-and-wheel-alignment" },
  { key: "fines", label: "Fines", to: "/fines/mine" },
] as const;

/**
 * The signed-in customer home (redesign A4, C3). Only the root loader's
 * viewer and the public catalogue feed it. Fines show the "not verified" state:
 * the ID check is not live yet (B-21), so no fine count is shown here.
 */
export function CustomerHome({
  firstName,
  listings,
  place = null,
  near = null,
  now = new Date(),
}: {
  firstName: string | null;
  listings: PublicListing[];
  /** Where to look, from the page address; never stored. */
  place?: Place | null;
  /** What is near that place; null when it couldn't be looked up. */
  near?: { fixed: NearbyListing[]; mobile: NearbyListing[] } | null;
  now?: Date;
}) {
  // Empty on the server (no localStorage there), read in the browser after hydration.
  const raw = useSyncExternalStore(subscribeRecent, snapshotRecent, () => null);
  const recent = useMemo(() => parseRecent(raw), [raw]);

  const browse = listings.slice(0, 6);
  const mobile = (
    place && near ? near.mobile : listings.filter((l) => l.mode !== "fixed")
  ).slice(0, 6);
  const finesOpen = useFinesOpen();
  const objectFor = (key: string) =>
    SERVICES.find((s) => s.key === key)?.object ?? "";

  return (
    <div className="cx-home cx-customer">
      <AnnouncementBar />
      <div className="cx-shell-top">
        <SiteHeader />
      </div>
      <main id="top" className="cx-cust">
        <section className="cx-cust-hero" aria-labelledby="cust-h">
          <h1 id="cust-h" className="cx-h1" suppressHydrationWarning>
            {firstName
              ? `${greetingFor(now)}, ${firstName}.`
              : `${greetingFor(now)}.`}
          </h1>
          <p className="cx-steel">What does your car need?</p>
          <LocationChip place={place} action="/" />
          <form
            className="cx-cust-search"
            method="get"
            action="/search"
            role="search"
            aria-label="Find a car service"
          >
            <label className="sr-only" htmlFor="cust-q">
              Search washes, repairs, tyres or a business
            </label>
            <input
              id="cust-q"
              name="q"
              type="search"
              placeholder="Search washes, repairs, tyres or a business"
            />
            <Button variant="primary" type="submit">
              Search
            </Button>
          </form>
        </section>

        <nav className="cx-svcrow" aria-label="Services">
          {ROW.filter((s) => finesOpen || s.key !== "fines").map((s) => (
            <Link
              key={s.key}
              to={s.key === "fines" ? s.to : placeHref(s.to, place)}
            >
              <span className="k">
                <img src={objectFor(s.key)} alt="" />
              </span>
              {s.label}
            </Link>
          ))}
        </nav>

        {place === null ? (
          <section className="cx-locprompt" aria-labelledby="where-h">
            <div>
              <h2 id="where-h">Where should we look?</h2>
              <p>
                Add a suburb or use your location to see businesses near you and
                the ones that come to you. We don&apos;t save it.
              </p>
            </div>
            <Button variant="primary" onClick={openLocationChip}>
              Set your location
            </Button>
          </section>
        ) : (
          <section aria-labelledby="row-near">
            <div className="cx-rowhead">
              <div>
                <h2 id="row-near">Near you</h2>
                <small>Within 25 km of {placeName(place)}, nearest first</small>
              </div>
              <Link to={placeHref("/search", place)}>See all →</Link>
            </div>
            {near && near.fixed.length > 0 ? (
              <div className="cx-rail">
                {near.fixed.slice(0, 6).map((l) => (
                  <ListingCard
                    key={l.public_id}
                    listing={l}
                    hours={l.hours}
                    now={now}
                    matched
                  />
                ))}
              </div>
            ) : (
              <p className="cx-small" role="status">
                {near
                  ? "No workshops listed near here yet. We're adding businesses every week."
                  : "We couldn't look near you just now. Try again in a moment."}
              </p>
            )}
          </section>
        )}

        {browse.length > 0 && !near?.fixed.length ? (
          <section aria-labelledby="row-browse">
            <div className="cx-rowhead">
              <div>
                <h2 id="row-browse">Browse businesses</h2>
                <small>Listed on CarworX, in every category</small>
              </div>
              <Link to="/search">See all →</Link>
            </div>
            <div className="cx-rail">
              {browse.map((l) => (
                <ListingCard
                  key={l.public_id}
                  listing={l}
                  hours={l.hours}
                  now={now}
                />
              ))}
            </div>
          </section>
        ) : null}

        {finesOpen ? <FinesCard /> : null}

        {mobile.length > 0 ? (
          <section aria-labelledby="row-mobile">
            <div className="cx-rowhead">
              <div>
                <h2 id="row-mobile">Comes to you</h2>
                <small>Mobile teams that work at your home or office</small>
              </div>
              <Link to={placeHref("/search", place, { comes_to_you: "1" })}>
                See all →
              </Link>
            </div>
            <div className="cx-rail">
              {mobile.map((l) => (
                <ListingCard
                  key={l.public_id}
                  listing={l}
                  hours={l.hours}
                  now={now}
                  matched={place !== null && near !== null}
                />
              ))}
            </div>
          </section>
        ) : null}

        {recent.length > 0 ? (
          <section aria-labelledby="row-recent">
            <div className="cx-rowhead">
              <div>
                <h2 id="row-recent">Recently viewed</h2>
                <small>Kept in this browser only</small>
              </div>
              <button
                type="button"
                className="cx-linkbtn"
                onClick={() => {
                  clearRecent();
                }}
              >
                Clear
              </button>
            </div>
            <div className="cx-rail">
              {recent.map((r) => (
                <Link
                  key={r.id}
                  className="cx-rcard"
                  to={businessHref({ public_id: r.id, slug: r.slug })}
                >
                  <span className="cx-rcard-name">{r.name}</span>
                  <span className="cx-rcard-svc">{r.service}</span>
                </Link>
              ))}
            </div>
          </section>
        ) : null}
      </main>
      <SiteFooter />
    </div>
  );
}

function FinesCard() {
  return (
    <section className="cx-fcard" aria-labelledby="fines-h">
      <div>
        <h2 id="fines-h">Check your traffic fines</h2>
        <p>Confirm your ID once, then see and pay fines here.</p>
      </div>
      <Link className="cx-btn primary" to="/fines/confirm-id">
        Get started
      </Link>
    </section>
  );
}
