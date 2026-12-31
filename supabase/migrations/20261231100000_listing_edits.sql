-- Plan step C2: change a live listing. The name and description wait for an
-- admin while the old ones stay up. Services and place change at once.
create table public.listing_edits (
  -- One per listing: a newer proposal replaces the last one.
  listing_public_id uuid primary key,
  organisation_id uuid not null references public.organisations(id),
  display_name text not null check (char_length(display_name) between 2 and 160),
  description text not null check (char_length(description) between 10 and 2000),
  status text not null default 'waiting' check (status in ('waiting','returned')),
  -- The admin's reason, which the business sees.
  reason text check (char_length(reason) <= 500),
  submitted_by uuid references auth.users(id) on delete set null,
  submitted_at timestamptz not null default now(),
  check ((status = 'returned') = (reason is not null)),
  foreign key (listing_public_id, organisation_id) references public.listings(public_id, organisation_id) on delete cascade
);
create index listing_edits_waiting on public.listing_edits(submitted_at, listing_public_id) where status = 'waiting';
create index listing_edits_org on public.listing_edits(organisation_id);
create index listing_edits_submitted_by on public.listing_edits(submitted_by);
alter table public.listing_edits enable row level security;
revoke all on public.listing_edits from public, anon, authenticated, service_role;
grant select (listing_public_id, organisation_id, display_name, description, status, reason, submitted_at)
  on public.listing_edits to authenticated;
create policy listing_edits_member_select on public.listing_edits for select to authenticated
  using ((select private.has_org_role(organisation_id, array['owner','manager'])));
create policy listing_edits_admin_select on public.listing_edits for select to authenticated
  using ((select auth.jwt()->>'aal') = 'aal2' and (select private.is_platform_admin()));
create policy org_mfa_member_guard on public.listing_edits as restrictive for select to authenticated
  using ((not (select private.is_org_member(organisation_id))) or (select private.org_mfa_satisfied(organisation_id)));

-- An owner or manager who has met the business's sign-in rule, holding the
-- listing row. Everything below starts here.
create function private.listing_to_edit(p_listing uuid, p_statuses text[]) returns public.listings
language plpgsql security definer set search_path = '' as $$
declare v_l public.listings;
begin
  if auth.uid() is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into v_l from public.listings where public_id = p_listing for update;
  if not found or not private.has_org_role(v_l.organisation_id, array['owner','manager']) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform private.require_org_mfa(v_l.organisation_id);
  if v_l.status <> all (p_statuses) then raise exception 'not_editable' using errcode = 'P0001'; end if;
  return v_l;
end $$;

create function private.propose_listing_text(p_listing uuid, p_display_name text, p_description text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_l public.listings := private.listing_to_edit(p_listing, array['live']); v_name text; v_desc text;
begin
  v_name := private.clean_text(p_display_name, 2, 160);
  v_desc := private.clean_multiline(p_description, 10, 2000);
  if v_name = v_l.display_name and v_desc = v_l.description then
    -- Back to what is already up: nothing is left to approve.
    delete from public.listing_edits where listing_public_id = p_listing;
    return;
  end if;
  insert into public.listing_edits as e (listing_public_id, organisation_id, display_name, description, submitted_by)
    values (p_listing, v_l.organisation_id, v_name, v_desc, auth.uid())
    on conflict (listing_public_id) do update set display_name = excluded.display_name,
      description = excluded.description, status = 'waiting', reason = null,
      submitted_by = excluded.submitted_by,
      -- The same words sent twice keep their place in the queue.
      submitted_at = case when e.status = 'waiting' and e.display_name = excluded.display_name
        and e.description = excluded.description then e.submitted_at else clock_timestamp() end;
  perform private.business_audit(v_l.organisation_id, 'listing_edits', p_listing::text,
    jsonb_build_object('event', 'text_proposed'));
end $$;

create function private.withdraw_listing_text(p_listing uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_l public.listings := private.listing_to_edit(p_listing, array['live']);
begin
  delete from public.listing_edits where listing_public_id = p_listing;
  if found then
    perform private.business_audit(v_l.organisation_id, 'listing_edits', p_listing::text,
      jsonb_build_object('event', 'text_withdrawn'));
  end if;
end $$;

-- p_submitted_at is the version the admin read, so words changed since then
-- are never approved unseen.
create function private.admin_decide_listing_text(p_listing uuid, p_submitted_at timestamptz, p_approve boolean, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_l public.listings; v_e public.listing_edits; v_reason text;
begin
  perform private.require_admin(); -- on the list, and at aal2
  if p_approve is null then perform private.bad_input(); end if;
  -- Listing first, then its edit: the same order as the business's own calls.
  select * into v_l from public.listings where public_id = p_listing for update;
  if not found then perform private.bad_input(); end if;
  select * into v_e from public.listing_edits where listing_public_id = p_listing for update;
  if not found or v_e.status <> 'waiting' or v_l.status <> 'live'
     or v_e.submitted_at is distinct from p_submitted_at then
    raise exception 'edit_changed' using errcode = 'P0001';
  end if;
  if p_approve then
    update public.listings set display_name = v_e.display_name, description = v_e.description
      where public_id = p_listing;
    delete from public.listing_edits where listing_public_id = p_listing;
  else
    v_reason := private.clean_text(p_reason, 5, 500);
    update public.listing_edits set status = 'returned', reason = v_reason where listing_public_id = p_listing;
  end if;
  perform private.business_audit(v_l.organisation_id, 'listing_edits', p_listing::text,
    jsonb_strip_nulls(jsonb_build_object('event', case when p_approve then 'text_approved' else 'text_returned' end,
      'reason', v_reason)));
  perform private.want_decision_mail(gen_random_uuid(),
    case when p_approve then 'text_approved' else 'text_returned' end,
    p_listing, v_l.organisation_id, null, null, v_reason);
end $$;

-- The first is the main service, as in the application.
create function private.set_listing_services(p_listing uuid, p_services text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare v_l public.listings := private.listing_to_edit(p_listing, array['live','draft']);
begin
  if p_services is null or cardinality(p_services) not between 1 and 8 or array_position(p_services, null) is not null
     or cardinality(p_services) <> (select count(distinct s) from unnest(p_services) s)
     or exists (select from unnest(p_services) s where not exists (select from public.services x where x.slug = s)) then
    perform private.bad_input();
  end if;
  if p_services = (select array_agg(s.service_slug order by s.position) from public.listing_services s
      where s.listing_public_id = p_listing) then return; end if;
  delete from public.listing_services where listing_public_id = p_listing;
  insert into public.listing_services(listing_public_id, organisation_id, service_slug, position)
    select p_listing, v_l.organisation_id, s, n - 1 from unnest(p_services) with ordinality as t(s, n);
end $$;

-- No pin keeps the one on file. How they work (visit, mobile, both) stays.
create function private.set_listing_place(p_listing uuid, p_metro text, p_address text,
  p_lat double precision, p_lng double precision, p_source text, p_radius_km integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_l public.listings := private.listing_to_edit(p_listing, array['live','draft']);
  v_metro text; v_address text; v_source uuid; v_moved boolean := false;
begin
  v_metro := private.clean_text(p_metro, 2, 120);
  -- The metro goes into the public page and address, so only the app's list
  -- (METROS in onboarding/draft.ts) or the one already on file.
  if v_metro <> v_l.metro and not v_metro = any (array['Johannesburg','Pretoria / Tshwane','Cape Town','Durban / eThekwini','Gqeberha / Nelson Mandela Bay','East London / Buffalo City','Bloemfontein / Mangaung','Ekurhuleni','Gauteng','Western Cape','KwaZulu-Natal','Eastern Cape','Free State','Limpopo','Mpumalanga','North West','Northern Cape']) then
    perform private.bad_input();
  end if;
  if (p_lat is null) <> (p_lng is null) or (p_lat is null) <> (p_source is null)
     or (p_lat is not null and (not (p_lat between -35 and -22) or not (p_lng between 16 and 33)
       or p_source not in ('tap','device')))
     or (v_l.mode = 'mobile') <> (p_address is null)
     or (v_l.mode = 'fixed') <> (p_radius_km is null)
     or (p_radius_km is not null and not (p_radius_km between 1 and 100)) then
    perform private.bad_input();
  end if;
  if p_lat is not null then
    insert into public.coordinate_sources(organisation_id, source_kind, licence_note)
      values (v_l.organisation_id, 'provider_supplied', case p_source
        when 'tap' then 'Pin tapped by the provider on the map when changing their place; no geocoding result stored'
        else 'Device location shared by the provider when changing their place; no geocoding result stored' end)
      returning id into v_source;
  end if;
  if v_l.mode in ('fixed','both') then
    v_address := private.clean_text(p_address, 5, 300);
    select b.public_address <> v_address or (p_lat is not null
        and (b.public_latitude, b.public_longitude) is distinct from (p_lat, p_lng))
      into v_moved from public.branches b where b.public_id = v_l.branch_public_id for update;
    update public.branches set public_address = v_address,
      public_latitude = coalesce(p_lat, public_latitude), public_longitude = coalesce(p_lng, public_longitude),
      coordinate_source_id = coalesce(v_source, coordinate_source_id)
      where public_id = v_l.branch_public_id;
  end if;
  if v_l.mode in ('mobile','both') then
    update public.service_areas set radius_km = p_radius_km,
      centre_latitude = coalesce(p_lat, centre_latitude), centre_longitude = coalesce(p_lng, centre_longitude),
      coordinate_source_id = coalesce(v_source, coordinate_source_id)
      where listing_public_id = p_listing;
  end if;
  update public.listings set metro = v_metro where public_id = p_listing and metro <> v_metro;
  -- Nobody visited the new premises, so that label goes until somebody does.
  if v_moved then
    update public.verifications v set revoked_at = now()
      from public.listings l where l.public_id = v.listing_public_id
        and l.branch_public_id = v_l.branch_public_id
        and v.method = 'premises_visited' and v.revoked_at is null;
  end if;
end $$;

-- A listing that stops being live has no words waiting: a draft is edited
-- through "send for review again".
create function private.drop_listing_edit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.listing_edits where listing_public_id = new.public_id;
  return null;
end $$;
create trigger listings_drop_edit after update of status on public.listings
  for each row when (old.status = 'live' and new.status <> 'live') execute function private.drop_listing_edit();

-- ===== Wrappers =============================================================
create function public.propose_listing_text(p_listing uuid, p_display_name text, p_description text) returns void
language sql security invoker set search_path = '' as $$ select private.propose_listing_text(p_listing, p_display_name, p_description) $$;
create function public.withdraw_listing_text(p_listing uuid) returns void
language sql security invoker set search_path = '' as $$ select private.withdraw_listing_text(p_listing) $$;
create function public.admin_decide_listing_text(p_listing uuid, p_submitted_at timestamptz, p_approve boolean, p_reason text) returns void
language sql security invoker set search_path = '' as $$ select private.admin_decide_listing_text(p_listing, p_submitted_at, p_approve, p_reason) $$;
create function public.set_listing_services(p_listing uuid, p_services text[]) returns void
language sql security invoker set search_path = '' as $$ select private.set_listing_services(p_listing, p_services) $$;
create function public.set_listing_place(p_listing uuid, p_metro text, p_address text,
  p_lat double precision, p_lng double precision, p_source text, p_radius_km integer) returns void
language sql security invoker set search_path = '' as $$ select private.set_listing_place(p_listing, p_metro, p_address, p_lat, p_lng, p_source, p_radius_km) $$;

revoke all on function private.listing_to_edit(uuid,text[]), private.drop_listing_edit(),
  private.propose_listing_text(uuid,text,text), private.withdraw_listing_text(uuid),
  private.admin_decide_listing_text(uuid,timestamptz,boolean,text), private.set_listing_services(uuid,text[]),
  private.set_listing_place(uuid,text,text,double precision,double precision,text,integer),
  public.propose_listing_text(uuid,text,text), public.withdraw_listing_text(uuid),
  public.admin_decide_listing_text(uuid,timestamptz,boolean,text), public.set_listing_services(uuid,text[]),
  public.set_listing_place(uuid,text,text,double precision,double precision,text,integer)
  from public, anon, authenticated, service_role;
grant execute on function private.propose_listing_text(uuid,text,text), private.withdraw_listing_text(uuid),
  private.admin_decide_listing_text(uuid,timestamptz,boolean,text), private.set_listing_services(uuid,text[]),
  private.set_listing_place(uuid,text,text,double precision,double precision,text,integer),
  public.propose_listing_text(uuid,text,text), public.withdraw_listing_text(uuid),
  public.admin_decide_listing_text(uuid,timestamptz,boolean,text), public.set_listing_services(uuid,text[]),
  public.set_listing_place(uuid,text,text,double precision,double precision,text,integer)
  to authenticated;

-- ===== Emails (C1) learn the two outcomes ===================================
alter table private.decision_mail drop constraint decision_mail_event_check;
alter table private.decision_mail add constraint decision_mail_event_check check (event in
  ('application_approved','application_returned','text_approved','text_returned',
   'review_hidden','review_kept','review_restored'));
alter table private.decision_mail drop constraint decision_mail_check;
alter table private.decision_mail add constraint decision_mail_check
  check ((review_id is null) = (event not like 'review\_%'));
-- What to send now, checked again because things may have changed since. At
-- most 20 of the day's 100 sends; the rest wait, up to 6 days.
create or replace function private.decision_mail_due(p_limit integer)
returns table (id uuid, event text, side text, listing_public_id uuid, business text, reason text, email text)
language plpgsql volatile security definer set search_path = '' as $$
declare v_room integer;
begin
  if p_limit is null or p_limit not between 1 and 20 then perform private.bad_input(); end if;
  -- Old news, and decisions that a later one has overtaken.
  delete from private.decision_mail d where d.id in (
    select o.id from private.decision_mail o
    join public.listings l on l.public_id = o.listing_public_id
    left join public.reviews r on r.id = o.review_id
    where o.wanted_at <= now() - interval '6 days'
      or not case o.event
        when 'application_approved' then l.status = 'live'
        when 'application_returned' then l.status = 'draft'
        when 'text_approved' then l.status = 'live'
        when 'text_returned' then l.status = 'live'
        when 'review_hidden' then r.status = 'hidden'
        else r.status = 'visible' end
    for update of o skip locked);
  select 20 - count(*) into v_room from private.mail_outbox q
    where q.template = 'decision' and greatest(q.created_at, q.first_attempt_at) > now() - interval '24 hours';
  if v_room <= 0 then return; end if;
  return query
    select d.id, d.event, case when r.author_id = u.id then 'author' else 'business' end,
      l.public_id, l.display_name, d.reason, u.email::text
    from private.decision_mail d
    join public.listings l on l.public_id = d.listing_public_id
    left join public.reviews r on r.id = d.review_id
    join auth.users u on u.id = d.recipient_user_id
    where u.email is not null and u.email_confirmed_at is not null and u.deleted_at is null
      and (u.banned_until is null or u.banned_until <= now())
      and not exists (select from private.account_closures c where c.user_id = u.id)
      and (r.author_id = u.id or exists (select from public.memberships m
        where m.organisation_id = l.organisation_id and m.user_id = u.id
          and m.status = 'active' and m.role in ('owner','manager')))
    order by d.wanted_at, d.id limit least(p_limit, v_room);
end $$;
