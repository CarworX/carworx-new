/** /account/enquiries: every business you've asked (approved screen 3, D-103). */
import { data, Link } from "react-router";

import { throwStatus } from "../auth/http.server";
import { requireSignedIn } from "../auth/session.server";
import { myEnquiries, type MyEnquiry } from "../enquiries/mine.server";
import { businessInitials, priceText, whenText } from "../enquiries/view";
import { claimCursor, parseClaimCursor } from "../server/providers/forms";
import { ButtonLink } from "../ui/Button";
import { Crumbs } from "../ui/Crumbs";
import { PublicShell } from "../ui/public/PublicShell";
import type { Route } from "./+types/account.enquiries";

export const meta: Route.MetaFunction = () => [
  { title: "My enquiries · CarworX" },
  { name: "robots", content: "noindex" },
];

const PAGE_SIZE = 20;
/** The most the RPC returns at once; a full page counts as "49+". */
const COUNT_MAX = 50;

function tagFor(e: MyEnquiry): {
  tone: "info" | "warn" | "quiet";
  text: string;
} {
  if (e.state === "closed")
    return {
      tone: "quiet",
      text:
        e.closed_by === "customer"
          ? "Closed by you"
          : e.last_kind === "decline"
            ? "They can't help"
            : "Closed by them",
    };
  if (e.state === "business") return { tone: "quiet", text: "Waiting" };
  return e.last_kind === "price_range"
    ? { tone: "info", text: "New reply" }
    : { tone: "warn", text: "Your turn" };
}

function previewFor(e: MyEnquiry, now: number): string {
  if (e.last_body === null) return `Sent ${whenText(e.created_at, now)}`;
  const price = priceText(e);
  if (price !== null) return `Price range: ${price}`;
  return `${e.last_side === "customer" ? "You" : "They"} wrote: ${e.last_body}`;
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const signedIn = await requireSignedIn(request, context.security);
  const db = signedIn.supabase;
  const url = new URL(request.url);
  const closed = url.searchParams.get("tab") === "closed";
  const before = parseClaimCursor(url.searchParams.get("before"));
  if (before === "invalid") throwStatus(404, signedIn.headers);
  const [rows, open, done] = await Promise.all([
    myEnquiries(db, { closed, before, limit: PAGE_SIZE + 1 }),
    myEnquiries(db, { closed: false, limit: COUNT_MAX }),
    myEnquiries(db, { closed: true, limit: COUNT_MAX }),
  ]);
  if (rows === null) throwStatus(503, signedIn.headers);
  const now = Date.now();
  const shown = rows.slice(0, PAGE_SIZE);
  const last = shown.at(-1);
  const count = (all: MyEnquiry[] | null) =>
    all === null
      ? null
      : all.length === COUNT_MAX
        ? `${String(COUNT_MAX - 1)}+`
        : String(all.length);
  return data(
    {
      closed,
      paged: before !== null,
      counts: { open: count(open), closed: count(done) },
      enquiries: shown.map((e) => ({
        id: e.id,
        business: e.listing_name,
        initials: businessInitials(e.listing_name),
        facts: [e.service_name, e.car]
          .filter((fact) => fact !== null)
          .join(" · "),
        preview: previewFor(e, now),
        tag: tagFor(e),
      })),
      older:
        rows.length > PAGE_SIZE && last !== undefined
          ? claimCursor({ created_at: last.last_activity_at, id: last.id })
          : null,
    },
    { headers: signedIn.headers },
  );
}

export function headers({ loaderHeaders }: Route.HeadersArgs) {
  const headers = new Headers(loaderHeaders);
  headers.set("Cache-Control", "private, no-store");
  return headers;
}

function tabHref(closed: boolean, before?: string): string {
  const query = new URLSearchParams();
  if (closed) query.set("tab", "closed");
  if (before !== undefined) query.set("before", before);
  return `/account/enquiries${query.size > 0 ? `?${query}` : ""}`;
}

export default function MyEnquiries({ loaderData }: Route.ComponentProps) {
  const { closed, paged, counts, enquiries, older } = loaderData;
  return (
    <PublicShell>
      <section className="cx-enq cx-flow" aria-labelledby="mine-h">
        <Crumbs
          items={[
            { label: "Account", href: "/account" },
            { label: "Enquiries" },
          ]}
        />
        <h1 id="mine-h" className="cx-h1">
          My enquiries
        </h1>
        <p className="cx-sub">
          Every business you&rsquo;ve asked, in one place.
        </p>
        <nav className="cx-tabs reviews" aria-label="Which enquiries">
          {[
            { closed: false, label: "Open", count: counts.open },
            { closed: true, label: "Closed", count: counts.closed },
          ].map((t) => (
            <a
              key={t.label}
              href={tabHref(t.closed)}
              aria-current={closed === t.closed ? "true" : undefined}
            >
              {t.label}
              {t.count === null ? null : (
                <span className="cx-tabcount">{t.count}</span>
              )}
            </a>
          ))}
        </nav>
        {enquiries.length === 0 ? (
          <div className="cx-empty center">
            <h2>{closed ? "Nothing closed yet." : "No open enquiries."}</h2>
            {closed ? null : (
              <>
                <p>Find a business and ask for a price. It&rsquo;s free.</p>
                <ButtonLink href="/search" variant="primary">
                  Find a service
                </ButtonLink>
              </>
            )}
          </div>
        ) : (
          <ul className="cx-card cx-enq-list" data-enquiries>
            {enquiries.map((e) => (
              <li key={e.id} data-enquiry={e.id}>
                <Link to={`/account/enquiries/${e.id}`}>
                  <span className="cx-av" aria-hidden="true">
                    {e.initials}
                  </span>
                  <span className="what">
                    <b>{e.business}</b>
                    {e.facts === "" ? null : <small>{e.facts}</small>}
                    <small className="preview">{e.preview}</small>
                  </span>
                  <span className={`cx-enq-tag ${e.tag.tone}`}>
                    {e.tag.text}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {paged || older !== null ? (
          <nav aria-label="More enquiries" className="cx-actions">
            {paged ? <Link to={tabHref(closed)}>Newest enquiries</Link> : null}
            {older !== null ? (
              <Link to={tabHref(closed, older)}>Show older enquiries</Link>
            ) : null}
          </nav>
        ) : null}
        <p className="cx-small">CarworX deletes enquiries after 12 months.</p>
      </section>
    </PublicShell>
  );
}
