/** The pieces My fines and one fine's page share (A6). */
import { Icon, type IconName } from "../ui/Icon";
import { deadline, longDate, percentOff, type FineRow } from "./fine-view";

const PICTURE: Record<FineRow["kind"], IconName> = {
  speed: "clock",
  parking: "pin",
  camera: "camera",
  other: "doc",
};

export function FineTile({ fine }: { fine: FineRow }) {
  return (
    <span className="tile" aria-hidden="true">
      <Icon name={PICTURE[fine.kind]} />
    </span>
  );
}

/** The one thing to know about a fine: its discount, deadline or court date. */
export function FineBadge({ fine }: { fine: FineRow }) {
  if (fine.settled !== null)
    return fine.settled.paid ? (
      <span className="cx-badge ok">Paid</span>
    ) : (
      <span className="cx-badge info">Waiting for the issuer</span>
    );
  if (fine.court !== null)
    return (
      <span className="cx-badge err">Court date {longDate(fine.court.on)}</span>
    );
  if (fine.discounted && fine.discountUntil !== null)
    return (
      <span className="cx-badge info">
        {percentOff(fine)} to {deadline(fine.discountUntil)}
      </span>
    );
  return fine.due !== null ? (
    <span className="cx-badge warn">Due {deadline(fine.due)}</span>
  ) : null;
}

/** The words of one fine: offence, issuer, place, date, and what matters now. */
export function FineWhat({ fine }: { fine: FineRow }) {
  return (
    <span className="what">
      <strong>{fine.offence}</strong>
      <span>
        {[fine.issuer, fine.location, longDate(fine.issued)]
          .filter((part) => part !== null)
          .join(" · ")}
      </span>
      <FineBadge fine={fine} />
      {fine.reasonNotPayable !== null && fine.settled === null ? (
        <span>{fine.reasonNotPayable}</span>
      ) : null}
    </span>
  );
}

/** How to settle a fine that can't be paid online. */
export function WhatToDo({ fine }: { fine: FineRow }) {
  return (
    <section className="cx-card cx-flow" aria-labelledby={`todo-${fine.id}`}>
      <h2 id={`todo-${fine.id}`} className="cx-h3">
        What to do
      </h2>
      <ol className="cx-steps timeline">
        <li>
          <span className="k" aria-hidden="true">
            1
          </span>
          <div>
            <strong>Contact the issuer</strong>
            <span>{fine.issuerContact ?? fine.issuer}</span>
          </div>
        </li>
        {fine.court !== null ? (
          <li>
            <span className="k" aria-hidden="true">
              2
            </span>
            <div>
              <strong>Take the summons to court</strong>
              <span>
                {fine.court.name}, on or before {longDate(fine.court.on)}
              </span>
            </div>
          </li>
        ) : null}
      </ol>
    </section>
  );
}
