-- Plan step C4 (D-089): backup codes, an admin reset, and the team's two-step
-- rule. A backup code or a reset only removes authenticator apps. Neither one
-- ever signs anybody in or raises a session to aal2.

-- ===== Backup codes =========================================================
create table private.recovery_codes (
  user_id uuid not null references auth.users(id) on delete cascade,
  -- 80 random bits each, so a plain hash can't be guessed back.
  code_hash bytea not null check (octet_length(code_hash) = 32),
  created_at timestamptz not null default now(),
  primary key (user_id, code_hash)
);
alter table private.recovery_codes enable row level security;
revoke all on private.recovery_codes from public, anon, authenticated, service_role;

-- What the account holder is told by email. One row per event, gone once queued.
create table private.security_notices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event text not null check (event in ('codes_created','code_used','two_step_reset')),
  created_at timestamptz not null default now()
);
create index security_notices_user on private.security_notices(user_id);
alter table private.security_notices enable row level security;
revoke all on private.security_notices from public, anon, authenticated, service_role;

create function private.recovery_code_hash(p_user uuid, p_code text) returns bytea
language sql immutable set search_path = '' as $$
  select extensions.digest(convert_to(p_user::text || '/' ||
    regexp_replace(upper(p_code), '[^A-Z0-9]', '', 'g'), 'UTF8'), 'sha256')
$$;

-- Same per-user lock as the email code and the sign-in receipts.
create function private.lock_account_security(p_user uuid) returns void
language sql volatile set search_path = '' as $$
  select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('carworx_auth/' || p_user::text, 0))
$$;

create function private.security_event(p_user uuid, p_event text, p_details jsonb default '{}') returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  insert into public.audit_log(actor_id, action, target_table, target_id, details)
    values (auth.uid(), 'update', 'two_step', p_user::text, jsonb_build_object('event', p_event) || p_details);
  insert into private.security_notices(user_id, event) values (p_user, p_event);
end $$;

-- Eight new codes, shown once. Needs a session that has just used the app, so a
-- stolen password alone can't make codes. The old ones stop working.
create function private.create_recovery_codes() returns text[]
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid(); v_codes text[] := '{}'; v_code text; v_bytes bytea; i integer;
  v_letters constant text := 'ABCDEFGHJKMNPQRSTVWXYZ0123456789'; -- 32, without I, L, O and U
begin
  if v_uid is null or auth.jwt()->>'aal' is distinct from 'aal2' then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform private.lock_account_security(v_uid);
  -- A reset signs a person out, but their token lasts until it expires.
  if not exists (select from auth.sessions s where s.id::text = auth.jwt()->>'session_id' and s.user_id = v_uid) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if not exists (select from auth.mfa_factors f where f.user_id = v_uid and f.status = 'verified') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  delete from private.recovery_codes where user_id = v_uid;
  for i in 1..8 loop
    v_bytes := extensions.gen_random_bytes(16);
    select string_agg(substr(v_letters, (get_byte(v_bytes, n) & 31) + 1, 1)
        || case when n in (3,7,11) then '-' else '' end, '' order by n)
      into v_code from generate_series(0, 15) n;
    v_codes := v_codes || v_code;
    insert into private.recovery_codes(user_id, code_hash) values (v_uid, private.recovery_code_hash(v_uid, v_code));
  end loop;
  perform private.security_event(v_uid, 'codes_created');
  return v_codes;
end $$;

create function private.recovery_codes_left() returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from private.recovery_codes where user_id = auth.uid()
$$;

-- Off with every authenticator app, every other session and every email proof.
create function private.clear_two_step(p_user uuid, p_keep_session uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  delete from auth.mfa_factors where user_id = p_user;
  delete from private.recovery_codes where user_id = p_user;
  perform private.revoke_mfa_stepups(p_user);
  delete from auth.sessions where user_id = p_user and id is distinct from p_keep_session;
end $$;

-- A code works only within five minutes of a real sign-in on this session. The
-- proof is the `amr` list the Auth server signs into the token: it keeps the
-- time of the password or Google sign-in, also after the token is refreshed.
-- An email link ('otp', 'recovery') doesn't count.
create function private.redeem_recovery_code(p_code text) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid(); v_session text := auth.jwt()->>'session_id'; v_amr jsonb := auth.jwt()->'amr';
  v_now double precision := extract(epoch from clock_timestamp());
begin
  if v_uid is null or v_session is null
     or v_session !~ '^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$'
     or not exists (select from auth.sessions s where s.id = v_session::uuid and s.user_id = v_uid) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if jsonb_typeof(v_amr) is distinct from 'array' or not exists (
    select from jsonb_array_elements(v_amr) e
    where e->>'method' in ('password','oauth') and jsonb_typeof(e->'timestamp') = 'number'
      and (e->>'timestamp')::double precision between v_now - 300 and v_now + 30) then
    raise exception 'sign_in_again' using errcode = 'P0001';
  end if;
  if p_code is null or length(p_code) > 40 then return false; end if;
  perform private.lock_account_security(v_uid);
  delete from private.recovery_codes
    where user_id = v_uid and code_hash = private.recovery_code_hash(v_uid, p_code);
  if not found then return false; end if;
  perform private.clear_two_step(v_uid, v_session::uuid);
  perform private.security_event(v_uid, 'code_used');
  return true;
end $$;

-- ===== Admin reset: no app and no codes left ================================
-- Exact email only. The admin checks who is asking outside the app first.
create function private.admin_find_two_step(p_email text)
returns table (user_id uuid, email text, has_app boolean, codes_left integer, is_admin boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return query
    select u.id, u.email::text,
      exists (select from auth.mfa_factors f where f.user_id = u.id and f.status = 'verified'),
      (select count(*)::integer from private.recovery_codes c where c.user_id = u.id),
      exists (select from private.platform_admins a where a.user_id = u.id)
    from auth.users u
    where lower(u.email) = lower(btrim(p_email)) and u.deleted_at is null
    limit 1;
end $$;

create function private.admin_reset_two_step(p_user uuid, p_reason text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_admin uuid := private.require_admin(); v_reason text;
begin
  -- Never their own: another admin has to look.
  if p_user is null or p_user = v_admin then raise exception 'not_allowed' using errcode = '42501'; end if;
  v_reason := private.clean_text(p_reason, 5, 500);
  perform private.lock_account_security(p_user);
  if not exists (select from auth.mfa_factors f where f.user_id = p_user and f.status = 'verified') then
    perform private.bad_input();
  end if;
  perform private.clear_two_step(p_user, null);
  perform private.security_event(p_user, 'two_step_reset', jsonb_build_object('reason', v_reason));
end $$;

-- ===== Emails about it ======================================================
create function private.security_notices_due(p_limit integer) returns table (id uuid, event text, email text)
language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_limit is null or p_limit not between 1 and 20 then perform private.bad_input(); end if;
  delete from private.security_notices n where n.created_at <= now() - interval '1 day';
  return query select n.id, n.event, u.email::text
    from private.security_notices n join auth.users u on u.id = n.user_id
    where u.email is not null and u.deleted_at is null
    order by n.created_at, n.id limit p_limit;
end $$;
create function private.queue_security_notice(p_id uuid, p_recipient_hash text, p_envelope text, p_expires_at timestamptz)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
begin
  delete from private.security_notices n where n.id = p_id;
  if not found or p_envelope is null then return false; end if;
  begin
    perform private.enqueue_mail('security/' || p_id::text, 'security_alert', p_recipient_hash, p_envelope, p_expires_at);
  exception when raise_exception then
    if sqlerrm <> 'mail_suppressed' then raise; end if;
    return false;
  end;
  return true;
end $$;

-- ===== The team's rule ======================================================
-- Which of my businesses ask me for two-step sign-in, so I can't turn it off.
create function private.my_two_step_rules() returns table (organisation_id uuid, name text)
language sql stable security definer set search_path = '' as $$
  select o.id, o.name from public.memberships m join public.organisations o on o.id = m.organisation_id
  where m.user_id = auth.uid() and m.status = 'active' and m.role <> 'owner'
    and (o.team_mfa_policy = 'everyone' or (o.team_mfa_policy = 'managers' and m.role = 'manager'))
  order by o.name, o.id
$$;

create function public.create_recovery_codes() returns text[]
language sql volatile security invoker set search_path = '' as $$ select private.create_recovery_codes() $$;
create function public.recovery_codes_left() returns integer
language sql stable security invoker set search_path = '' as $$ select private.recovery_codes_left() $$;
create function public.redeem_recovery_code(p_code text) returns boolean
language sql volatile security invoker set search_path = '' as $$ select private.redeem_recovery_code(p_code) $$;
create function public.admin_find_two_step(p_email text)
returns table (user_id uuid, email text, has_app boolean, codes_left integer, is_admin boolean)
language sql stable security invoker set search_path = '' as $$ select * from private.admin_find_two_step(p_email) $$;
create function public.admin_reset_two_step(p_user uuid, p_reason text) returns void
language sql volatile security invoker set search_path = '' as $$ select private.admin_reset_two_step(p_user, p_reason) $$;
create function public.my_two_step_rules() returns table (organisation_id uuid, name text)
language sql stable security invoker set search_path = '' as $$ select * from private.my_two_step_rules() $$;

revoke all on function private.recovery_code_hash(uuid,text), private.lock_account_security(uuid),
  private.security_event(uuid,text,jsonb), private.clear_two_step(uuid,uuid),
  private.create_recovery_codes(), private.recovery_codes_left(), private.redeem_recovery_code(text),
  private.admin_find_two_step(text), private.admin_reset_two_step(uuid,text), private.my_two_step_rules(),
  private.security_notices_due(integer), private.queue_security_notice(uuid,text,text,timestamptz),
  public.create_recovery_codes(), public.recovery_codes_left(), public.redeem_recovery_code(text),
  public.admin_find_two_step(text), public.admin_reset_two_step(uuid,text), public.my_two_step_rules()
  from public, anon, authenticated, service_role;
grant execute on function private.create_recovery_codes(), private.recovery_codes_left(),
  private.redeem_recovery_code(text), private.admin_find_two_step(text),
  private.admin_reset_two_step(uuid,text), private.my_two_step_rules(),
  public.create_recovery_codes(), public.recovery_codes_left(), public.redeem_recovery_code(text),
  public.admin_find_two_step(text), public.admin_reset_two_step(uuid,text), public.my_two_step_rules()
  to authenticated;
grant execute on function private.security_notices_due(integer),
  private.queue_security_notice(uuid,text,text,timestamptz) to mail_server;

-- Cover photos were added after the rule's other tables.
create policy org_mfa_member_guard on public.listing_covers as restrictive for all to authenticated
  using ((not (select private.is_org_member(organisation_id))) or (select private.org_mfa_satisfied(organisation_id)))
  with check ((not (select private.is_org_member(organisation_id))) or (select private.org_mfa_satisfied(organisation_id)));

-- These came after the rule too, or the rule couldn't be switched on yet. Each
-- body is unchanged but for one added line, require_org_mfa. In
-- set_team_settings the "not yet available" stop is gone instead.
create or replace function private.closed_listings(p_org uuid)
 RETURNS TABLE(listing_public_id uuid, closed_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null or p_org is null or not private.is_org_member(p_org) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform private.require_org_mfa(p_org);
  return query
    select c.listing_public_id, c.closed_at from private.listing_closures c
      join public.listings l on l.public_id = c.listing_public_id and l.status = 'draft'
    where c.organisation_id = p_org
    order by c.closed_at desc limit 100;
end $function$;

create or replace function private.team_members(p_org uuid)
 RETURNS TABLE(id uuid, user_id uuid, role text, display_name text, created_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null or p_org is null or not private.is_org_member(p_org) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform private.require_org_mfa(p_org);
  return query
    select m.id, m.user_id, m.role, p.display_name, m.created_at
    from public.memberships m
    left join public.profiles p on p.id = m.user_id
    where m.organisation_id = p_org and m.status = 'active'
    order by case m.role when 'owner' then 0 when 'manager' then 1 else 2 end, m.created_at, m.id
    limit 100;
end $function$;

create or replace function private.remove_listing_cover(p_listing uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_org uuid;
begin
  if auth.uid() is null or p_listing is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  select l.organisation_id into v_org from public.listings l where l.public_id = p_listing;
  if not found or not private.has_org_role(v_org, array['owner','manager']) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform private.require_org_mfa(v_org);
  perform from public.organisations where id = v_org for update;
  delete from public.listing_covers where listing_public_id = p_listing;
end $function$;

create or replace function private.revoke_invite(p_invite uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := auth.uid(); v_org uuid; v_i public.invites;
begin
  if v_uid is null or p_invite is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  select i.organisation_id into v_org from public.invites i where i.id = p_invite;
  if not found or not private.has_org_role(v_org, array['owner','manager']) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform private.require_org_mfa(v_org);
  perform from public.organisations where id = v_org for update;
  select * into v_i from public.invites where id = p_invite for update;
  if not found or not (private.has_org_role(v_org, array['owner'])
                       or (v_i.role = 'staff' and private.has_org_role(v_org, array['manager']))) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_i.used_at is not null then raise exception 'invite_invalid' using errcode = 'P0001'; end if;
  delete from public.invites where id = v_i.id;
end $function$;

create or replace function private.set_listing_cover(p_listing uuid, p_key text, p_type text, p_bytes integer, p_width integer, p_height integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := auth.uid(); v_org uuid;
begin
  if v_uid is null or p_listing is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  select l.organisation_id into v_org from public.listings l where l.public_id = p_listing;
  if not found or not private.has_org_role(v_org, array['owner','manager']) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform private.require_org_mfa(v_org);
  if p_key is null or p_key !~ '^covers/[0-9a-f]{32}\.(jpg|png|webp)$'
     or p_type is null or p_type not in ('image/jpeg','image/png','image/webp')
     or (p_type = 'image/jpeg') <> (p_key like '%.jpg')
     or (p_type = 'image/png') <> (p_key like '%.png')
     or p_bytes is null or p_bytes not between 1 and 5242880
     or p_width is null or p_width not between 1 and 6000
     or p_height is null or p_height not between 1 and 6000
     or p_width::bigint * p_height > 40000000 then
    perform private.bad_input();
  end if;
  perform from public.organisations where id = v_org for update;
  if not private.has_org_role(v_org, array['owner','manager']) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  -- A retired key (queued for deletion) never becomes a cover again: the
  -- retention run would delete the live file (Codex review on #146).
  if exists (select from private.media_deletions d where d.object_key = p_key) then
    perform private.bad_input();
  end if;
  insert into public.listing_covers(listing_public_id, organisation_id, object_key, content_type, bytes, width, height, uploaded_by)
    values (p_listing, v_org, p_key, p_type, p_bytes, p_width, p_height, v_uid)
  on conflict (listing_public_id) do update set object_key = excluded.object_key,
    content_type = excluded.content_type, bytes = excluded.bytes, width = excluded.width,
    height = excluded.height, uploaded_by = excluded.uploaded_by, uploaded_at = now();
end $function$;

create or replace function private.set_listing_hours(p_listing uuid, p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_org uuid; v jsonb;
begin
  if auth.uid() is null or p_listing is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  select l.organisation_id into v_org from public.listings l where l.public_id = p_listing for update;
  -- An unknown listing and someone else's listing fail the same way.
  if not found or not private.has_org_role(v_org, array['owner','manager']) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform private.require_org_mfa(v_org);
  v := private.clean_hours(p);
  delete from public.listing_hours h
    where h.listing_public_id = p_listing
      and not exists (select from jsonb_array_elements(v) e where (e->>'day')::smallint = h.day);
  insert into public.listing_hours(listing_public_id, organisation_id, day, opens, closes)
    select p_listing, v_org, (e->>'day')::smallint, (e->>'opens')::time, (e->>'closes')::time
    from jsonb_array_elements(v) e
  on conflict (listing_public_id, day) do update
    set opens = excluded.opens, closes = excluded.closes
    where (public.listing_hours.opens, public.listing_hours.closes)
      is distinct from (excluded.opens, excluded.closes);
end $function$;

create or replace function private.set_member_role(p_membership uuid, p_role text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := auth.uid(); v_org uuid; v_m public.memberships;
begin
  if v_uid is null or p_membership is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_role is null or p_role not in ('manager','staff') then perform private.bad_input(); end if;
  select m.organisation_id into v_org from public.memberships m where m.id = p_membership;
  if not found or not private.has_org_role(v_org, array['owner']) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform private.require_org_mfa(v_org);
  perform from public.organisations where id = v_org for update;
  select * into v_m from public.memberships where id = p_membership and status = 'active' for update;
  -- Re-read after the lock: the caller may have lost ownership meanwhile.
  if not found or not private.has_org_role(v_org, array['owner']) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_m.role = p_role then return; end if;
  if v_m.role = 'owner' and not exists (select from public.memberships m
      where m.organisation_id = v_org and m.id <> v_m.id and m.role = 'owner' and m.status = 'active') then
    raise exception 'last_owner' using errcode = 'P0001';
  end if;
  update public.memberships set role = p_role where id = v_m.id;
end $function$;

create or replace function private.set_team_settings(p_org uuid, p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := auth.uid(); v_owner boolean; k text; v public.organisations;
begin
  if v_uid is null or p_org is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then perform private.bad_input(); end if;
  select * into v from public.organisations where id = p_org for update;
  v_owner := private.has_org_role(p_org, array['owner']);
  if not found or not (v_owner or private.has_org_role(p_org, array['manager'])) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform private.require_org_mfa(p_org);
  for k in select jsonb_object_keys(p) loop
    if k not in ('team_size_band','trading_since','assign_mode','offer_anyone','staff_contact_visibility','team_mfa_policy') then
      perform private.bad_input();
    end if;
    if not v_owner and k not in ('assign_mode','offer_anyone') then
      raise exception 'not_allowed' using errcode = '42501';
    end if;
  end loop;
  if p ? 'team_size_band' then
    if p->'team_size_band' <> 'null' and coalesce(p->>'team_size_band', '') not in ('solo','2-5','6-15','16+') then perform private.bad_input(); end if;
    v.team_size_band := p->>'team_size_band';
  end if;
  if p ? 'trading_since' then
    if p->'trading_since' <> 'null' and coalesce(p->>'trading_since', '') !~ '^(19|20)[0-9]{2}-[0-9]{2}-[0-9]{2}$' then perform private.bad_input(); end if;
    begin
      v.trading_since := (p->>'trading_since')::date;
    exception when others then perform private.bad_input();
    end;
    if v.trading_since > current_date then perform private.bad_input(); end if;
  end if;
  if p ? 'assign_mode' then
    if coalesce(p->>'assign_mode', '') not in ('customer','business') then perform private.bad_input(); end if;
    v.assign_mode := p->>'assign_mode';
  end if;
  if p ? 'offer_anyone' then
    if jsonb_typeof(p->'offer_anyone') <> 'boolean' then perform private.bad_input(); end if;
    v.offer_anyone := (p->>'offer_anyone')::boolean;
  end if;
  if p ? 'staff_contact_visibility' then
    if coalesce(p->>'staff_contact_visibility', '') not in ('phone','first_name','booking_only') then perform private.bad_input(); end if;
    v.staff_contact_visibility := p->>'staff_contact_visibility';
  end if;
  if p ? 'team_mfa_policy' then
    if coalesce(p->>'team_mfa_policy', '') not in ('optional','managers','everyone') then perform private.bad_input(); end if;
    v.team_mfa_policy := p->>'team_mfa_policy';
  end if;
  update public.organisations set team_size_band = v.team_size_band, trading_since = v.trading_since,
    assign_mode = v.assign_mode, offer_anyone = v.offer_anyone,
    staff_contact_visibility = v.staff_contact_visibility, team_mfa_policy = v.team_mfa_policy
  where id = p_org;
end $function$;
