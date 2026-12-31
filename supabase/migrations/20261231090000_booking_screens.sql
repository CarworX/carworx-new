-- B3 of the full build plan: what the business's booking screens still need
-- from the database. Reads and removals only; the booking rules don't change.

-- ---------------------------------------------------------------------------
-- 1. Who is coming. Owners and managers see the display name of a customer
--    with a booking or quote at their business, and nothing else about them:
--    no email address, no phone number.
-- ---------------------------------------------------------------------------
create function private.booking_customers(p_org uuid)
returns table(customer_id uuid, customer_name text)
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.require_org_manager(p_org);
  return query
    select p.id, p.display_name from public.profiles p
    where p.id in (
      select b.customer_id from public.bookings b where b.organisation_id = p_org
      union select q.customer_id from public.quotes q where q.organisation_id = p_org);
end $$;
create function public.booking_customers(p_org uuid)
returns table(customer_id uuid, customer_name text)
language sql volatile security invoker set search_path = '' as $$ select * from private.booking_customers(p_org) $$;

-- ---------------------------------------------------------------------------
-- 2. A staff member's job list says what the job is and, only when the owner
--    allows it ("What staff can see"), the customer's first name.
-- ---------------------------------------------------------------------------
drop function public.my_jobs();
drop function private.my_jobs();
create function private.my_jobs()
returns table(booking_id uuid, starts_at timestamptz, ends_at timestamptz, state text, suburb text, mobile boolean,
              service text, business text, customer_name text)
language sql volatile security definer set search_path = '' as $$
  select b.id, lower(b.during), upper(b.during), b.state, b.suburb, b.mobile, so.name, o.name,
    case when m.role <> 'staff' then p.display_name
         when o.staff_contact_visibility in ('phone','first_name') then split_part(btrim(p.display_name), ' ', 1) end
  from public.bookings b
  join public.booking_assignments ba on ba.booking_id = b.id
  join public.memberships m on m.id = ba.membership_id
  join public.organisations o on o.id = b.organisation_id
  join public.service_offers so on so.id = b.offer_id
  left join public.profiles p on p.id = b.customer_id
  where m.user_id = auth.uid() and m.status = 'active' and m.organisation_id = b.organisation_id
    and (b.state = 'confirmed' or (b.state = 'completed' and b.completed_at > now() - interval '7 days'))
    and private.org_mfa_satisfied(b.organisation_id)
  order by lower(b.during)
$$;
create function public.my_jobs()
returns table(booking_id uuid, starts_at timestamptz, ends_at timestamptz, state text, suburb text, mobile boolean,
              service text, business text, customer_name text)
language sql volatile security invoker set search_path = '' as $$ select * from private.my_jobs() $$;

-- ---------------------------------------------------------------------------
-- 3. Taking back a closure or a travel distance.
-- ---------------------------------------------------------------------------
create function private.remove_resource_closure(p_org uuid, p_closure uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.require_org_manager(p_org);
  delete from public.resource_closures where id = p_closure and organisation_id = p_org;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
end $$;
create function public.remove_resource_closure(p_org uuid, p_closure uuid) returns void
language sql volatile security invoker set search_path = '' as $$ select private.remove_resource_closure(p_org, p_closure) $$;

create function private.remove_travel_band(p_org uuid, p_band uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.require_org_manager(p_org);
  delete from public.travel_bands where id = p_band and organisation_id = p_org;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
end $$;
create function public.remove_travel_band(p_org uuid, p_band uuid) returns void
language sql volatile security invoker set search_path = '' as $$ select private.remove_travel_band(p_org, p_band) $$;

revoke all on function
  private.booking_customers(uuid), public.booking_customers(uuid), private.my_jobs(), public.my_jobs(),
  private.remove_resource_closure(uuid, uuid), public.remove_resource_closure(uuid, uuid),
  private.remove_travel_band(uuid, uuid), public.remove_travel_band(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function
  private.booking_customers(uuid), public.booking_customers(uuid), private.my_jobs(), public.my_jobs(),
  private.remove_resource_closure(uuid, uuid), public.remove_resource_closure(uuid, uuid),
  private.remove_travel_band(uuid, uuid), public.remove_travel_band(uuid, uuid)
  to authenticated;

-- ---------------------------------------------------------------------------
-- 4. An owner can't close a listing while customers have paid for, or are
--    paying for, work booked on it. Finish or cancel those first; cancelling
--    refunds them in full.
-- ---------------------------------------------------------------------------
create function private.late_payment_returned(p_booking uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  -- A late payment that was refunded in full leaves its booking in
  -- paid_after_expiry; nobody has anything left to settle.
  select coalesce(bool_and(a.amount_minor <= (select coalesce(sum(r.amount_minor), 0)
      from private.payment_refunds r where r.attempt_id = a.id and r.state = 'processed')), false)
    from private.payment_attempts a where a.booking_id = p_booking and a.state = 'paid';
$$;
revoke all on function private.late_payment_returned(uuid) from public, anon, authenticated, service_role;
create function private.listing_closure_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select from public.bookings b join public.service_offers so on so.id = b.offer_id
    where so.listing_public_id = new.listing_public_id
      and b.state in ('awaiting_payment','confirmed','paid_after_expiry')
      and not (b.state = 'paid_after_expiry' and private.late_payment_returned(b.id))
  ) then raise exception 'bookings_open' using errcode = 'P0001'; end if;
  return new;
end $$;
create trigger listing_closure_guard before insert or update on private.listing_closures
  for each row execute function private.listing_closure_guard();
revoke all on function private.listing_closure_guard() from public, anon, authenticated, service_role;
