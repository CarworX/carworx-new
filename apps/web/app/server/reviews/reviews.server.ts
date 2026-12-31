/**
 * Thin typed wrapper over the K5 review RPCs and RLS reads (B-23). Every call
 * runs through the request's Supabase client, so RLS and the RPCs' own checks
 * decide what a caller may do. Postgres errors become plain outcomes here;
 * nothing in this module reads or writes tables directly.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Review, ReviewReply } from "../../reviews/model";
import type { ReviewSort } from "../../reviews/model";

/** Reviews fetched for one profile page; the aggregate covers all of them. */
const REVIEW_PAGE = 200;

export {
  parseReviewSort,
  ratingBreakdown,
  REVIEW_SORTS,
  sortReviews,
  type ReviewSort,
} from "../../reviews/model";
export type { Review, ReviewReply } from "../../reviews/model";

/** Postgres codes the K5 RPCs raise: 42501 not_allowed, 22023 invalid input. */
export type ReviewFailure = "not_allowed" | "invalid" | "unavailable";
export type ReviewOutcome<T> =
  { ok: true; value: T } | { ok: false; reason: ReviewFailure };

export interface OwnReview {
  id: string;
  rating: number;
  body: string;
  service_slug: string | null;
  status: string;
  created_at: string;
  edited_at: string | null;
}

/** A Postgres error's code, if the error has one. Narrowed, never trusted. */
function codeOf(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error))
    return undefined;
  const code = error.code;
  return typeof code === "string" ? code : undefined;
}

export function reviewOutcomeOf(error: unknown): {
  ok: false;
  reason: ReviewFailure;
} {
  const code = codeOf(error);
  if (code === "42501") return { ok: false, reason: "not_allowed" };
  if (code === "22023") return { ok: false, reason: "invalid" };
  return { ok: false, reason: "unavailable" };
}

/** Plain-language line for a failed review action, as the page shows it. */
export function reviewFailureText(reason: ReviewFailure): string {
  if (reason === "not_allowed")
    return "Only customers who contacted this business can review it.";
  if (reason === "invalid")
    return "Check the highlighted fields and try again.";
  return "We couldn't save that just now. Try again in a moment.";
}

type RpcResult = { data: unknown; error: unknown };

function rows(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export async function canReview(
  supabase: SupabaseClient,
  listing: string,
): Promise<ReviewOutcome<boolean>> {
  const result: RpcResult = await supabase.rpc("can_review", {
    p_listing: listing,
  });
  if (result.error) return reviewOutcomeOf(result.error);
  return { ok: true, value: result.data === true };
}

export async function myReview(
  supabase: SupabaseClient,
  listing: string,
): Promise<ReviewOutcome<OwnReview | null>> {
  const result: RpcResult = await supabase.rpc("my_review", {
    p_listing: listing,
  });
  if (result.error) return reviewOutcomeOf(result.error);
  const [first] = rows(result.data);
  return { ok: true, value: first ? (first as OwnReview) : null };
}

export interface ReviewInput {
  listing: string;
  rating: number;
  body: string;
  service: string | null;
}

/** Create or edit the caller's one review for a listing. */
export async function saveReview(
  supabase: SupabaseClient,
  input: ReviewInput,
): Promise<ReviewOutcome<string>> {
  const result: RpcResult = await supabase.rpc("upsert_review", {
    p_listing: input.listing,
    p_rating: input.rating,
    p_body: input.body,
    p_service: input.service,
  });
  if (result.error) return reviewOutcomeOf(result.error);
  return { ok: true, value: String(result.data) };
}

/** Public, visible reviews for a listing, with their owner replies. */
/**
 * The first page of visible reviews, in the chosen order. The order is applied
 * in the database before the cap, so highest and lowest reach every review
 * they should. "replied" has no column to sort on, so it runs on the page.
 */
export async function listReviews(
  supabase: SupabaseClient,
  listing: string,
  sort: ReviewSort = "recent",
): Promise<ReviewOutcome<Review[]>> {
  let query = supabase
    .from("reviews")
    .select(
      "id,listing_public_id,author_display,rating,body,service_slug,created_at,edited_at",
    )
    .eq("listing_public_id", listing)
    .eq("status", "visible");
  if (sort === "highest")
    query = query
      .order("rating", { ascending: false })
      .order("created_at", { ascending: false });
  else if (sort === "lowest")
    query = query
      .order("rating", { ascending: true })
      .order("created_at", { ascending: false });
  else query = query.order("created_at", { ascending: false });
  const result: RpcResult = await query.limit(REVIEW_PAGE);
  if (result.error) return reviewOutcomeOf(result.error);
  const reviews = rows(result.data) as Omit<Review, "reply">[];
  const replies = await repliesFor(
    supabase,
    reviews.map((r) => r.id),
  );
  if (!replies.ok) return replies;
  return {
    ok: true,
    value: reviews.map((r) => ({
      ...r,
      reply: replies.value.get(r.id) ?? null,
    })),
  };
}

async function repliesFor(
  supabase: SupabaseClient,
  ids: string[],
): Promise<ReviewOutcome<Map<string, ReviewReply>>> {
  const out = new Map<string, ReviewReply>();
  if (ids.length === 0) return { ok: true, value: out };
  const result: RpcResult = await supabase
    .from("review_replies")
    .select("review_id,body,created_at,edited_at")
    .in("review_id", ids);
  if (result.error) return reviewOutcomeOf(result.error);
  for (const row of rows(result.data) as (ReviewReply & {
    review_id: string;
  })[])
    out.set(row.review_id, {
      body: row.body,
      created_at: row.created_at,
      edited_at: row.edited_at,
    });
  return { ok: true, value: out };
}

export async function deleteMyReview(
  supabase: SupabaseClient,
  id: string,
): Promise<ReviewOutcome<true>> {
  const result: RpcResult = await supabase.rpc("delete_my_review", {
    p_id: id,
  });
  if (result.error) return reviewOutcomeOf(result.error);
  return { ok: true, value: true };
}

/** One public reply per review; the owner or a manager, with org MFA. */
export async function replyToReview(
  supabase: SupabaseClient,
  id: string,
  body: string,
): Promise<ReviewOutcome<true>> {
  const result: RpcResult = await supabase.rpc("reply_to_review", {
    p_id: id,
    p_body: body,
  });
  if (result.error) return reviewOutcomeOf(result.error);
  return { ok: true, value: true };
}

export async function reportReview(
  supabase: SupabaseClient,
  id: string,
  reason: string,
): Promise<ReviewOutcome<true>> {
  const result: RpcResult = await supabase.rpc("report_review", {
    p_id: id,
    p_reason: reason,
  });
  if (result.error) return reviewOutcomeOf(result.error);
  return { ok: true, value: true };
}

/** One review in the moderation queue, with its unresolved reports. */
export interface AdminReviewRow {
  id: string;
  listing_public_id: string;
  author_display: string;
  rating: number;
  body: string;
  status: string;
  hidden_reason: string | null;
  report_count: number;
  first_reported_at: string;
}

export type ModerationDecision = "hide" | "restore" | "dismiss";

/** Reported reviews, oldest report first. Platform admins at aal2 only (the RPC checks). */
export async function adminReviewQueue(
  supabase: SupabaseClient,
): Promise<ReviewOutcome<AdminReviewRow[]>> {
  const result: RpcResult = await supabase.rpc("admin_review_queue");
  if (result.error) return reviewOutcomeOf(result.error);
  return { ok: true, value: rows(result.data) as AdminReviewRow[] };
}

export const DECIDED_REVIEWS = ["hidden", "kept"] as const;
export type DecidedReviews = (typeof DECIDED_REVIEWS)[number];
/** A review an admin already decided on. */
export type DecidedReviewRow = Pick<
  AdminReviewRow,
  "id" | "listing_public_id" | "author_display" | "rating" | "body"
>;
const DECIDED_COLUMNS = "id,listing_public_id,author_display,rating,body";

function decidedQuery(
  supabase: SupabaseClient,
  which: DecidedReviews,
  head: boolean,
) {
  const options = { count: "exact" as const, head };
  if (which === "hidden")
    return supabase
      .from("reviews")
      .select(DECIDED_COLUMNS, options)
      .eq("status", "hidden");
  // Kept: reported before, nothing waiting now, still up.
  return supabase
    .from("reviews")
    .select(
      `${DECIDED_COLUMNS},done:review_reports!inner(resolved_at),waiting:review_reports(review_id)`,
      options,
    )
    .eq("status", "visible")
    .not("done.resolved_at", "is", null)
    .is("waiting.resolved_at", null)
    .is("waiting", null);
}

/** Hidden or kept reviews, newest first. RLS lets only admins at aal2 see them. */
export async function adminDecidedReviews(
  supabase: SupabaseClient,
  which: DecidedReviews,
  from: number,
  to: number,
): Promise<ReviewOutcome<DecidedReviewRow[]>> {
  const result: RpcResult = await decidedQuery(supabase, which, false)
    .order("created_at", { ascending: false })
    .order("id")
    .range(from, to);
  if (result.error) return reviewOutcomeOf(result.error);
  return {
    ok: true,
    value: (rows(result.data) as DecidedReviewRow[]).map((r) => ({
      id: r.id,
      listing_public_id: r.listing_public_id,
      author_display: r.author_display,
      rating: r.rating,
      body: r.body,
    })),
  };
}

export async function adminDecidedCount(
  supabase: SupabaseClient,
  which: DecidedReviews,
): Promise<number | null> {
  const { count, error } = await decidedQuery(supabase, which, true);
  return error === null ? count : null;
}

export interface AdminReviewDetail extends DecidedReviewRow {
  status: "visible" | "hidden";
  business: string | null;
  reports: { reason: string; created_at: string; resolved_at: string | null }[];
  decisions: { decision: string; reason: string; at: string }[];
}

/** One review with its reports and past decisions, for the decision page. */
export async function adminReviewDetail(
  supabase: SupabaseClient,
  id: string,
): Promise<ReviewOutcome<AdminReviewDetail | null>> {
  const [review, audit]: RpcResult[] = await Promise.all([
    supabase
      .from("reviews")
      .select(
        `${DECIDED_COLUMNS},status,review_reports(reason,created_at,resolved_at)`,
      )
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("audit_log")
      .select("occurred_at,details")
      .eq("target_table", "reviews")
      .eq("target_id", id)
      .order("occurred_at", { ascending: false })
      .limit(20),
  ]);
  if (review?.error) return reviewOutcomeOf(review.error);
  if (audit?.error) return reviewOutcomeOf(audit.error);
  if (!review?.data) return { ok: true, value: null };
  const { review_reports, ...row } = review.data as Omit<
    AdminReviewDetail,
    "business" | "reports" | "decisions"
  > & { review_reports: AdminReviewDetail["reports"] };
  const names = await listingNames(supabase, [row.listing_public_id]);
  return {
    ok: true,
    value: {
      ...row,
      business: names.get(row.listing_public_id) ?? null,
      reports: review_reports,
      decisions: (
        rows(audit?.data) as {
          occurred_at: string;
          details: Record<string, unknown> | null;
        }[]
      ).flatMap(({ occurred_at, details }) =>
        typeof details?.["decision"] === "string" &&
        typeof details["reason"] === "string"
          ? [
              {
                decision: details["decision"],
                reason: details["reason"],
                at: occurred_at,
              },
            ]
          : [],
      ),
    },
  };
}

/** Business names for a list of reviews; one that can't be read is left out. */
export async function listingNames(
  supabase: SupabaseClient,
  listings: readonly string[],
): Promise<Map<string, string>> {
  if (listings.length === 0) return new Map();
  const result: RpcResult = await supabase
    .from("listings")
    .select("public_id,display_name")
    .in("public_id", [...new Set(listings)]);
  return new Map(
    (rows(result.data) as { public_id: string; display_name: string }[]).map(
      (l) => [l.public_id, l.display_name],
    ),
  );
}

/** Hide, restore or dismiss a reported review, with the reason both sides are told. */
export async function adminModerateReview(
  supabase: SupabaseClient,
  id: string,
  decision: ModerationDecision,
  reason: string,
): Promise<ReviewOutcome<true>> {
  const result: RpcResult = await supabase.rpc("admin_moderate_review", {
    p_id: id,
    p_decision: decision,
    p_reason: reason,
  });
  if (result.error) return reviewOutcomeOf(result.error);
  return { ok: true, value: true };
}

/** Visible reviews across the given listings, for an owner's reply box. */
export async function reviewsForListings(
  supabase: SupabaseClient,
  listings: readonly string[],
): Promise<ReviewOutcome<Review[]>> {
  if (listings.length === 0) return { ok: true, value: [] };
  const result: RpcResult = await supabase
    .from("reviews")
    .select(
      "id,listing_public_id,author_display,rating,body,service_slug,created_at,edited_at",
    )
    .in("listing_public_id", [...listings])
    .eq("status", "visible")
    .order("created_at", { ascending: false })
    .limit(REVIEW_PAGE);
  if (result.error) return reviewOutcomeOf(result.error);
  const reviews = rows(result.data) as Omit<Review, "reply">[];
  const replies = await repliesFor(
    supabase,
    reviews.map((r) => r.id),
  );
  if (!replies.ok) return replies;
  return {
    ok: true,
    value: reviews.map((r) => ({
      ...r,
      reply: replies.value.get(r.id) ?? null,
    })),
  };
}
