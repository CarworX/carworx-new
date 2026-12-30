/**
 * /provider/enquiries: what customers asked the businesses the signed-in
 * member owns or manages, by whose turn it is (D-103). RLS decides which rows
 * exist for them; the sender's email address is never read here.
 */
import { data, Link } from "react-router";

import { throwStatus } from "../auth/http.server";
import { requireSignedIn } from "../auth/session.server";
import {
  serviceText,
  shortName,
  timingText,
  waitingTag,
  whenText,
  type Tag,
} from "../enquiries/view";
import {
  claimCursor,
  PAGE_SIZE,
  parseClaimCursor,
} from "../server/providers/forms";
import { initialsOf } from "../sites/Reviews";
import { Crumbs } from "../ui/Crumbs";
import { PublicShell } from "../ui/public/PublicShell";
import type { Route } from "./+types/provider.enquiries";

export const meta: Route.MetaFunction = () => [
  { title: "Enquiries · CarworX" },
  { name: "robots", content: "noindex" },
];

const TABS = [
  { tab: "reply", state: "business", label: "To reply" },
  { tab: "replied", state: "customer", label: "Replied" },
  { tab: "closed", state: "closed", label: "Closed" },
] as const;
type Tab = (typeof TABS)[number]["tab"];

interface Row {
  id: string;
  sender_name: string;
  service_slug: string | null;
  car: string | null;
  timing: string | null;
  message: string;
  closed_by: string | null;
  last_activity_at: string;
  enquiry_messages: { side: string; body: string }[];
}

function tabHref(tab: Tab, before?: string): string {
  const query = new URLSearchParams();
  if (tab !== "reply") query.set("tab", tab);
  if (before !== undefined) query.set("before", before);
  return `/provider/enquiries${query.size > 0 ? `?${query}` : ""}`;
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const signedIn = await requireSignedIn(request, context.security);
  const db = signedIn.supabase;
  const url = new URL(request.url);
  const tab =
    TABS.find((t) => t.tab === url.searchParams.get("tab")) ?? TABS[0];
  const cursor = parseClaimCursor(url.searchParams.get("before"));
  if (cursor === "invalid") throwStatus(404, signedIn.headers);
  const memberships = await db
    .from("memberships")
    .select("organisation_id, role")
    .eq("user_id", signedIn.user.id)
    .eq("status", "active")
    .overrideTypes<
      { organisation_id: string; role: string }[],
      { merge: false }
    >();
  if (memberships.error !== null) throwStatus(503, signedIn.headers);
  const orgs = memberships.data
    .filter((m) => m.role !== "staff")
    .map((m) => m.organisation_id);

  const page = db
    .from("enquiries")
    .select(
      "id, sender_name, service_slug, car, timing, message, closed_by, last_activity_at, enquiry_messages(side, body)",
    )
    .in("organisation_id", orgs)
    .eq("state", tab.state);
  if (cursor !== null)
    page.or(
      `last_activity_at.lt."${cursor.at}",and(last_activity_at.eq."${cursor.at}",id.lt.${cursor.id})`,
    );
  const [rows, ...counts] = await Promise.all([
    page
      .order("last_activity_at", { ascending: false })
      .order("id", { ascending: false })
      .order("created_at", {
        referencedTable: "enquiry_messages",
        ascending: false,
      })
      .limit(1, { referencedTable: "enquiry_messages" })
      .limit(PAGE_SIZE + 1)
      .overrideTypes<Row[], { merge: false }>(),
    ...TABS.map((t) =>
      db
        .from("enquiries")
        .select("id", { count: "exact", head: true })
        .in("organisation_id", orgs)
        .eq("state", t.state),
    ),
  ]);
  if (rows.error !== null) throwStatus(503, signedIn.headers);
  const now = Date.now();
  const shown = rows.data.slice(0, PAGE_SIZE);
  const last = shown.at(-1);
  return data(
    {
      tab: tab.tab,
      paged: cursor !== null,
      counts: counts.map((c) => (c.error === null ? c.count : null)),
      enquiries: shown.map((e) => {
        const latest = e.enquiry_messages[0];
        const closedTag: Tag = {
          tone: "info",
          text: e.closed_by === "business" ? "Closed by you" : "Closed by them",
        };
        return {
          id: e.id,
          name: shortName(e.sender_name),
          initials: initialsOf(e.sender_name),
          facts: [serviceText(e.service_slug), e.car, timingText(e.timing)]
            .filter((fact) => fact !== null)
            .join(" · "),
          preview: latest?.body ?? e.message,
          mine: latest?.side === "business",
          when: whenText(e.last_activity_at, now),
          tag:
            tab.tab === "reply"
              ? waitingTag(e.last_activity_at, latest !== undefined, now)
              : tab.tab === "closed"
                ? closedTag
                : null,
        };
      }),
      older:
        rows.data.length > PAGE_SIZE && last !== undefined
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

const EMPTY: Record<Tab, string> = {
  reply: "Nothing needs a reply right now.",
  replied: "No enquiries are waiting on a customer.",
  closed: "No closed enquiries yet.",
};

export default function ProviderEnquiries({
  loaderData,
}: Route.ComponentProps) {
  const { tab, counts, enquiries, older, paged } = loaderData;
  return (
    <PublicShell signedIn>
      <section className="cx-mid cx-flow" aria-labelledby="enquiries-h">
        <Crumbs
          items={[
            { label: "Your business", href: "/provider" },
            { label: "Enquiries" },
          ]}
        />
        <h1 id="enquiries-h" className="cx-h1">
          Enquiries
        </h1>
        <p className="cx-sub">
          Quick replies win more work. New ones are at the top.
        </p>
        <nav aria-label="Enquiries tabs" className="cx-tabs reviews">
          {TABS.map((t, i) => (
            <a
              key={t.tab}
              href={tabHref(t.tab)}
              aria-current={tab === t.tab ? "true" : undefined}
            >
              {t.label}
              {counts[i] === null || counts[i] === undefined ? null : (
                <span className="cx-tabcount">{counts[i]}</span>
              )}
            </a>
          ))}
        </nav>
        {enquiries.length === 0 ? (
          <div className="cx-empty center">
            <h2>{EMPTY[tab]}</h2>
          </div>
        ) : (
          <ul className="cx-card cx-enq-list" data-enquiries>
            {enquiries.map((e) => (
              <li key={e.id} data-enquiry={e.id}>
                <Link to={`/provider/enquiries/${e.id}`}>
                  <span className="cx-av" aria-hidden="true">
                    {e.initials}
                  </span>
                  <span className="what">
                    <b>{e.name}</b>
                    {e.facts === "" ? null : <small>{e.facts}</small>}
                    <small className="preview">
                      {e.mine ? "You: " : ""}&ldquo;{e.preview}&rdquo;
                    </small>
                  </span>
                  {e.tag === null ? (
                    <small className="when">{e.when}</small>
                  ) : (
                    <span
                      className={`cx-enq-tag ${tab === "closed" ? "quiet" : e.tag.tone}`}
                    >
                      {e.tag.text}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
        {paged || older !== null ? (
          <nav aria-label="More enquiries" className="cx-actions">
            {paged ? <Link to={tabHref(tab)}>Newest enquiries</Link> : null}
            {older !== null ? (
              <Link data-enquiries-older to={tabHref(tab, older)}>
                Show older enquiries
              </Link>
            ) : null}
          </nav>
        ) : null}
        <p className="cx-small">CarworX deletes enquiries after 12 months.</p>
      </section>
    </PublicShell>
  );
}
