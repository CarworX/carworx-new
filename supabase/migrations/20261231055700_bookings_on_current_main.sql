-- B1 of the full build plan: the seven bookings migrations before this one come
-- from the phase-3 branch (PR 102) with new dates and no other change. This one
-- fits them to today's main and closes the review comments on that pull request.
-- SYNTHETIC data only until G-PROD / G-PAY.

-- ---------------------------------------------------------------------------
-- 1. A late extra-work payment is refund-only. Extra work belongs to its
--    parent job's slot and is left out of the capacity count, so letting it
--    take a slot of its own would let a second customer book over it.
--    Also: offered slots now fit the booking's real length (travel time and
--    quoted durations included), not just the offer's usual one.
-- ---------------------------------------------------------------------------
create or replace function private.rebook_options(p_booking uuid, p_days integer default 7)
returns table(resource_id uuid, starts_at timestamptz, ends_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare b record; d date; v_minutes integer;
begin
  select bk.*, so.buffer_minutes into b
    from public.bookings bk join public.service_offers so on so.id = bk.offer_id
    where bk.id = p_booking;
  if not found or b.state <> 'paid_after_expiry' then raise exception 'wrong_state' using errcode = 'P0001'; end if;
  if b.parent_booking_id is not null then raise exception 'refund_only' using errcode = 'P0001'; end if;
  if p_days not between 1 and 14 then raise exception 'invalid_input' using errcode = '22023'; end if;
  -- available_slots adds the offer's buffer itself.
  v_minutes := extract(epoch from upper(b.during) - lower(b.during))::integer / 60 - b.buffer_minutes;
  for i in 0..(p_days - 1) loop
    d := (greatest(lower(b.during), now()) at time zone 'Africa/Johannesburg')::date + i;
    return query select s.resource_id, s.starts_at, s.ends_at from private.available_slots(b.offer_id, d, v_minutes) s
      where s.starts_at <= now() + interval '62 days';
  end loop;
end $$;

-- Until the payment tables exist (B2) this function stops with an error, and
-- nothing can reach it: only the money lane moves a booking to paid_after_expiry.
create or replace function private.rebook_after_late_payment(p_booking uuid, p_resource uuid, p_starts_at timestamptz)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare b record; v_new tstzrange;
begin
  select * into b from public.bookings where id = p_booking for update;
  if not found or b.state <> 'paid_after_expiry' then raise exception 'wrong_state' using errcode = 'P0001'; end if;
  -- Called by the customer (app) or by the money lane (booking_contract).
  if b.customer_id is null or (auth.uid() is not null and auth.uid() is distinct from b.customer_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if b.parent_booking_id is not null then raise exception 'refund_only' using errcode = 'P0001'; end if;
  -- The booking lock also serializes the customer's refund choice. Lock paid
  -- attempts before checking refund reservations made by operations.
  perform from private.payment_attempts where booking_id = b.id and state = 'paid'
    order by id for update;
  if exists (
    select from private.payment_refunds r
    join private.payment_attempts a on a.id = r.attempt_id
    where a.booking_id = b.id and r.state <> 'failed'
  ) then raise exception 'refund_already_requested' using errcode = 'P0001'; end if;
  v_new := tstzrange(p_starts_at, p_starts_at + (upper(b.during) - lower(b.during)), '[)');
  if not exists (select 1 from public.resources r join public.service_offers so on so.id = b.offer_id
                 where r.id = p_resource and r.organisation_id = b.organisation_id and r.kind = so.resource_kind) then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  perform private.reserve(p_resource, v_new, 'booking', 15, b.id);
  update public.bookings set state = 'confirmed', during = v_new, resource_id = p_resource,
    confirmed_at = now(), updated_at = now()
  where id = b.id;
  perform private.booking_log(b.id, 'rebooked_after_late_payment');
end $$;

-- ---------------------------------------------------------------------------
-- 2. Home addresses are erased 90 days after the job (retention schedule,
--    "Customer addresses and access notes"). Work that never happened counts
--    from when it ended. B2 adds the exception for an open payment dispute.
--    The daily job runs this as retention_server, which gets a count only.
-- ---------------------------------------------------------------------------
create function private.purge_booking_addresses() returns integer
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
    end < now() - interval '90 days';
  get diagnostics n = row_count;
  return n;
end $$;
create function public.purge_booking_addresses() returns integer
language sql volatile security invoker set search_path = '' as $$
  select private.purge_booking_addresses()
$$;
revoke all on function private.purge_booking_addresses(), public.purge_booking_addresses()
  from public, anon, authenticated, service_role;
grant execute on function private.purge_booking_addresses(), public.purge_booking_addresses()
  to retention_server;

-- ---------------------------------------------------------------------------
-- 3. Closing an account: main's current function plus the bookings part.
--    Bookings and quotes stay as business records without the person.
-- ---------------------------------------------------------------------------
create or replace function private.finalize_account_deletion(p_user uuid) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_user is null then perform private.bad_input(); end if;
  perform from private.account_closures c
    where c.user_id = p_user and c.delete_after <= now() and c.claimed_at is not null for update;
  if not found then return false; end if;
  update public.enquiries set sender_name = 'Deleted account',
    sender_email = 'deleted-account@carworx.invalid', sender_user_id = null, car = null,
    -- Nobody is left to answer, so an open enquiry closes.
    state = 'closed', closed_by = coalesce(closed_by, 'customer'), closed_at = coalesce(closed_at, now())
    where sender_user_id = p_user;
  -- Their export files go to the R2 deletion queue before the rows cascade.
  insert into private.media_deletions(object_key, reason)
    select d.object_key, 'export_expired' from private.data_exports d where d.user_id = p_user
    on conflict (object_key) do nothing;
  -- Invites they made or used would block the delete (no-action foreign keys).
  delete from public.invites where created_by = p_user or used_by = p_user;
  -- Queue provider erasure before the local identity rows cascade. Payments
  -- keep their receipts and lose their account link through their own FK.
  insert into private.didit_session_deletions(provider_session_id)
    select i.provider_session_id from private.identity_checks i where i.user_id = p_user
    on conflict (provider_session_id) do nothing;
  -- Bookings: erase the address, notes and location. The nullable foreign keys
  -- drop the account link when the user row goes.
  delete from private.booking_addresses a using public.bookings b
    where a.booking_id = b.id and b.customer_id = p_user;
  update public.bookings set customer_note = null, suburb = null, distance_km = null
    where customer_id = p_user;
  -- Nobody is left to approve an open quote.
  update public.quotes set customer_note = null,
    state = case when state in ('requested','quoted') then 'declined' else state end
    where customer_id = p_user;
  delete from auth.users where id = p_user;
  return true;
end $$;

-- ---------------------------------------------------------------------------
-- 4. Limits on direct calls: one person can't flood businesses with requests
--    or book years ahead (the slot list already stops at 60 days).
-- ---------------------------------------------------------------------------
create function private.booking_request_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select from private.account_closures c where c.user_id = new.customer_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if new.parent_booking_id is null and lower(new.during) > now() + interval '62 days' then
    raise exception 'too_far' using errcode = 'P0001';
  end if;
  -- A mobile-only business has no workshop to visit: those bookings go through
  -- request_mobile_booking, which checks the address, the area and the travel.
  if not new.mobile and new.quote_version_id is null and exists (
    select 1 from public.service_offers so
    join public.listings l on l.public_id = so.listing_public_id
    where so.id = new.offer_id and l.mode = 'mobile'
  ) then raise exception 'offer_unavailable' using errcode = 'P0001'; end if;
  if new.quote_version_id is null and (
    select count(*) from public.bookings b where b.customer_id = new.customer_id and b.state = 'requested'
  ) >= 10 then raise exception 'too_many_requests' using errcode = 'P0001'; end if;
  return new;
end $$;
create trigger booking_request_guard before insert on public.bookings
  for each row when (new.state = 'requested') execute function private.booking_request_guard();

-- Moving a booking has the same limit as making one.
create function private.booking_move_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if lower(new.during) > now() + interval '62 days' then
    raise exception 'too_far' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger booking_move_guard before update of during on public.bookings
  for each row when (new.parent_booking_id is null and lower(new.during) > lower(old.during))
  execute function private.booking_move_guard();

create function private.quote_request_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select from private.account_closures c where c.user_id = new.customer_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if (select count(*) from public.quotes q
      where q.customer_id = new.customer_id and q.state = 'requested' and q.parent_booking_id is null) >= 10
  then raise exception 'too_many_requests' using errcode = 'P0001'; end if;
  return new;
end $$;
-- Extra work is started by the business, so it doesn't count.
create trigger quote_request_guard before insert on public.quotes
  for each row when (new.parent_booking_id is null) execute function private.quote_request_guard();
revoke all on function private.booking_request_guard(), private.booking_move_guard(), private.quote_request_guard()
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. The minute job (B5) expires holds through the payments login, which
--    inherits booking_contract. booking_server needs no login of its own.
-- ---------------------------------------------------------------------------
grant execute on function private.expire_holds() to booking_contract;
alter role booking_server nologin;

-- ---------------------------------------------------------------------------
-- 6. The team's two-step sign-in rule (O7) covers bookings as it covers every
--    other business table and function on main. Volatile, like the check.
-- ---------------------------------------------------------------------------
do $guard$ declare t text; begin
  foreach t in array array['resources','resource_hours','resource_closures','service_offers','reservations',
    'bookings','quotes','quote_versions','travel_bands','booking_assignments'] loop
    execute format('create policy org_mfa_member_guard on public.%I as restrictive for all to authenticated 
      using ((not (select private.is_org_member(organisation_id))) or (select private.org_mfa_satisfied(organisation_id)))
      with check ((not (select private.is_org_member(organisation_id))) or (select private.org_mfa_satisfied(organisation_id)))', t);
  end loop;
end $guard$;

create or replace function private.require_org_manager(p_org uuid) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.has_org_role(p_org, array['owner','manager'])
    or exists (select from private.account_closures c where c.user_id = auth.uid()) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform private.require_org_mfa(p_org);
  return auth.uid();
end $$;

create or replace function private.booking_actor(p_booking uuid) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare b record;
begin
  select customer_id, organisation_id into b from public.bookings where id = p_booking;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  if b.customer_id = auth.uid() then return 'customer'; end if;
  perform private.require_org_manager(b.organisation_id);
  return 'provider';
end $$;

create or replace function private.job_address(p_booking uuid)
returns table(address text, access_notes text)
language plpgsql volatile security definer set search_path = '' as $$
declare b record; v_allowed boolean; v_admin boolean := private.is_platform_admin();
begin
  select * into b from public.bookings where id = p_booking;
  if not found or not b.mobile then raise exception 'not_found' using errcode = 'P0001'; end if;
  v_allowed := (b.state = 'confirmed' or (b.state = 'completed' and b.completed_at > now() - interval '7 days'))
    and exists (
      select 1 from public.booking_assignments ba join public.memberships m on m.id = ba.membership_id
      where ba.booking_id = b.id and m.user_id = auth.uid() and m.status = 'active' and m.organisation_id = b.organisation_id
    );
  if not v_allowed and not v_admin then raise exception 'not_allowed' using errcode = '42501'; end if;
  if v_allowed then perform private.require_org_mfa(b.organisation_id); end if;
  perform private.booking_log(b.id, case when v_allowed then 'address_read' else 'admin_address_read' end,
    jsonb_build_object('reader_id', auth.uid()));
  return query select ad.address, ad.access_notes
    from private.booking_addresses ad where ad.booking_id = b.id;
end $$;

create or replace function private.my_jobs()
returns table(booking_id uuid, starts_at timestamptz, ends_at timestamptz, state text, suburb text, mobile boolean)
language sql volatile security definer set search_path = '' as $$
  select b.id, lower(b.during), upper(b.during), b.state, b.suburb, b.mobile
  from public.bookings b
  join public.booking_assignments ba on ba.booking_id = b.id
  join public.memberships m on m.id = ba.membership_id
  where m.user_id = auth.uid() and m.status = 'active' and m.organisation_id = b.organisation_id
    and b.state in ('confirmed','completed') and private.org_mfa_satisfied(b.organisation_id)
  order by lower(b.during)
$$;
