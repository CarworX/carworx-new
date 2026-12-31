-- B4 of the full build plan: what the customer's booking screens need from
-- the database. A customer can't read a business's services or resources
-- directly, so these functions return only their own bookings and quotes,
-- worded for them, and free start times that can really be booked.

-- ---------------------------------------------------------------------------
-- 1. Is there anything to book here? The business page asks this for everyone,
--    through the same narrow server login that reads opening hours, so signed-
--    out visitors still can't call anything new.
-- ---------------------------------------------------------------------------
create function api.takes_bookings(p_listing uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select from public.listings l
    join public.service_offers so on so.listing_public_id = l.public_id and so.active
    where l.public_id = p_listing and l.status = 'live'
      and not (l.mode = 'mobile' and so.pricing = 'quote')
      and exists (
        select from public.resources r join public.resource_hours h on h.resource_id = r.id
        where r.organisation_id = so.organisation_id and r.active and r.kind = so.resource_kind))
$$;

-- ---------------------------------------------------------------------------
-- 2. A mobile job goes to a team that travels. Before, any bay of the right
--    kind could be given one. A mobile-only business travels with all of them.
-- ---------------------------------------------------------------------------
create function private.resource_fits(p_resource uuid, p_offer uuid, p_mobile boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select not p_mobile
    or exists (select from public.resources r where r.id = p_resource and r.mobile)
    or exists (select from public.service_offers so join public.listings l on l.public_id = so.listing_public_id
               where so.id = p_offer and l.mode = 'mobile')
$$;
-- Every path that takes a slot tries the next resource after a P0001, so one
-- check here covers holding, moving and rebooking.
create function private.reservation_resource_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select from public.bookings b where b.id = new.booking_id and b.parent_booking_id is null
      and not private.resource_fits(new.resource_id, b.offer_id, b.mobile)
  ) then raise exception 'capacity_full' using errcode = 'P0001'; end if;
  return new;
end $$;
create trigger reservation_resource_guard before insert on public.reservations
  for each row when (new.booking_id is not null) execute function private.reservation_resource_guard();

-- ---------------------------------------------------------------------------
-- 3. Free start times. Each start once, whichever bay or team has room.
-- ---------------------------------------------------------------------------
-- For a new request: only times the business still has two business hours to
-- answer, and long enough for the longest travel the business charges for.
create function private.request_slots(p_offer uuid, p_day date, p_mobile boolean)
returns table(starts_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare v_minutes integer; v_from timestamptz := private.add_business_minutes(now(), 120) + interval '15 minutes';
begin
  if p_day is null or p_mobile is null
    or p_day not between (now() at time zone 'Africa/Johannesburg')::date and (now() at time zone 'Africa/Johannesburg')::date + 60
  then raise exception 'invalid_input' using errcode = '22023'; end if;
  select least(1440, so.duration_minutes + case when p_mobile then coalesce(
      (select max(t.travel_minutes) from public.travel_bands t where t.listing_public_id = so.listing_public_id), 0) else 0 end)
    into v_minutes from public.service_offers so where so.id = p_offer and so.pricing = 'fixed';
  if not found then raise exception 'offer_unavailable' using errcode = 'P0001'; end if;
  return query select distinct s.starts_at from private.available_slots(p_offer, p_day, v_minutes) s
    where s.starts_at >= v_from and private.resource_fits(s.resource_id, p_offer, p_mobile) order by 1;
end $$;
create function public.request_slots(p_offer uuid, p_day date, p_mobile boolean) returns table(starts_at timestamptz)
language sql stable security invoker set search_path = '' as $$ select * from private.request_slots(p_offer, p_day, p_mobile) $$;

-- For approving a quote: as long as the quoted work takes.
create function private.quote_slots(p_version uuid, p_day date) returns table(starts_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare v record;
begin
  select qv.duration_minutes, q.offer_id into v from public.quote_versions qv join public.quotes q on q.id = qv.quote_id
    where qv.id = p_version and q.customer_id = auth.uid() and q.parent_booking_id is null;
  if not found then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_day is null or p_day not between (now() at time zone 'Africa/Johannesburg')::date and (now() at time zone 'Africa/Johannesburg')::date + 60
  then raise exception 'invalid_input' using errcode = '22023'; end if;
  return query select distinct s.starts_at from private.available_slots(v.offer_id, p_day, v.duration_minutes) s
    where s.starts_at >= now() + interval '15 minutes' order by 1;
end $$;
create function public.quote_slots(p_version uuid, p_day date) returns table(starts_at timestamptz)
language sql stable security invoker set search_path = '' as $$ select * from private.quote_slots(p_version, p_day) $$;

-- For moving a booking (its customer, or the business's owner or manager), and
-- for a new time after a late payment.
create function private.move_slots(p_booking uuid, p_day date) returns table(starts_at timestamptz)
language plpgsql volatile security definer set search_path = '' as $$
declare b record; v_minutes integer;
begin
  perform private.booking_actor(p_booking);
  select bk.*, so.buffer_minutes into b from public.bookings bk join public.service_offers so on so.id = bk.offer_id
    where bk.id = p_booking;
  if b.parent_booking_id is not null or b.state not in ('confirmed','paid_after_expiry') then
    raise exception 'wrong_state' using errcode = 'P0001';
  end if;
  if p_day is null or p_day not between (now() at time zone 'Africa/Johannesburg')::date and (now() at time zone 'Africa/Johannesburg')::date + 60
  then raise exception 'invalid_input' using errcode = '22023'; end if;
  v_minutes := extract(epoch from upper(b.during) - lower(b.during))::integer / 60 - b.buffer_minutes;
  return query select distinct s.starts_at from private.available_slots(b.offer_id, p_day, v_minutes) s
    where s.starts_at >= now() + interval '15 minutes' and private.resource_fits(s.resource_id, b.offer_id, b.mobile) order by 1;
end $$;
create function public.move_slots(p_booking uuid, p_day date) returns table(starts_at timestamptz)
language sql volatile security invoker set search_path = '' as $$ select * from private.move_slots(p_booking, p_day) $$;

-- The customer picks a time, not a bay: take the first one with room.
create function private.rebook_at(p_booking uuid, p_starts_at timestamptz) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare b record; r record;
begin
  select * into b from public.bookings where id = p_booking and customer_id = auth.uid() for update;
  if not found then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_starts_at is null or p_starts_at < now() + interval '15 minutes' then
    raise exception 'too_soon' using errcode = 'P0001';
  end if;
  for r in
    select res.id from public.resources res join public.service_offers so on so.id = b.offer_id
    where res.organisation_id = b.organisation_id and res.active and res.kind = so.resource_kind order by res.created_at
  loop
    begin
      perform private.rebook_after_late_payment(p_booking, r.id, p_starts_at);
      return;
    exception when sqlstate 'P0001' then
      if sqlerrm not in ('capacity_full','outside_hours','resource_unavailable') then raise; end if;
    end;
  end loop;
  raise exception 'capacity_full' using errcode = 'P0001';
end $$;
create function public.rebook_at(p_booking uuid, p_starts_at timestamptz) returns void
language sql volatile security invoker set search_path = '' as $$ select private.rebook_at(p_booking, p_starts_at) $$;

-- ---------------------------------------------------------------------------
-- 4. My bookings and my quotes.
-- ---------------------------------------------------------------------------
create function private.my_bookings(p_id uuid default null)
returns table(id uuid, state text, starts_at timestamptz, minutes integer, service text, business text, address text,
  amount_minor bigint, mobile boolean, suburb text, travel_charge_minor bigint, accept_by timestamptz,
  hold_id uuid, hold_expires_at timestamptz, moved_late boolean, moved_by_business boolean, cancelled_by text, customer_note text,
  parent_id uuid, quote_id uuid, refund_minor bigint, refund_done boolean, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select b.id, b.state, lower(b.during),
    (extract(epoch from upper(b.during) - lower(b.during)) / 60)::integer - so.buffer_minutes - b.travel_minutes,
    so.name, l.display_name, case when l.status = 'live' then l.slug end,
    b.amount_minor, b.mobile, b.suburb, b.travel_charge_minor, b.accept_by,
    b.hold_id, h.expires_at, m.moved_late, m.moved_by_business, b.cancelled_by, b.customer_note,
    b.parent_booking_id, qv.quote_id, coalesce(f.total, 0)::bigint, coalesce(f.done, false), b.created_at
  from public.bookings b
  -- Extra work is refunded on the main booking's terms (cancel_booking).
  join public.bookings m on m.id = coalesce(b.parent_booking_id, b.id)
  join public.service_offers so on so.id = b.offer_id
  join public.listings l on l.public_id = so.listing_public_id
  left join public.reservations h on h.id = b.hold_id and h.state = 'active' and h.kind = 'hold'
  left join public.quote_versions qv on qv.id = b.quote_version_id
  left join lateral (
    select sum(r.amount_minor) as total, bool_and(r.state = 'processed') as done
    from private.payment_refunds r join private.payment_attempts a on a.id = r.attempt_id
    where a.booking_id = b.id and r.state <> 'failed') f on true
  where b.customer_id = auth.uid() and (p_id is null or b.id = p_id or b.parent_booking_id = p_id)
  order by b.created_at desc, b.id limit 200
$$;
create function public.my_bookings(p_id uuid default null)
returns table(id uuid, state text, starts_at timestamptz, minutes integer, service text, business text, address text,
  amount_minor bigint, mobile boolean, suburb text, travel_charge_minor bigint, accept_by timestamptz,
  hold_id uuid, hold_expires_at timestamptz, moved_late boolean, moved_by_business boolean, cancelled_by text, customer_note text,
  parent_id uuid, quote_id uuid, refund_minor bigint, refund_done boolean, created_at timestamptz)
language sql stable security invoker set search_path = '' as $$ select * from private.my_bookings(p_id) $$;

create function private.my_quotes(p_id uuid default null)
returns table(id uuid, state text, service text, business text, address text, mobile_only boolean,
  customer_note text, parent_id uuid, booking_id uuid, booking_state text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select q.id, q.state, so.name, l.display_name, case when l.status = 'live' then l.slug end, l.mode = 'mobile',
    q.customer_note, q.parent_booking_id, b.id, b.state, q.created_at
  from public.quotes q
  join public.service_offers so on so.id = q.offer_id
  join public.listings l on l.public_id = so.listing_public_id
  left join lateral (
    select bk.id, bk.state from public.bookings bk join public.quote_versions v on v.id = bk.quote_version_id
    where v.quote_id = q.id order by bk.created_at desc, bk.id limit 1) b on true
  where q.customer_id = auth.uid() and (p_id is null or q.id = p_id)
  order by q.created_at desc, q.id limit 200
$$;
create function public.my_quotes(p_id uuid default null)
returns table(id uuid, state text, service text, business text, address text, mobile_only boolean,
  customer_note text, parent_id uuid, booking_id uuid, booking_state text, created_at timestamptz)
language sql stable security invoker set search_path = '' as $$ select * from private.my_quotes(p_id) $$;

-- ---------------------------------------------------------------------------
-- 5. An account with a paid job ahead, or a payment running, can't close yet:
--    the customer cancels first, so the refund rule is applied, not skipped.
-- ---------------------------------------------------------------------------
create function private.account_closure_booking_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select from public.bookings b where b.customer_id = new.user_id
      and (b.state in ('awaiting_payment','paid_after_expiry') or (b.state = 'confirmed' and upper(b.during) > now()))
      and not exists (select from public.reservations r
        where b.state = 'awaiting_payment' and r.id = b.hold_id and (r.state <> 'active' or r.expires_at <= now()))
      and not (b.state = 'paid_after_expiry' and private.late_payment_returned(b.id))
  ) then raise exception 'bookings_open' using errcode = 'P0001'; end if;
  return new;
end $$;
create trigger account_closure_booking_guard before insert on private.account_closures
  for each row execute function private.account_closure_booking_guard();

revoke all on function
  api.takes_bookings(uuid), private.resource_fits(uuid, uuid, boolean),
  private.reservation_resource_guard(), private.account_closure_booking_guard(),
  private.request_slots(uuid, date, boolean), public.request_slots(uuid, date, boolean),
  private.quote_slots(uuid, date), public.quote_slots(uuid, date),
  private.move_slots(uuid, date), public.move_slots(uuid, date),
  private.rebook_at(uuid, timestamptz), public.rebook_at(uuid, timestamptz),
  private.my_bookings(uuid), public.my_bookings(uuid), private.my_quotes(uuid), public.my_quotes(uuid)
  from public, anon, authenticated, service_role;
grant execute on function api.takes_bookings(uuid) to catalogue_server;
grant execute on function
  private.request_slots(uuid, date, boolean), public.request_slots(uuid, date, boolean),
  private.quote_slots(uuid, date), public.quote_slots(uuid, date),
  private.move_slots(uuid, date), public.move_slots(uuid, date),
  private.rebook_at(uuid, timestamptz), public.rebook_at(uuid, timestamptz),
  private.my_bookings(uuid), public.my_bookings(uuid), private.my_quotes(uuid), public.my_quotes(uuid)
  to authenticated;

-- ---------------------------------------------------------------------------
-- One refund decision for a job and its extra work. Extra work sold after a
-- move didn't know about the move, so it could be kept back (or refunded)
-- against what the page promises.
-- ---------------------------------------------------------------------------
create or replace function private.cancel_booking(p_booking uuid, p_reason text default null)
returns text
language plpgsql volatile security definer set search_path = '' as $$
declare b record; c record; m record; v_actor text; v_refund bigint := 0; v_outcome text := 'cancelled';
begin
  if private.is_platform_admin() then v_actor := 'admin'; else v_actor := private.booking_actor(p_booking); end if;
  -- The main booking is locked before its extra work, as everywhere else.
  perform from public.bookings
    where id = (select parent_booking_id from public.bookings where id = p_booking) for update;
  select * into b from public.bookings where id = p_booking for update;
  -- Extra work is refunded on the main booking's terms, whenever it was sold.
  select * into m from public.bookings where id = coalesce(b.parent_booking_id, b.id);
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
      when m.moved_by_business then b.amount_minor
      when m.moved_late then 0
      when lower(m.during) - now() >= interval '24 hours' then b.amount_minor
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
-- A business that has closed or paused its listing can't take a waiting
-- request on it: the customer would be asked to pay a closed business.
-- ---------------------------------------------------------------------------
create function private.accept_needs_live_listing() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select from public.service_offers o join public.listings l on l.public_id = o.listing_public_id
      where o.id = new.offer_id and l.status = 'live') then
    raise exception 'offer_unavailable' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function private.accept_needs_live_listing() from public, anon, authenticated, service_role;
create trigger bookings_accept_live before update of state on public.bookings
  for each row when (old.state = 'requested' and new.state = 'awaiting_payment')
  execute function private.accept_needs_live_listing();

-- ---------------------------------------------------------------------------
-- Finishing a job finishes its paid extra work too. Extra work paid after
-- that is finished on its own page.
-- ---------------------------------------------------------------------------
create or replace function private.complete_booking(p_booking uuid)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare b record; v_extra uuid;
begin
  perform private.lock_booking(p_booking);
  select * into b from public.bookings where id = p_booking;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  perform private.require_org_manager(b.organisation_id);
  if b.state <> 'confirmed' then raise exception 'wrong_state' using errcode = 'P0001'; end if;
  if lower(b.during) > now() then raise exception 'not_started' using errcode = 'P0001'; end if;
  update public.bookings set state = 'completed', completed_at = now(), updated_at = now() where id = b.id;
  perform private.booking_log(b.id, 'completed');
  for v_extra in select x.id from public.bookings x
    where x.parent_booking_id = b.id and x.state = 'confirmed' order by x.id for update
  loop
    update public.bookings set state = 'completed', completed_at = now(), updated_at = now() where id = v_extra;
    perform private.booking_log(v_extra, 'completed');
  end loop;
end $$;
