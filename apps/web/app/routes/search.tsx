import { useFinesOpen } from "../ui/site/useSiteViewer";
import { data } from "react-router";

import { CATEGORIES, findCategory } from "../catalogue/taxonomy";
import { cataloguePage } from "../server/search/catalogue-page.server";
import type { PageModel } from "../server/search/page";
import { ListingCard } from "../sites/ListingCard";
import { listingCardDetails } from "../server/catalogue/public";
import { SITES_LINKS, SitesShell } from "../sites/SitesShell";
import { UseMyLocation } from "../sites/UseMyLocation";
import { LocationPicker } from "../sites/LocationPicker";
import type { Route } from "./+types/search";

const STATUS: Partial<Record<PageModel["kind"], number>> = {
  rate_limited: 429,
  unavailable: 503,
  bad_request: 400,
  invalid_words: 400,
};

export async function loader({ request, context }: Route.LoaderArgs) {
  const { model, cookie } = await cataloguePage(
    request,
    context.cloudflare.env,
    { withHours: true },
  );
  const config = context.security.config;
  if (config && (model.kind === "results" || model.kind === "browse")) {
    const groups = [model.body.fixed, model.body.mobile, model.body.all];
    const items = groups.flatMap(
      (group): { public_id: string }[] => group?.items ?? [],
    );
    const details = await listingCardDetails(
      config,
      items.map((item) => item.public_id),
    );
    for (const item of items) Object.assign(item, details.get(item.public_id));
  }
  const headers = new Headers({ "Cache-Control": "private, no-store" });
  if (cookie) headers.append("Set-Cookie", cookie);
  if (model.kind === "rate_limited")
    headers.set("Retry-After", String(model.retryAfterSeconds));
  const now = new Date().toISOString();
  // From a "Comes to you" link: the page says so, and links back to everything.
  const here = new URL(request.url).searchParams;
  const only = here.get("comes_to_you") === "1";
  for (const key of ["comes_to_you", "all_cursor", "mobile_cursor"])
    here.delete(key);
  const showAll = only ? `/search?${here}` : null;
  return data(
    { ...model, now, showAll },
    { status: STATUS[model.kind] ?? 200, headers },
  );
}

/** Search results reveal a location: never cached anywhere. */
export const headers: Route.HeadersFunction = () => ({
  "Cache-Control": "private, no-store",
});

export const meta: Route.MetaFunction = () => [
  { title: "Search · CarworX" },
  { name: "robots", content: "noindex" },
];

const SUB: Record<string, string> = {
  "": "Washes, repairs, glass and tyres from businesses near you.",
  "wash-and-detailing": "A little care goes a long way.",
  "repairs-and-maintenance": "Keep your car moving.",
  "glass-repair-and-replacement": "Clear answers for chips and cracks.",
  "tyres-and-wheel-alignment": "A smoother, safer drive.",
};

function categoryLabel(slug: string) {
  return findCategory(slug)?.label ?? "All services";
}

export const links: Route.LinksFunction = () => [...SITES_LINKS];

/** The preview's search screen (app.js `search()`), with the real search. */
export default function SearchPage({ loaderData: m }: Route.ComponentProps) {
  const category = "category" in m ? m.category : "";
  const tabs =
    m.kind === "results" || m.kind === "browse"
      ? m.categoryLinks.map((c) => ({ ...c }))
      : CATEGORIES.map((c) => ({
          slug: c.slug,
          label: c.label,
          href: `/services/${c.slug}`,
          current: false,
        }));
  return (
    <SitesShell>
      <h1 className="cx-h1">
        {m.kind === "results" || (m.kind === "browse" && m.category)
          ? categoryLabel(m.category)
          : "Find a car service"}
      </h1>
      <p className="lead">{SUB[category] ?? SUB[""]}</p>
      {m.showAll ? (
        <p>
          Showing only businesses that come to you.{" "}
          <a href={m.showAll}>Show all →</a>
        </p>
      ) : null}
      <div className="service-tabs" aria-label="Service categories">
        {tabs.map((t) => (
          <a
            key={t.slug || "all"}
            className={t.current ? "chip active" : "chip"}
            href={t.href}
            aria-current={t.current ? "page" : undefined}
          >
            {t.label}
          </a>
        ))}
        <FinesChip />
      </div>
      <div className="layout">
        <div className="stack">
          <SearchCard m={m} />
          <Body m={m} now={new Date(m.now)} />
        </div>
        <Summary m={m} />
      </div>
    </SitesShell>
  );
}

function SearchCard({ m }: { m: PageModel }) {
  const words = "q" in m ? (m.q ?? "") : "";
  return (
    <form className="card" id="search-form" method="get" action="/search">
      <label htmlFor="words">
        <strong>What do you need?</strong>
      </label>
      <p className="muted small">
        Service or business name, e.g. “tyre fitment”. Optional.
      </p>
      <div className="searchbox" style={{ marginBottom: 16 }}>
        <input
          name="q"
          id="words"
          defaultValue={words}
          maxLength={60}
          autoComplete="off"
          enterKeyHint="search"
        />
      </div>
      <label htmlFor="location">
        <strong>Where?</strong>
      </label>
      <p className="muted small">
        {m.kind === "results"
          ? `Leave empty to keep searching near ${m.near || "your location"}. Not stored.`
          : "Street address, suburb, town or postcode. Optional, used for this search."}
      </p>
      <div className="searchbox">
        <LocationPicker id="location" />
        <button className="btn" type="submit">
          Search →
        </button>
      </div>
      {"category" in m && m.category ? (
        <input type="hidden" name="category" value={m.category} />
      ) : null}
      {"radius" in m ? (
        <input type="hidden" name="radius" value={m.radius} />
      ) : null}
      <input
        type="hidden"
        name="lat"
        defaultValue={m.kind === "results" ? m.lat : ""}
      />
      <input
        type="hidden"
        name="lng"
        defaultValue={m.kind === "results" ? m.lng : ""}
      />
      <input
        type="hidden"
        name="near"
        defaultValue={m.kind === "results" ? m.near : ""}
      />
      <UseMyLocation formId="search-form" />
    </form>
  );
}

function Notice({
  tone = "",
  children,
}: {
  tone?: "" | "blue" | "green";
  children: React.ReactNode;
}) {
  return (
    <div className={tone ? `notice ${tone}` : "notice"} role="status">
      {children}
    </div>
  );
}

function Body({ m, now }: { m: PageModel; now: Date }) {
  switch (m.kind) {
    case "browse":
      return <Browse m={m} now={now} />;
    case "invalid_words":
      return (
        <Notice>
          <strong>Check what you typed.</strong> Use letters, numbers and
          spaces, 2 to 60 characters.
        </Notice>
      );
    case "invalid_area":
      return (
        <Notice>
          <strong>Check the area name.</strong> Use letters, numbers and spaces
          only, up to 80 characters.
        </Notice>
      );
    case "no_area":
      return (
        <Notice>
          <strong>We couldn't find "{m.area}".</strong> Try a nearby suburb or
          town, or your postcode.
        </Notice>
      );
    case "area_unavailable":
      return (
        <Notice>
          <strong>Area search isn't available right now.</strong> Please try
          again later.
        </Notice>
      );
    case "choose":
      return (
        <article className="card">
          <h2>Which “{m.area}” did you mean?</h2>
          <ul className="list">
            {m.choices.map((c) => (
              <li key={c.href}>
                <a href={c.href}>{c.label}</a>
              </li>
            ))}
          </ul>
        </article>
      );
    case "rate_limited":
      return (
        <Notice>
          <strong>Too many searches.</strong> Please wait {m.retryAfterSeconds}{" "}
          seconds and try again.
        </Notice>
      );
    case "unavailable":
      return (
        <Notice>
          <strong>Search isn't available right now.</strong> Please try again in
          a moment.
        </Notice>
      );
    case "bad_request":
      return (
        <Notice>
          <strong>That search link has expired.</strong> Search again from the
          form above.
        </Notice>
      );
    case "results":
      return <Results m={m} now={now} />;
  }
}

/** Browsing without a location (D-097): every live business, no distance. */
function Browse({
  m,
  now,
}: {
  m: Extract<PageModel, { kind: "browse" }>;
  now: Date;
}) {
  const items = m.body.all?.items ?? [];
  const count =
    items.length === 1 ? "1 result" : `${String(items.length)} results`;
  return (
    <>
      <div className="between">
        <div>
          <h2>
            {m.q
              ? `Businesses matching “${m.q}”`
              : "Businesses you can explore"}
          </h2>
          <p className="muted small">
            Free to browse, no account needed. Add an area to sort by distance.
          </p>
        </div>
        <span className="tag gray">
          {m.moreAll ? `${count} so far` : count}
        </span>
      </div>
      {items.length === 0 ? (
        <article className="card">
          <h2>
            {m.q
              ? `Nothing matches “${m.q}” yet.`
              : "No businesses listed yet."}
          </h2>
          <p>
            We're adding businesses area by area. Try another word, or tell us
            what you need and we'll let you know when one joins.
          </p>
          <div className="bar">
            <a
              className="btn"
              href={`/notify-me?category=${encodeURIComponent(m.category)}`}
            >
              Tell me when one joins →
            </a>
            <a className="btn secondary" href="/search">
              Clear search
            </a>
          </div>
        </article>
      ) : null}
      {items.map((l) => (
        <ListingCard key={l.public_id} listing={l} hours={l.hours} now={now} />
      ))}
      {m.moreAll ? (
        <a className="btn secondary" href={m.moreAll}>
          More businesses →
        </a>
      ) : null}
    </>
  );
}

function Results({
  m,
  now,
}: {
  m: Extract<PageModel, { kind: "results" }>;
  now: Date;
}) {
  const fixed = m.body.fixed?.items ?? [];
  const mobile = m.body.mobile?.items ?? [];
  const total = fixed.length + mobile.length;
  return (
    <>
      <div className="between">
        <div>
          <h2>Businesses near {m.near || "you"}</h2>
          <p className="muted small">
            Distances are straight-line estimates · within {m.radius} km
          </p>
        </div>
        <span className="tag gray">
          {total === 1 ? "1 result" : `${String(total)} results`}
        </span>
      </div>
      <nav className="service-tabs" aria-label="Distance">
        {m.radiusLinks.map((r) => (
          <a
            key={r.radius}
            href={r.href}
            className={r.current ? "chip active" : "chip"}
            aria-current={r.current ? "true" : undefined}
          >
            Within {r.radius} km
          </a>
        ))}
      </nav>
      {total === 0 ? (
        <article className="card">
          <h2>No providers found here yet.</h2>
          <p>
            We're adding businesses area by area. This doesn't mean there are
            none near you, only that none are listed with us yet.
          </p>
          <div className="bar">
            <a
              className="btn"
              href={`/notify-me?category=${encodeURIComponent(m.category)}`}
            >
              Tell me when one joins →
            </a>
            <a className="btn secondary" href="/search">
              Try another area
            </a>
          </div>
        </article>
      ) : null}
      {m.body.fixed !== null && fixed.length > 0 ? (
        <section aria-labelledby="fixed-h" className="stack">
          <h3 id="fixed-h">Workshops you visit</h3>
          {m.mapImage ? (
            <figure className="card">
              <img
                src={m.mapImage}
                width={640}
                height={360}
                style={{ width: "100%", height: "auto", borderRadius: 12 }}
                alt="Map of the workshops listed below. Mobile providers are not shown on the map."
              />
              <figcaption className="small muted">
                Map shows workshops only. The list has every result.
              </figcaption>
            </figure>
          ) : m.showMap ? (
            <p className="small">
              <a href={m.showMap}>Show workshops on a map →</a>
            </p>
          ) : null}
          {fixed.map((f) => (
            <ListingCard
              key={f.public_id}
              listing={{ ...f, mode: "fixed" }}
              hours={f.hours}
              now={now}
              matched
            />
          ))}
          {m.moreFixed ? (
            <a className="btn secondary" href={m.moreFixed}>
              More workshops →
            </a>
          ) : null}
        </section>
      ) : null}
      {m.body.mobile !== null && mobile.length > 0 ? (
        <section aria-labelledby="mobile-h" className="stack">
          <h3 id="mobile-h">Providers who come to you</h3>
          <p className="muted small">
            They serve your approximate area. Coverage is confirmed before any
            booking.
          </p>
          {mobile.map((p) => (
            <ListingCard
              key={p.public_id}
              listing={{ ...p, mode: p.also_premises ? "both" : "mobile" }}
              hours={p.hours}
              now={now}
              matched
            />
          ))}
          {m.moreMobile ? (
            <a className="btn secondary" href={m.moreMobile}>
              More mobile providers →
            </a>
          ) : null}
        </section>
      ) : null}
      <Notice tone="blue">
        Can't find what you're looking for? Search another suburb, or{" "}
        <a href={`/notify-me?category=${encodeURIComponent(m.category)}`}>
          tell us what you need →
        </a>
      </Notice>
    </>
  );
}

/** The preview's summary card, describing this search. */
function Summary({ m }: { m: PageModel }) {
  return (
    <aside className="card summary">
      <span className="eyebrow">Your search</span>
      <h3>{"category" in m ? categoryLabel(m.category) : "All services"}</h3>
      <div>
        <span>Area</span>
        <strong>
          {m.kind === "results" ? m.near || "Your location" : "Not chosen yet"}
        </strong>
      </div>
      {"q" in m && m.q ? (
        <div>
          <span>Looking for</span>
          <strong>{m.q}</strong>
        </div>
      ) : null}
      <div>
        <span>Distance</span>
        <strong>
          {m.kind === "results" ? `Within ${String(m.radius)} km` : "—"}
        </strong>
      </div>
      <hr className="rule" />
      <p className="muted small">
        Every label on a listing says exactly what CarworX checked. Your
        location is used for this search only.
      </p>
    </aside>
  );
}

/** Fines beside the service categories, where My fines is open. */
function FinesChip() {
  return useFinesOpen() ? (
    <a className="chip" href="/fines">
      Fines &amp; Vehicle Admin
    </a>
  ) : null;
}
