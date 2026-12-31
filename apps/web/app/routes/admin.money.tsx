/**
 * /admin/money: test payments, refunds, disputes and payouts, and what waits
 * for a person. Listed admins at aal2 only, through requireAdmin; every
 * decision here leaves an audit row. The database checks each one again.
 */
import type { ReactNode } from "react";
import { data, Form, useNavigation } from "react-router";

import { field } from "../auth/forms";
import { throwRedirect, throwStatus } from "../auth/http.server";
import { CsrfField } from "../auth/ui";
import { parseRand, randText } from "../enquiries/view";
import { rpc, todayLocal, when } from "../server/bookings/shared";
import { moneyView, periodFrom, type MoneyReport } from "../server/money/view";
import {
  caseText,
  paymentLabel,
  refundLabel,
  settlementLabel,
  type MoneyOperations,
  type MoneySettlement,
} from "../server/payments/operations";
import { requireAdmin } from "../server/providers/admin.server";
import { UUID } from "../server/providers/forms";
import { AdminShell } from "../ui/admin/AdminShell";
import { Button } from "../ui/Button";
import { TextField } from "../ui/Field";
import { MoneyView } from "../ui/money/MoneyView";
import { StatusNote } from "../ui/Note";
import type { Route } from "./+types/admin.money";

export { privateNoStore as headers } from "../server/bookings/headers";
export const meta: Route.MetaFunction = () => [
  { title: "Money · Admin · CarworX" },
];

const DONE = {
  send: "The refund goes out within a few minutes.",
  close: "The refund is closed. Nothing was sent.",
  case: "Closed.",
  refund: "The refund goes out within a few minutes.",
  account: "Saved. This business can now be paid online.",
} as const;

export async function loader({ request, context }: Route.LoaderArgs) {
  const admin = await requireAdmin(request, context.security);
  const query = new URL(request.url).searchParams;
  const period = periodFrom(query);
  const [money, payouts, value] = await Promise.all([
    admin.supabase.rpc("money_operations"),
    admin.supabase.rpc("settlement_operations"),
    rpc<MoneyReport>(admin.supabase, "booking_value", {
      p_from: period.from,
      p_to: period.to,
    }),
  ]);
  if (
    money.error !== null ||
    payouts.error !== null ||
    value.error !== null ||
    value.data === null
  )
    return throwStatus(503, admin.headers);
  const done = query.get("done") ?? "";
  return data(
    {
      csrf: context.security.csrfToken,
      money: money.data as MoneyOperations,
      payouts: payouts.data as MoneySettlement[],
      period,
      max: todayLocal(),
      view: moneyView(value.data, "platform", period.period),
      // Each refund form carries its own key, so a double tap is one refund.
      key: crypto.randomUUID(),
      done: Object.hasOwn(DONE, done) ? DONE[done as keyof typeof DONE] : null,
    },
    { headers: admin.headers },
  );
}

const PROBLEM: Record<string, string> = {
  invalid_input: "Check the amount, the code and the reason, then try again.",
  refund_amount_invalid: "That's more than can still be refunded.",
  payment_not_paid: "There's no payment to refund.",
  dispute_open:
    "The dispute is still open. Wait until the bank decides, or close the refund.",
  wrong_state: "This has already been dealt with. The page shows where it is.",
  unavailable: "Something went wrong on our side. Nothing was changed.",
};

export async function action({ request, context }: Route.ActionArgs) {
  const admin = await requireAdmin(request, context.security);
  const form = await request.formData();
  const fail = (problem: string) =>
    data(
      { problem: PROBLEM[problem] ?? "" },
      {
        status:
          problem === "invalid_input"
            ? 400
            : problem === "unavailable"
              ? 503
              : 409,
        headers: admin.headers,
      },
    );
  const intent = field(form, "intent");
  const id = field(form, "id");
  const reason = field(form, "reason").trim();
  if (!UUID.test(id)) return fail("invalid_input");
  if (intent !== "account" && (reason.length < 3 || reason.length > 500))
    return fail("invalid_input");
  const db = admin.supabase;
  let error: { code?: string; message?: string } | null;
  if (intent === "send" || intent === "close") {
    ({ error } = await db.rpc("admin_decide_refund", {
      p_refund: id,
      p_send: intent === "send",
      p_reason: reason,
    }));
  } else if (intent === "case") {
    ({ error } = await db.rpc("admin_close_payment_case", {
      p_case: id,
      p_reason: reason,
    }));
  } else if (intent === "refund") {
    const cents = parseRand(field(form, "amount"));
    const key = field(form, "key");
    if (cents === null || !UUID.test(key)) return fail("invalid_input");
    ({ error } = await db.rpc("request_payment_refund", {
      p_booking: id,
      p_amount: cents,
      p_reason: reason,
      p_key: key,
    }));
  } else if (intent === "account") {
    const code = field(form, "code").trim();
    if (!/^ACCT_[A-Za-z0-9]{3,80}$/.test(code)) return fail("invalid_input");
    ({ error } = await db.rpc("configure_test_subaccount", {
      p_org: id,
      p_code: code,
    }));
  } else return fail("invalid_input");
  if (error !== null) {
    const known =
      error.code === "P0001" && Object.hasOwn(PROBLEM, error.message ?? "")
        ? (error.message ?? "")
        : error.code?.startsWith("22")
          ? "invalid_input"
          : "unavailable";
    return fail(known);
  }
  return throwRedirect(`/admin/money?done=${intent}`, admin.headers);
}

function Badge({ label, tone }: { label: string; tone: string }) {
  return <span className={`cx-badge ${tone}`}>{label}</span>;
}

function List({
  title,
  empty,
  head,
  children,
}: {
  title: string;
  empty: string;
  head: string[];
  children: ReactNode[];
}) {
  return (
    <section className="cx-flow">
      <h2 className="cx-h3">{title}</h2>
      {children.length === 0 ? (
        <p className="cx-sub">{empty}</p>
      ) : (
        <table className="cx-qtable stack">
          <thead>
            <tr>
              {head.map((h) => (
                <th key={h} scope="col">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>{children}</tbody>
        </table>
      )}
    </section>
  );
}

export default function Money({
  loaderData: d,
  actionData,
}: Route.ComponentProps) {
  const busy = useNavigation().state !== "idle";
  const { cases, refunds, disputes, payments, businesses } = d.money;
  const held = refunds.filter((r) => r.state === "held");
  const hidden = (id: string) => (
    <>
      <CsrfField token={d.csrf} />
      <input type="hidden" name="id" value={id} />
    </>
  );
  return (
    <AdminShell title="Money">
      <div className="cx-flow">
        <p className="cx-sub">
          Test money only. Paystack pays each business directly; CarworX fees
          are R 0 in the pilot.
        </p>
        {actionData?.problem ? (
          <StatusNote tone="err" title="That didn't work.">
            {actionData.problem}
          </StatusNote>
        ) : d.done ? (
          <StatusNote tone="ok" title={d.done} />
        ) : null}

        <section className="cx-flow" aria-labelledby="waiting-h">
          <h2 id="waiting-h" className="cx-h3">
            Waiting for you
          </h2>
          {held.length + cases.length === 0 ? (
            <p className="cx-sub">Nothing needs a decision.</p>
          ) : null}
          {held.map((r) => (
            <article key={r.id} className="cx-card cx-flow">
              <h3 className="cx-h3">
                Refund of {randText(r.amount_minor)} · {r.business}
              </h3>
              <p className="cx-sub">
                {r.dispute_open
                  ? "The customer also asked their bank for this money. Wait for the bank's decision, or close the refund if the bank already paid it back."
                  : "The bank has decided the dispute on this payment. Send the refund only if the bank did not pay the customer back."}
              </p>
              <Form method="post" className="cx-replybox">
                {hidden(r.id)}
                <TextField
                  label="Reason, for the audit log"
                  name="reason"
                  minLength={3}
                  maxLength={500}
                  required
                />
                <div className="cx-actions">
                  {r.dispute_open ? null : (
                    <Button
                      type="submit"
                      name="intent"
                      value="send"
                      size="sm"
                      variant="primary"
                      busy={busy}
                    >
                      Send the refund
                    </Button>
                  )}
                  <Button
                    type="submit"
                    name="intent"
                    value="close"
                    size="sm"
                    variant="outline"
                    busy={busy}
                  >
                    Close it, don&rsquo;t send
                  </Button>
                </div>
              </Form>
            </article>
          ))}
          {cases.map((c) => {
            const t = caseText(c.kind);
            return (
              <article key={c.id} className="cx-card cx-flow">
                <h3 className="cx-h3">{t.title}</h3>
                <p className="cx-sub">
                  {c.business} · {randText(c.amount_minor)} ·{" "}
                  {when(c.created_at)}. {t.text}
                </p>
                <details className="cx-edit">
                  <summary>Close this</summary>
                  <Form method="post" className="cx-replybox">
                    {hidden(c.id)}
                    <TextField
                      label="What you found, for the audit log"
                      name="reason"
                      minLength={3}
                      maxLength={500}
                      required
                    />
                    <Button
                      type="submit"
                      name="intent"
                      value="case"
                      size="sm"
                      variant="outline"
                      busy={busy}
                    >
                      Close
                    </Button>
                  </Form>
                </details>
              </article>
            );
          })}
        </section>

        <MoneyView
          view={d.view}
          period={d.period.period}
          from={d.period.from}
          to={d.period.to}
          max={d.max}
          problem={d.period.problem}
        />

        <List
          title="Payments"
          empty="No payments yet."
          head={["Business", "Amount", "Status", "Started", "Refund"]}
        >
          {payments.map((p) => (
            <tr key={p.reference}>
              <td>
                <b>{p.business}</b>
                <small className="cx-small"> {p.reference.slice(0, 11)}</small>
              </td>
              <td data-label="Amount">{randText(p.amount_minor)}</td>
              <td>
                <Badge {...paymentLabel(p.state)} />
              </td>
              <td data-label="Started">{when(p.created_at)}</td>
              <td>
                {p.refundable_minor <= 0 ? null : (
                  <details className="cx-edit">
                    <summary>Refund</summary>
                    <Form method="post" className="cx-replybox">
                      {hidden(p.booking_id)}
                      <input type="hidden" name="key" value={d.key} />
                      <TextField
                        label="Amount in rand"
                        name="amount"
                        inputMode="decimal"
                        hint={`Up to ${randText(p.refundable_minor)}`}
                        required
                      />
                      <TextField
                        label="Reason"
                        name="reason"
                        minLength={3}
                        maxLength={500}
                        required
                      />
                      <Button
                        type="submit"
                        name="intent"
                        value="refund"
                        size="sm"
                        variant="outline"
                        busy={busy}
                      >
                        Refund the customer
                      </Button>
                    </Form>
                  </details>
                )}
              </td>
            </tr>
          ))}
        </List>

        <List
          title="Refunds"
          empty="No refunds yet."
          head={["Business", "Amount", "Status", "Why", "Asked"]}
        >
          {refunds.map((r) => (
            <tr key={r.id}>
              <td>
                <b>{r.business}</b>
              </td>
              <td data-label="Amount">{randText(r.amount_minor)}</td>
              <td>
                <Badge {...refundLabel(r.state)} />
              </td>
              <td data-label="Why">{r.reason}</td>
              <td data-label="Asked">{when(r.created_at)}</td>
            </tr>
          ))}
        </List>

        <List
          title="Disputes"
          empty="No customer has asked their bank for money back."
          head={["Business", "Amount", "Status", "Last change"]}
        >
          {disputes.map((x) => (
            <tr key={x.provider_id}>
              <td>
                <b>{x.business}</b>
              </td>
              <td data-label="Amount">{randText(x.amount_minor)}</td>
              <td>
                <Badge
                  label={x.state === "open" ? "Open" : "Decided"}
                  tone={x.state === "open" ? "err" : "plain"}
                />
              </td>
              <td data-label="Last change">{when(x.updated_at)}</td>
            </tr>
          ))}
        </List>

        <List
          title="Payouts from Paystack"
          empty="No payouts yet."
          head={["Payout", "Taken in", "Paystack's fees", "Paid out", "Check"]}
        >
          {d.payouts.map((s) => (
            <tr key={s.provider_id}>
              <td>
                <b>{s.provider_id}</b>
              </td>
              <td data-label="Taken in">{randText(s.gross_minor)}</td>
              <td data-label="Fees">{randText(s.fees_minor)}</td>
              <td data-label="Paid out">{randText(s.net_minor)}</td>
              <td>
                <Badge {...settlementLabel(s.state)} />
              </td>
            </tr>
          ))}
        </List>

        <List
          title="Who can be paid"
          empty="No business has a service to book yet."
          head={["Business", "Paystack test account", "Change"]}
        >
          {businesses.map((o) => (
            <tr key={o.id}>
              <td>
                <b>{o.name}</b>
              </td>
              <td data-label="Account">
                {o.subaccount ?? <Badge label="Not connected" tone="warn" />}
              </td>
              <td>
                <details className="cx-edit">
                  <summary>
                    {o.subaccount === null ? "Connect" : "Change"}
                  </summary>
                  <Form method="post" className="cx-replybox">
                    {hidden(o.id)}
                    <TextField
                      label="Subaccount code"
                      name="code"
                      hint="From Paystack's test mode, starts with ACCT_"
                      pattern="ACCT_[A-Za-z0-9]{3,80}"
                      required
                    />
                    <Button
                      type="submit"
                      name="intent"
                      value="account"
                      size="sm"
                      variant="outline"
                      busy={busy}
                    >
                      Save
                    </Button>
                  </Form>
                </details>
              </td>
            </tr>
          ))}
        </List>
      </div>
    </AdminShell>
  );
}
