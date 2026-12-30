/**
 * /admin/reviews: reviews that readers reported (A8 moderation). Oldest report
 * first. The queue only carries unresolved reports, so the page has no tabs.
 */
import sentIll from "../../../../planning/design/brand/exports/studio/illustrations/carworx-ill-sent.svg?url";
import { data, Link } from "react-router";

import { requireAdmin } from "../server/providers/admin.server";
import { adminReviewQueue } from "../server/reviews/reviews.server";
import { AdminShell } from "../ui/admin/AdminShell";
import { StatusNote } from "../ui/Note";
import { initialsOf, RatedStars } from "../sites/Reviews";
import type { Route } from "./+types/admin.reviews";

export const meta: Route.MetaFunction = () => [
  { title: "Reported reviews · Admin · CarworX" },
];

export async function loader({ request, context }: Route.LoaderArgs) {
  const admin = await requireAdmin(request, context.security);
  const queue = await adminReviewQueue(admin.supabase);
  return data(
    { rows: queue.ok ? queue.value : [], unavailable: !queue.ok },
    { headers: admin.headers },
  );
}

export default function AdminReviews({ loaderData }: Route.ComponentProps) {
  const { rows, unavailable } = loaderData;
  return (
    <AdminShell title="Reported reviews">
      <div className="cx-flow">
        <p className="cx-sub">
          Hide a review only when it breaks the rules. A low rating alone is
          never a reason.
        </p>
        {unavailable ? (
          <StatusNote tone="warn" alert title="We couldn't load the reports.">
            Try again in a moment.
          </StatusNote>
        ) : rows.length === 0 ? (
          <section className="cx-empty center">
            <img src={sentIll} alt="" width={160} height={114} />
            <h2>No reported reviews.</h2>
            <p>Nothing is waiting for a decision.</p>
          </section>
        ) : (
          <table className="cx-qtable stack">
            <thead>
              <tr>
                <th scope="col">Review</th>
                <th scope="col">Stars</th>
                <th scope="col">Reports</th>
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
                          {row.author_display} → listing{" "}
                          {row.listing_public_id.slice(0, 8)}
                        </b>
                        <span className="quote">{row.body.slice(0, 120)}</span>
                      </div>
                    </div>
                  </td>
                  <td>
                    <RatedStars rating={row.rating} />
                  </td>
                  <td data-label="Reports">
                    {row.report_count} report{row.report_count === 1 ? "" : "s"}
                  </td>
                  <td>
                    <Link
                      className="cx-btn outlined sm"
                      to={`/admin/reviews/${row.id}`}
                    >
                      Review
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </AdminShell>
  );
}
