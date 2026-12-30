/**
 * The reviews section on a business profile (A8, B-23): the summary with its
 * bars, the sort chips, each review with the owner's public reply, and the
 * empty state. Reads come from server/reviews; this file only shows them.
 */
import fewIll from "../../../../planning/design/brand/exports/studio/illustrations/carworx-ill-few.svg?url";
import { Link } from "react-router";

import { CsrfField } from "../auth/ui";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { REPORT_REASONS } from "../reviews/report";
import {
  ratingBreakdown,
  type Review,
  type ReviewSort,
} from "../reviews/model";

const SORTS: { key: ReviewSort; label: string }[] = [
  { key: "recent", label: "Most recent" },
  { key: "highest", label: "Highest" },
  { key: "lowest", label: "Lowest" },
  { key: "replied", label: "With a reply" },
];

const DATE = new Intl.DateTimeFormat("en-ZA", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Africa/Johannesburg",
});

export function dateOfReview(iso: string): string {
  const time = Date.parse(iso);
  return Number.isNaN(time) ? "" : DATE.format(new Date(time));
}

/** Five stars, drawn filled up to the rating; named for screen readers. */
export function Stars({
  rating,
  size = "",
}: {
  rating: number;
  size?: "" | "lg";
}) {
  // Only the drawing rounds to half stars; the label gives the real rating.
  const drawn = Math.round(rating * 2) / 2;
  const full = Math.floor(drawn);
  const half = drawn > full;
  return (
    <span
      className={["cx-stars", size].filter(Boolean).join(" ")}
      role="img"
      aria-label={`${String(Math.round(rating * 10) / 10)} out of 5 stars`}
    >
      {[0, 1, 2, 3, 4].map((i) => (
        <i
          key={i}
          className={i < full ? "f" : i === full && half ? "h" : ""}
          aria-hidden="true"
        />
      ))}
    </span>
  );
}

/** Stars with the number beside them, so the rating isn't shown by colour alone. */
export function RatedStars({ rating }: { rating: number }) {
  return (
    <span className="cx-rated">
      <Stars rating={rating} />
      <b aria-hidden="true">{rating} / 5</b>
    </span>
  );
}

/** "Lerato M." → "LM", for the avatar disc. */
export function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .map((part) => part.charAt(0))
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

/** The average and count come from the whole listing; bars need every review loaded. */
export function ReviewSummary({
  reviews,
  business,
  aggregate,
}: {
  reviews: readonly Pick<Review, "rating">[];
  business: string;
  aggregate: { average: number | null; count: number };
}) {
  const { counts } = ratingBreakdown(reviews);
  const total = aggregate.count;
  if (total === 0 || aggregate.average === null) return null;
  const showBars = total >= 3 && reviews.length === total;
  return (
    <div className="cx-rsum">
      <p>
        <span className="avg">{aggregate.average.toFixed(1)}</span>
        <br />
        <Stars rating={aggregate.average} size="lg" />
        <br />
        <small>
          out of 5 · {String(total)} {total === 1 ? "review" : "reviews"} for{" "}
          {business}
        </small>
      </p>
      {showBars ? (
        <ul className="review-bars" aria-label="Ratings by stars">
          {counts.map((row) => (
            <li key={row.stars} className="line">
              <span>{row.stars} ★</span>
              <span className="meter" aria-hidden="true">
                <i
                  style={{
                    display: "block",
                    width: `${String(total === 0 ? 0 : Math.round((row.count / total) * 100))}%`,
                  }}
                />
              </span>
              <b>{row.count}</b>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function SortChips({
  current,
  pathname,
}: {
  current: ReviewSort;
  pathname: string;
}) {
  return (
    <nav aria-label="Sort reviews" className="cx-sorts">
      {SORTS.map((s) => (
        <Link
          key={s.key}
          to={
            s.key === "recent"
              ? `${pathname}#reviews`
              : `${pathname}?sort=${s.key}#reviews`
          }
          aria-current={current === s.key ? "true" : undefined}
          className={current === s.key ? "cx-chip on" : "cx-chip"}
        >
          {s.label}
        </Link>
      ))}
    </nav>
  );
}

export function ReviewItem({
  review,
  business,
  reportTo,
  csrf,
}: {
  review: Review;
  business: string;
  reportTo: string;
  csrf: string;
}) {
  return (
    <article className="cx-review" aria-labelledby={`review-${review.id}`}>
      <header className="top">
        <span className="cx-av" aria-hidden="true">
          {initialsOf(review.author_display)}
        </span>
        <div>
          <h3 id={`review-${review.id}`}>{review.author_display}</h3>
          <small>
            {dateOfReview(review.created_at)}
            {review.edited_at
              ? ` · Edited ${dateOfReview(review.edited_at)}`
              : ""}
            {review.service_slug
              ? ` · ${review.service_slug.replace(/-/g, " ")}`
              : ""}
          </small>
        </div>
        <RatedStars rating={review.rating} />
      </header>
      <p>{review.body}</p>
      {review.reply ? (
        <aside className="cx-reply" aria-label={`Reply from ${business}`}>
          <p>
            <strong>Reply from {business}</strong>
            <span> · {dateOfReview(review.reply.created_at)}</span>
          </p>
          <p>{review.reply.body}</p>
        </aside>
      ) : null}
      <details className="cx-report">
        <summary>Report this review</summary>
        <form method="post" action={reportTo}>
          <CsrfField token={csrf} />
          <p className="cx-small">
            Our team checks every report. The reviewer isn&apos;t told who
            reported it.
          </p>
          <fieldset className="cx-fieldset">
            <legend>Why?</legend>
            {REPORT_REASONS.map((reason) => (
              <label key={reason} className="cx-radio">
                <input type="radio" name="reason" value={reason} required />{" "}
                {reason}
              </label>
            ))}
          </fieldset>
          <label className="cx-field">
            Anything else? (optional)
            <textarea
              className="cx-input wide"
              name="note"
              maxLength={500}
              rows={2}
            />
          </label>
          <Button type="submit" variant="primary" size="sm">
            Send report
          </Button>
        </form>
      </details>
    </article>
  );
}

export function ReviewsSection({
  reviews,
  csrf,
  aggregate,
  business,
  sort,
  pathname,
  eligibility,
  canMessage,
}: {
  reviews: readonly Review[];
  csrf: string;
  aggregate: { average: number | null; count: number };
  business: string;
  sort: ReviewSort;
  pathname: string;
  eligibility: "write" | "message_first" | "sign_in" | "unavailable";
  /** False while enquiries are unavailable: no invitation to message. */
  canMessage: boolean;
}) {
  return (
    <section id="reviews" className="cx-reviews" aria-labelledby="reviews-h">
      <div className="side">
        <h2 id="reviews-h">Reviews</h2>
        {reviews.length > 0 ? (
          <ReviewSummary
            reviews={reviews}
            business={business}
            aggregate={aggregate}
          />
        ) : null}
        <p className="cx-small">
          <Icon name="shield" size="sm" /> Only customers who contacted this
          business through CarworX can review it.
        </p>
        {eligibility === "write" ? (
          <Link to={`${pathname}/review`} className="cx-btn primary">
            Write a review
          </Link>
        ) : null}
        {eligibility === "message_first" && canMessage ? (
          <div className="cx-card cx-flow">
            <p>
              <strong>Message them first.</strong>
            </p>
            <p className="cx-small">
              Only customers who contacted {business} through CarworX can review
              it. That keeps reviews from real customers.
            </p>
            <a href={`${pathname}/enquiry`} className="cx-btn outlined sm">
              Send a message
            </a>
          </div>
        ) : null}
        {eligibility === "sign_in" ? (
          <p className="cx-small">
            <a href={`/auth/sign-in?returnTo=${encodeURIComponent(pathname)}`}>
              Sign in
            </a>{" "}
            to write a review once you have messaged {business}.
          </p>
        ) : null}
      </div>
      {reviews.length === 0 ? (
        <div className="cx-empty center">
          <img src={fewIll} alt="" width={160} height={114} />
          <h2>No reviews yet.</h2>
          <p>
            {business} is new on CarworX.
            {canMessage
              ? " Customers who send them a message can leave the first review."
              : null}
          </p>
          {canMessage ? (
            <a href={`${pathname}/enquiry`} className="cx-btn primary">
              Send a message
            </a>
          ) : null}
        </div>
      ) : (
        <div className="main">
          <SortChips current={sort} pathname={pathname} />
          {reviews.map((review) => (
            <ReviewItem
              key={review.id}
              review={review}
              business={business}
              reportTo={`${pathname}/reviews/${review.id}/report`}
              csrf={csrf}
            />
          ))}
        </div>
      )}
    </section>
  );
}
