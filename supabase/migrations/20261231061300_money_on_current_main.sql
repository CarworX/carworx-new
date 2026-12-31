-- B2 of the full build plan: the three payment migrations before this one come
-- from the phase-3 branch (PR 102) with new dates and no other change. Parts 1
-- and 2 are that branch's own later fixes; the rest is new. Test money only:
-- every table here refuses anything but Paystack's test mode.

-- ---------------------------------------------------------------------------
-- 1. No SECURITY DEFINER function in the API-exposed public schema
--    (00_catalog #11). Each of these six moves to private unchanged (body,
--    owner and grants move with it), and its public name becomes a thin
--    SECURITY INVOKER wrapper with the same signature, as everywhere else.
-- ---------------------------------------------------------------------------
do $$
declare
  sig text; fn regprocedure; p record; call text; body text; vol text; g record;
begin
  foreach sig in array array[
    'payment_details(text)', 'configure_test_subaccount(uuid,text)',
    'request_payment_refund(uuid,bigint,text,uuid)', 'refund_late_payment(uuid)', 'money_operations()',
    'settlement_operations()'
  ] loop
    fn := ('public.' || sig)::regprocedure;
    select pr.proname, pr.proretset, pr.provolatile, pr.pronargs, pr.proargnames, pr.proargmodes,
           pg_get_function_arguments(pr.oid) as decl, pg_get_function_result(pr.oid) as result, pr.proacl
      into p from pg_proc pr where pr.oid = fn;
    if not (select prosecdef from pg_proc where oid = fn) then
      raise exception 'expected % to be security definer', sig;
    end if;
    -- Input argument names, in order (table functions list OUT names too).
    select coalesce(string_agg(quote_ident(n), ', ' order by i), '') into call
    from unnest(coalesce(p.proargnames, '{}'::text[]),
                coalesce(p.proargmodes, array_fill('i'::"char", array[coalesce(cardinality(p.proargnames), 0)])))
         with ordinality as a(n, m, i)
    where m in ('i', 'b', 'v');
    if p.pronargs > 0 and call = '' then raise exception 'unnamed arguments on %', sig; end if;
    execute format('alter function public.%s set schema private', sig);
    vol := case p.provolatile when 'i' then 'immutable' when 's' then 'stable' else 'volatile' end;
    body := case when p.proretset then format('select * from private.%I(%s)', p.proname, call)
                 else format('select private.%I(%s)', p.proname, call) end;
    execute format('create function public.%I(%s) returns %s language sql %s security invoker set search_path = %L as %L',
                   p.proname, p.decl, p.result, vol, '', body);
    execute format('revoke all on function public.%s from public, anon, authenticated, service_role', sig);
    -- The wrapper gets exactly the moved function's client grants, minus anon.
    for g in
      select r.rolname from aclexplode(p.proacl) a join pg_roles r on r.oid = a.grantee
      where a.privilege_type = 'EXECUTE' and r.rolname in ('authenticated', 'service_role')
    loop
      execute format('grant execute on function public.%s to %I', sig, g.rolname);
    end loop;
    execute format('revoke all on function private.%s from public, anon', sig);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 2. K4 restore: the settlements cursor row is created on first use instead
--    of seeded by a migration, so a data-only restore into a freshly
--    migrated target no longer hits a duplicate key.
-- ---------------------------------------------------------------------------
delete from private.payment_reconcile_cursor where job = 'settlements' and page = 1 and checked_at = '-infinity';

create or replace function private.settlement_list_page() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare v_page integer;
begin
  insert into private.payment_reconcile_cursor(job) values ('settlements') on conflict (job) do nothing;
  update private.payment_reconcile_cursor set checked_at = clock_timestamp()
  where job = 'settlements' and checked_at < clock_timestamp() - interval '15 minutes'
  returning page into v_page;
  return v_page;
end $$;

-- ---------------------------------------------------------------------------
-- 3. An open payment dispute keeps the job's address until it is resolved
--    (retention schedule, "longer only while a dispute is open").
-- ---------------------------------------------------------------------------
create or replace function private.purge_booking_addresses() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare n integer;
begin
  delete from private.booking_addresses a using public.bookings b
  where b.id = a.booking_id
    and case
      when b.state = 'completed' then coalesce(b.completed_at, upper(b.during))
      when b.state in ('declined','lapsed','payment_expired','cancelled') then b.updated_at
      -- Never marked done: count from the end of the slot.
      else upper(b.during)
    end < now() - interval '90 days'
    -- A dispute on extra work is about the same job.
    and not exists (
      select from private.payment_disputes d
      join private.payment_attempts p on p.id = d.attempt_id
      join public.bookings x on x.id = p.booking_id
      where d.state = 'open' and coalesce(x.parent_booking_id, x.id) = b.id);
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------------------------------------------------------------------------
-- 4. A late payer gets back what is left after any partial refund. Before, a
--    partly refunded late payment could be neither refunded nor rebooked here.
--    Asking twice returns the first request.
-- ---------------------------------------------------------------------------
create or replace function private.refund_late_payment(p_booking uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a private.payment_attempts; v_id uuid; v_left bigint;
begin
  -- The rebooking and cancellation paths lock the booking first as well.
  perform from public.bookings where id = p_booking and customer_id = auth.uid()
    and state = 'paid_after_expiry' for update;
  if not found then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into a from private.payment_attempts where booking_id = p_booking and customer_id = auth.uid() and state = 'paid'
    order by created_at, id limit 1 for update;
  if not found or not exists (select from private.payment_cases where attempt_id = a.id and kind = 'late_payment' and status = 'open')
  then raise exception 'not_allowed' using errcode = '42501'; end if;
  select id into v_id from private.payment_refunds where attempt_id = a.id and actor = 'late:' || p_booking::text;
  if found then return v_id; end if;
  v_left := private.refundable_minor(p_booking);
  if v_left = 0 then raise exception 'refund_already_requested' using errcode = 'P0001'; end if;
  return private.request_refund(p_booking, v_left, 'Late payment refund', 'late:' || p_booking::text);
end $$;

-- ---------------------------------------------------------------------------
-- 5. One lock order for money, cancelling and quotes, so a payment message
--    never collides with a customer's click: quote, parent booking, booking,
--    reservation, payment attempt. Before, some paths took them the other way
--    round and Postgres had to stop one side.
-- ---------------------------------------------------------------------------
create function private.lock_booking(p_booking uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_parent uuid; v_quote uuid;
begin
  -- Neither link ever changes once the booking exists.
  select b.parent_booking_id, v.quote_id into v_parent, v_quote
    from public.bookings b left join public.quote_versions v on v.id = b.quote_version_id
    where b.id = p_booking;
  perform from public.quotes where id = v_quote for update;
  perform from public.bookings where id = v_parent for update;
  perform from public.bookings where id = p_booking for update;
end $$;
revoke all on function private.lock_booking(uuid) from public, anon, authenticated, service_role;

create or replace function private.confirm_paid(p_hold uuid, p_payment_attempt uuid)
returns text
language plpgsql volatile security definer set search_path = '' as $$
declare b record; r record; v_parent_ok boolean := true;
begin
  if p_hold is null or p_payment_attempt is null then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  perform private.lock_booking((select id from public.bookings where hold_id = p_hold));
  select * into b from public.bookings where hold_id = p_hold;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  if b.paid_attempt_id is not null then
    if b.paid_attempt_id = p_payment_attempt and b.confirmed_at is not null then
      return 'already_confirmed';
    end if;
    return 'hold_expired';
  end if;
  if b.parent_booking_id is not null then
    select state = 'confirmed' into v_parent_ok from public.bookings where id = b.parent_booking_id;
  end if;
  select * into r from public.reservations where id = p_hold for update;
  if v_parent_ok and b.state = 'awaiting_payment' and r.state = 'active' and r.kind = 'hold' and r.expires_at > now() then
    if b.parent_booking_id is null then
      update public.reservations set kind = 'booking', expires_at = null where id = r.id;
    else
      update public.reservations set state = 'converted', released_at = now() where id = r.id;
    end if;
    update public.bookings set state = 'confirmed', paid_attempt_id = p_payment_attempt,
      confirmed_at = now(), updated_at = now() where id = b.id;
    if b.quote_version_id is not null then
      update public.quote_versions set state = 'paid' where id = b.quote_version_id;
      update public.quotes set state = 'paid', updated_at = now()
      where id = (select quote_id from public.quote_versions where id = b.quote_version_id);
    end if;
    perform private.booking_log(b.id, 'confirmed');
    return 'confirmed';
  end if;
  if b.state in ('awaiting_payment','payment_expired','cancelled') then
    if r.state = 'active' then
      update public.reservations set state = 'expired', released_at = now() where id = r.id;
    end if;
    update public.bookings set state = 'paid_after_expiry', paid_attempt_id = p_payment_attempt, updated_at = now()
    where id = b.id;
    perform private.booking_log(b.id, 'paid_after_expiry');
  end if;
  return 'hold_expired';
end $$;

create or replace function private.stage_verified_charge(p_key text,p_reference text,p_provider text,p_amount bigint,p_currency text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a private.payment_attempts; e private.payment_inbox;
begin
 -- The same transaction goes on to confirm the booking, so lock that first.
 perform private.lock_booking((select booking_id from private.payment_attempts where reference=p_reference));
 select * into a from private.payment_attempts where reference=p_reference for update;
 select * into e from private.payment_inbox where event_key=p_key for update;
 if a.id is null or e.event_key is null or e.reference<>p_reference or e.kind<>'charge.success'
  or e.provider_id<>p_provider or e.amount_minor<>p_amount or a.amount_minor<>p_amount or p_currency<>'ZAR' then
   raise exception 'payment_verification_invalid' using errcode='P0001'; end if;
 if exists(select from private.payment_effects where attempt_id=a.id) then return jsonb_build_object('duplicate',true); end if;
 return jsonb_build_object('duplicate',false,'hold_id',a.hold_id,'attempt_id',a.id);
end $$;

create or replace function private.approve_quote_version(p_version uuid, p_starts_at timestamptz default null)
returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare v record; q record; o record; v_booking uuid; v_during tstzrange; v_hold uuid;
begin
  select * into q from public.quotes
    where id = (select quote_id from public.quote_versions where id = p_version) for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  select * into v from public.quote_versions where id = p_version for update;
  if q.customer_id is null or q.customer_id is distinct from auth.uid() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if v.state <> 'issued' then raise exception 'version_not_current' using errcode = 'P0001'; end if;
  if v.valid_until <= now() then
    update public.quote_versions set state = 'expired' where id = v.id;
    raise exception 'quote_expired' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.quote_versions where quote_id = q.id and version > v.version) then
    raise exception 'version_not_current' using errcode = 'P0001';
  end if;
  select * into o from public.service_offers where id = q.offer_id;
  if q.parent_booking_id is null then
    -- The quote flow creates a workshop booking. Recheck the current listing
    -- mode in case it changed after the quote was requested.
    if exists (
      select 1 from public.listings l where l.public_id = o.listing_public_id and l.mode = 'mobile'
    ) then raise exception 'mobile_quote_unavailable' using errcode = 'P0001'; end if;
    if p_starts_at is null or p_starts_at < now() + interval '15 minutes' then
      raise exception 'too_soon' using errcode = 'P0001';
    end if;
    v_during := tstzrange(p_starts_at, p_starts_at + make_interval(mins => v.duration_minutes + o.buffer_minutes), '[)');
  else
    -- Change quote: a short placeholder interval on the parent's resource is
    -- not taken; the payable is tied to the parent job's existing slot.
    select during into v_during from public.bookings where id = q.parent_booking_id;
  end if;
  insert into public.bookings(organisation_id, customer_id, offer_id, during, state, accept_by, amount_minor,
                              quote_version_id, parent_booking_id, decided_at)
  values (q.organisation_id, q.customer_id, q.offer_id, v_during, 'requested', now(), v.total_minor,
          v.id, q.parent_booking_id, now())
  returning id into v_booking;
  update public.quote_versions set state = 'approved', approved_at = now() where id = v.id;
  update public.quotes set state = 'approved', updated_at = now() where id = q.id;
  perform private.booking_log(v_booking, 'quote_approved', jsonb_build_object('quote_version_id', v.id));
  if q.parent_booking_id is null then
    v_hold := private.place_hold(v_booking, 15);
  else
    v_hold := private.place_change_hold(v_booking, 15);
  end if;
  return v_booking;
end $$;

create or replace function private.issue_quote_version(p_quote uuid, p_lines jsonb, p_duration integer, p_valid_days integer default 7, p_note text default null)
returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare q record; v_total bigint; v_id uuid; v_next integer;
begin
  select * into q from public.quotes where id = p_quote for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  perform private.require_org_manager(q.organisation_id);
  if q.state not in ('requested','quoted','approved') then raise exception 'wrong_state' using errcode = 'P0001'; end if;
  if exists (
    select 1 from public.bookings b join public.quote_versions v on v.id = b.quote_version_id
    where v.quote_id = q.id and b.state in ('confirmed','paid_after_expiry','completed')
  ) then raise exception 'wrong_state' using errcode = 'P0001'; end if;
  if p_valid_days not between 1 and 30 or jsonb_typeof(p_lines) <> 'array' then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_lines) l
    where jsonb_typeof(l->'label') <> 'string' or length(l->>'label') not between 2 and 120
       or jsonb_typeof(l->'amount_minor') <> 'number' or (l->>'amount_minor')::numeric <> trunc((l->>'amount_minor')::numeric)
       or (l->>'amount_minor')::bigint < 0
  ) then raise exception 'invalid_input' using errcode = '22023'; end if;
  select sum((l->>'amount_minor')::bigint) into v_total from jsonb_array_elements(p_lines) l;
  update public.quote_versions set state = 'superseded' where quote_id = q.id and state in ('issued','approved');
  perform from public.bookings b join public.quote_versions v on v.id = b.quote_version_id
    where v.quote_id = q.id order by b.id for update of b;
  perform private.release_reservation(b.hold_id, 'released')
  from public.bookings b join public.quote_versions v on v.id = b.quote_version_id
  where v.quote_id = q.id and b.state = 'awaiting_payment';
  update public.bookings b set state = 'cancelled', updated_at = now()
  from public.quote_versions v
  where v.id = b.quote_version_id and v.quote_id = q.id and b.state in ('awaiting_payment','requested','payment_expired');
  select coalesce(max(version), 0) + 1 into v_next from public.quote_versions where quote_id = q.id;
  insert into public.quote_versions(quote_id, organisation_id, version, lines, total_minor, duration_minutes, valid_until, note, issued_by)
  values (q.id, q.organisation_id, v_next, p_lines, v_total, p_duration, now() + make_interval(days => p_valid_days),
          nullif(btrim(p_note), ''), auth.uid())
  returning id into v_id;
  update public.quotes set state = 'quoted', updated_at = now() where id = q.id;
  return v_id;
end $$;

-- A booking someone else is working on is left for the next minute's run.
create or replace function private.expire_holds() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare n integer;
begin
  with due as (
    select b.id from public.bookings b
    where exists (select from public.reservations r
      where r.booking_id = b.id and r.state = 'active' and r.kind = 'hold' and r.expires_at <= now())
    order by b.id for update skip locked
  ), gone as (
    update public.reservations set state = 'expired', released_at = now()
    where state = 'active' and kind = 'hold' and expires_at <= now()
      and (booking_id is null or booking_id in (select id from due))
    returning id, booking_id
  ), marked as (
    update public.bookings b set state = 'payment_expired', updated_at = now()
    from gone g where b.id = g.booking_id and b.state = 'awaiting_payment'
    returning b.id
  ), logged as (
    insert into private.booking_event(booking_id, kind) select id, 'hold_expired' from marked returning 1
  ) select count(*) into n from gone;
  with due as (
    select id from public.bookings where state = 'requested' and accept_by < now()
    order by id for update skip locked
  ), lapsed as (
    update public.bookings set state = 'lapsed', decided_at = now(), updated_at = now()
    where id in (select id from due) and state = 'requested'
    returning id
  ) insert into private.booking_event(booking_id, kind) select id, 'lapsed' from lapsed;
  return n;
end $$;

-- ---------------------------------------------------------------------------
-- 6. Moving a booking is no way round the 24-hour refund rule: a customer who
--    moves it less than 24 hours before the start keeps the place, but not the
--    refund. After the business moves it, however short the notice, the
--    customer can cancel for a full refund until the job starts or until they
--    move it themselves.
--    Paid extra work moves with its job; before, it kept the old time, and
--    once that had passed the customer couldn't cancel the job at all.
-- ---------------------------------------------------------------------------
alter table public.bookings add column moved_late boolean not null default false;
alter table public.bookings add column moved_by_business boolean not null default false;
comment on column public.bookings.moved_by_business is 'The business made the last move, so the customer can cancel for a full refund until the start.';
comment on column public.bookings.moved_late is 'The customer moved this booking less than 24 hours before its start, so cancelling it gives no refund.';

create or replace function private.reschedule_booking(p_booking uuid, p_new_starts_at timestamptz)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_late boolean; b record; v_actor text; v_len interval; v_new tstzrange; v_old uuid; v_res uuid; r record;
begin
  v_actor := private.booking_actor(p_booking);
  select * into b from public.bookings where id = p_booking for update;
  if b.state <> 'confirmed' or b.parent_booking_id is not null then raise exception 'wrong_state' using errcode = 'P0001'; end if;
  if lower(b.during) <= now() then raise exception 'already_started' using errcode = 'P0001'; end if;
  if p_new_starts_at is null or p_new_starts_at < now() + interval '15 minutes' then
    raise exception 'too_soon' using errcode = 'P0001';
  end if;
  v_len := upper(b.during) - lower(b.during);
  v_new := tstzrange(p_new_starts_at, p_new_starts_at + v_len, '[)');
  v_old := private.booking_reservation(b.id);
  -- Reserve the new interval first. The old reservation still counts, so on
  -- a full resource a "move by 15 minutes" may fail: that is the safe side.
  begin
    v_res := private.reserve(b.resource_id, v_new, 'booking', 15, b.id);
  exception when sqlstate 'P0001' then
    v_res := null;
  end;
  if v_res is null then
    for r in
      select res.id from public.resources res join public.service_offers so on so.id = b.offer_id
      where res.organisation_id = b.organisation_id and res.active and res.kind = so.resource_kind and res.id <> b.resource_id
      order by res.created_at
    loop
      begin
        v_res := private.reserve(r.id, v_new, 'booking', 15, b.id);
        exit;
      exception when sqlstate 'P0001' then
        v_res := null;
      end;
    end loop;
  end if;
  if v_res is null then raise exception 'capacity_full' using errcode = 'P0001'; end if;
  -- Only now release the old slot (A28: a failure above kept it).
  if v_old is not null then perform private.release_reservation(v_old, 'released'); end if;
  -- Moving a time the business chose is never "late": cancelling would have
  -- given the money back anyway.
  v_late := v_actor = 'customer' and not b.moved_by_business
    and (b.moved_late or lower(b.during) - now() < interval '24 hours');
  update public.bookings set during = v_new, moved_late = v_late, moved_by_business = (v_actor = 'provider'), resource_id = (select resource_id from public.reservations where id = v_res),
    reschedule_count = reschedule_count + 1, updated_at = now()
  where id = b.id;
  update public.bookings set during = v_new, moved_late = v_late, moved_by_business = (v_actor = 'provider'), updated_at = now()
  where parent_booking_id = b.id and state in ('awaiting_payment','confirmed');
  perform private.booking_log(b.id, 'rescheduled', jsonb_build_object('by', v_actor));
end $$;

create or replace function private.cancel_booking(p_booking uuid, p_reason text default null)
returns text
language plpgsql volatile security definer set search_path = '' as $$
declare b record; c record; v_actor text; v_refund bigint := 0; v_outcome text := 'cancelled';
begin
  if private.is_platform_admin() then v_actor := 'admin'; else v_actor := private.booking_actor(p_booking); end if;
  select * into b from public.bookings where id = p_booking for update;
  if b.state in ('cancelled','completed','declined','lapsed') then raise exception 'wrong_state' using errcode = 'P0001'; end if;
  if b.state = 'confirmed' and lower(b.during) <= now() and v_actor = 'customer' then
    raise exception 'already_started' using errcode = 'P0001';
  end if;
  for c in
    select id from public.bookings
    where parent_booking_id = b.id and state not in ('cancelled','completed','declined','lapsed')
    order by id for update
  loop
    perform private.cancel_booking(c.id, p_reason);
  end loop;
  update public.reservations set state = 'released', released_at = now()
  where booking_id = b.id and state = 'active';
  if b.state in ('confirmed','paid_after_expiry') then
    v_refund := case
      when v_actor in ('provider','admin') then b.amount_minor
      when b.state = 'paid_after_expiry' then b.amount_minor
      when b.moved_by_business then b.amount_minor
      when b.moved_late then 0
      when lower(b.during) - now() >= interval '24 hours' then b.amount_minor
      else 0 end;
  end if;
  if v_refund > 0 and to_regprocedure('private.refundable_minor(uuid)') is not null then
    execute 'select private.refundable_minor($1)' into v_refund using b.id;
  end if;
  update public.bookings set state = 'cancelled', cancelled_at = now(), cancelled_by = v_actor, updated_at = now()
  where id = b.id;
  perform private.booking_log(b.id, 'cancelled', jsonb_build_object('by', v_actor, 'refund_minor', v_refund));
  if v_refund > 0 then
    if to_regprocedure('private.request_refund(uuid,bigint,text,text)') is not null then
      execute 'select private.request_refund($1, $2, $3, $4)'
      using b.id, v_refund, coalesce(nullif(btrim(p_reason), ''), 'cancelled_by_' || v_actor), 'cancel:' || b.id::text;
      v_outcome := 'cancelled_refund_requested';
    else
      perform private.booking_log(b.id, 'refund_pending', jsonb_build_object('amount_minor', v_refund));
      v_outcome := 'cancelled_refund_pending';
    end if;
  end if;
  return v_outcome;
end $$;

-- ---------------------------------------------------------------------------
-- 7. One payment, as its customer or the business may see it. A business's
--    owner or manager needs the team's two-step sign-in, as for bookings, and
--    an account that is being closed no longer acts for a business.
-- ---------------------------------------------------------------------------
create or replace function private.payment_details(p_reference text) returns jsonb
language sql volatile security definer set search_path = '' as $$
 select jsonb_build_object('id',a.id,'booking_id',a.booking_id,'reference',a.reference,
 'amount_minor',a.amount_minor,'currency',a.currency,'state',private.payment_state(a.booking_id),
 'late_payment',exists(select from private.payment_cases c where c.attempt_id=a.id and c.kind='late_payment' and c.status='open'),
 'checkout_url',case when a.customer_id=auth.uid() and a.state='ready' and a.hold_expires_at>now() then a.checkout_url end)
 from private.payment_attempts a where a.reference=p_reference and
 (a.customer_id=auth.uid() or private.is_platform_admin()
  or (private.has_org_role(a.organisation_id,array['owner','manager']) and private.org_mfa_satisfied(a.organisation_id)
      and not exists (select from private.account_closures c where c.user_id=auth.uid())))
$$;
alter function public.payment_details(text) volatile;

-- ---------------------------------------------------------------------------
-- 8. Refund jobs: the payment is always locked before its refunds, and a
--    payment with a dispute is never refunded by itself as well: the bank may
--    already have given that money back. An admin decides (money page, B5).
-- ---------------------------------------------------------------------------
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
    where exists (select from private.payment_refunds r where r.attempt_id = a.id and r.state = 'requested')
      and not exists (select from private.payment_disputes d where d.attempt_id = a.id)
    order by (select min(r.created_at) from private.payment_refunds r where r.attempt_id = a.id and r.state = 'requested'), a.id
    for update skip locked limit 2) s;
  return query with batch as (
    select r.id from private.payment_refunds r
    where r.state = 'requested' and r.attempt_id = any(v_ready)
      and not exists (select from private.payment_disputes d where d.attempt_id = r.attempt_id)
    order by r.created_at, r.id for update skip locked limit 2
  ), claimed as (
    update private.payment_refunds r set state = 'submitting', updated_at = clock_timestamp()
    from batch where r.id = batch.id returning r.*
  ) select r.id, a.reference, r.amount_minor from claimed r join private.payment_attempts a on a.id = r.attempt_id;
end $$;

create or replace function private.record_refund(p_id uuid, p_provider text, p_amount bigint, p_state text)
returns void language plpgsql security definer set search_path = '' as $$
declare r private.payment_refunds; b uuid; next_state text;
begin
 select a.booking_id into b from private.payment_attempts a
  where a.id=(select attempt_id from private.payment_refunds where id=p_id) for update;
 select * into r from private.payment_refunds where id=p_id for update;
 if not found or r.amount_minor<>p_amount or p_provider !~ '^[1-9][0-9]{0,29}$'
 or (r.provider_id is not null and r.provider_id<>p_provider)
 or p_state is null or p_state not in('pending','processing','processed','failed','needs-attention')
 then raise exception 'refund_verification_invalid' using errcode='P0001'; end if;
 if r.state='processed' then return; end if;
 next_state:=case when p_state='processed' then 'processed' when p_state='failed' then 'failed'
 when p_state='needs-attention' then 'reconcile' else 'pending' end;
 -- Never revive a failed reservation automatically; an operator must investigate.
 if r.state='failed' and next_state<>'failed' then
  perform private.flag_payment(r.attempt_id,'refund_unknown'); return;
 end if;
 update private.payment_refunds set provider_id=p_provider,state=next_state,updated_at=clock_timestamp() where id=r.id;
 if next_state<>r.state then insert into private.payment_event(booking_id,kind)
 values(b,case next_state when 'processed' then 'refunded' when 'failed' then 'refund_failed' else 'refund_pending' end); end if;
end $$;
