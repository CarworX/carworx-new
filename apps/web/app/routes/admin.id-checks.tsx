/**
 * /admin/id-checks: the ID checks Didit sent to us for a second look (A7, B-21),
 * and the ones already decided. Listed admins at aal2 only, through
 * requireAdmin. Why a check needs a look comes from Didit while the page loads
 * and is never stored.
 */
import sentIll from "../../../../planning/design/brand/exports/studio/illustrations/carworx-ill-sent.svg?url";
import { data, Link } from "react-router";

import { QueueFilters } from "../admin-onboarding/QueueFilters";
import { longDate } from "../fines/fine-view";
import {
  CHECK_STATUSES,
  checkCounts,
  checkRows,
  hoursWaiting,
  personName,
  statusBadge,
  TARGET_HOURS,
  type CheckRow,
} from "../fines/identity-queue";
import { reasonCopy } from "../fines/identity-view";
import {
  readDiditSession,
  type DiditReading,
} from "../server/identity/reading.server";
import { requireAdmin } from "../server/providers/admin.server";
import { AdminShell } from "../ui/admin/AdminShell";
import { StatusNote } from "../ui/Note";
import { initialsOf } from "../ui/site/viewer";
import type { Route } from "./+types/admin.id-checks";

export const meta: Route.MetaFunction = () => [
  { title: "ID checks · Admin · CarworX" },
];

/** Didit is asked about this many waiting checks at once; the rest on opening. */
const READ_AT_ONCE = 20;

export async function loader({ request, context }: Route.LoaderArgs) {
  const admin = await requireAdmin(request, context.security);
  admin.headers.set("Cache-Control", "private, no-store");
  const wanted = new URL(request.url).searchParams.get("status");
  const status = CHECK_STATUSES.find((s) => s === wanted) ?? "in_review";
  const [list, totals] = await Promise.all([
    admin.supabase.rpc("admin_identity_checks", { p_status: status }),
    admin.supabase.rpc("admin_identity_counts"),
  ]);
  const checks = checkRows(list);
  const readings = await Promise.all(
    (status === "in_review" ? (checks ?? []) : [])
      .slice(0, READ_AT_ONCE)
      .map((row) =>
        readDiditSession(context.cloudflare.env, row.provider_session_id),
      ),
  );
  return data(
    {
      status,
      counts: checkCounts(totals),
      rows: (checks ?? []).map((row, i) => ({
        row,
        reading: readings[i] ?? null,
      })),
      unavailable: checks === null,
    },
    { headers: admin.headers },
  );
}

export function headers({ loaderHeaders }: Route.HeadersArgs) {
  return loaderHeaders;
}

const TABS = {
  in_review: "In review",
  approved: "Approved",
  declined: "Declined",
};
const EMPTY = {
  in_review: {
    title: "Nothing waiting for review.",
    text: "Didit is handling everyone automatically right now. Cases it sends for a second look appear here, oldest first.",
  },
  approved: {
    title: "No approved checks yet.",
    text: "People Didit or your team approved appear here.",
  },
  declined: {
    title: "No declined checks.",
    text: "People whose ID couldn't be confirmed appear here, and you can unlock them.",
  },
};

function Person({ row }: { row: CheckRow }) {
  return (
    <div className="who">
      <span className="cx-av" aria-hidden="true">
        {initialsOf(row.account_name, row.email)}
      </span>
      <div>
        <b>{personName(row)}</b>
        <small>
          {row.email}
          {row.id_last4 === null ? null : ` · ID ••••${row.id_last4}`}
        </small>
      </div>
    </div>
  );
}

function why(reading: DiditReading | null): string {
  if (reading === null) return "Open it to see why";
  return reading.warnings[0] ?? "Didit gave no reason";
}

export default function IdChecks({ loaderData }: Route.ComponentProps) {
  const { status, counts, rows, unavailable } = loaderData;
  const waiting = status === "in_review";
  return (
    <AdminShell title="ID checks">
      <div className="cx-flow">
        <p className="cx-sub">
          Didit approves or declines most people automatically. These are the
          ones it sent to us for a second look. Oldest first.
        </p>
        <QueueFilters
          label="ID check status"
          base="/admin/id-checks"
          value={status}
          options={CHECK_STATUSES.map((value) => ({
            value,
            label:
              counts === null
                ? TABS[value]
                : `${TABS[value]} (${String(counts[value])})`,
          }))}
        />
        <p className="cx-small">Target: within 1 business day.</p>
        {unavailable ? (
          <StatusNote tone="warn" alert title="We couldn't load the checks.">
            Try again in a moment.
          </StatusNote>
        ) : rows.length === 0 ? (
          <section className="cx-empty center">
            <img src={sentIll} alt="" width={160} height={114} />
            <h2>{EMPTY[status].title}</h2>
            <p>{EMPTY[status].text}</p>
            {waiting ? (
              <Link className="cx-btn outlined" to="?status=approved">
                See approved IDs
              </Link>
            ) : null}
          </section>
        ) : (
          <table className="cx-qtable stack">
            <thead>
              <tr>
                <th scope="col">Person</th>
                <th scope="col">Result</th>
                {waiting ? (
                  <>
                    <th scope="col">Why it needs a look</th>
                    <th scope="col">Document</th>
                    <th scope="col">Waiting</th>
                  </>
                ) : (
                  <>
                    <th scope="col">Decided by</th>
                    <th scope="col">Date</th>
                  </>
                )}
                <th scope="col">
                  <span className="sr-only">Open</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ row, reading }) => {
                const hours = hoursWaiting(row.created_at);
                const badge = statusBadge(row.status);
                return (
                  <tr key={row.id}>
                    <td>
                      <Person row={row} />
                    </td>
                    <td>
                      <span className={`cx-badge ${badge.tone}`}>
                        {badge.label}
                      </span>{" "}
                      {row.locked ? (
                        <span className="cx-badge err">Locked out</span>
                      ) : null}
                      {row.status === "declined" ? (
                        <span className="quote">
                          {reasonCopy(
                            row.decline_reason,
                            row.decided_by === "admin" ? row.note : null,
                          )}
                        </span>
                      ) : null}
                    </td>
                    {waiting ? (
                      <>
                        <td data-label="Why">{why(reading)}</td>
                        <td data-label="Document">
                          {reading?.document ?? "Not known"}
                        </td>
                        <td
                          data-label="Waiting"
                          className={
                            hours >= TARGET_HOURS ? "cx-age late" : "cx-age"
                          }
                        >
                          {hours < 1 ? "Under an hour" : `${String(hours)} h`}
                        </td>
                      </>
                    ) : (
                      <>
                        <td data-label="Decided by">
                          {row.decided_by === "admin"
                            ? "Our team"
                            : row.decided_by === null
                              ? "Nobody"
                              : "Didit"}
                        </td>
                        <td data-label="Date" className="cx-age">
                          {longDate(row.decided_at ?? row.created_at)}
                        </td>
                      </>
                    )}
                    <td>
                      <Link
                        className="cx-btn outlined sm"
                        to={`/admin/id-checks/${row.id}`}
                        aria-label={`${waiting ? "Review" : "Open"} ${personName(row)}`}
                      >
                        {waiting ? "Review" : "Open"}
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <p className="cx-small">
          CarworX never holds the ID photo or selfie. To see them, open the
          session in Didit&apos;s console, where opening it is logged.
        </p>
      </div>
    </AdminShell>
  );
}
