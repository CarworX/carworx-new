import { Icon } from "../ui/Icon";

export interface Step {
  title: string;
  note: string;
  state: "done" | "now" | "next";
}

/** Where an enquiry stands: sent, answered, decided, reviewed. */
export function Steps({ steps }: { steps: readonly Step[] }) {
  return (
    <ol className="cx-steps timeline cx-enq-steps">
      {steps.map((s, i) => (
        <li
          key={s.title}
          className={s.state === "next" ? undefined : s.state}
          aria-current={s.state === "now" ? "step" : undefined}
        >
          <span className="k" aria-hidden="true">
            {s.state === "done" ? <Icon name="check" size="sm" /> : i + 1}
          </span>
          <div>
            <strong>{s.title}</strong>
            {s.state === "done" ? <span className="cx-vh">Done</span> : null}
            <span>{s.note}</span>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** The customer's four steps, for an open or closed enquiry. */
export function enquirySteps(e: {
  business: string;
  sent: string;
  answered: string | null;
  state: string;
  closedBy: string | null;
}): Step[] {
  const closed = e.state === "closed";
  const answered = e.answered !== null;
  return [
    { title: "Enquiry sent", note: e.sent, state: "done" },
    answered
      ? { title: "Business replied", note: e.answered ?? "", state: "done" }
      : {
          title: `${e.business} replies`,
          note: "With a price range or a question",
          state: closed ? "next" : "now",
        },
    {
      title: "You decide",
      note: "Visit, ask more, or close",
      // Only the customer closing it is the customer deciding.
      state: closed
        ? e.closedBy === "customer"
          ? "done"
          : "next"
        : answered
          ? "now"
          : "next",
    },
    { title: "Leave a review", note: "After your visit", state: "next" },
  ];
}
