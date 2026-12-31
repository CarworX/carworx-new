/**
 * /my-business/history: every booking of a business in a period, for its
 * owners and managers. Read only: each row opens the booking's own record.
 */
import { data, Form, Link } from "react-router";

import { throwStatus } from "../auth/http.server";
import { randText } from "../enquiries/view";
import { bookingPage } from "../server/bookings/business.server";
import {
  historyArgs,
  historyFilters,
  STATUSES,
  type HistoryRow,
} from "../server/bookings/history";
import {
  BUSINESS_STATE,
  expireDue,
  rpc,
  when,
} from "../server/bookings/shared";
import { chosenBusiness } from "../server/money/business.server";
import { dayText } from "../server/money/view";
import { teamMembers } from "../team/server";
import { Button, ButtonLink } from "../ui/Button";
import { StatusLabel } from "../ui/Chip";
import { TextField } from "../ui/Field";
import { BusinessPicker, NoBusiness } from "../ui/money/BusinessPicker";
import { StatusNote } from "../ui/Note";
import { PublicShell } from "../ui/public/PublicShell";
import type { Route } from "./+types/provider.history";
import "../ui/money/money.css";

export { privateNoStore as headers } from "../server/bookings/headers";
export const meta: Route.MetaFunction = () => [
  { title: "Booking history · CarworX" },
  { name: "robots", content: "noindex" },
];
const PATH = "/my-business/history";

export async function loader({ request, context }: Route.LoaderArgs) {
  const signedIn = await bookingPage(request, context.security);
  const db = signedIn.supabase;
  await expireDue(db);
  const query = new URL(request.url).searchParams;
  const picked = await chosenBusiness(signedIn, query.get("org"));
  const filters = historyFilters(query);
  if (picked.org === null)
    return data(
      { ...picked, filters, team: [], rows: [], full: false, counts: null },
      { headers: signedIn.headers },
    );
  const [found, team] = await Promise.all([
    rpc<HistoryRow[]>(
      db,
      "booking_history",
      historyArgs(picked.org.id, filters),
    ),
    teamMembers(signedIn, picked.org.id),
  ]);
  if (found.error !== null) throwStatus(503, signedIn.headers);
  const rows = found.data ?? [];
  const jobs = rows.filter((r) => !r.extra);
  return data(
    {
      ...picked,
      filters,
      team: team.map((m) => ({
        id: m.id,
        name: m.display_name ?? "Name not set yet",
      })),
      counts: {
        done: jobs.filter((r) => r.state === "completed").length,
        off: jobs.filter((r) =>
          ["cancelled", "declined", "lapsed", "payment_expired"].includes(
            r.state,
          ),
        ).length,
      },
      full: rows.length === 1000,
      rows: rows.map((r) => ({
        id: r.id,
        title: r.extra ? `Extra work · ${r.service}` : r.service,
        facts: [
          when(r.starts_at),
          r.customer,
          r.people === null ? null : `Done by ${r.people}`,
        ]
          .filter((f) => f !== null)
          .join(" · "),
        money:
          r.paid_minor === 0
            ? null
            : `${randText(r.paid_minor)} paid${r.refunded_minor > 0 ? `, ${randText(r.refunded_minor)} refunded` : ""}`,
        tag: BUSINESS_STATE[r.state],
      })),
    },
    { headers: signedIn.headers },
  );
}

export default function History({ loaderData: d }: Route.ComponentProps) {
  const { filters: f, org } = d;
  const link = (status: string, path = PATH) => {
    const q = new URLSearchParams({ from: f.from, to: f.to });
    if (org !== null) q.set("org", org.id);
    if (status !== "") q.set("status", status);
    if (f.member !== "") q.set("member", f.member);
    return `${path}?${q.toString()}`;
  };
  return (
    <PublicShell signedIn>
      <section className="cx-mid cx-flow" aria-labelledby="history-h">
        <h1 id="history-h" className="cx-h1">
          Booking history
        </h1>
        <p className="cx-sub">
          {org === null ? null : `${org.name} · `}
          <a href="/my-business/bookings">Bookings</a>
        </p>
        {org === null || d.counts === null ? (
          <NoBusiness needsMfa={d.needsMfa} path={PATH} />
        ) : (
          <>
            <BusinessPicker
              path={PATH}
              businesses={d.businesses}
              current={org.id}
            />
            {f.problem ? (
              <StatusNote tone="err" title="Those dates don't work.">
                Pick a start before the end, at most three years apart. This
                shows the past month.
              </StatusNote>
            ) : null}
            <Form method="get" className="mn-custom">
              <input type="hidden" name="org" value={org.id} />
              {f.status === "" ? null : (
                <input type="hidden" name="status" value={f.status} />
              )}
              <TextField
                key={`from-${f.from}`}
                label="From"
                name="from"
                type="date"
                defaultValue={f.from}
                required
              />
              <TextField
                key={`to-${f.to}`}
                label="To"
                name="to"
                type="date"
                defaultValue={f.to}
                required
              />
              <div className="cx-field">
                <label htmlFor="history-member">Team member</label>
                <select
                  id="history-member"
                  name="member"
                  className="cx-input"
                  defaultValue={f.member}
                >
                  <option value="">Everyone</option>
                  {d.team.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
              <Button type="submit" size="sm" variant="outline">
                Show
              </Button>
            </Form>
            <nav aria-label="Status" className="cx-tabs reviews mn-periods">
              {STATUSES.map((s) => (
                <a
                  key={s.key}
                  href={link(s.key)}
                  aria-current={s.key === f.status ? "true" : undefined}
                >
                  {s.label}
                </a>
              ))}
            </nav>
            <p className="cx-small">
              {dayText(f.from)} to {dayText(f.to)} · {d.counts.done} completed,{" "}
              {d.counts.off} cancelled or declined
              {d.full ? " · showing the newest 1 000" : ""}
            </p>
            {d.rows.length === 0 ? (
              <div className="cx-empty center">
                <h2>No bookings here.</h2>
                <p>Try other dates, or show every status.</p>
              </div>
            ) : (
              <>
                <ul className="cx-card cx-enq-list mn-history" data-history>
                  {d.rows.map((r) => (
                    <li key={r.id} data-booking={r.id}>
                      <Link to={`/my-business/bookings/${r.id}`}>
                        <span className="what">
                          <b>{r.title}</b>
                          <small>{r.facts}</small>
                          {r.money === null ? null : <small>{r.money}</small>}
                        </span>
                        <StatusLabel tone={r.tag.tone}>
                          {r.tag.label}
                        </StatusLabel>
                      </Link>
                    </li>
                  ))}
                </ul>
                <div>
                  <ButtonLink
                    href={link(f.status, `${PATH}/bookings.csv`)}
                    variant="outline"
                    size="sm"
                  >
                    Download as a spreadsheet
                  </ButtonLink>
                </div>
              </>
            )}
          </>
        )}
      </section>
    </PublicShell>
  );
}
