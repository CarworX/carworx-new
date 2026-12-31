import { SetupHub } from "../team/Hub";
import { teamMembers } from "../team/server";
import { teamNeedsTwoStep } from "../team/two-step.server";
import { data } from "react-router";

import { businessHref } from "../addresses";
import { field } from "../auth/forms";
import { throwRedirect, throwStatus } from "../auth/http.server";
import { requireSignedIn } from "../auth/session.server";
import { CsrfField } from "../auth/ui";
import { bookingsOpen } from "../server/bookings/shared";
import { earnings } from "../server/money/business.server";
import { moneyView, periodFrom } from "../server/money/view";
import {
  parseId,
  parseDescription,
  parseReason,
  PROBLEM_TEXT,
  problemFrom,
  type Problem,
} from "../server/providers/forms";
import { Button, ButtonLink } from "../ui/Button";
import { StatusLabel } from "../ui/Chip";
import { TextField } from "../ui/Field";
import { ChangeText } from "../ui/money/MoneyView";
import { StatusNote } from "../ui/Note";
import { PublicShell } from "../ui/public/PublicShell";
import type { Route } from "./+types/provider";

export const meta: Route.MetaFunction = () => [
  { title: "Your business · CarworX" },
];

interface Membership {
  id: string;
  organisation_id: string;
  user_id: string;
  role: "owner" | "manager" | "staff";
  status: "active" | "revoked";
  created_at: string;
}
interface Listing {
  public_id: string;
  slug: string | null;
  organisation_id: string;
  display_name: string;
  description: string;
  status: "draft" | "submitted" | "live" | "suspended";
  mode: "fixed" | "mobile" | "both";
}
interface Decision {
  listing_public_id: string;
  decision: string;
  reason: string | null;
  decided_at: string;
}
const STATUS_COPY: Record<Listing["status"], string> = {
  draft: "Needs changes",
  submitted: "Waiting for review",
  live: "Live",
  suspended: "Suspended",
};

/**
 * /my-business: the signed-in person's businesses. Every read uses their own
 * JWT, so RLS decides what appears, and a revoked membership disappears on
 * the next request. Never selects or shows a mobile base or radius (A10).
 */
export async function loader({ request, context }: Route.LoaderArgs) {
  const signedIn = await requireSignedIn(request, context.security);
  const db = signedIn.supabase;
  const uid = signedIn.user.id;
  const url = new URL(request.url);
  const mine = await db
    .from("memberships")
    .select("id, organisation_id, user_id, role, status, created_at")
    .eq("user_id", uid)
    .eq("status", "active")
    .overrideTypes<Membership[], { merge: false }>();
  if (mine.error !== null) throwStatus(503, signedIn.headers);
  const orgIds = mine.data.map((m) => m.organisation_id);
  const controlled = mine.data
    .filter((m) => m.role !== "staff")
    .map((m) => m.organisation_id);
  const owned = mine.data
    .filter((m) => m.role === "owner")
    .map((m) => m.organisation_id);

  const [orgs, listings, members] = await Promise.all([
    db
      .from("organisations")
      .select("id, name")
      .in("id", orgIds)
      .overrideTypes<{ id: string; name: string }[], { merge: false }>(),
    db
      .from("listings")
      .select(
        "public_id, slug, organisation_id, display_name, description, status, mode",
      )
      .in("organisation_id", orgIds)
      .order("created_at")
      .overrideTypes<Listing[], { merge: false }>(),
    db
      .from("memberships")
      .select("id, organisation_id, user_id, role, status, created_at")
      .in("organisation_id", controlled)
      .order("created_at")
      .overrideTypes<Membership[], { merge: false }>(),
  ]);
  if (orgs.error !== null || listings.error !== null || members.error !== null)
    throwStatus(503, signedIn.headers);
  const liveListings = listings.data.filter(
    (listing) => listing.status === "live",
  );
  const hours =
    liveListings.length === 0
      ? null
      : await db
          .from("listing_hours")
          .select("listing_public_id")
          .in(
            "listing_public_id",
            liveListings.map((listing) => listing.public_id),
          )
          .overrideTypes<{ listing_public_id: string }[], { merge: false }>();
  const configuredHours =
    hours === null || hours.error !== null
      ? null
      : new Set(hours.data.map((row) => row.listing_public_id));
  const decisions = await db
    .from("listing_decisions")
    .select("listing_public_id, decision, reason, decided_at")
    .in(
      "listing_public_id",
      listings.data.map((l) => l.public_id),
    )
    .order("decided_at", { ascending: false })
    .overrideTypes<Decision[], { merge: false }>();
  if (decisions.error !== null) throwStatus(503, signedIn.headers);
  // D-103: how many enquiries wait for an answer; the inbox shows them. RLS
  // limits these to owners and managers.
  const waiting = await db
    .from("enquiries")
    .select("id", { count: "exact", head: true })
    .in("organisation_id", controlled)
    .eq("state", "business");
  if (waiting.error !== null) throwStatus(503, signedIn.headers);
  // B3: booking requests waiting for an answer, where bookings are open.
  const open = bookingsOpen(context.security.config);
  const requests =
    open && controlled.length > 0
      ? await db
          .from("bookings")
          .select("id", { count: "exact", head: true })
          .in("organisation_id", controlled)
          .eq("state", "requested")
          .gt("accept_by", new Date().toISOString())
      : null;
  if (requests !== null && requests.error !== null)
    throwStatus(503, signedIn.headers);
  // B9: what each business earned in the past month. The page still opens
  // without it, for example before two-step sign-in.
  const month = periodFrom(new URLSearchParams());
  const glance = new Map(
    await Promise.all(
      (open ? controlled : []).map(async (org) => {
        const report = await earnings(db, org, month.from, month.to);
        const view =
          report.error === null && report.data !== null
            ? moneyView(report.data, "business", "month").tiles[0]
            : undefined;
        return [org, view ?? null] as const;
      }),
    ),
  );
  const latest = new Map<string, Decision>();
  for (const d of decisions.data)
    if (!latest.has(d.listing_public_id)) latest.set(d.listing_public_id, d);

  // Listings their owner closed (finish-build PR 5): shown as "Closed", not
  // "Needs changes". Sending one for review again is the usual draft path.
  const closedIds = new Set<string>();
  for (const result of await Promise.all(
    controlled.map((org) => db.rpc("closed_listings", { p_org: org })),
  )) {
    if (result.error !== null) throwStatus(503, signedIn.headers);
    for (const row of (result.data ?? []) as { listing_public_id: string }[])
      closedIds.add(row.listing_public_id);
  }

  // Cover photo task status (D-098): which of my businesses have one.
  const coverRows = await db
    .from("listing_covers")
    .select("organisation_id")
    .in("organisation_id", controlled)
    .overrideTypes<{ organisation_id: string }[], { merge: false }>();
  if (coverRows.error !== null) throwStatus(503, signedIn.headers);
  const covered = new Set(coverRows.data.map((c) => c.organisation_id));

  // Real names for the owner's "People with access" list (members only).
  const names = new Map<string, string | null>();
  for (const rows of await Promise.all(
    owned.map((org) => teamMembers(signedIn, org)),
  ))
    for (const r of rows) names.set(r.user_id, r.display_name);

  const needsTwoStep = await teamNeedsTwoStep(db);

  return data(
    {
      csrf: context.security.csrfToken,
      needsTwoStep,
      uid,
      notice:
        (["applied", "done"] as const).find((k) => url.searchParams.has(k)) ??
        null,
      orgs: orgs.data.map((o) => ({
        ...o,
        role: mine.data.find((m) => m.organisation_id === o.id)?.role,
        listings: listings.data
          .filter((l) => l.organisation_id === o.id)
          .map((l) => ({
            ...l,
            decision: latest.get(l.public_id) ?? null,
            closed: closedIds.has(l.public_id),
          })),
        members: owned.includes(o.id)
          ? members.data
              .filter((m) => m.organisation_id === o.id)
              .map((m) => ({ ...m, name: names.get(m.user_id) ?? null }))
          : [],
        earned: glance.get(o.id) ?? null,
        hasCover: covered.has(o.id),
        hasTeam: members.data.some(
          (m) =>
            m.organisation_id === o.id &&
            m.status === "active" &&
            m.role !== "owner",
        ),
        hoursListing: ((live) => live?.slug ?? live?.public_id)(
          liveListings.find((listing) => listing.organisation_id === o.id),
        ),
        configuredHours:
          configuredHours === null
            ? null
            : configuredHours.has(
                liveListings.find((listing) => listing.organisation_id === o.id)
                  ?.public_id ?? "",
              ),
      })),
      bookings: open,
      bookingsWaiting: requests === null ? null : (requests.count ?? 0),
      enquiriesWaiting: controlled.length === 0 ? null : (waiting.count ?? 0),
    },
    { headers: signedIn.headers },
  );
}

export async function action({ request, context }: Route.ActionArgs) {
  const signedIn = await requireSignedIn(request, context.security);
  const form = await request.formData();
  const intent = field(form, "intent");
  const fail = (problem: Problem) =>
    data(
      { problem },
      {
        status: problem === "unavailable" ? 503 : 400,
        headers: signedIn.headers,
      },
    );
  let result: { error: { code?: string; message?: string } | null };
  if (intent === "resubmit") {
    const listing = parseId(form, "listing");
    const name = parseReason(form, "displayName", 2, 160);
    const description = parseDescription(form);
    if (listing === null || name === null || description === null)
      return fail("invalid_input");
    result = await signedIn.supabase.rpc("provider_resubmit", {
      p_listing: listing,
      p_display_name: name,
      p_description: description,
    });
  } else if (intent === "revoke") {
    // Former staff: the owner's own RLS update (memberships_update_owner).
    const membership = parseId(form, "membership");
    if (membership === null) return fail("invalid_input");
    const update = await signedIn.supabase
      .from("memberships")
      .update({ status: "revoked" })
      .eq("id", membership)
      .neq("user_id", signedIn.user.id)
      .select("id");
    result = {
      error:
        update.error ?? (update.data.length === 1 ? null : { code: "42501" }),
    };
  } else {
    return fail("invalid_input");
  }
  if (result.error !== null) return fail(problemFrom(result.error));
  return throwRedirect("/my-business?done=1", signedIn.headers);
}

const NOTICE = {
  applied: [
    "Application sent.",
    "An admin will review it. You'll see the outcome here.",
  ],
  done: ["Done.", ""],
} as const;

export default function Provider({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { orgs, csrf, uid, notice, needsTwoStep } = loaderData;
  return (
    <PublicShell signedIn>
      <h1 className="cx-h1">
        {orgs.length > 0 && orgs.every((org) => org.role === "staff")
          ? "Your work"
          : "Your business"}
      </h1>
      {notice ? (
        <div className="mt-4 max-w-[65ch]" data-notice={notice}>
          <StatusNote tone="ok" title={NOTICE[notice][0]}>
            {NOTICE[notice][1]}
          </StatusNote>
        </div>
      ) : null}
      {actionData?.problem ? (
        <div className="mt-4 max-w-[65ch]" data-problem={actionData.problem}>
          <StatusNote tone="err" title="That didn't work.">
            {PROBLEM_TEXT[actionData.problem]}
          </StatusNote>
        </div>
      ) : null}

      {needsTwoStep ? (
        <div className="mt-6 grid max-w-[65ch] gap-3" data-needs-two-step>
          <StatusNote
            tone="warn"
            title="Use your authenticator app to open your business."
          >
            One of your businesses asks its team for two-step sign-in.
          </StatusNote>
          <div>
            <ButtonLink
              href="/sign-in/security-code?returnTo=%2Fmy-business"
              variant="primary"
            >
              Two-step sign-in
            </ButtonLink>
          </div>
        </div>
      ) : null}
      {orgs.length === 0 && !needsTwoStep ? (
        <div className="mt-6 max-w-[65ch]">
          <StatusNote title="No business yet.">
            List your business for free. An admin checks it first.
          </StatusNote>
        </div>
      ) : null}
      <div className="mt-6">
        <ButtonLink href="/list-your-business" arrow>
          List a business
        </ButtonLink>
      </div>

      {orgs.length > 1 ? (
        <nav aria-label="Your businesses" className="mt-6 flex flex-wrap gap-3">
          {orgs.map((org) => (
            <ButtonLink
              key={org.id}
              href={`#business-${org.id}`}
              variant="outline"
              size="sm"
            >
              {org.name}
            </ButtonLink>
          ))}
        </nav>
      ) : null}

      {orgs.map((org) => (
        <section
          key={org.id}
          id={`business-${org.id}`}
          className="mt-10 scroll-mt-24"
          data-org={org.id}
        >
          <h2 className="type-title">{org.name}</h2>
          <SetupHub
            org={org.id}
            name={org.name}
            role={org.role}
            live={org.listings.some((listing) => listing.status === "live")}
            hoursListing={org.hoursListing}
            configuredHours={org.configuredHours}
            hasTeam={org.hasTeam}
            hasCover={org.hasCover}
            bookings={loaderData.bookings}
          />
          {org.earned === null ? null : (
            <div className="mn-tile mt-4" data-earned>
              <h3 className="mn-l">Earned, past month</h3>
              <div>
                <span className="mn-v">{org.earned.value}</span>
                {org.earned.change === null ? null : (
                  <ChangeText change={org.earned.change} />
                )}
              </div>
              <p className="cx-actions">
                <a
                  className="cx-tlink"
                  href={`/my-business/earnings?org=${org.id}`}
                >
                  Earnings
                </a>
                <a
                  className="cx-tlink"
                  href={`/my-business/history?org=${org.id}`}
                >
                  Booking history
                </a>
              </p>
            </div>
          )}
          {org.listings.map((l) => (
            <article
              key={l.public_id}
              className="rounded-2xl bg-[var(--surface)] mt-4 grid gap-3 p-4"
              data-listing={l.public_id}
              data-status={l.status}
            >
              <div className="flex flex-wrap items-center gap-2">
                <b>{l.display_name}</b>
                <StatusLabel
                  tone={
                    l.status === "live"
                      ? "ok"
                      : l.status === "suspended"
                        ? "err"
                        : "warn"
                  }
                >
                  {l.closed ? "Closed" : STATUS_COPY[l.status]}
                </StatusLabel>
              </div>
              {l.closed ? (
                <p className="type-body" data-closed>
                  You closed this listing, so it isn't in search. Send it for
                  review below to bring it back.
                </p>
              ) : null}
              <p className="type-body">
                {l.mode === "fixed"
                  ? "Customers visit your workshop."
                  : l.mode === "both"
                    ? "Customers visit your workshop, and you also go to them. Your service distance stays private."
                    : "You go to customers. Your base and distance stay private."}
              </p>
              {l.decision?.reason && !l.closed ? (
                <p className="type-body" data-decision={l.decision.decision}>
                  <b>Admin note:</b> {l.decision.reason}
                </p>
              ) : null}
              <div className="flex flex-wrap gap-4">
                {l.status === "live" ? (
                  <a className="cx-tlink" href={businessHref(l)}>
                    View your public listing
                  </a>
                ) : null}
                {(l.status === "live" || l.status === "draft") &&
                org.role !== "staff" ? (
                  <a
                    className="cx-tlink"
                    href={`/my-business/listing/${l.slug ?? l.public_id}`}
                  >
                    {l.status === "live"
                      ? "Edit your listing"
                      : "Edit services and place"}
                  </a>
                ) : null}
                <a
                  className="cx-tlink"
                  href={`/my-business/hours/${l.slug ?? l.public_id}`}
                  data-hours-link
                >
                  Opening hours
                </a>
              </div>
              {l.status === "draft" && org.role !== "staff" ? (
                <form method="post" className="grid gap-3">
                  <CsrfField token={csrf} />
                  <input type="hidden" name="intent" value="resubmit" />
                  <input type="hidden" name="listing" value={l.public_id} />
                  <TextField
                    label="Business name"
                    name="displayName"
                    defaultValue={l.display_name}
                    required
                    maxLength={160}
                  />
                  <div className="cx-field">
                    <label htmlFor={`d-${l.public_id}`}>What you do</label>
                    <textarea
                      id={`d-${l.public_id}`}
                      name="description"
                      className="cx-input"
                      defaultValue={l.description}
                      required
                      minLength={10}
                      maxLength={2000}
                      rows={3}
                    />
                  </div>
                  <div>
                    <Button type="submit">Send for review again</Button>
                  </div>
                </form>
              ) : null}
            </article>
          ))}
          {org.role === "owner" ? (
            <div className="mt-4">
              <h3 className="type-label">People with access</h3>
              <ul className="mt-2 grid gap-2">
                {org.members.map((m) => (
                  <li
                    key={m.id}
                    className="flex flex-wrap items-center gap-3"
                    data-member={m.id}
                    data-member-status={m.status}
                  >
                    <span>
                      {m.user_id === uid
                        ? "You"
                        : (m.name ??
                          (m.status === "active"
                            ? "Name not set yet"
                            : "Former member"))}{" "}
                      · {m.role} ·{" "}
                      {m.status === "active" ? "active" : "removed"}
                    </span>
                    {m.status === "active" && m.user_id !== uid ? (
                      <form method="post">
                        <CsrfField token={csrf} />
                        <input type="hidden" name="intent" value="revoke" />
                        <input type="hidden" name="membership" value={m.id} />
                        <Button type="submit" size="sm">
                          Remove access
                        </Button>
                      </form>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ))}

      {loaderData.bookingsWaiting !== null ? (
        <section className="mt-10" data-bookings-link>
          <h2 className="type-title">Bookings</h2>
          <p className="type-body-sm text-quiet mt-1">
            {loaderData.bookingsWaiting === 0
              ? "No booking is waiting for you."
              : loaderData.bookingsWaiting === 1
                ? "1 booking is waiting for your answer."
                : `${String(loaderData.bookingsWaiting)} bookings are waiting for your answer.`}
          </p>
          <ButtonLink href="/my-business/bookings" size="sm" className="mt-3">
            Open bookings
          </ButtonLink>
        </section>
      ) : null}
      {loaderData.enquiriesWaiting !== null ? (
        <section className="mt-10" data-enquiries-link>
          <h2 className="type-title">Enquiries</h2>
          <p className="type-body-sm text-quiet mt-1">
            {loaderData.enquiriesWaiting === 0
              ? "No enquiry is waiting for you."
              : loaderData.enquiriesWaiting === 1
                ? "1 enquiry is waiting for your reply."
                : `${String(loaderData.enquiriesWaiting)} enquiries are waiting for your reply.`}
          </p>
          <ButtonLink href="/my-business/enquiries" size="sm" className="mt-3">
            Open enquiries
          </ButtonLink>
        </section>
      ) : null}
    </PublicShell>
  );
}
