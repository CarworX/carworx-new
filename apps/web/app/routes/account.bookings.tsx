/** /account/bookings: this person's bookings and quotes, what needs them first. */
import { data, Link } from "react-router";

import { businessInitials, randText } from "../enquiries/view";
import {
  bookingPage,
  myBookings,
  myQuotes,
  type MyBooking,
  type MyQuote,
} from "../server/bookings/customer.server";
import { CUSTOMER_STATE, when } from "../server/bookings/shared";
import { ButtonLink } from "../ui/Button";
import { StatusLabel } from "../ui/Chip";
import { PublicShell } from "../ui/public/PublicShell";
import type { Route } from "./+types/account.bookings";

export { privateNoStore as headers } from "../server/bookings/headers";
export const meta: Route.MetaFunction = () => [
  { title: "My bookings · CarworX" },
  { name: "robots", content: "noindex" },
];

const TABS = [
  { tab: "open", label: "Open" },
  { tab: "past", label: "Past" },
] as const;

const QUOTE_TAG = {
  requested: { tone: "info", label: "Waiting for a price" },
  quoted: { tone: "warn", label: "Quote ready: your turn" },
  approved: { tone: "info", label: "Approved" },
  paid: { tone: "ok", label: "Paid" },
  withdrawn: { tone: "info", label: "Closed by the business" },
  declined: { tone: "info", label: "You said no" },
} as const;

/** A booking still ahead, or waiting for someone. */
const openBooking = (b: MyBooking) =>
  ["requested", "awaiting_payment", "confirmed", "paid_after_expiry"].includes(
    b.state,
  );
/** Once approved, the booking it made says where things stand. */
const openQuote = (q: MyQuote) =>
  q.state === "requested" || q.state === "quoted";

export async function loader({ request, context }: Route.LoaderArgs) {
  const signedIn = await bookingPage(request, context.security);
  const [bookings, quotes] = await Promise.all([
    myBookings(signedIn),
    myQuotes(signedIn),
  ]);
  const past = new URL(request.url).searchParams.get("tab") === "past";
  const rows = [
    ...bookings.map((b) => ({
      open: openBooking(b),
      // Their turn first, then the next job.
      first: b.state === "awaiting_payment" || b.state === "paid_after_expiry",
      at: Date.parse(b.starts_at),
      row: {
        id: b.id,
        href: `/account/bookings/${b.id}`,
        initials: businessInitials(b.business),
        title: b.parent_id === null ? b.service : `Extra work: ${b.service}`,
        business: b.business,
        facts: [
          when(b.starts_at),
          b.amount_minor === null ? "" : randText(b.amount_minor),
        ]
          .filter(Boolean)
          .join(" · "),
        tag: CUSTOMER_STATE[b.state],
      },
    })),
    ...quotes
      .filter((q) => q.state !== "approved" && q.state !== "paid")
      .map((q) => ({
        open: openQuote(q),
        first: q.state === "quoted",
        at: Date.parse(q.created_at),
        row: {
          id: q.id,
          href: `/account/quotes/${q.id}`,
          initials: businessInitials(q.business),
          title: q.parent_id === null ? q.service : `Extra work: ${q.service}`,
          business: q.business,
          facts: `Asked ${when(q.created_at)}`,
          tag: QUOTE_TAG[q.state],
        },
      })),
  ];
  const shown = rows
    .filter((r) => r.open !== past)
    .sort((a, b) =>
      past ? b.at - a.at : Number(b.first) - Number(a.first) || a.at - b.at,
    );
  return data(
    {
      past,
      counts: [
        rows.filter((r) => r.open).length,
        rows.filter((r) => !r.open).length,
      ],
      rows: shown.map((r) => r.row),
    },
    { headers: signedIn.headers },
  );
}

export default function MyBookings({ loaderData }: Route.ComponentProps) {
  const { past, counts, rows } = loaderData;
  return (
    <PublicShell signedIn>
      <section className="cx-enq cx-flow" aria-labelledby="mine-h">
        <h1 id="mine-h" className="cx-h1">
          My bookings
        </h1>
        <p className="cx-sub">Every booking and quote, in one place.</p>
        <nav className="cx-tabs reviews" aria-label="Which bookings">
          {TABS.map((t, i) => (
            <a
              key={t.tab}
              href={hrefOf(t.tab)}
              aria-current={past === (t.tab === "past") ? "true" : undefined}
            >
              {t.label}
              <span className="cx-tabcount">{counts[i]}</span>
            </a>
          ))}
        </nav>
        {rows.length === 0 ? (
          <div className="cx-empty center">
            <h2>{past ? "Nothing here yet." : "No open bookings."}</h2>
            {past ? null : (
              <>
                <p>Find a business and pick a time that suits you.</p>
                <ButtonLink href="/search" variant="primary">
                  Find a service
                </ButtonLink>
              </>
            )}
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
                    <small>{r.business}</small>
                    <small>{r.facts}</small>
                  </span>
                  <StatusLabel tone={r.tag.tone}>{r.tag.label}</StatusLabel>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </PublicShell>
  );
}

function hrefOf(tab: (typeof TABS)[number]["tab"]) {
  return tab === "past" ? "/account/bookings?tab=past" : "/account/bookings";
}
