import type { ReactNode } from "react";
import { Form } from "react-router";

import type { StartTime } from "../../server/bookings/shared";
import { Button } from "../Button";
import { TextField } from "../Field";
import { StatusNote } from "../Note";

export interface PickDay {
  min: string;
  max: string;
  /** The day the times are for, or null before one is picked. */
  day: string | null;
  dayText: string;
  /** Null when the times couldn't be read. */
  times: StartTime[] | null;
}

/** Pick a day, with any choices already made kept in the address. */
export function DayForm({
  pick,
  keep = {},
  hint,
  busy,
}: {
  pick: PickDay;
  keep?: Record<string, string>;
  hint?: string;
  busy: boolean;
}) {
  return (
    <Form method="get" className="cx-replybox" preventScrollReset>
      {Object.entries(keep).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <TextField
        key={pick.day}
        label="Day"
        name="day"
        type="date"
        min={pick.min}
        max={pick.max}
        defaultValue={pick.day ?? ""}
        {...(hint ? { hint } : {})}
        required
      />
      <Button type="submit" size="sm" variant="outline" busy={busy}>
        Show free times
      </Button>
    </Form>
  );
}

/** The free times on that day as one choice, inside a form that posts it. */
export function TimeChoice({
  pick,
  name,
  children,
}: {
  pick: PickDay;
  name: string;
  /** The rest of the form: shown only when there is a time to pick. */
  children: ReactNode;
}) {
  if (pick.day === null) return null;
  if (pick.times === null)
    return (
      <StatusNote tone="err" title="We couldn't load the times.">
        Try again in a minute.
      </StatusNote>
    );
  if (pick.times.length === 0)
    return (
      <StatusNote title={`No free times on ${pick.dayText}.`}>
        Pick another day.
      </StatusNote>
    );
  return (
    <>
      <fieldset className="cx-slots">
        <legend>Free times on {pick.dayText}</legend>
        {pick.times.map((t) => (
          <label key={t.iso} className="cx-slot">
            <input type="radio" name={name} value={t.iso} required />
            {t.time}
          </label>
        ))}
      </fieldset>
      {children}
    </>
  );
}
