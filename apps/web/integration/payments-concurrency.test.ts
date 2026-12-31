import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { sql, sqlRows, stack } from "./harness";

// A21 and A24: many real database sessions at once open one payment and apply
// one signed message. SYNTHETIC DATA ONLY, Paystack is never called.
const CROWD = 12;

/** One session of its own; psql on the host, as in the other race tests. */
function run(query: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      "psql",
      ["-XqAt", "-v", "ON_ERROR_STOP=1", stack.dbUrl],
      {
        stdio: "pipe",
      },
    );
    let out = "";
    let errors = "";
    child.stdout.on("data", (d: Buffer) => (out += d.toString()));
    child.stderr.on("data", (d: Buffer) => (errors += d.toString()));
    child.once("error", reject);
    child.once("close", (code) => {
      if (code === 0) resolve(out.trim());
      else reject(new Error(errors.split("\n")[0]));
    });
    child.stdin.end(`set statement_timeout = '15s';\n${query}`);
  });
}
const crowd = (query: string) =>
  Promise.all(Array.from({ length: CROWD }, () => run(query)));

function fixture() {
  const id = () => randomUUID();
  const [org, listing, offer, bay, booking, hold, customer] = [
    id(),
    id(),
    id(),
    id(),
    id(),
    id(),
    id(),
  ];
  sql(`
    insert into auth.users(id, email) values ('${customer}', 'pay-${customer.slice(0, 8)}@example.test');
    insert into public.organisations(id, name) values ('${org}', 'Pay race (synthetic)');
    insert into public.listings(public_id, organisation_id, service_slug, display_name, description, metro, mode, status, provenance_kind, provenance_reference)
      values ('${listing}', '${org}', 'mobile-repair', 'Pay race (synthetic)', 'Synthetic', 'Gauteng', 'mobile', 'draft', 'admin_import', 'synthetic-pay');
    insert into public.service_offers(id, organisation_id, listing_public_id, name, pricing, price_minor, duration_minutes)
      values ('${offer}', '${org}', '${listing}', 'Synthetic wash', 'fixed', 12500, 30);
    insert into public.resources(id, organisation_id, kind, name) values ('${bay}', '${org}', 'bay', 'Synthetic bay');
    insert into public.bookings(id, organisation_id, customer_id, offer_id, during, accept_by, mobile)
      values ('${booking}', '${org}', '${customer}', '${offer}', tstzrange(now() + interval '1 day', now() + interval '1 day 30 minutes', '[)'), now(), true);
    insert into public.reservations(id, organisation_id, resource_id, booking_id, during, kind, expires_at)
      select '${hold}', organisation_id, '${bay}', id, during, 'hold', now() + interval '15 minutes' from public.bookings where id = '${booking}';
    -- A request is only accepted on a live listing.
    update public.listings set status = 'live' where public_id = '${listing}';
    update public.bookings set hold_id = '${hold}', amount_minor = 12500, state = 'awaiting_payment' where id = '${booking}';
    update public.listings set status = 'draft' where public_id = '${listing}';
    insert into private.payment_accounts(organisation_id, subaccount) values ('${org}', 'ACCT_synthetic');
  `);
  return { booking, hold, customer };
}

describe.skipIf(spawnSync("psql", ["--version"]).status !== 0)(
  "one payment, many sessions",
  () => {
    it("opens once, stores the message once and confirms the booking once", async () => {
      const f = fixture();
      const opened = (
        await crowd(
          `select private.prepare_payment('${f.hold}', '${f.customer}');`,
        )
      ).map(
        (raw) =>
          JSON.parse(raw) as {
            id: string;
            reference: string;
            dispatch: boolean;
          },
      );
      expect(opened.filter((a) => a.dispatch)).toHaveLength(1);
      expect(new Set(opened.map((a) => a.reference)).size).toBe(1);
      const { id, reference } = opened[0] ?? { id: "", reference: "" };

      const key = randomUUID().replaceAll("-", "").repeat(2);
      const provider = String(Date.now());
      await crowd(
        `select private.enqueue_payment_event('${key}', '${reference}', 'charge.success', '${provider}', 12500, 'ZAR', 'success');`,
      );
      expect(
        sqlRows(
          `select count(*) from private.payment_inbox where reference = '${reference}'`,
        ),
      ).toEqual(["1"]);

      // What the Worker does in one transaction for each stored message.
      await crowd(`begin;
        do $$ declare s jsonb; begin
          s := private.stage_verified_charge('${key}', '${reference}', '${provider}', 12500, 'ZAR');
          if (s ->> 'duplicate')::boolean then perform private.ack_duplicate_payment('${key}');
          else perform private.finish_charge_effect('${key}', '${id}', '${provider}', private.confirm_paid('${f.hold}', '${id}'));
          end if;
        end $$;
        commit;`);
      expect(
        sqlRows(`select
          (select count(*) from private.payment_effects where attempt_id = '${id}'),
          (select count(*) from private.payment_event where booking_id = '${f.booking}' and kind = 'paid'),
          (select state from public.bookings where id = '${f.booking}')`),
      ).toEqual(["1|1|confirmed"]);
    });

    it("a payment, a cancellation and the clean-up never block each other", async () => {
      // One lock order for all of them (migration money_on_current_main, part 5).
      const results = await Promise.allSettled(
        Array.from({ length: 6 }, () => {
          const f = fixture();
          const key = randomUUID().replaceAll("-", "").repeat(2);
          const provider = String(Math.trunc(Math.random() * 1e12) + 1);
          sql(`select private.prepare_payment('${f.hold}', '${f.customer}');
            select private.enqueue_payment_event('${key}', reference, 'charge.success', '${provider}', 12500, 'ZAR', 'success')
              from private.payment_attempts where hold_id = '${f.hold}';`);
          return [
            run(`do $$ declare a private.payment_attempts; begin
              select * into a from private.payment_attempts where hold_id = '${f.hold}';
              perform private.stage_verified_charge('${key}', a.reference, '${provider}', 12500, 'ZAR');
              perform pg_sleep(0.1);
              perform private.finish_charge_effect('${key}', a.id, '${provider}', private.confirm_paid('${f.hold}', a.id));
            end $$;`),
            run(`select set_config('request.jwt.claims', '{"sub":"${f.customer}","role":"authenticated"}', false);
              select pg_sleep(0.05); select private.cancel_booking('${f.booking}');`),
            run("select pg_sleep(0.05); select private.expire_holds();"),
          ];
        }).flat(),
      );
      expect(
        results.flatMap((r) =>
          r.status === "rejected" ? [String(r.reason)] : [],
        ),
      ).toEqual([]);
    });

    it("refund messages and the refund job never block each other", async () => {
      // Both lock the payment before its refunds (migration part 8).
      const jobs = Array.from({ length: 4 }, () => {
        const f = fixture();
        const key = randomUUID().replaceAll("-", "").repeat(2);
        const provider = String(Math.trunc(Math.random() * 1e12) + 1);
        const refund = randomUUID();
        sql(`select private.prepare_payment('${f.hold}', '${f.customer}');
          update private.payment_attempts set state = 'paid' where hold_id = '${f.hold}';
          insert into private.payment_refunds(id, attempt_id, amount_minor, reason, actor, state, updated_at)
            select '${refund}', id, 1000, 'Synthetic', 'test/${refund}', 'submitting', now() - interval '5 minutes'
            from private.payment_attempts where hold_id = '${f.hold}';
          insert into private.payment_inbox(event_key, reference, kind, provider_id, amount_minor, currency, status)
            select '${key}', reference, 'refund.processed', '${provider}', 1000, 'ZAR', 'processed'
            from private.payment_attempts where hold_id = '${f.hold}';`);
        return [
          run(`do $$ declare v text; begin
            select reference into v from private.payment_attempts where hold_id = '${f.hold}' for update;
            perform pg_sleep(0.2);
            perform private.apply_verified_adjustment('${key}', v, '${provider}', 1000, 'processed', '${refund}');
          end $$;`),
          run("select pg_sleep(0.1); select private.claim_refunds();"),
        ];
      }).flat();
      const results = await Promise.allSettled(jobs);
      expect(
        results.flatMap((r) =>
          r.status === "rejected" ? [String(r.reason)] : [],
        ),
      ).toEqual([]);
    });

    it("a refund never goes out while its dispute is being recorded", async () => {
      const f = fixture();
      const key = randomUUID().replaceAll("-", "").repeat(2);
      const provider = String(Math.trunc(Math.random() * 1e12) + 1);
      const refund = randomUUID();
      sql(`select private.prepare_payment('${f.hold}', '${f.customer}');
        update private.payment_attempts set state = 'paid' where hold_id = '${f.hold}';
        insert into private.payment_refunds(id, attempt_id, amount_minor, reason, actor, created_at)
          select '${refund}', id, 12500, 'Synthetic', 'test/${refund}', now() - interval '1 year'
          from private.payment_attempts where hold_id = '${f.hold}';
        insert into private.payment_inbox(event_key, reference, kind, provider_id, amount_minor, currency, status)
          select '${key}', reference, 'charge.dispute.create', '${provider}', 12500, 'ZAR', 'open'
          from private.payment_attempts where hold_id = '${f.hold}';`);
      await Promise.all([
        run(`do $$ begin
          perform private.apply_verified_adjustment('${key}', reference, '${provider}', 12500, 'open', null)
            from private.payment_attempts where hold_id = '${f.hold}';
          perform pg_sleep(0.6);
        end $$;`),
        run("select pg_sleep(0.3); select private.claim_refunds();"),
      ]);
      expect(
        sqlRows(`select
          (select state from private.payment_refunds where id = '${refund}'),
          (select count(*) from private.payment_disputes d join private.payment_attempts a on a.id = d.attempt_id
            where a.hold_id = '${f.hold}')`),
      ).toEqual(["requested|1"]);
    });
  },
);
