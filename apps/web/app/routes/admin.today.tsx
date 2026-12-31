import { data } from "react-router";

import { throwStatus } from "../auth/http.server";
import { requireAdmin } from "../server/providers/admin.server";
import { rpc } from "../server/bookings/shared";
import { moneyView, periodFrom, type MoneyReport } from "../server/money/view";
import { sast } from "../server/providers/forms";
import { AdminShell } from "../ui/admin/AdminShell";
import { StatusNote } from "../ui/Note";
import type { Route } from "./+types/admin.today";

export const meta: Route.MetaFunction = () => [
  { title: "Today · Admin · CarworX" },
];

interface Application {
  public_id: string;
  display_name: string;
  submitted_at: string | null;
  created_at: string;
}
interface Decision {
  id: string;
  listing_public_id: string;
  decision: string;
  decided_at: string;
}

/** User JWT only: requireAdmin and table RLS independently require native aal2. */
export async function loader({ request, context }: Route.LoaderArgs) {
  const admin = await requireAdmin(request, context.security);
  const db = admin.supabase;
  const month = periodFrom(new URLSearchParams());
  const [
    applications,
    support,
    businesses,
    decisions,
    reviews,
    value,
    changes,
  ] = await Promise.all([
    db
      .from("listings")
      .select("public_id, display_name, submitted_at, created_at", {
        count: "exact",
      })
      .eq("status", "submitted")
      .order("submitted_at", { ascending: true, nullsFirst: true })
      .order("public_id")
      .limit(5)
      .overrideTypes<Application[], { merge: false }>(),
    db
      .from("support_cases")
      .select("id", { count: "exact", head: true })
      .eq("status", "open"),
    db
      .from("listings")
      .select("public_id", { count: "exact", head: true })
      .eq("status", "live"),
    db
      .from("listing_decisions")
      .select("id, listing_public_id, decision, decided_at")
      .eq("decided_by", admin.user.id)
      .order("decided_at", { ascending: false })
      .order("id")
      .limit(5)
      .overrideTypes<Decision[], { merge: false }>(),
    db.rpc("admin_today_review_counts").single().overrideTypes<
      {
        pending_identity_reviews: number;
        reported_reviews: number;
      },
      { merge: false }
    >(),
    rpc<MoneyReport>(db, "booking_value", {
      p_from: month.from,
      p_to: month.to,
    }),
    db
      .from("listing_edits")
      .select("listing_public_id", { count: "exact", head: true })
      .eq("status", "waiting"),
  ]);
  if (
    [
      applications,
      support,
      businesses,
      decisions,
      reviews,
      value,
      changes,
    ].some((result) => result.error !== null)
  ) {
    throwStatus(503, admin.headers);
  }
  return data(
    {
      counts: {
        applications: applications.count ?? 0,
        changes: changes.count ?? 0,
        support: support.count ?? 0,
        businesses: businesses.count ?? 0,
        pending_identity_reviews: reviews.data?.pending_identity_reviews ?? 0,
        reported_reviews: reviews.data?.reported_reviews ?? 0,
      },
      value:
        value.data === null
          ? null
          : (moneyView(value.data, "platform", "month").tiles[0]?.value ??
            null),
      applications: applications.data ?? [],
      decisions: decisions.data ?? [],
    },
    { headers: admin.headers },
  );
}

export default function AdminToday({ loaderData }: Route.ComponentProps) {
  const { counts, applications, decisions, value } = loaderData;
  const metrics = [
    ...(value === null
      ? []
      : [
          {
            title: "Booking value, past month",
            value,
            href: "/admin/money",
            action: "Open money",
          },
        ]),
    {
      title: "Applications waiting",
      value: counts.applications,
      href: "/admin/listings?status=submitted",
    },
    {
      title: "New words waiting",
      value: counts.changes,
      href: "/admin/listings?status=changes",
    },
    {
      title: "Open support cases",
      value: counts.support,
      href: "/admin/support?status=open",
    },
    {
      title: "Live businesses",
      value: counts.businesses,
      href: "/admin/listings?status=live",
    },
    {
      title: "Identity checks in review",
      value: counts.pending_identity_reviews,
      href: "/admin/id-checks",
    },
    {
      title: "Reported reviews",
      value: counts.reported_reviews,
      href: "/admin/reviews",
    },
  ];
  return (
    <AdminShell title="Today">
      <p className="type-body mb-5">
        Start with the oldest applications. Decisions use your signed-in admin
        account and are recorded in the audit log.
      </p>
      <dl className="cx-admin-kpis" data-admin-today>
        {metrics.map((metric) => (
          <div key={metric.title} className="cx-admin-kpi">
            <dt className="type-label">{metric.title}</dt>
            <dd>
              <strong>{metric.value}</strong>
            </dd>
            {metric.href && (
              <dd>
                <a className="cx-tlink" href={metric.href}>
                  {"action" in metric ? metric.action : "Open queue"}
                </a>
              </dd>
            )}
          </div>
        ))}
      </dl>
      <section
        className="cx-admin-panel mt-8"
        aria-labelledby="oldest-applications"
      >
        <h2 id="oldest-applications" className="type-title">
          Oldest applications
        </h2>
        {applications.length === 0 ? (
          <StatusNote title="No applications waiting." />
        ) : (
          <ul className="mt-3 grid gap-3">
            {applications.map((application) => (
              <li key={application.public_id}>
                <a
                  className="cx-tlink"
                  href={`/admin/listings/${application.public_id}`}
                >
                  {application.display_name}
                </a>
                <p className="type-caption">
                  {sast(application.submitted_at ?? application.created_at)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section
        className="cx-admin-panel mt-8"
        aria-labelledby="recent-decisions"
      >
        <h2 id="recent-decisions" className="type-title">
          Your recent decisions
        </h2>
        {decisions.length === 0 ? (
          <p className="type-body mt-2">No decisions yet.</p>
        ) : (
          <ol className="mt-3 grid gap-3">
            {decisions.map((decision) => (
              <li key={decision.id}>
                <a
                  className="cx-tlink"
                  href={`/admin/listings/${decision.listing_public_id}`}
                >
                  {decision.decision} · {decision.listing_public_id.slice(0, 8)}
                </a>
                <p className="type-caption">{sast(decision.decided_at)}</p>
              </li>
            ))}
          </ol>
        )}
      </section>
    </AdminShell>
  );
}
