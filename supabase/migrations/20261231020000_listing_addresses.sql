-- Readable page addresses for businesses: /business/<name-and-town> instead of
-- the public UUID. The database only; pages move in a later change.
--
-- A listing gets its address the first time it goes live, made from its public
-- name and metro (never a street address or a private base). It changes only
-- if a live listing's name or metro changes; the old address stays reserved
-- for the same listing, so it can forward and is never given to another one.
-- Drafts, submissions and rejected applications have no address.

alter table public.listings
  add column slug text,
  add column former_slugs text[] not null default '{}',
  add constraint listings_slug_key unique (slug),
  add constraint listings_slug_format check (length(slug) <= 90 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
comment on column public.listings.slug is 'Public page address. Written only by private.assign_listing_slug().';
comment on column public.listings.former_slugs is 'Earlier page addresses that forward to slug. Written only by private.assign_listing_slug().';

-- Every address ever given, so uniqueness covers old ones too. The key is
-- deferred because a listing inserted live reserves its address first.
create table private.listing_slugs (
  slug text primary key,
  listing_public_id uuid not null
    references public.listings(public_id) on delete cascade deferrable initially deferred,
  created_at timestamptz not null default now()
);
create index listing_slugs_listing_idx on private.listing_slugs(listing_public_id);
alter table private.listing_slugs enable row level security;
revoke all on private.listing_slugs from public, anon, authenticated, service_role;

-- "Thabo's Café & Wash" -> "thabos-cafe-and-wash".
create function private.slug_text(p text) returns text
language sql immutable set search_path = '' as $$
  select trim(both '-' from regexp_replace(
    replace(regexp_replace(lower(normalize(p, NFKD)), '[\u0300-\u036f''’‘`]', '', 'g'), '&', ' and '),
    '[^a-z0-9]+', '-', 'g'));
$$;
revoke all on function private.slug_text(text) from public, anon, authenticated, service_role;

-- Name, then town unless the name already says it. "Pretoria / Tshwane" is
-- "pretoria". Names without a Latin letter or digit fall back to "business".
create function private.listing_slug_base(p_name text, p_metro text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v_name text := coalesce(nullif(trim(both '-' from left(private.slug_text(p_name), 50)), ''), 'business');
  v_town text := trim(both '-' from left(private.slug_text(split_part(p_metro, '/', 1)), 30));
begin
  if v_town = '' or strpos('-' || v_name || '-', '-' || v_town || '-') > 0 then return v_name; end if;
  return v_name || '-' || v_town;
end $$;
revoke all on function private.listing_slug_base(text, text) from public, anon, authenticated, service_role;

create function private.assign_listing_slug() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_base text; v_pattern text; v_slug text; v_owner uuid; v_n integer := 1;
begin
  -- Whatever the caller sent, these two columns are set here only.
  if tg_op = 'INSERT' then
    new.slug := null;
    new.former_slugs := '{}';
  else
    new.slug := old.slug;
    new.former_slugs := old.former_slugs;
  end if;
  if new.status <> 'live' then return new; end if;

  v_base := private.listing_slug_base(new.display_name, new.metro);
  v_pattern := '^' || v_base || '(-[0-9]+)?$';
  if new.slug ~ v_pattern then return new; end if;

  -- An address this listing had before comes back to it.
  select s.slug into v_slug from private.listing_slugs s
    where s.listing_public_id = new.public_id and s.slug ~ v_pattern
    order by length(s.slug), s.slug limit 1;
  while v_slug is null loop
    insert into private.listing_slugs(slug, listing_public_id)
      values (v_base || case when v_n = 1 then '' else '-' || v_n end, new.public_id)
      on conflict (slug) do nothing
      returning slug into v_slug;
    v_n := v_n + 1;
  end loop;

  new.former_slugs := array_remove(
    case when new.slug is null then new.former_slugs else new.former_slugs || new.slug end, v_slug);
  new.slug := v_slug;
  return new;
end $$;
revoke all on function private.assign_listing_slug() from public, anon, authenticated, service_role;
create trigger assign_listing_slug before insert or update on public.listings
  for each row execute function private.assign_listing_slug();

-- Listings that are already live, oldest first so they keep the plain name.
do $$
declare v_id uuid;
begin
  for v_id in select public_id from public.listings where status = 'live' order by created_at, public_id loop
    update public.listings set status = status where public_id = v_id;
  end loop;
end $$;

-- Extend the public projection while preserving its owner and column order.
grant select(slug, former_slugs) on public.listings to listing_projection;
grant listing_projection to postgres with set true, inherit true;
create or replace view public.listing_public with (security_invoker = false, security_barrier = true) as
select l.public_id, l.display_name, l.description, l.metro, l.mode,
  s.slug as service_slug, s.name as service_name, c.slug as category_slug, c.name as category_name,
  case when l.mode in ('fixed','both') then b.public_address end as public_address,
  case when l.mode in ('fixed','both') then b.public_latitude end as public_latitude,
  case when l.mode in ('fixed','both') then b.public_longitude end as public_longitude,
  array(select case v.method when 'identity_checked' then 'Identity checked'
    when 'business_details_checked' then 'Business details checked' when 'premises_visited' then 'Premises visited' end
    from public.verifications v where v.listing_public_id = l.public_id and v.revoked_at is null and v.verified_at <= now() order by v.method) as verification_labels,
  (select lc.object_key from public.listing_covers lc where lc.listing_public_id = l.public_id) as cover_key,
  r.rating_avg, r.rating_count,
  l.slug, l.former_slugs
from public.listings l
join public.services s on s.slug = l.service_slug
join public.categories c on c.slug = s.category_slug
left join public.branches b on b.public_id = l.branch_public_id
left join lateral (
  select avg(rr.rating)::numeric(2,1) as rating_avg, count(*)::integer as rating_count
  from public.reviews rr where rr.listing_public_id = l.public_id and rr.status = 'visible'
) r on true
where l.status = 'live';
grant listing_projection to postgres with set false, inherit false;
