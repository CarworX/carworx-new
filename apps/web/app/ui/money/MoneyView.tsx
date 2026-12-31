import { useState, type ReactNode } from "react";
import { Form } from "react-router";

import {
  FIRST_DAY,
  PERIODS,
  type Change,
  type MoneyViewModel,
  type Period,
} from "../../server/money/view";
import { Button } from "../Button";
import { TextField } from "../Field";
import { StatusNote } from "../Note";
import "./money.css";

const ARROW = {
  up: "M6 10V2M2.5 5.5 6 2l3.5 3.5",
  down: "M6 2v8M2.5 6.5 6 10l3.5-3.5",
  flat: "M2 6h8",
} as const;

export function ChangeText({ change }: { change: Change }) {
  if (change.way === "new") return <p className="mn-delta">{change.text}</p>;
  return (
    <p className={`mn-delta ${change.way}`}>
      <span className="pill">
        <svg viewBox="0 0 12 12" aria-hidden="true">
          <path d={ARROW[change.way]} />
        </svg>
        {change.text}
      </span>
      <span>{change.before}</span>
    </p>
  );
}

/**
 * What was earned, all time and in one period (approved design, onboarding
 * NOTES "Money"). The period is in the address, so every figure on the page
 * comes from the same dates and a period can be shared or bookmarked.
 */
export function MoneyView({
  view,
  period,
  from,
  to,
  max,
  problem,
  org,
  children,
}: {
  view: MoneyViewModel;
  period: Period;
  from: string;
  to: string;
  max: string;
  problem: boolean;
  /** Kept in the address when a business is chosen. */
  org?: string | undefined;
  children?: ReactNode;
}) {
  const [table, setTable] = useState(false);
  const { chart, platform } = view;
  const keep = org === undefined ? "" : `&org=${org}`;
  const what = platform ? "Booking value" : "Earned";
  // About ten labels fit a wide card, five a phone.
  const wide = Math.ceil(chart.out.length / 10);
  return (
    <div className="mn">
      <section className="mn-hero" aria-labelledby="mn-total">
        <h2 id="mn-total" className="mn-l">
          {platform
            ? "Booking value through CarworX, all time"
            : "Earned on CarworX, all time"}
        </h2>
        <p className="mn-big">{view.total}</p>
        <p className="cx-small">
          {view.totalNote}{" "}
          {platform
            ? "Money goes straight to each business."
            : "Paid straight to you through the payment partner; CarworX never holds it."}{" "}
          Refunds are taken off.
          {view.test ? " These are test payments, not real money." : ""}
        </p>
        {children}
      </section>
      <nav className="cx-tabs reviews mn-periods" aria-label="Period">
        {[...PERIODS, { key: "custom" as const, label: "Custom" }].map((p) => (
          <a
            key={p.key}
            href={`?period=${p.key}${keep}`}
            aria-current={p.key === period ? "true" : undefined}
          >
            {p.label}
          </a>
        ))}
      </nav>
      {period === "custom" ? (
        <Form method="get" className="mn-custom">
          <input type="hidden" name="period" value="custom" />
          {org === undefined ? null : (
            <input type="hidden" name="org" value={org} />
          )}
          <TextField
            label="From"
            name="from"
            type="date"
            min={FIRST_DAY}
            max={max}
            defaultValue={from}
            required
          />
          <TextField
            label="To"
            name="to"
            type="date"
            min={FIRST_DAY}
            max={max}
            defaultValue={to}
            required
          />
          <Button type="submit" size="sm" variant="outline">
            Show
          </Button>
        </Form>
      ) : null}
      {problem ? (
        <StatusNote tone="err" title="Those dates don't work.">
          Pick a start before the end, up to today and at most three years
          apart. This shows the past month.
        </StatusNote>
      ) : null}
      <p className="cx-small">{view.range}</p>
      <dl className={`mn-kpis n${String(view.tiles.length)}`}>
        {view.tiles.map((t) => (
          <div key={t.label} className="mn-tile">
            <dt className="mn-l">{t.label}</dt>
            <dd>
              <span className="mn-v">{t.value}</span>
              {t.change === null ? (
                <p className="mn-delta">R&nbsp;0 during the pilot</p>
              ) : (
                <ChangeText change={t.change} />
              )}
            </dd>
          </div>
        ))}
      </dl>
      <section className="mn-card" aria-labelledby="mn-chart">
        <div className="mn-cardhead">
          <h2 id="mn-chart">
            {what} per {chart.unit}
          </h2>
          <button
            type="button"
            className="cx-tlink"
            onClick={() => {
              setTable(!table);
            }}
          >
            {table ? "Show as chart" : "Show as table"}
          </button>
        </div>
        {table ? (
          <table className="mn-table">
            <thead>
              <tr>
                <th scope="col">
                  {chart.unit === "day"
                    ? "Day"
                    : chart.unit === "week"
                      ? "Week"
                      : "Month"}
                </th>
                <th scope="col">Bookings</th>
                <th scope="col">{what}</th>
              </tr>
            </thead>
            <tbody>
              {chart.out.map((c) => (
                <tr key={c.key}>
                  <th scope="row">{c.when}</th>
                  <td>{c.jobs.split(" ")[0]}</td>
                  <td>{c.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="mn-chart">
            <div className="mn-lines" aria-hidden="true">
              {chart.lines.map((l) => (
                <span
                  key={l.text}
                  style={{ bottom: `${String(l.share * 100)}%` }}
                >
                  {l.text}
                </span>
              ))}
            </div>
            <ul className="mn-bars">
              {chart.out.map((c, i) => (
                <li
                  key={c.key}
                  className={
                    i > chart.out.length * 0.6
                      ? "end"
                      : i < chart.out.length * 0.4
                        ? "start"
                        : undefined
                  }
                >
                  <button
                    type="button"
                    aria-label={`${c.when}: ${c.value}, ${c.jobs}`}
                  >
                    <i style={{ height: `${String(c.share * 100)}%` }} />
                    <span className="mn-tip" aria-hidden="true">
                      <b>{c.value}</b>
                      <small>{c.when}</small>
                      <small>{c.jobs}</small>
                    </span>
                  </button>
                  {i % wide === 0 ? (
                    <span
                      className={i % (wide * 2) === 0 ? "ax" : "ax more"}
                      aria-hidden="true"
                    >
                      {c.label}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
      <div className="mn-split">
        {view.lists.map((list) => (
          <section key={list.title} className="mn-card">
            <h2>{list.title}</h2>
            {list.rows.length === 0 ? (
              <p className="cx-small">No completed bookings in this period.</p>
            ) : (
              <ul className="mn-rank">
                {list.rows.map((r, i) => (
                  <li key={`${String(i)}-${r.name}`}>
                    <span>{r.name}</span>
                    <span className="track" aria-hidden="true">
                      <i style={{ width: `${String(r.width)}%` }} />
                    </span>
                    <span className="val">
                      {r.value}
                      <small>{r.percent}</small>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
