-- B9 of the full build plan: what a business earned, its booking history, and
-- the value of all bookings for admins. Every figure comes from the payment
-- records; nothing is stored twice.

-- One paid booking per row, dated by the day the job was finished (South
-- African time). Extra work counts with the job it belongs to. The amount is
-- what the customer paid less every refund that was asked for and didn't fail.
create function private.earned(p_org uuid) returns table(
  booking_id uuid, main_id uuid, organisation_id uuid, offer_id uuid, day date, cents bigint, fee_cents bigint, test boolean)
language sql stable security definer set search_path = '' as $$
  select b.id, m.id, b.organisation_id, b.offer_id, (m.completed_at at time zone 'Africa/Johannesburg')::date,
    a.amount_minor - coalesce((select sum(r.amount_minor) from private.payment_refunds r
      where r.attempt_id = a.id and r.state <> 'failed'), 0)::bigint,
    a.platform_fee_amount_minor, a.mode <> 'live'
  from public.bookings b
  join public.bookings m on m.id = coalesce(b.parent_booking_id, b.id)
  join private.payment_attempts a on a.booking_id = b.id and a.state = 'paid'
  where m.state = 'completed' and m.completed_at is not null and b.state in ('confirmed', 'completed')
    and (p_org is null or b.organisation_id = p_org)
$$;

-- One period, the same length just before it, and all time.
create function private.money_report(p_org uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_before date;
begin
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 1100
     or p_from < date '2020-01-01' or p_to > (now() at time zone 'Africa/Johannesburg')::date then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  v_before := p_from - (p_to - p_from + 1);
  return (
    with e as materialized (select * from private.earned(p_org)),
    now_e as (select * from e where day between p_from and p_to),
    totals as (
      select t.k, jsonb_build_object('cents', coalesce(sum(e.cents), 0), 'fee_cents', coalesce(sum(e.fee_cents), 0),
          'count', count(e.booking_id) filter (where e.booking_id = e.main_id),
          'businesses', count(distinct e.organisation_id)) as v
      from (values ('all', date '-infinity', date 'infinity'), ('now', p_from, p_to), ('before', v_before, p_from - 1)) t(k, a, b)
      left join e on e.day between t.a and t.b group by t.k)
    select jsonb_build_object(
      'from', p_from, 'to', p_to, 'before_from', v_before,
      'since', (select min(day) from e), 'test', coalesce((select bool_or(test) from e), false),
      'all', (select v from totals where k = 'all'), 'now', (select v from totals where k = 'now'),
      'before', (select v from totals where k = 'before'),
      'days', coalesce((select jsonb_agg(jsonb_build_object('day', d.day, 'cents', d.cents, 'count', d.n) order by d.day)
        from (select day, sum(cents) as cents, count(*) filter (where booking_id = main_id) as n from now_e group by day) d), '[]'),
      'services', coalesce((select jsonb_agg(jsonb_build_object('name', s.name, 'cents', s.cents) order by s.cents desc, s.name)
        from (select case when p_org is null then c.name else o.name end as name, sum(x.cents) as cents
          from now_e x join public.service_offers o on o.id = x.offer_id
          join public.listings l on l.public_id = o.listing_public_id
          join public.services sv on sv.slug = l.service_slug join public.categories c on c.slug = sv.category_slug
          group by 1 order by 2 desc, 1 limit 10) s), '[]'),
      -- A job done by two people is one row with both names, so the rows still
      -- add up to the total.
      'people', case when p_org is null then '[]' else coalesce((select jsonb_agg(jsonb_build_object('name', p.name, 'cents', p.cents)
          order by p.cents desc, p.name nulls last)
        from (select w.name, sum(x.cents) as cents from now_e x
          left join lateral (select string_agg(coalesce(nullif(btrim(pr.display_name), ''), 'Name not set yet'), ' and ' order by pr.display_name, ms.id) as name
            from public.booking_assignments ba join public.memberships ms on ms.id = ba.membership_id
            left join public.profiles pr on pr.id = ms.user_id where ba.booking_id = x.main_id) w on true
          group by w.name order by 2 desc, 1 limit 10) p), '[]') end,
      'businesses', case when p_org is not null then '[]' else coalesce((select jsonb_agg(jsonb_build_object('name', g.name, 'cents', g.cents)
          order by g.cents desc, g.name)
        from (select og.name, og.id, sum(x.cents) as cents from now_e x join public.organisations og on og.id = x.organisation_id
          group by og.id, og.name order by 3 desc, 1 limit 5) g), '[]') end));
end $$;

create function private.business_earnings(p_org uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_org_manager(p_org);
  return private.money_report(p_org, p_from, p_to);
end $$;
create function private.booking_value(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return private.money_report(null, p_from, p_to);
end $$;

-- Every booking of a business by the day of the job, newest first. p_status:
-- completed, cancelled (also unpaid and lapsed) or declined; null is all.
create function private.booking_history(p_org uuid, p_from date, p_to date, p_status text default null, p_member uuid default null)
returns table(id uuid, starts_at timestamptz, state text, cancelled_by text, extra boolean, service text, customer text,
  people text, paid_minor bigint, refunded_minor bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_org_manager(p_org);
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 1100
     or p_status is not null and p_status not in ('completed', 'cancelled', 'declined') then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  return query
    select b.id, lower(b.during), b.state, b.cancelled_by, b.parent_booking_id is not null, so.name, cp.display_name,
      w.names, coalesce(a.amount_minor, 0)::bigint,
      coalesce((select sum(r.amount_minor) from private.payment_refunds r where r.attempt_id = a.id and r.state <> 'failed'), 0)::bigint
    from public.bookings b
    join public.service_offers so on so.id = b.offer_id
    left join public.profiles cp on cp.id = b.customer_id
    left join private.payment_attempts a on a.booking_id = b.id and a.state = 'paid'
    left join lateral (select string_agg(coalesce(nullif(btrim(pr.display_name), ''), 'Name not set yet'), ' and ' order by pr.display_name, ms.id) as names
      from public.booking_assignments ba join public.memberships ms on ms.id = ba.membership_id
      left join public.profiles pr on pr.id = ms.user_id where ba.booking_id = coalesce(b.parent_booking_id, b.id)) w on true
    where b.organisation_id = p_org
      and lower(b.during) >= p_from::timestamp at time zone 'Africa/Johannesburg'
      and lower(b.during) < (p_to + 1)::timestamp at time zone 'Africa/Johannesburg'
      and (p_status is null or case p_status when 'completed' then b.state = 'completed' when 'declined' then b.state = 'declined'
        else b.state in ('cancelled', 'lapsed', 'payment_expired') end)
      and (p_member is null or exists (select from public.booking_assignments ba
        where ba.booking_id = coalesce(b.parent_booking_id, b.id) and ba.membership_id = p_member))
    order by lower(b.during) desc, b.id limit 1000;
end $$;

-- What happened to one booking, oldest first. An admin opening the address is
-- in CarworX's own log, not here.
create function private.booking_timeline(p_booking uuid)
returns table(kind text, occurred_at timestamptz, by_side text, member text, refund_minor bigint)
language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid;
begin
  select organisation_id into v_org from public.bookings where id = p_booking;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  perform private.require_org_manager(v_org);
  return query
    select e.kind, e.occurred_at, e.data ->> 'by', pr.display_name, (e.data ->> 'refund_minor')::bigint
    from private.booking_event e
    left join public.memberships ms on ms.id = (e.data ->> 'membership_id')::uuid and ms.organisation_id = v_org
    left join public.profiles pr on pr.id = ms.user_id
    where e.booking_id = p_booking and e.kind in ('requested', 'accepted', 'declined', 'lapsed', 'confirmed', 'paid_after_expiry',
      'rebooked_after_late_payment', 'rescheduled', 'staff_assigned', 'staff_removed', 'completed', 'cancelled', 'quote_approved')
    order by e.id limit 200;
end $$;

-- As before, but the log says who was put on the job or taken off it, and a
-- second tap adds no second line.
create or replace function private.assign_staff(p_booking uuid, p_membership uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare b record;
begin
  select * into b from public.bookings where id = p_booking;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  perform private.require_org_manager(b.organisation_id);
  if not exists (select 1 from public.memberships m where m.id = p_membership and m.organisation_id = b.organisation_id and m.status = 'active') then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  insert into public.booking_assignments(booking_id, membership_id, organisation_id, assigned_by)
  values (b.id, p_membership, b.organisation_id, auth.uid())
  on conflict do nothing;
  if found then
    perform private.booking_log(b.id, 'staff_assigned', jsonb_build_object('membership_id', p_membership));
  end if;
end $$;

create or replace function private.unassign_staff(p_booking uuid, p_membership uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare b record;
begin
  select * into b from public.bookings where id = p_booking;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  perform private.require_org_manager(b.organisation_id);
  delete from public.booking_assignments where booking_id = b.id and membership_id = p_membership;
  if found then
    perform private.booking_log(b.id, 'staff_removed', jsonb_build_object('membership_id', p_membership));
  end if;
end $$;

create function public.business_earnings(p_org uuid, p_from date, p_to date) returns jsonb
language sql stable security invoker set search_path = '' as $$ select private.business_earnings(p_org, p_from, p_to) $$;
create function public.booking_value(p_from date, p_to date) returns jsonb
language sql stable security invoker set search_path = '' as $$ select private.booking_value(p_from, p_to) $$;
create function public.booking_history(p_org uuid, p_from date, p_to date, p_status text default null, p_member uuid default null)
returns table(id uuid, starts_at timestamptz, state text, cancelled_by text, extra boolean, service text, customer text,
  people text, paid_minor bigint, refunded_minor bigint)
language sql stable security invoker set search_path = '' as $$ select * from private.booking_history(p_org, p_from, p_to, p_status, p_member) $$;
create function public.booking_timeline(p_booking uuid)
returns table(kind text, occurred_at timestamptz, by_side text, member text, refund_minor bigint)
language sql stable security invoker set search_path = '' as $$ select * from private.booking_timeline(p_booking) $$;

revoke all on function private.earned(uuid), private.money_report(uuid, date, date),
  private.business_earnings(uuid, date, date), public.business_earnings(uuid, date, date),
  private.booking_value(date, date), public.booking_value(date, date),
  private.booking_history(uuid, date, date, text, uuid), public.booking_history(uuid, date, date, text, uuid),
  private.booking_timeline(uuid), public.booking_timeline(uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.business_earnings(uuid, date, date), public.business_earnings(uuid, date, date),
  private.booking_value(date, date), public.booking_value(date, date),
  private.booking_history(uuid, date, date, text, uuid), public.booking_history(uuid, date, date, text, uuid),
  private.booking_timeline(uuid), public.booking_timeline(uuid) to authenticated;
