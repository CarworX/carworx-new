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
