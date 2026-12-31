-- Two gaps the review of B5 found, closed before payments are switched on:
-- 1. a dispute message we have stored but not handled yet now holds a refund;
-- 2. money that went back without us (a refund made in Paystack's dashboard,
--    or a chargeback we never heard about) opens a case that says so, once.

create index payment_inbox_unhandled on private.payment_inbox(reference) where state <> 'applied';

-- What a held refund waits for, or null when nothing holds it:
--   'dispute'  the bank hasn't decided yet
--   'message'  Paystack told us about a dispute and we haven't handled it yet
--   'unread'   we gave up on that message, so an admin has to look in Paystack
--   'decision' the bank has decided, an admin hasn't
-- A message that comes in after an admin sent the refund holds it again.
create function private.refund_waits_for(r private.payment_refunds) returns text
language sql volatile security definer set search_path = '' as $$
  with messages as (
    select i.state, i.created_at from private.payment_attempts a
    join private.payment_inbox i on i.reference = a.reference
    where a.id = r.attempt_id and i.kind like 'charge.dispute.%' and i.state <> 'applied')
  select case
    when r.state <> 'requested' then null
    when exists (select from private.payment_disputes d where d.attempt_id = r.attempt_id and d.state = 'open') then 'dispute'
    when exists (select from messages where state = 'pending') then 'message'
    when exists (select from messages where r.released_at is null or created_at > r.released_at) then 'unread'
    when exists (select from private.payment_disputes d where d.attempt_id = r.attempt_id
      and (r.released_at is null or d.updated_at > r.released_at)) then 'decision'
  end
$$;
revoke all on function private.refund_waits_for(private.payment_refunds) from public, anon, authenticated, service_role;

create or replace function private.refund_held(r private.payment_refunds) returns boolean
language sql volatile security definer set search_path = '' as $$
  select private.refund_waits_for(r) is not null
$$;

-- As before, and a refund can't be sent while a dispute message waits.
create or replace function private.admin_decide_refund(p_refund uuid, p_send boolean, p_reason text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_reason text; v_attempt uuid; r private.payment_refunds; a private.payment_attempts;
begin
  perform private.require_admin();
  if p_send is null then perform private.bad_input(); end if;
  v_reason := private.clean_multiline(p_reason, 3, 500);
  -- The payment first, then its refund, as everywhere else.
  select attempt_id into v_attempt from private.payment_refunds where id = p_refund;
  select * into a from private.payment_attempts where id = v_attempt for update;
  select * into r from private.payment_refunds where id = p_refund for update;
  if not found then perform private.bad_input(); end if;
  if not private.refund_held(r) then raise exception 'wrong_state' using errcode = 'P0001'; end if;
  if p_send then
    if exists (select from private.payment_disputes d where d.attempt_id = a.id and d.state = 'open') then
      raise exception 'dispute_open' using errcode = 'P0001';
    end if;
    if private.refund_waits_for(r) = 'message' then
      raise exception 'dispute_unread' using errcode = 'P0001';
    end if;
    update private.payment_refunds set released_at = clock_timestamp(), updated_at = clock_timestamp() where id = r.id;
  else
    update private.payment_refunds set state = 'failed', closed_reason = v_reason, updated_at = clock_timestamp() where id = r.id;
    insert into private.payment_event(booking_id, kind) values (a.booking_id, 'refund_closed');
  end if;
  insert into public.audit_log(actor_id, organisation_id, action, target_table, target_id, details)
    values (auth.uid(), a.organisation_id, 'update', 'payment_refunds', r.id::text,
      jsonb_build_object('decision', case when p_send then 'sent' else 'closed' end, 'reason', v_reason));
end $$;

-- As before, with what each held refund waits for.
create or replace function private.money_operations() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return jsonb_build_object(
    'cases', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from (
      select c.id, c.kind, c.created_at, a.booking_id, a.amount_minor, o.name as business
      from private.payment_cases c join private.payment_attempts a on a.id = c.attempt_id
      join public.organisations o on o.id = a.organisation_id
      where c.status = 'open' order by c.created_at, c.id limit 100) t),
    'refunds', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from (
      select r.id, a.booking_id, r.amount_minor, r.reason, r.created_at, o.name as business,
        case when r.closed_reason is not null then 'closed' when private.refund_held(r) then 'held' else r.state end as state,
        exists (select from private.payment_disputes d where d.attempt_id = a.id and d.state = 'open') as dispute_open,
        private.refund_waits_for(r) as waits_for
      from private.payment_refunds r join private.payment_attempts a on a.id = r.attempt_id
      join public.organisations o on o.id = a.organisation_id
      order by private.refund_held(r) desc, r.created_at desc, r.id limit 100) t),
    'disputes', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from (
      select d.provider_id, a.booking_id, d.amount_minor, d.state, d.updated_at, o.name as business
      from private.payment_disputes d join private.payment_attempts a on a.id = d.attempt_id
      join public.organisations o on o.id = a.organisation_id
      order by (d.state = 'open') desc, d.updated_at desc limit 100) t),
    'payments', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from (
      select a.reference, a.booking_id, a.amount_minor, a.created_at, o.name as business,
        private.payment_state(a.booking_id) as state,
        a.amount_minor - coalesce((select sum(r.amount_minor) from private.payment_refunds r
          where r.attempt_id = a.id and r.state <> 'failed'), 0) as refundable_minor
      from private.payment_attempts a join public.organisations o on o.id = a.organisation_id
      where a.state = 'paid' order by a.created_at desc, a.id limit 50) t),
    'businesses', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from (
      select o.id, o.name, p.subaccount from public.organisations o
      left join private.payment_accounts p on p.organisation_id = o.id
      where exists (select from public.service_offers s where s.organisation_id = o.id)
      order by (p.subaccount is not null), o.name, o.id limit 200) t));
end $$;

alter table private.payment_cases drop constraint payment_cases_kind_check;
alter table private.payment_cases add constraint payment_cases_kind_check check (kind in
  ('late_payment','initialise_unknown','verification_mismatch','provider_unavailable','refund_unknown','settlement_mismatch','returned_elsewhere'));

-- Paystack reads "reversed" on a payment we hold as paid. Quiet when our own
-- records explain it, or a message that may explain it is still waiting.
-- An admin who closed the case isn't asked again about the same payment.
create function private.note_reversal(p_attempt uuid) returns void
language sql volatile security definer set search_path = '' as $$
  insert into private.payment_cases(attempt_id, kind)
  select a.id, 'returned_elsewhere' from private.payment_attempts a
  where a.id = p_attempt
    and not exists (select from private.payment_disputes d where d.attempt_id = a.id)
    and not exists (select from private.payment_inbox i where i.reference = a.reference and i.state = 'pending')
    and coalesce((select sum(r.amount_minor) from private.payment_refunds r where r.attempt_id = a.id
      and r.state in ('submitting','pending','processed','reconcile')), 0) < a.amount_minor
  on conflict (attempt_id, kind) do nothing
$$;
revoke all on function private.note_reversal(uuid) from public, anon, authenticated, service_role;
grant execute on function private.note_reversal(uuid) to money_server;

-- As before, except that a refund message we can't match to a refund of ours
-- says that, instead of "Paystack didn't answer".
create or replace function private.defer_payment_event(p_key text) returns void
language plpgsql security definer set search_path = '' as $$
declare e private.payment_inbox; a uuid;
begin
  update private.payment_inbox set attempts = attempts + 1,
    available_at = clock_timestamp() + interval '1 second' * least(3600, 30 * power(2, least(attempts, 7))),
    state = case when attempts >= 11 then 'reconcile' else state end
    where event_key = p_key and state = 'pending' returning * into e;
  if found and e.state = 'reconcile' then
    select id into a from private.payment_attempts where reference = e.reference;
    insert into private.payment_cases(attempt_id, kind) values (a,
      case when e.kind like 'refund.%' and not exists (select from private.payment_refunds r where r.provider_id = e.provider_id)
        then 'returned_elsewhere' else 'provider_unavailable' end)
      on conflict do nothing;
  end if;
end $$;
