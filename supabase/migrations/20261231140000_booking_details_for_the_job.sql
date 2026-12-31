-- A booking row holds a mobile customer's suburb, distance and note. Staff
-- could read every booking of their business straight from the table. Now only
-- owners, managers and the staff assigned to the job can (owner, 31 Dec 2026).
-- No screen reads bookings as staff: their job list is public.my_jobs().

create function private.on_the_job(p_booking uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.booking_assignments a
    join public.memberships m on m.id = a.membership_id and m.organisation_id = a.organisation_id
    where a.booking_id = p_booking
      and m.user_id = (select auth.uid()) and m.status = 'active')
$$;
revoke all on function private.on_the_job(uuid) from public, anon, authenticated;
grant execute on function private.on_the_job(uuid) to authenticated;

drop policy bookings_org_select on public.bookings;
create policy bookings_org_select on public.bookings for select to authenticated
  using (
    (select private.has_org_role(organisation_id, array['owner','manager']))
    -- Extra work belongs to whoever is on the main job.
    or private.on_the_job(coalesce(parent_booking_id, id)));
