-- B5 of the full build plan: what the test checkout and the admin money page
-- need on top of the payment tables.

-- ---------------------------------------------------------------------------
-- 1. A refund on a payment with a dispute waits for an admin, who sends it or
--    closes it. A dispute that opens or changes after that holds it again.
-- ---------------------------------------------------------------------------
alter table private.payment_refunds
  add column released_at timestamptz,
  add column closed_reason text check (length(closed_reason) between 3 and 500);

create function private.refund_held(r private.payment_refunds) returns boolean
language sql volatile security definer set search_path = '' as $$
  select r.state = 'requested' and exists (select from private.payment_disputes d
    where d.attempt_id = r.attempt_id
      and (d.state = 'open' or r.released_at is null or d.updated_at > r.released_at))
$$;
revoke all on function private.refund_held(private.payment_refunds) from public, anon, authenticated, service_role;

create or replace function private.claim_refunds() returns table(id uuid, reference text, amount_minor bigint)
language plpgsql security definer set search_path = '' as $$
declare v_stuck uuid[]; v_ready uuid[];
begin
  -- Unknown submissions are never blindly retried. A payment another job is
  -- working on is left for the next run.
  select coalesce(array_agg(s.id), '{}') into v_stuck from (
    select a.id from private.payment_attempts a
    where exists (select from private.payment_refunds r where r.attempt_id = a.id
      and (r.state = 'reconcile' or (r.state = 'submitting' and r.updated_at < clock_timestamp() - interval '2 minutes')))
    order by a.id for update skip locked) s;
  update private.payment_refunds r set state = 'reconcile'
    where r.attempt_id = any(v_stuck) and r.state = 'submitting' and r.updated_at < clock_timestamp() - interval '2 minutes';
  insert into private.payment_cases(attempt_id, kind)
    select distinct r.attempt_id, 'refund_unknown' from private.payment_refunds r
    where r.attempt_id = any(v_stuck) and r.state = 'reconcile'
    on conflict do nothing;
  -- Lock the payments first, then look for disputes in a new statement: a
  -- dispute that is being recorded holds the payment, and one that has just
  -- been recorded is only visible to a statement that starts after the lock.
  select coalesce(array_agg(s.id), '{}') into v_ready from (
    select a.id from private.payment_attempts a
    where exists (select from private.payment_refunds r where r.attempt_id = a.id and r.state = 'requested'
      and not private.refund_held(r))
    order by (select min(r.created_at) from private.payment_refunds r where r.attempt_id = a.id and r.state = 'requested'), a.id
    for update skip locked limit 2) s;
  return query with batch as (
    select r.id from private.payment_refunds r
    where r.state = 'requested' and r.attempt_id = any(v_ready)
      and not private.refund_held(r)
    order by r.created_at, r.id for update skip locked limit 2
  ), claimed as (
    update private.payment_refunds r set state = 'submitting', updated_at = clock_timestamp()
    from batch where r.id = batch.id returning r.*
  ) select r.id, a.reference, r.amount_minor from claimed r join private.payment_attempts a on a.id = r.attempt_id;
end $$;

-- A second message about the same dispute no longer adds a second log line.
create or replace function private.apply_verified_adjustment(p_key text,p_reference text,p_provider text,p_amount bigint,p_state text,p_refund uuid default null)
returns void language plpgsql security definer set search_path='' as $$
declare a private.payment_attempts; e private.payment_inbox; v_before text; v_after text;
begin
 select * into a from private.payment_attempts where reference=p_reference for update;
 select * into e from private.payment_inbox where event_key=p_key for update;
 if a.id is null or e.event_key is null or e.reference<>p_reference or e.provider_id<>p_provider
 or e.amount_minor<>p_amount then raise exception 'payment_verification_invalid' using errcode='P0001'; end if;
 if e.state='applied' then return; end if;
 if e.kind like 'refund.%' then
  if not exists(select from private.payment_refunds where id=p_refund and attempt_id=a.id) then
   raise exception 'refund_not_found' using errcode='P0001'; end if;
  perform private.record_refund(p_refund,p_provider,p_amount,p_state);
 elsif e.kind like 'charge.dispute.%' then
  if p_state not in('open','resolved') or p_state is null then raise exception 'invalid_input'; end if;
  -- The payment is locked, so nobody else changes this dispute meanwhile. A
  -- message that changes nothing is noted as handled and nothing else.
  select state into v_before from private.payment_disputes where provider_id=p_provider;
  insert into private.payment_disputes(provider_id,attempt_id,amount_minor,state)
  values(p_provider,a.id,p_amount,p_state) on conflict(provider_id) do update
  set state=case when payment_disputes.state='resolved' then 'resolved' else excluded.state end,
  updated_at=case when payment_disputes.state in('resolved',excluded.state) then payment_disputes.updated_at else clock_timestamp() end
  where payment_disputes.attempt_id=a.id and payment_disputes.amount_minor=p_amount
  returning state into v_after;
  if not found then raise exception 'payment_verification_invalid'; end if;
  if v_after is distinct from v_before then
   insert into private.payment_event(booking_id,kind) values(a.booking_id,
    case v_after when 'resolved' then 'dispute_resolved' else 'disputed' end);
  end if;
 else raise exception 'payment_verification_invalid'; end if;
 update private.payment_inbox set state='applied',applied_at=clock_timestamp() where event_key=p_key;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Admin decisions. Each one leaves an audit row.
-- ---------------------------------------------------------------------------
create function private.admin_decide_refund(p_refund uuid, p_send boolean, p_reason text) returns void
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
    update private.payment_refunds set released_at = clock_timestamp(), updated_at = clock_timestamp() where id = r.id;
  else
    update private.payment_refunds set state = 'failed', closed_reason = v_reason, updated_at = clock_timestamp() where id = r.id;
    insert into private.payment_event(booking_id, kind) values (a.booking_id, 'refund_closed');
  end if;
  insert into public.audit_log(actor_id, organisation_id, action, target_table, target_id, details)
    values (auth.uid(), a.organisation_id, 'update', 'payment_refunds', r.id::text,
      jsonb_build_object('decision', case when p_send then 'sent' else 'closed' end, 'reason', v_reason));
end $$;

create function private.admin_close_payment_case(p_case uuid, p_reason text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_reason text; v_org uuid; v_kind text;
begin
  perform private.require_admin();
  v_reason := private.clean_multiline(p_reason, 3, 500);
  update private.payment_cases c set status = 'resolved', resolved_at = now()
    from private.payment_attempts a
    -- The customer sorts a late payment out: a new time, or a refund.
    where c.id = p_case and a.id = c.attempt_id and c.status = 'open'
      and (c.kind <> 'late_payment' or not exists (select from public.bookings b
        where b.id = a.booking_id and b.state = 'paid_after_expiry')
        or private.payment_state(a.booking_id) = 'refunded')
    returning a.organisation_id, c.kind into v_org, v_kind;
  if not found then raise exception 'wrong_state' using errcode = 'P0001'; end if;
  insert into public.audit_log(actor_id, organisation_id, action, target_table, target_id, details)
    values (auth.uid(), v_org, 'update', 'payment_cases', p_case::text,
      jsonb_build_object('kind', v_kind, 'reason', v_reason));
end $$;

create or replace function private.request_payment_refund(p_booking uuid, p_amount bigint, p_reason text, p_key uuid)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare v_id uuid; v_reason text;
begin
  perform private.require_admin();
  if p_key is null then perform private.bad_input(); end if;
  v_reason := private.clean_multiline(p_reason, 3, 500);
  v_id := private.request_refund(p_booking, p_amount, v_reason, 'admin:' || p_key::text);
  insert into public.audit_log(actor_id, organisation_id, action, target_table, target_id, details)
    select auth.uid(), b.organisation_id, 'insert', 'payment_refunds', v_id::text,
      jsonb_build_object('amount_minor', p_amount, 'reason', v_reason)
    from public.bookings b where b.id = p_booking
      and not exists (select from public.audit_log l where l.target_table = 'payment_refunds' and l.target_id = v_id::text and l.action = 'insert');
  return v_id;
end $$;

create or replace function private.configure_test_subaccount(p_org uuid, p_code text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if p_org is null or p_code is null or p_code !~ '^ACCT_[A-Za-z0-9]{3,80}$' then perform private.bad_input(); end if;
  insert into private.payment_accounts(organisation_id, subaccount) values (p_org, p_code)
    on conflict (organisation_id) do update set subaccount = excluded.subaccount;
  insert into public.audit_log(actor_id, organisation_id, action, target_table, target_id, details)
    values (auth.uid(), p_org, 'update', 'payment_accounts', p_org::text, jsonb_build_object('subaccount', p_code));
end $$;

-- ---------------------------------------------------------------------------
-- 3. What the money page shows: names instead of ids, what waits for an admin,
--    what can still be refunded, and which businesses can be paid.
-- ---------------------------------------------------------------------------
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
        exists (select from private.payment_disputes d where d.attempt_id = a.id and d.state = 'open') as dispute_open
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

create function public.admin_decide_refund(p_refund uuid, p_send boolean, p_reason text) returns void
language sql volatile security invoker set search_path = '' as $$ select private.admin_decide_refund(p_refund, p_send, p_reason) $$;
create function public.admin_close_payment_case(p_case uuid, p_reason text) returns void
language sql volatile security invoker set search_path = '' as $$ select private.admin_close_payment_case(p_case, p_reason) $$;
revoke all on function private.admin_decide_refund(uuid, boolean, text), private.admin_close_payment_case(uuid, text),
  public.admin_decide_refund(uuid, boolean, text), public.admin_close_payment_case(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function private.admin_decide_refund(uuid, boolean, text), private.admin_close_payment_case(uuid, text),
  public.admin_decide_refund(uuid, boolean, text), public.admin_close_payment_case(uuid, text) to authenticated;
