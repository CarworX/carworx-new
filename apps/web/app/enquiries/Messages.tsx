export interface MessageView {
  id: string;
  mine: boolean;
  kind: "message" | "price_range" | "decline";
  body: string;
  price: string | null;
  when: string;
}

/** One enquiry as a conversation, seen by either side. */
export function Messages({
  them,
  priceNote,
  opening,
  messages,
}: {
  /** The other side's name. */
  them: string;
  priceNote: string;
  opening: { body: string; mine: boolean; when: string };
  messages: readonly MessageView[];
}) {
  const who = (mine: boolean) => (mine ? "You" : them);
  return (
    <ol className="cx-msgs" aria-label="Messages">
      <li className={opening.mine ? "cx-msg mine" : "cx-msg"}>
        <p>{opening.body}</p>
        <small>
          {who(opening.mine)} · {opening.when}
        </small>
      </li>
      {messages.map((m) => (
        <li
          key={m.id}
          className={m.mine ? "cx-msg mine" : "cx-msg"}
          data-message={m.kind}
        >
          {m.price === null ? null : (
            <div className="cx-price">
              <small>Price range</small>
              <b>{m.price}</b>
              <small>{priceNote}</small>
            </div>
          )}
          <p>{m.body}</p>
          <small>
            {who(m.mine)} · {m.when}
          </small>
        </li>
      ))}
    </ol>
  );
}
