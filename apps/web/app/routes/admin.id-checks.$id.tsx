/**
 * /admin/id-checks/:id: one ID check. While it is in review the admin approves
 * it, or declines it with a reason the person reads. Once decided it shows the
 * outcome, and a person who used all their tries can be unlocked. Each step
 * writes an audit row. What Didit found is read from Didit while the page loads
 * and never stored; the ID photo and selfie stay there.
 */
import { Fragment } from "react";
import { data, Link } from "react-router";

import { throwRedirect } from "../auth/http.server";
import { CsrfField } from "../auth/ui";
import { dateAndTime } from "../fines/fine-view";
import {
  APPROVE_NOTE,
  checkRows,
  declineReason,
  DECLINE_REASONS,
  hoursWaiting,
  NOTE_MAX,
  personName,
  statusBadge,
} from "../fines/identity-queue";
import { reasonCopy } from "../fines/identity-view";
import {
  readDiditSession,
  type DiditReading,
} from "../server/identity/reading.server";
import { requireAdmin } from "../server/providers/admin.server";
import { AdminShell } from "../ui/admin/AdminShell";
import { Button } from "../ui/Button";
import { StatusNote } from "../ui/Note";
import type { Route } from "./+types/admin.id-checks.$id";

export const meta: Route.MetaFunction = () => [
  { title: "ID check · Admin · CarworX" },
];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function loader({ request, context, params }: Route.LoaderArgs) {
  if (!UUID.test(params.id)) throwRedirect("/admin/id-checks");
  const admin = await requireAdmin(request, context.security);
  admin.headers.set("Cache-Control", "private, no-store");
  const [one, queue] = await Promise.all([
    admin.supabase.rpc("admin_identity_checks", { p_id: params.id }),
    admin.supabase.rpc("admin_identity_checks", { p_status: "in_review" }),
  ]);
  const row = checkRows(one)?.[0] ?? null;
  if (row === null) throwRedirect("/admin/id-checks", admin.headers);
  const waiting = checkRows(queue) ?? [];
  const place = waiting.findIndex((r) => r.id === row.id);
  return data(
    {
      csrf: context.security.csrfToken,
      row,
      hours: hoursWaiting(row.created_at),
      reading: await readDiditSession(
        context.cloudflare.env,
        row.provider_session_id,
      ),
      place: place === -1 ? null : { at: place + 1, of: waiting.length },
      next: place === -1 ? null : (waiting[place + 1]?.id ?? null),
    },
    { headers: admin.headers },
  );
}

export function headers({ loaderHeaders, actionHeaders }: Route.HeadersArgs) {
  const headers = new Headers(loaderHeaders);
  for (const cookie of actionHeaders.getSetCookie())
    headers.append("Set-Cookie", cookie);
  headers.set("Cache-Control", "private, no-store");
  return headers;
}

export async function action({ request, context, params }: Route.ActionArgs) {
  if (!UUID.test(params.id)) throwRedirect("/admin/id-checks");
  const admin = await requireAdmin(request, context.security);
  const form = await request.formData();
  const intent = form.get("intent");
  if (intent === "unlock") {
    const why = form.get("why");
    const words = typeof why === "string" ? why.trim() : "";
    if (words.length < 3 || words.length > 240)
      return data({ problem: "why" }, { status: 400, headers: admin.headers });
    const unlocked: { error: unknown } = await admin.supabase.rpc(
      "admin_unlock_identity",
      { p_id: params.id, p_reason: words },
    );
    if (unlocked.error !== null)
      return data(
        { problem: "unlock" },
        { status: 409, headers: admin.headers },
      );
    throwRedirect(`/admin/id-checks/${params.id}`, admin.headers);
  }
  let decision: "approved" | "declined";
  let reason: string;
  if (intent === "approve") {
    decision = "approved";
    reason = APPROVE_NOTE;
  } else if (intent === "decline") {
    const picked = form.get("reason");
    const note = form.get("note");
    const chosen =
      typeof picked === "string"
        ? declineReason(picked, typeof note === "string" ? note : null)
        : null;
    if (chosen === null)
      return data(
        { problem: "reason" },
        { status: 400, headers: admin.headers },
      );
    decision = "declined";
    reason = chosen;
  } else {
    return data({ problem: "intent" }, { status: 400, headers: admin.headers });
  }
  const result: { data: unknown; error: unknown } = await admin.supabase.rpc(
    "admin_decide_identity",
    { p_id: params.id, p_decision: decision, p_reason: reason },
  );
  if (result.error !== null)
    return data({ problem: "decide" }, { status: 409, headers: admin.headers });
  throwRedirect("/admin/id-checks", admin.headers);
}

/** Didit's verdicts as bars, its warnings, and the session to look up. */
function DiditResult({
  reading,
  session,
  attempt,
  sentAt,
}: {
  reading: DiditReading | null;
  session: string;
  attempt: number;
  sentAt: string;
}) {
  return (
    <section aria-labelledby="didit-h" className="cx-card cx-flow">
      <h2 id="didit-h" className="cx-h3">
        Didit result
      </h2>
      {reading === null ? (
        <StatusNote tone="warn" title="We couldn't read the result from Didit.">
          Reload this page, or open the session in Didit&apos;s console.
        </StatusNote>
      ) : (
        <>
          {reading.checks.length === 0 ? (
            <p>Didit has no results for this check.</p>
          ) : null}
          {reading.checks.map((c) => (
            <div
              key={c.label}
              className={c.ok ? "cx-checkbar" : "cx-checkbar warn"}
            >
              <span>{c.label}</span>
              <div className="bar" aria-hidden="true">
                <i style={{ width: `${String(c.percent)}%` }} />
              </div>
              <b>{c.text}</b>
            </div>
          ))}
          {reading.warnings.length > 0 ? (
            <StatusNote tone="warn" title="Warnings from Didit">
              <ul>
                {reading.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </StatusNote>
          ) : null}
        </>
      )}
      <p className="cx-small break-all">
        Session {session} · attempt {attempt} of 3 · {dateAndTime(sentAt)}
      </p>
      <div className="cx-actions">
        <a
          className="cx-btn outlined sm"
          href="https://business.didit.me/"
          target="_blank"
          rel="noreferrer"
        >
          Open Didit&apos;s console ↗
        </a>
      </div>
    </section>
  );
}

export default function IdCheck({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { row, hours, csrf, reading, place, next } = loaderData;
  const problem = actionData?.problem;
  const badge = statusBadge(row.status);
  const facts: [string, string | null][] = [
    ["Name on document", reading?.nameOnDocument ?? null],
    [
      "Account name",
      [row.account_name, row.email].filter((v) => v !== null).join(" · "),
    ],
    ["Document", reading?.document ?? null],
    ["ID number", row.id_last4 === null ? null : `••••••••• ${row.id_last4}`],
    [
      "Date of birth",
      reading?.birthDate === "matches"
        ? "Matches the ID number"
        : reading?.birthDate === "differs"
          ? "Doesn't match the ID number"
          : null,
    ],
    ["Reference", row.reference],
  ];
  return (
    <AdminShell title="ID check">
      <div className="cx-flow">
        <p className="cx-small cx-back">
          <Link to="/admin/id-checks">← ID checks</Link>
        </p>
        <h2 className="cx-h3">{personName(row)}</h2>
        <div className="cx-actions">
          <span className={`cx-badge ${badge.tone}`}>
            {row.status !== "in_review"
              ? badge.label
              : hours < 1
                ? "In review · under an hour"
                : `In review · ${String(hours)} h`}
          </span>
          {row.locked ? <span className="cx-badge err">Locked out</span> : null}
          {place === null ? null : (
            <span className="cx-small">
              {place.at} of {place.of}
              {next === null ? null : (
                <>
                  {" · "}
                  <Link to={`/admin/id-checks/${next}`}>Next →</Link>
                </>
              )}
            </span>
          )}
        </div>
        <div className="cx-admin-grid">
          <div>
            <DiditResult
              reading={reading}
              session={row.provider_session_id}
              attempt={row.attempt}
              sentAt={row.created_at}
            />
            <StatusNote
              tone="info"
              title="Photos and the selfie are only in Didit."
            >
              Opening the session in Didit&apos;s console is logged there with
              your name. This page does not show the photos.
            </StatusNote>
          </div>
          <div>
            <section aria-labelledby="read-h" className="cx-card">
              <h2 id="read-h" className="cx-h3">
                What Didit read
              </h2>
              <dl className="cx-kv">
                {facts.map(([label, value]) => (
                  <Fragment key={label}>
                    <dt>{label}</dt>
                    <dd>{value ?? "Not known"}</dd>
                  </Fragment>
                ))}
              </dl>
            </section>
            {problem === "reason" ? (
              <StatusNote tone="err" title="Choose a reason to decline.">
                Pick one of the reasons. &ldquo;Other&rdquo; needs a note.
              </StatusNote>
            ) : null}
            {problem === "decide" ? (
              <StatusNote tone="err" title="That didn't save.">
                The decision was not recorded. Try again, or check the queue.
              </StatusNote>
            ) : null}
            {problem === "why" ? (
              <StatusNote tone="err" title="Say why you're unlocking them.">
                A few words are enough. It goes in the audit log.
              </StatusNote>
            ) : null}
            {problem === "unlock" ? (
              <StatusNote tone="err" title="They aren't locked out any more.">
                Reload this page to see where they are now.
              </StatusNote>
            ) : null}
            {row.status === "in_review" ? (
              <section aria-labelledby="decide-h" className="cx-card cx-flow">
                <h2 id="decide-h" className="cx-h3">
                  Decision
                </h2>
                <form method="post">
                  <CsrfField token={csrf} />
                  <Button
                    type="submit"
                    name="intent"
                    value="approve"
                    block
                    className="approve"
                  >
                    Approve
                  </Button>
                </form>
                <form method="post">
                  <CsrfField token={csrf} />
                  <fieldset className="cx-fieldset">
                    <legend className="cx-or">or decline with a reason</legend>
                    {DECLINE_REASONS.map((label) => (
                      <label key={label} className="cx-radio">
                        <input type="radio" name="reason" value={label} />{" "}
                        {label}
                      </label>
                    ))}
                    <label className="cx-field">
                      Note to the person (optional)
                      <textarea
                        className="cx-input wide"
                        name="note"
                        maxLength={NOTE_MAX}
                        placeholder="They see this with the reason"
                      />
                    </label>
                  </fieldset>
                  <Button
                    type="submit"
                    name="intent"
                    value="decline"
                    variant="outline"
                    block
                    className="danger"
                  >
                    Decline and tell them why
                  </Button>
                  <p className="cx-small">
                    Declining uses one of their 3 tries.
                  </p>
                </form>
              </section>
            ) : (
              <section aria-labelledby="outcome-h" className="cx-card cx-flow">
                <h2 id="outcome-h" className="cx-h3">
                  {badge.label}
                </h2>
                {row.status === "declined" ? (
                  <p>
                    {reasonCopy(
                      row.decline_reason,
                      row.decided_by === "admin" ? row.note : null,
                    )}
                  </p>
                ) : null}
                {row.decided_at === null ? null : (
                  <p className="cx-small">
                    {row.decided_by === "admin" ? "Our team" : "Didit"},{" "}
                    {dateAndTime(row.decided_at)}
                  </p>
                )}
                {row.locked ? (
                  <form method="post">
                    <CsrfField token={csrf} />
                    <p>
                      They used all 3 tries. Unlock them once you&apos;ve
                      checked with them, and they get 3 new tries.
                    </p>
                    <label className="cx-field">
                      Why you&apos;re unlocking them (only our team sees this)
                      <textarea
                        className="cx-input wide"
                        name="why"
                        required
                        minLength={3}
                        maxLength={240}
                      />
                    </label>
                    <Button
                      type="submit"
                      name="intent"
                      value="unlock"
                      variant="primary"
                      block
                    >
                      Unlock
                    </Button>
                  </form>
                ) : null}
              </section>
            )}
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
