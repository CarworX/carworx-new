/**
 * /admin/id-checks: the ID checks Didit sent to us for a second look (A7, B-21).
 * Oldest first. Listed admins at aal2 only, through requireAdmin.
 */
import sentIll from "../../../../planning/design/brand/exports/studio/illustrations/carworx-ill-sent.svg?url";
import { data, Link } from "react-router";

import { hoursWaiting, queueRows, TARGET_HOURS } from "../fines/identity-queue";
import { requireAdmin } from "../server/providers/admin.server";
import { AdminShell } from "../ui/admin/AdminShell";
import { StatusNote } from "../ui/Note";
import type { Route } from "./+types/admin.id-checks";

export const meta: Route.MetaFunction = () => [
  { title: "ID checks · Admin · CarworX" },
];

export async function loader({ request, context }: Route.LoaderArgs) {
  const admin = await requireAdmin(request, context.security);
  const result: { data: unknown; error: unknown } = await admin.supabase.rpc(
    "admin_identity_queue",
  );
  const rows = queueRows(result);
  if (rows === null) {
    return data({ rows: [], unavailable: true }, { headers: admin.headers });
  }
  return data({ rows, unavailable: false }, { headers: admin.headers });
}

export default function IdChecks({ loaderData }: Route.ComponentProps) {
  const { rows, unavailable } = loaderData;
  return (
    <AdminShell title="ID checks">
      <div className="cx-flow">
        <p className="cx-sub">
          Didit approves or declines most people automatically. These are the
          ones it sent to us for a second look. Oldest first.
        </p>
        <p className="cx-small">Target: within 1 business day.</p>
        {unavailable ? (
          <StatusNote tone="warn" alert title="We couldn't load the queue.">
            Try again in a moment.
          </StatusNote>
        ) : rows.length === 0 ? (
          <section className="cx-empty center">
            <img src={sentIll} alt="" width={160} height={114} />
            <h2>Nothing waiting for review.</h2>
            <p>
              Didit is handling everyone automatically right now. Cases it sends
              for a second look appear here, oldest first.
            </p>
          </section>
        ) : (
          <table className="cx-qtable stack">
            <thead>
              <tr>
                <th scope="col">Person</th>
                <th scope="col">Didit result</th>
                <th scope="col">Attempt</th>
                <th scope="col">Waiting</th>
                <th scope="col">Review</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const hours = hoursWaiting(row.created_at);
                return (
                  <tr key={row.id}>
                    <td>
                      <div className="who">
                        <div>
                          <b>ID ••••{row.id_last4 ?? "????"}</b>
                          <small>Account {row.user_id.slice(0, 8)}</small>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className="cx-badge warn">In review</span>
                    </td>
                    <td data-label="Attempt">{row.attempt} of 3</td>
                    <td
                      data-label="Waiting"
                      className={
                        hours >= TARGET_HOURS ? "cx-age late" : "cx-age"
                      }
                    >
                      {hours < 1 ? "Under an hour" : `${String(hours)} h`}
                    </td>
                    <td>
                      <Link
                        className="cx-btn outlined sm"
                        to={`/admin/id-checks/${row.id}`}
                      >
                        Review
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <p className="cx-small">
          CarworX never holds the ID photo or selfie. Those stay with Didit.
        </p>
      </div>
    </AdminShell>
  );
}
