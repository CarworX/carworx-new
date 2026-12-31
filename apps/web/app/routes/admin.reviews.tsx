/**
 * /admin/reviews?status=…: reviews that readers reported (A8 moderation),
 * oldest report first, and the ones already hidden or kept.
 */
import sentIll from "../../../../planning/design/brand/exports/studio/illustrations/carworx-ill-sent.svg?url";
import { data, Link } from "react-router";

import { QueueFilters } from "../admin-onboarding/QueueFilters";
import { throwStatus } from "../auth/http.server";
import { requireAdmin } from "../server/providers/admin.server";
import { PAGE_SIZE, parsePage } from "../server/providers/forms";
import {
  adminDecidedCount,
  adminDecidedReviews,
  adminReviewQueue,
  listingNames,
  type DecidedReviewRow,
} from "../server/reviews/reviews.server";
import { AdminShell, Pager } from "../ui/admin/AdminShell";
import { StatusNote } from "../ui/Note";
import { initialsOf, RatedStars } from "../sites/Reviews";
import type { Route } from "./+types/admin.reviews";

export const meta: Route.MetaFunction = () => [
  { title: "Reported reviews · Admin · CarworX" },
];

const STATUSES = ["reported", "hidden", "kept"] as const;
type Status = (typeof STATUSES)[number];
const EMPTY: Record<Status, { title: string; text: string }> = {
  reported: {
    title: "No reported reviews.",
    text: "Nothing is waiting for a decision.",
  },
  hidden: {
    title: "No hidden reviews.",
    text: "Reviews you hide appear here, so you can put one back up.",
  },
  kept: {
    title: "No kept reviews.",
    text: "Reported reviews you decide to keep appear here.",
  },
};

export async function loader({ request, context }: Route.LoaderArgs) {
  const admin = await requireAdmin(request, context.security);
  const url = new URL(request.url);
  const asked = url.searchParams.get("status") ?? "reported";
  const status = STATUSES.find((s) => s === asked);
  const page = parsePage(url.searchParams.get("page"));
  if (status === undefined || page === null) throwStatus(404, admin.headers);
  const { supabase } = admin;
  const from = (page - 1) * PAGE_SIZE;
  const [queue, hidden, kept, decided] = await Promise.all([
    adminReviewQueue(supabase),
    adminDecidedCount(supabase, "hidden"),
    adminDecidedCount(supabase, "kept"),
    status === "reported"
      ? null
      : adminDecidedReviews(supabase, status, from, from + PAGE_SIZE),
  ]);
  const shown = decided ?? queue;
  const all: (DecidedReviewRow & { report_count?: number })[] = shown.ok
    ? shown.value
    : [];
  const rows = decided === null ? all : all.slice(0, PAGE_SIZE);
  const names = await listingNames(
    supabase,
    rows.map((r) => r.listing_public_id),
  );
  return data(
    {
      status,
      page,
      more: rows.length < all.length,
      counts: {
        reported: queue.ok ? queue.value.length : null,
        hidden,
        kept,
      },
      rows: rows.map((r) => ({
        ...r,
        business: names.get(r.listing_public_id) ?? null,
      })),
      unavailable: !shown.ok,
    },
    { headers: admin.headers },
  );
}

export default function AdminReviews({ loaderData }: Route.ComponentProps) {
  const { status, page, more, counts, rows, unavailable } = loaderData;
  const label = (name: string, count: number | null) =>
    count === null ? name : `${name} (${String(count)})`;
  return (
    <AdminShell title="Reported reviews">
      <div className="cx-flow">
        <p className="cx-sub">
          Hide a review only when it breaks the rules. A low rating alone is
          never a reason.
        </p>
        <QueueFilters
          label="Review status"
          base="/admin/reviews"
          value={status}
          options={[
            { value: "reported", label: label("Reported", counts.reported) },
            { value: "hidden", label: label("Hidden", counts.hidden) },
            { value: "kept", label: label("Kept", counts.kept) },
          ]}
        />
        {unavailable ? (
          <StatusNote tone="warn" alert title="We couldn't load the reviews.">
            Try again in a moment.
          </StatusNote>
        ) : rows.length === 0 ? (
          <section className="cx-empty center">
            <img src={sentIll} alt="" width={160} height={114} />
            <h2>{EMPTY[status].title}</h2>
            <p>{EMPTY[status].text}</p>
          </section>
        ) : (
          <table className="cx-qtable stack">
            <thead>
              <tr>
                <th scope="col">Review</th>
                <th scope="col">Stars</th>
                {status === "reported" ? <th scope="col">Reports</th> : null}
                <th scope="col">Decision</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <div className="who">
                      <span className="cx-av" aria-hidden="true">
                        {initialsOf(row.author_display)}
                      </span>
                      <div>
                        <b>
                          {row.author_display} →{" "}
                          {row.business ??
                            `listing ${row.listing_public_id.slice(0, 8)}`}
                        </b>
                        <span className="quote">{row.body.slice(0, 120)}</span>
                      </div>
                    </div>
                  </td>
                  <td>
                    <RatedStars rating={row.rating} />
                  </td>
                  {row.report_count === undefined ? null : (
                    <td data-label="Reports">
                      {row.report_count} report
                      {row.report_count === 1 ? "" : "s"}
                    </td>
                  )}
                  <td>
                    <Link
                      className="cx-btn outlined sm"
                      to={`/admin/reviews/${row.id}`}
                    >
                      {status === "reported" ? "Review" : "Open"}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {status === "reported" ? null : (
          <Pager
            base={`/admin/reviews?status=${status}`}
            page={page}
            more={more}
          />
        )}
      </div>
    </AdminShell>
  );
}
