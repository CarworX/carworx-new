import { data, Form } from "react-router";

import { ApplicationReview } from "../admin-onboarding/ApplicationReview";
import { field } from "../auth/forms";
import { throwRedirect, throwStatus } from "../auth/http.server";
import { CsrfField } from "../auth/ui";
import { requireAdmin } from "../server/providers/admin.server";
import {
  parseDecision,
  parseId,
  parseReason,
  PROBLEM_TEXT,
  problemFrom,
  sast,
  SERVICE_OPTIONS,
  UUID,
  type Problem,
} from "../server/providers/forms";
import { AdminShell } from "../ui/admin/AdminShell";
import { Button } from "../ui/Button";
import { StatusLabel } from "../ui/Chip";
import { TextField } from "../ui/Field";
import { StatusNote } from "../ui/Note";
import type { Route } from "./+types/admin.listings.$publicId";

export const meta: Route.MetaFunction = () => [
  { title: "Listing · Admin · CarworX" },
];

interface Listing {
  public_id: string;
  organisation_id: string;
  display_name: string;
  description: string;
  metro: string;
  mode: "fixed" | "mobile" | "both";
  status: "draft" | "submitted" | "live" | "suspended";
  provenance_kind: string;
  service_slug: string;
  branch_public_id: string | null;
}

/** Words a live business wants instead of the ones it has (plan step C2). */
interface WaitingText {
  display_name: string;
  description: string;
  submitted_at: string;
}

/**
 * /admin/listings/:publicId: review, suspend or reinstate a listing and
 * remove an organisation's members. Never reads service_areas, so a mobile
 * base or radius can't reach the page (A10).
 */
export async function loader({ request, params, context }: Route.LoaderArgs) {
  const admin = await requireAdmin(request, context.security);
  if (!UUID.test(params.publicId)) throwStatus(404, admin.headers);
  const db = admin.supabase;
  const listing = await db
    .from("listings")
    .select(
      "public_id, organisation_id, display_name, description, metro, mode, status, provenance_kind, service_slug, branch_public_id",
    )
    .eq("public_id", params.publicId)
    .maybeSingle<Listing>();
  if (listing.error !== null) throwStatus(503, admin.headers);
  if (listing.data === null) throwStatus(404, admin.headers);
  const l = listing.data;
  const [org, branch, decisions, members] = await Promise.all([
    db
      .from("organisations")
      .select("name")
      .eq("id", l.organisation_id)
      .single<{ name: string }>(),
    l.branch_public_id === null
      ? Promise.resolve({ data: null, error: null })
      : db
          .from("branches")
          .select("public_address")
          .eq("public_id", l.branch_public_id)
          .single<{ public_address: string }>(),
    db
      .from("listing_decisions")
      .select("id, decision, review_method, labels, reason, decided_at")
      .eq("listing_public_id", l.public_id)
      .order("decided_at", { ascending: false })
      .overrideTypes<
        {
          id: string;
          decision: string;
          review_method: string | null;
          labels: string[];
          reason: string | null;
          decided_at: string;
        }[],
        { merge: false }
      >(),
    db
      .from("memberships")
      .select("id, user_id, role, status")
      .eq("organisation_id", l.organisation_id)
      .order("created_at")
      .overrideTypes<
        { id: string; user_id: string; role: string; status: string }[],
        { merge: false }
      >(),
  ]);
  if (
    org.error !== null ||
    branch.error !== null ||
    decisions.error !== null ||
    members.error !== null
  )
    throwStatus(503, admin.headers);
  const names = await db
    .from("profiles")
    .select("id, display_name")
    .in(
      "id",
      members.data.map((m) => m.user_id),
    )
    .overrideTypes<{ id: string; display_name: string }[], { merge: false }>();
  if (names.error !== null) throwStatus(503, admin.headers);
  const nameOf = new Map(names.data.map((p) => [p.id, p.display_name]));
  // Cover photo (D-098): admin read through the aal2 policy.
  const cover = await db
    .from("listing_covers")
    .select("object_key")
    .eq("listing_public_id", l.public_id)
    .maybeSingle<{ object_key: string }>();
  if (cover.error !== null) throwStatus(503, admin.headers);
  const change = await db
    .from("listing_edits")
    .select("display_name, description, submitted_at")
    .eq("listing_public_id", l.public_id)
    .eq("status", "waiting")
    .maybeSingle<WaitingText>();
  if (change.error !== null) throwStatus(503, admin.headers);
  return data(
    {
      csrf: context.security.csrfToken,
      done: new URL(request.url).searchParams.has("done"),
      listing: {
        ...l,
        organisation: org.data.name,
        address: branch.data?.public_address ?? null,
      },
      change: change.data,
      decisions: decisions.data,
      cover: cover.data === null ? null : `/media/${cover.data.object_key}`,
      members: members.data.map((m) => ({
        id: m.id,
        role: m.role,
        status: m.status,
        name: nameOf.get(m.user_id) ?? "No profile name",
      })),
    },
    { headers: admin.headers },
  );
}

export async function action({ request, params, context }: Route.ActionArgs) {
  const admin = await requireAdmin(request, context.security);
  if (!UUID.test(params.publicId)) throwStatus(404, admin.headers);
  const form = await request.formData();
  const intent = field(form, "intent");
  const fail = (problem: Problem) =>
    data(
      { problem },
      {
        status: problem === "unavailable" ? 503 : 400,
        headers: admin.headers,
      },
    );
  let error: { code?: string; message?: string } | null;
  if (intent === "decide") {
    const decision = parseDecision(form);
    if (decision === null) return fail("invalid_input");
    ({ error } = await admin.supabase.rpc("admin_decide_application", {
      p_listing: params.publicId,
      ...decision,
    }));
  } else if (intent === "approve-text" || intent === "return-text") {
    const approve = intent === "approve-text";
    const reason = approve ? null : parseReason(form, "reason", 5, 500);
    const submittedAt = field(form, "submittedAt");
    if ((!approve && reason === null) || Number.isNaN(Date.parse(submittedAt)))
      return fail("invalid_input");
    // The time says which words were read: the database refuses newer ones.
    ({ error } = await admin.supabase.rpc("admin_decide_listing_text", {
      p_listing: params.publicId,
      p_submitted_at: submittedAt,
      p_approve: approve,
      p_reason: reason,
    }));
  } else if (intent === "suspend" || intent === "reinstate") {
    const reason = parseReason(form, "reason", 5, 500);
    if (reason === null) return fail("invalid_input");
    ({ error } = await admin.supabase.rpc("admin_set_suspension", {
      p_listing: params.publicId,
      p_suspend: intent === "suspend",
      p_reason: reason,
    }));
  } else if (intent === "remove-cover") {
    // D-098 take-down: aal2 admins only (checked again in the database),
    // audited by the listing_covers trigger; the file is queued for deletion.
    ({ error } = await admin.supabase.rpc("admin_remove_listing_cover", {
      p_listing: params.publicId,
    }));
  } else if (intent === "revoke") {
    // Former staff: admin membership RLS (aal2 inline), audited by trigger.
    const membership = parseId(form, "membership");
    if (membership === null) return fail("invalid_input");
    const update = await admin.supabase
      .from("memberships")
      .update({ status: "revoked" })
      .eq("id", membership)
      .select("id");
    error =
      update.error ?? (update.data.length === 1 ? null : { code: "42501" });
  } else {
    return fail("invalid_input");
  }
  if (error !== null) return fail(problemFrom(error));
  return throwRedirect(
    `/admin/listings/${params.publicId}?done=1`,
    admin.headers,
  );
}

const STATUS_COPY = {
  draft: "Returned to the provider",
  submitted: "Waiting for review",
  live: "Live",
  suspended: "Suspended",
} as const;

export default function AdminListing({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const {
    listing: l,
    change,
    decisions,
    members,
    cover,
    csrf,
    done,
  } = loaderData;
  return (
    <AdminShell title={l.display_name} listingStatus={l.status}>
      <div data-listing-status={l.status}>
        <StatusLabel
          tone={
            l.status === "live"
              ? "ok"
              : l.status === "suspended"
                ? "err"
                : "warn"
          }
        >
          {STATUS_COPY[l.status]}
        </StatusLabel>
      </div>
      {done ? (
        <div className="mt-4" data-notice="done">
          <StatusNote tone="ok" title="Saved." />
        </div>
      ) : null}
      {actionData?.problem ? (
        <div className="mt-4" data-problem={actionData.problem}>
          <StatusNote tone="err" title="That didn't work.">
            {PROBLEM_TEXT[actionData.problem]}
          </StatusNote>
        </div>
      ) : null}
      <dl className="cx-admin-panel mt-4 max-w-[65ch] type-body">
        <dt className="type-label">Organisation</dt>
        <dd>{l.organisation}</dd>
        <dt className="type-label">Service</dt>
        <dd>
          {SERVICE_OPTIONS.find((o) => o.slug === l.service_slug)?.label ??
            l.service_slug}
        </dd>
        <dt className="type-label">Where</dt>
        <dd>
          {l.mode === "fixed"
            ? `Workshop: ${l.address ?? ""} · ${l.metro}`
            : l.mode === "both"
              ? `Workshop: ${l.address ?? ""} · ${l.metro}, and comes to customers (service area kept private)`
              : `Comes to customers in ${l.metro} (service area kept private)`}
        </dd>
        <dt className="type-label">Source</dt>
        <dd>
          {l.provenance_kind === "provider_application"
            ? "Provider application"
            : "Admin import"}
        </dd>
        <dt className="type-label">Description</dt>
        <dd>{l.description}</dd>
      </dl>

      {l.status === "submitted" ? (
        <ApplicationReview csrf={csrf} business={l} />
      ) : null}

      {change ? (
        <section
          className="cx-admin-panel mt-8 grid max-w-[65ch] gap-4"
          aria-labelledby="new-words"
          data-admin-change
        >
          <h2 id="new-words" className="type-title">
            New words waiting
          </h2>
          <p className="type-caption">
            Sent {sast(change.submitted_at)}. Customers see the old words until
            you approve.
          </p>
          {(
            [
              ["Name", l.display_name, change.display_name],
              ["Description", l.description, change.description],
            ] as const
          ).map(([label, before, after]) => (
            <div key={label}>
              <h3 className="type-label">{label}</h3>
              {before === after ? (
                <p className="type-body">No change</p>
              ) : (
                <dl className="type-body grid gap-2">
                  <div>
                    <dt className="type-caption">Now</dt>
                    <dd className="whitespace-pre-line">{before}</dd>
                  </div>
                  <div>
                    <dt className="type-caption">New</dt>
                    <dd className="whitespace-pre-line">
                      <strong>{after}</strong>
                    </dd>
                  </div>
                </dl>
              )}
            </div>
          ))}
          <Form method="post">
            <CsrfField token={csrf} />
            <input
              type="hidden"
              name="submittedAt"
              value={change.submitted_at}
            />
            <Button
              type="submit"
              name="intent"
              value="approve-text"
              variant="primary"
            >
              Approve the new words
            </Button>
          </Form>
          <Form method="post" className="grid gap-3">
            <CsrfField token={csrf} />
            <input
              type="hidden"
              name="submittedAt"
              value={change.submitted_at}
            />
            <TextField
              label="What needs to change (the business sees this)"
              name="reason"
              required
              minLength={5}
              maxLength={500}
            />
            <div>
              <Button type="submit" name="intent" value="return-text">
                Send back
              </Button>
            </div>
          </Form>
        </section>
      ) : null}

      {l.status === "live" || l.status === "suspended" ? (
        <Form
          method="post"
          className="mt-8 grid max-w-[65ch] gap-4"
          data-form={l.status === "live" ? "suspend" : "reinstate"}
        >
          <h2 className="type-title">
            {l.status === "live" ? "Suspend" : "Reinstate"}
          </h2>
          <CsrfField token={csrf} />
          <input
            type="hidden"
            name="intent"
            value={l.status === "live" ? "suspend" : "reinstate"}
          />
          <TextField
            label="Reason (kept in the decision record)"
            name="reason"
            required
            minLength={5}
            maxLength={500}
          />
          <div>
            <Button type="submit">
              {l.status === "live" ? "Suspend listing" : "Reinstate listing"}
            </Button>
          </div>
        </Form>
      ) : null}

      <section className="mt-10 max-w-[65ch]">
        <h2 className="type-title">People with access</h2>
        <ul className="mt-2 grid gap-2">
          {members.map((m) => (
            <li
              key={m.id}
              className="flex flex-wrap items-center gap-3"
              data-member={m.id}
              data-member-status={m.status}
            >
              <span>
                {m.name} · {m.role} · {m.status}
              </span>
              {m.status === "active" ? (
                <Form method="post">
                  <CsrfField token={csrf} />
                  <input type="hidden" name="intent" value="revoke" />
                  <input type="hidden" name="membership" value={m.id} />
                  <Button type="submit" size="sm">
                    Remove access
                  </Button>
                </Form>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-10 max-w-[65ch]" data-admin-cover>
        <h2 className="type-title">Cover photo</h2>
        {cover === null ? (
          <p className="type-body mt-2">No cover photo.</p>
        ) : (
          <div className="mt-2 grid gap-3">
            <img
              src={cover}
              alt={`Cover photo of ${l.display_name}`}
              className="w-full max-w-md rounded-2xl"
            />
            <p className="type-caption">
              Shown on the listing at once, with no pre-approval. Removing it
              takes it off the listing now and deletes the file in the next
              daily clean-up. The removal is recorded in the audit log.
            </p>
            <Form method="post">
              <CsrfField token={csrf} />
              <input type="hidden" name="intent" value="remove-cover" />
              <Button type="submit" size="sm">
                Remove photo
              </Button>
            </Form>
          </div>
        )}
      </section>

      <section className="mt-10 max-w-[65ch]">
        <h2 className="type-title">Decisions</h2>
        {decisions.length === 0 ? (
          <p className="type-body mt-2">None yet.</p>
        ) : (
          <ol className="mt-2 grid gap-2">
            {decisions.map((d) => (
              <li key={d.id} data-decision={d.decision}>
                {sast(d.decided_at)} · {d.decision}
                {d.review_method ? ` · ${d.review_method}` : ""}
                {d.labels.length > 0 ? ` · ${d.labels.join(", ")}` : ""}
                {d.reason ? ` · ${d.reason}` : ""}
              </li>
            ))}
          </ol>
        )}
      </section>
    </AdminShell>
  );
}
