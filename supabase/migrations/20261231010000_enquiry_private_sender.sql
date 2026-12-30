-- D-103: businesses answer in CarworX, so they no longer need the customer's
-- email address, account or consent record. The row still keeps them for the
-- customer's own export, deletion and the emails CarworX sends.
-- Column by column: a column added later stays private until it is granted.
revoke select on public.enquiries from authenticated;
grant select (id, listing_public_id, organisation_id, sender_name, message, service_slug, car, timing,
    state, closed_by, closed_at, last_activity_at, created_at)
  on public.enquiries to authenticated;

-- A sender without a display name was stored under their address. From now on
-- no address gets into the name, whichever function writes it.
create function private.hide_sender_address() returns trigger
language plpgsql volatile security definer set search_path = '' as $$
begin
  if pg_catalog.strpos(new.sender_name, '@') > 0 then new.sender_name := 'CarworX customer'; end if;
  return new;
end $$;
revoke all on function private.hide_sender_address() from public, anon, authenticated, service_role;
create trigger enquiries_hide_sender_address before insert or update of sender_name on public.enquiries
  for each row execute function private.hide_sender_address();
-- The address itself stays in sender_email.
update public.enquiries set sender_name = 'CarworX customer' where pg_catalog.strpos(sender_name, '@') > 0;
