/**
 * /admin/reviews/:id: one reported review and the decision, or a decided one
 * and the way to change it. Every decision needs a reason from the admin; both
 * sides get an email with it (the RPC records it and queues the email).
 */
import { data, Link } from "react-router";

import { throwRedirect, throwStatus } from "../auth/http.server";
import { CsrfField } from "../auth/ui";
import { requireAdmin } from "../server/providers/admin.server";
import {
  adminModerateReview,
  adminReviewDetail,
  type ModerationDecision,
} from "../server/reviews/reviews.server";
import { AdminShell } from "../ui/admin/AdminShell";
import { Button } from "../ui/Button";
import { StatusNote } from "../ui/Note";
import { dateOfReview, initialsOf, RatedStars } from "../sites/Reviews";
import type { Route } from "./+types/admin.reviews.$id";

export const meta: Route.MetaFunction = () => [
  { title: "Reported review · Admin · CarworX" },
];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DECISIONS: readonly ModerationDecision[] = ["hide", "restore", "dismiss"];

export async function loader({ request, context, params }: Route.LoaderArgs) {
  if (!UUID.test(params.id)) throwRedirect("/admin/reviews");
  const admin = await requireAdmin(request, context.security);
  const found = await adminReviewDetail(admin.supabase, params.id);
  if (!found.ok) throwStatus(503, admin.headers);
  if (found.value === null) throwRedirect("/admin/reviews", admin.headers);
  return data(
    { csrf: context.security.csrfToken, row: found.value },
    { headers: admin.headers },
  );
}

export async function action({ request, context, params }: Route.ActionArgs) {
  if (!UUID.test(params.id)) throwRedirect("/admin/reviews");
  const admin = await requireAdmin(request, context.security);
  const form = await request.formData();
  const intent = form.get("intent");
  const rawReason = form.get("reason");
  const reason = typeof rawReason === "string" ? rawReason.trim() : "";
  const decision = DECISIONS.find((d) => d === intent);
  if (decision === undefined)
    return data(
      { problem: "That decision isn't available." },
      { status: 400, headers: admin.headers },
    );
  if (reason.length < 10 || reason.length > 500)
    return data(
      {
        problem:
          "Give a reason of 10 to 500 characters. Both sides are told it.",
      },
      { status: 400, headers: admin.headers },
    );
  const saved = await adminModerateReview(
    admin.supabase,
    params.id,
    decision,
    reason,
  );
  if (!saved.ok)
    return data(
      { problem: "That didn't save. The decision was not recorded." },
      { status: 409, headers: admin.headers },
    );
  throwRedirect("/admin/reviews", admin.headers);
}

const DECIDED: Partial<Record<string, string>> = {
  hide: "Hidden",
  restore: "Put back up",
  dismiss: "Kept",
};

export default function ReportedReview({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { csrf, row } = loaderData;
  const waiting = row.reports.filter((r) => r.resolved_at === null);
  const state =
    waiting.length > 0
      ? "reported"
      : row.status === "hidden"
        ? "hidden"
        : "kept";
  return (
    <AdminShell title="Reported review">
      <div className="cx-flow">
        <p className="cx-small cx-back">
          <Link to={`/admin/reviews?status=${state}`}>
            ← All {state} reviews
          </Link>
        </p>
        <div className="cx-admin-grid">
          <div>
            <section aria-labelledby="review-h" className="cx-review">
              <div className="top">
                <span className="cx-av" aria-hidden="true">
                  {initialsOf(row.author_display)}
                </span>
                <div>
                  <h2 id="review-h">{row.author_display}</h2>
                  <small>
                    {row.business ??
                      `Listing ${row.listing_public_id.slice(0, 8)}`}
                  </small>
                </div>
                <RatedStars rating={row.rating} />
              </div>
              <p>{row.body}</p>
            </section>
            <p className="cx-small">
              Hidden reviews don&apos;t count in the rating.
            </p>
            {row.reports.length > 0 ? (
              <section aria-labelledby="reports-h">
                <h2 id="reports-h" className="cx-h3">
                  Reports
                </h2>
                <ul className="grid gap-2">
                  {row.reports.map((r) => (
                    <li key={`${r.created_at} ${r.reason}`}>
                      {r.reason}
                      <br />
                      <small>{dateOfReview(r.created_at)}</small>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            {row.decisions.length > 0 ? (
              <section aria-labelledby="decisions-h">
                <h2 id="decisions-h" className="cx-h3">
                  Decisions so far
                </h2>
                <ul className="grid gap-2">
                  {row.decisions.map((d) => (
                    <li key={d.at}>
                      <b>{DECIDED[d.decision] ?? "Decided"}:</b> {d.reason}
                      <br />
                      <small>{dateOfReview(d.at)}</small>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>
          <div>
            {actionData?.problem ? (
              <StatusNote tone="err" title="That didn't save.">
                {actionData.problem}
              </StatusNote>
            ) : null}
            <section aria-labelledby="decide-h" className="cx-card cx-flow">
              <h2 id="decide-h" className="cx-h3">
                Your decision
              </h2>
              <form method="post">
                <CsrfField token={csrf} />
                <label className="cx-field">
                  Reason for your decision
                  <textarea
                    className="cx-input wide"
                    name="reason"
                    required
                    minLength={10}
                    maxLength={500}
                  />
                </label>
                <div className="cx-actions">
                  {row.status === "hidden" ? (
                    <Button
                      type="submit"
                      name="intent"
                      value="restore"
                      variant="primary"
                    >
                      Put review back up
                    </Button>
                  ) : (
                    <>
                      {waiting.length > 0 ? (
                        <Button
                          type="submit"
                          name="intent"
                          value="dismiss"
                          variant="primary"
                        >
                          Keep review
                        </Button>
                      ) : null}
                      <Button
                        type="submit"
                        name="intent"
                        value="hide"
                        variant="outline"
                        className="danger"
                      >
                        Hide review
                      </Button>
                    </>
                  )}
                </div>
              </form>
              <p className="cx-small">
                Both sides get an email with your reason. A low rating alone is
                never a reason to hide.
              </p>
            </section>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
