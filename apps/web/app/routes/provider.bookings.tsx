/**
 * /my-business/bookings: requests to answer, coming jobs, quotes and past work
 * of the businesses the signed-in person owns or manages. RLS and two-step
 * sign-in decide which rows exist for them.
 */
import { data, Link } from "react-router";

import { throwStatus } from "../auth/http.server";
import {
  bookingPage,
  customerNames,
  customerOf,
  managedBusinesses,
} from "../server/bookings/business.server";
import {
  BUSINESS_STATE,
  expireDue,
  parseRange,
  rpc,
  when,
  type BookingState,
} from "../server/bookings/shared";
import { randText } from "../enquiries/view";
import { parseInvoiceList } from "../server/receipts/invoice-list";
import { ButtonLink } from "../ui/Button";
import { StatusLabel, type Tone } from "../ui/Chip";
import { StatusNote } from "../ui/Note";
import { PublicShell } from "../ui/public/PublicShell";
import type { Route } from "./+types/provider.bookings";

export const meta: Route.MetaFunction = () => [
  { title: "Bookings · CarworX" },
  { name: "robots", content: "noindex" },
];

const TABS = [
  { tab: "answer", label: "To answer", states: ["requested"] },
  {
    tab: "coming",
    label: "Coming up",
    states: ["awaiting_payment", "confirmed", "paid_after_expiry"],
  },
  {
    tab: "quotes",
    label: "Quotes",
    states: ["requested", "quoted", "approved"],
  },
  {
    tab: "past",
    label: "Past",
    states: ["completed", "cancelled", "declined", "lapsed", "payment_expired"],
  },
] as const;
type Tab = (typeof TABS)[number]["tab"];
const LIMIT = 100;

interface Booking {
  id: string;
  customer_id: string | null;
  state: BookingState;
  during: string;
  amount_minor: number | null;
  mobile: boolean;
  suburb: string | null;
  accept_by: string;
  parent_booking_id: string | null;
  service_offers: { name: string } | null;
}
interface Quote {
  id: string;
  customer_id: string | null;
  state: string;
  created_at: string;
  parent_booking_id: string | null;
  service_offers: { name: string } | null;
}
interface Row {
  id: string;
  href: string;
  name: string;
  initials: string;
  title: string;
  facts: string;
  tag: { tone: Tone; text: string };
}

const QUOTE_TAG: Record<string, Row["tag"]> = {
  requested: { tone: "warn", text: "Needs a price" },
  quoted: { tone: "info", text: "Sent" },
  approved: { tone: "ok", text: "Approved" },
};

export async function loader({ request, context }: Route.LoaderArgs) {
  const signedIn = await bookingPage(request, context.security);
  const db = signedIn.supabase;
  await expireDue(db);
  const wanted = new URL(request.url).searchParams.get("tab");
  const tab = TABS.find((t) => t.tab === wanted) ?? TABS[0];
  const { orgs, needsMfa } = await managedBusinesses(signedIn);

  const [counts, names, offers, invoices] = await Promise.all([
    Promise.all(
      TABS.map((t) =>
        db
          .from(t.tab === "quotes" ? "quotes" : "bookings")
          .select("id", { count: "exact", head: true })
          .in("organisation_id", orgs)
          .in("state", t.states),
      ),
    ),
    customerNames(signedIn, orgs),
    db
      .from("service_offers")
      .select("id", { count: "exact", head: true })
      .in("organisation_id", orgs)
      .eq("active", true),
    rpc(db, "provider_invoices"),
  ]);

  let rows: Row[];
  if (tab.tab === "quotes") {
    const found = await db
      .from("quotes")
      .select(
        "id, customer_id, state, created_at, parent_booking_id, service_offers(name)",
      )
      .in("organisation_id", orgs)
      .in("state", tab.states)
      .order("created_at", { ascending: false })
      .limit(LIMIT)
      .overrideTypes<Quote[], { merge: false }>();
    if (found.error !== null) throwStatus(503, signedIn.headers);
    rows = found.data.map((q) => {
      const who = customerOf(names, q.customer_id);
      return {
        id: q.id,
        href: `/my-business/quotes/${q.id}`,
        name: who.short,
        initials: who.initials,
        title: `${q.parent_booking_id === null ? "" : "Extra work · "}${q.service_offers?.name ?? "Service"}`,
        facts: `Started ${when(q.created_at)}`,
        tag: QUOTE_TAG[q.state] ?? { tone: "info", text: q.state },
      };
    });
  } else {
    const found = await db
      .from("bookings")
      .select(
        "id, customer_id, state, during, amount_minor, mobile, suburb, accept_by, parent_booking_id, service_offers(name)",
      )
      .in("organisation_id", orgs)
      .in("state", tab.states)
      .order(tab.tab === "answer" ? "accept_by" : "during", {
        ascending: tab.tab !== "past",
      })
      .limit(LIMIT)
      .overrideTypes<Booking[], { merge: false }>();
    if (found.error !== null) throwStatus(503, signedIn.headers);
    rows = found.data.map((b) => {
      const who = customerOf(names, b.customer_id);
      const state = BUSINESS_STATE[b.state];
      return {
        id: b.id,
        href: `/my-business/bookings/${b.id}`,
        name: who.short,
        initials: who.initials,
        title: `${b.parent_booking_id === null ? "" : "Extra work · "}${b.service_offers?.name ?? "Service"}`,
        facts: [
          when(parseRange(b.during).start),
          b.amount_minor === null ? null : randText(b.amount_minor),
          b.mobile ? `You travel to ${b.suburb ?? "them"}` : null,
        ]
          .filter((fact) => fact !== null)
          .join(" · "),
        tag:
          b.state === "requested"
            ? { tone: "warn", text: `Answer by ${when(b.accept_by)}` }
            : { tone: state.tone, text: state.label },
      };
    });
  }
  return data(
    {
      tab: tab.tab,
      needsMfa,
      manages: orgs.length > 0,
      setUp: (offers.count ?? 0) > 0,
      counts: counts.map((c) => (c.error === null ? c.count : null)),
      invoices: parseInvoiceList(invoices.data) !== null,
      rows,
      full: rows.length === LIMIT,
    },
    { headers: signedIn.headers },
  );
}

export { privateNoStore as headers } from "../server/bookings/headers";

const EMPTY: Record<Tab, string> = {
  answer: "Nothing needs an answer right now.",
  coming: "Nothing is booked yet.",
  quotes: "No open quotes.",
  past: "No past bookings yet.",
};

export default function ProviderBookings({ loaderData }: Route.ComponentProps) {
  const { tab, needsMfa, manages, setUp, counts, rows, full } = loaderData;
  return (
    <PublicShell signedIn>
      <section className="cx-mid cx-flow" aria-labelledby="bookings-h">
        <h1 id="bookings-h" className="cx-h1">
          Bookings
        </h1>
        <p className="cx-sub">
          Accept a request and the customer has 15 minutes to pay.{" "}
          <a href="/my-business">Your business</a>
        </p>
        {needsMfa ? (
          <>
            <StatusNote
              tone="warn"
              title="Finish two-step sign-in to see every booking."
            >
              One of your businesses asks its team to use it.
            </StatusNote>
            <div>
              <ButtonLink
                size="sm"
                href="/sign-in/security-code?returnTo=%2Fmy-business%2Fbookings"
              >
                Two-step sign-in
              </ButtonLink>
            </div>
          </>
        ) : null}
        {!manages ? (
          needsMfa ? null : (
            <div className="cx-empty center">
              <h2>Owners and managers answer bookings.</h2>
              <p>The jobs you were given are on your own list.</p>
              <ButtonLink href="/my-business/jobs">Your jobs</ButtonLink>
            </div>
          )
        ) : (
          <>
            {setUp ? null : (
              <StatusNote title="Customers can't book you yet.">
                Add your services, prices and hours to start taking bookings.
              </StatusNote>
            )}
            <div className="cx-actions">
              <ButtonLink
                href="/my-business/bookings/setup"
                variant={setUp ? "outline" : "primary"}
                size="sm"
              >
                {setUp ? "Services, prices and hours" : "Set up bookings"}
              </ButtonLink>
              <ButtonLink href="/my-business/jobs" variant="outline" size="sm">
                Your jobs
              </ButtonLink>
              <ButtonLink
                href="/my-business/earnings"
                variant="outline"
                size="sm"
              >
                Earnings
              </ButtonLink>
              <ButtonLink
                href="/my-business/history"
                variant="outline"
                size="sm"
              >
                History
              </ButtonLink>
              {loaderData.invoices ? (
                <ButtonLink
                  href="/my-business/invoices"
                  variant="outline"
                  size="sm"
                >
                  Invoices
                </ButtonLink>
              ) : null}
            </div>
            <nav aria-label="Bookings tabs" className="cx-tabs reviews">
              {TABS.map((t, i) => (
                <a
                  key={t.tab}
                  href={
                    t.tab === "answer"
                      ? "/my-business/bookings"
                      : `/my-business/bookings?tab=${t.tab}`
                  }
                  aria-current={tab === t.tab ? "true" : undefined}
                >
                  {t.label}
                  {counts[i] === null || counts[i] === undefined ? null : (
                    <span className="cx-tabcount">{counts[i]}</span>
                  )}
                </a>
              ))}
            </nav>
            {rows.length === 0 ? (
              <div className="cx-empty center">
                <h2>{EMPTY[tab]}</h2>
              </div>
            ) : (
              <ul className="cx-card cx-enq-list" data-bookings>
                {rows.map((r) => (
                  <li key={r.id} data-booking={r.id}>
                    <Link to={r.href}>
                      <span className="cx-av" aria-hidden="true">
                        {r.initials}
                      </span>
                      <span className="what">
                        <b>{r.title}</b>
                        <small>{r.name}</small>
                        <small>{r.facts}</small>
                      </span>
                      <StatusLabel tone={r.tag.tone}>{r.tag.text}</StatusLabel>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {full ? <p className="cx-small">Showing the first 100.</p> : null}
          </>
        )}
      </section>
    </PublicShell>
  );
}
