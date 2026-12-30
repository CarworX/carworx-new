-- Opening hours for listing cards. No table, policy or grant changes: the same
-- read as api.listing_hours (20261114090000), for one page of search results in
-- a single call. Live listings only, executable by catalogue_server only.
-- At most 40 IDs, the largest search page (20 workshops and 20 mobile).
create function api.listings_hours(p_listings uuid[])
returns table (public_id uuid, day smallint, opens text, closes text)
language plpgsql stable security definer set search_path = '' as $$
begin
  -- Refused, not cut short: a dropped listing would read as "no hours".
  if pg_catalog.cardinality(p_listings) > 40 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  return query
    select h.listing_public_id, h.day, pg_catalog.to_char(h.opens, 'HH24:MI'), pg_catalog.to_char(h.closes, 'HH24:MI')
    from public.listing_hours h
    join public.listings l on l.public_id = h.listing_public_id and l.status = 'live'
    where h.listing_public_id = any (p_listings)
    order by h.listing_public_id, h.day;
end $$;
comment on function api.listings_hours(uuid[]) is
  'Only catalogue_server may execute. Listing ID, day (1 = Monday) and HH:MM times for up to 40 live listings; nothing for any other status.';

revoke all on function api.listings_hours(uuid[]) from public, anon, authenticated, service_role;
-- Granted before the ownership transfer; ACLs carry over.
grant execute on function api.listings_hours(uuid[]) to catalogue_server;

grant create on schema api to listing_projection;
grant listing_projection to postgres with set true, inherit false;
alter function api.listings_hours(uuid[]) owner to listing_projection;
grant listing_projection to postgres with set false, inherit false;
revoke create on schema api from listing_projection;
