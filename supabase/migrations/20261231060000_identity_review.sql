-- Plan steps A1 and A4: what a person sees about their ID check, what an admin
-- sees and may do, and an email when the check is decided. Additive: the older
-- Worker keeps working (my_identity_status only gains columns at the end, and
-- admin_identity_queue stays).

-- A person who used all three tries waits 30 days, unless an admin unlocks them.
alter table private.identity_checks
  add column unlocked_at timestamptz,
  add column unlocked_by uuid;

-- A fresh cycle of tries begins when an approval expires or an admin unlocks.
create or replace function private.identity_cycle_start(p_user uuid) returns timestamptz
language sql stable set search_path = '' as $$
  select greatest(
    coalesce(max(updated_at) filter (where status = 'expired' and decided_by is not null), '-infinity'::timestamptz),
    coalesce(max(unlocked_at), '-infinity'::timestamptz))
  from private.identity_checks
  where user_id = p_user
$$;

-- What a person quotes to support. Derived, so there is nothing more to store.
create function private.identity_reference(p_id uuid, p_created timestamptz) returns text
language sql stable set search_path = '' as $$
  select 'VR-' || to_char(p_created at time zone 'Africa/Johannesburg', 'YYMM') || '-' || upper(left(p_id::text, 8))
$$;

create function private.identity_tries_used(p_user uuid) returns integer
language sql stable set search_path = '' as $$
  select count(*)::integer from private.identity_checks
  where user_id = p_user
    and created_at > greatest(private.identity_cycle_start(p_user), now() - interval '30 days')
$$;

drop function public.my_identity_status();
drop function private.my_identity_status();
create function private.my_identity_status()
returns table(state text, reason text, attempt smallint, tries_left integer, decided_at timestamptz,
  note text, id_last4 text, reference text, started_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select case
    when c.status = 'approved' then 'approved'
    when c.status = 'in_review' then 'in_review'
    when c.status in ('not_started','in_progress') and c.created_at > now() - interval '24 hours' then 'checking'
    when u.used >= 3 then 'locked'
    when c.status = 'declined' then 'declined'
    else 'none' end,
    c.decline_reason, coalesce(c.attempt, 0::smallint), greatest(0, 3 - u.used), c.decided_at,
    -- The admin's form says "Decline and tell them why". An approval's note stays inside.
    case when c.status = 'declined' and c.decided_by = 'admin' then c.admin_reason end,
    case when c.status = 'approved' then c.id_last4::text end,
    private.identity_reference(c.id, c.created_at), c.created_at
  from (select private.identity_tries_used(auth.uid()) as used) u
  left join lateral (
    select i.* from private.identity_checks i where i.user_id = auth.uid()
      and (i.status = 'approved' or i.created_at > private.identity_cycle_start(auth.uid()))
    order by (i.status = 'approved') desc, i.created_at desc, i.attempt desc, i.id desc limit 1
  ) c on true
$$;
create function public.my_identity_status()
returns table(state text, reason text, attempt smallint, tries_left integer, decided_at timestamptz,
  note text, id_last4 text, reference text, started_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  select * from private.my_identity_status()
$$;

-- True when a person used every try and nothing is open or approved.
create function private.identity_locked(p_user uuid) returns boolean
language sql stable set search_path = '' as $$
  select private.identity_tries_used(p_user) >= 3
    and not exists (select from private.identity_checks i where i.user_id = p_user
      and (i.status = 'approved'
        or (i.status = 'in_review' and i.created_at > private.identity_cycle_start(p_user))
        or (i.status in ('not_started','in_progress') and i.created_at > now() - interval '24 hours')))
$$;

-- The admin's Declined list also holds people locked out by checks they never
-- finished: without that, nobody could find them to unlock.
create function private.identity_needs_unlock(p_check private.identity_checks) returns boolean
language sql stable set search_path = '' as $$
  select p_check.status in ('not_started','in_progress','expired','abandoned')
    and p_check.created_at > now() - interval '30 days'
    and not exists (select from private.identity_checks n
      where n.user_id = p_check.user_id and n.created_at > p_check.created_at)
    and private.identity_locked(p_check.user_id)
$$;

-- One check, or a status. In review: oldest first, because they wait. Decided:
-- newest first. A person's email shows here so the admin can compare names.
create function private.admin_identity_checks(p_status text, p_id uuid)
returns table(id uuid, user_id uuid, status text, id_last4 text, attempt smallint, reference text,
  account_name text, email text, provider_session_id text, decline_reason text, note text,
  decided_by text, locked boolean, created_at timestamptz, decided_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_identity_admin();
  if (p_id is null) = (p_status is null)
    or p_status not in ('in_review','approved','declined')
  then raise exception 'invalid_input' using errcode = '22023'; end if;
  return query
    select i.id, i.user_id, i.status, i.id_last4::text, i.attempt,
      private.identity_reference(i.id, i.created_at), p.display_name, u.email::text,
      i.provider_session_id, i.decline_reason, i.admin_reason, i.decided_by,
      private.identity_locked(i.user_id), i.created_at, i.decided_at
    from private.identity_checks i
    join auth.users u on u.id = i.user_id
    left join public.profiles p on p.id = i.user_id
    where case when p_id is not null then i.id = p_id
      else i.status = p_status or (p_status = 'declined' and private.identity_needs_unlock(i)) end
    order by case when p_status = 'in_review' then i.created_at end,
      coalesce(i.decided_at, i.created_at) desc, i.id
    limit 50;
end $$;
create function public.admin_identity_checks(p_status text default null, p_id uuid default null)
returns table(id uuid, user_id uuid, status text, id_last4 text, attempt smallint, reference text,
  account_name text, email text, provider_session_id text, decline_reason text, note text,
  decided_by text, locked boolean, created_at timestamptz, decided_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  select * from private.admin_identity_checks(p_status, p_id)
$$;

create function private.admin_identity_counts()
returns table(in_review integer, approved integer, declined integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_identity_admin();
  return query select (count(*) filter (where i.status = 'in_review'))::integer,
      (count(*) filter (where i.status = 'approved'))::integer,
      (count(*) filter (where i.status = 'declined' or private.identity_needs_unlock(i)))::integer
    from private.identity_checks i;
end $$;
create function public.admin_identity_counts()
returns table(in_review integer, approved integer, declined integer)
language sql stable security invoker set search_path = '' as $$
  select * from private.admin_identity_counts()
$$;

-- Three fresh tries for somebody who is locked out. Every unlock is audited.
create function private.admin_unlock_identity(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  perform private.require_identity_admin();
  if p_reason is null or length(btrim(p_reason)) not between 3 and 240
  then raise exception 'invalid_identity_decision' using errcode = '22023'; end if;
  select i.user_id into v_user from private.identity_checks i where i.id = p_id;
  -- The same lock as starting a check, so an unlock and a start can't cross.
  if v_user is not null then
    perform pg_advisory_xact_lock(172911, hashtext(v_user::text));
    perform from private.identity_checks i where i.id = p_id for update;
  end if;
  if v_user is null or not private.identity_locked(v_user)
  then raise exception 'identity_not_locked' using errcode = 'P0001'; end if;
  update private.identity_checks
    set unlocked_at = clock_timestamp(), unlocked_by = auth.uid() where id = p_id;
  insert into public.audit_log (actor_id, action, target_table, target_id, details)
    values (auth.uid(), 'update', 'identity_checks', p_id::text,
      jsonb_build_object('unlocked', true, 'reason', btrim(p_reason)));
end $$;
create function public.admin_unlock_identity(p_id uuid, p_reason text) returns void
language sql security invoker set search_path = '' as $$
  select private.admin_unlock_identity(p_id, p_reason)
$$;

-- ===== The result email =====================================================
-- Like enquiry_mail: the change only notes that somebody should be told, and the
-- mail job reads the address. It never says why, or anything from the ID.
create table private.fines_mail (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event text not null check (event in ('id_approved','id_declined')),
  subject_id uuid not null,
  pending boolean not null default true,
  wanted_at timestamptz not null default now(),
  unique (subject_id, event)
);
comment on table private.fines_mail is
  'Who should get an email about their ID check. No address, reason or ID detail.';
create index fines_mail_pending on private.fines_mail(wanted_at) where pending;
create index fines_mail_user on private.fines_mail(user_id);
alter table private.fines_mail enable row level security;
revoke all on private.fines_mail from public, anon, authenticated, service_role, forms_server, mail_server, mail_producer;

create function private.note_identity_mail() returns trigger
language plpgsql volatile security definer set search_path = '' as $$
begin
  insert into private.fines_mail (user_id, event, subject_id)
    values (new.user_id, 'id_' || new.status, new.id)
    on conflict (subject_id, event) do nothing;
  return null;
end $$;
create trigger identity_checks_mail after update of status on private.identity_checks
  for each row when (new.status in ('approved','declined') and old.status is distinct from new.status)
  execute function private.note_identity_mail();

-- What to send now, checked again because things may have changed since. At most
-- 30 of the day's 100 sends, so these can't hold up sign-in emails.
create function private.fines_mail_due(p_limit integer)
returns table (id uuid, event text, email text)
language plpgsql volatile security definer set search_path = '' as $$
declare v_room integer;
begin
  if p_limit is null or p_limit not between 1 and 20 then perform private.bad_input(); end if;
  update private.fines_mail n set pending = false where n.id in (
    select o.id from private.fines_mail o
    where o.pending and o.wanted_at <= now() - interval '24 hours' for update skip locked);
  select 30 - count(*) into v_room from private.mail_outbox q
    where q.template = 'fines' and greatest(q.created_at, q.first_attempt_at) > now() - interval '24 hours';
  if v_room <= 0 then return; end if;
  return query
    select n.id, n.event, u.email::text
    from private.fines_mail n
    join auth.users u on u.id = n.user_id
    where n.pending
      and u.email is not null and u.email_confirmed_at is not null and u.deleted_at is null
      and (u.banned_until is null or u.banned_until <= now())
      and not exists (select from private.account_closures c where c.user_id = u.id)
      and exists (select from private.identity_checks i
        where i.id = n.subject_id and 'id_' || i.status = n.event)
    order by n.wanted_at, n.id limit least(p_limit, v_room);
end $$;

create function private.queue_fines_mail(
  p_id uuid, p_recipient_hash text, p_envelope text, p_expires_at timestamptz
) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  update private.fines_mail n set pending = false where n.id = p_id and n.pending;
  if not found or p_envelope is null then return false; end if;
  begin
    perform private.enqueue_mail('fines/' || p_id::text, 'fines', p_recipient_hash, p_envelope, p_expires_at);
  exception when raise_exception then
    if sqlerrm <> 'mail_suppressed' then raise; end if;
    return false;
  end;
  return true;
end $$;

-- The outbox learns the new template; the rest of enqueue_mail is unchanged.
alter table private.mail_outbox drop constraint mail_outbox_template_check;
alter table private.mail_outbox add constraint mail_outbox_template_check
  check (template in ('invite','security_code','auth_signup','auth_recovery','security_alert','account_deleted','enquiry','decision','fines'));
create or replace function private.enqueue_mail(p_key text, p_template text, p_recipient_hash text,
  p_encrypted_payload text, p_expires_at timestamptz) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(172908, 1);
  if p_key is null or p_key !~ '^[a-z0-9_/-]{1,160}$'
    or p_template is null or p_template not in ('invite','security_code','auth_signup','auth_recovery','security_alert','account_deleted','enquiry','decision','fines')
    or p_recipient_hash is null or p_recipient_hash !~ '^[a-f0-9]{64}$'
    or p_encrypted_payload is null or length(p_encrypted_payload) not between 50 and 8192
    or p_encrypted_payload !~ '^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+$'
    or p_expires_at is null or p_expires_at <= now()
    or p_expires_at > now() + (case when p_template in ('security_code','auth_signup','auth_recovery') then interval '10 minutes' when p_template in ('security_alert','enquiry','fines') then interval '1 day' else interval '7 days' end)
  then raise exception 'invalid_input' using errcode = '22023'; end if;
  if exists (select from private.mail_outbox where recipient_hash = p_recipient_hash and state in ('bounced','complained'))
  then raise exception 'mail_suppressed' using errcode = 'P0001'; end if;
  insert into private.mail_outbox(logical_key,template,recipient_hash,encrypted_payload,expires_at)
    values (p_key,p_template,p_recipient_hash,p_encrypted_payload,p_expires_at)
    on conflict (logical_key) do nothing returning id into v_id;
  if v_id is null then
    select id into v_id from private.mail_outbox where logical_key = p_key
      and template = p_template and recipient_hash = p_recipient_hash;
    if v_id is null then raise exception 'invalid_input' using errcode = '22023'; end if;
  end if;
  return v_id;
end $$;

revoke all on function private.identity_reference(uuid,timestamptz), private.identity_tries_used(uuid),
  private.identity_locked(uuid), private.identity_needs_unlock(private.identity_checks), private.my_identity_status(), public.my_identity_status(),
  private.admin_identity_checks(text,uuid), public.admin_identity_checks(text,uuid),
  private.admin_identity_counts(), public.admin_identity_counts(),
  private.admin_unlock_identity(uuid,text), public.admin_unlock_identity(uuid,text),
  private.note_identity_mail(), private.fines_mail_due(integer),
  private.queue_fines_mail(uuid,text,text,timestamptz)
  from public, anon, authenticated, service_role, forms_server, mail_producer;
grant execute on function private.my_identity_status(), public.my_identity_status(),
  private.admin_identity_checks(text,uuid), public.admin_identity_checks(text,uuid),
  private.admin_identity_counts(), public.admin_identity_counts(),
  private.admin_unlock_identity(uuid,text), public.admin_unlock_identity(uuid,text) to authenticated;
grant execute on function private.fines_mail_due(integer),
  private.queue_fines_mail(uuid,text,text,timestamptz) to mail_server;
