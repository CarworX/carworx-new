-- Plan step C1: email the people a decision is about. Same shape as
-- enquiry_mail: the web request only notes who should hear; the mail job
-- reads the address and queues the email, so no web role ever sees one.
create table private.decision_mail (
  id uuid primary key default gen_random_uuid(),
  -- The one decision this is about; a person hears about it at most once.
  decision_id uuid not null,
  event text not null check (event in ('application_approved','application_returned',
    'review_hidden','review_kept','review_restored')),
  listing_public_id uuid not null references public.listings(public_id) on delete cascade,
  review_id uuid references public.reviews(id) on delete cascade,
  recipient_user_id uuid not null references auth.users(id) on delete cascade,
  -- The admin's reason, which the screen says is passed on.
  reason text check (char_length(reason) <= 500),
  wanted_at timestamptz not null default now(),
  unique (decision_id, recipient_user_id),
  check ((review_id is null) = (event like 'application\_%'))
);
comment on table private.decision_mail is
  'Decisions still to be emailed. A row is deleted once queued or after 6 days. No address.';
create index decision_mail_wanted on private.decision_mail(wanted_at);
create index decision_mail_recipient on private.decision_mail(recipient_user_id);
create index decision_mail_listing on private.decision_mail(listing_public_id);
create index decision_mail_review on private.decision_mail(review_id) where review_id is not null;
alter table private.decision_mail enable row level security;
revoke all on private.decision_mail from public, anon, authenticated, service_role, forms_server, mail_server, mail_producer;

create function private.want_decision_mail(p_decision uuid, p_event text, p_listing uuid,
  p_org uuid, p_review uuid, p_author uuid, p_reason text) returns void
language sql volatile security definer set search_path = '' as $$
  -- A newer decision on the same thing replaces any not yet queued.
  delete from private.decision_mail d where d.listing_public_id = p_listing
    and d.review_id is not distinct from p_review and d.decision_id <> p_decision;
  insert into private.decision_mail(decision_id, event, listing_public_id, review_id, recipient_user_id, reason)
    select p_decision, p_event, p_listing, p_review, r.user_id, p_reason from (
      select p_author as user_id where p_author is not null
      union
      select m.user_id from public.memberships m where m.organisation_id = p_org
        and m.status = 'active' and m.role in ('owner','manager')) r
  on conflict (decision_id, recipient_user_id) do nothing;
$$;

create function private.note_application_mail() returns trigger
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.want_decision_mail(new.id,
    case new.decision when 'approved' then 'application_approved' else 'application_returned' end,
    new.listing_public_id, new.organisation_id, null, null,
    -- An approval's note is for the record, not for the business.
    case when new.decision = 'rejected' then new.reason end);
  return null;
end $$;
create trigger listing_decisions_mail after insert on public.listing_decisions
  for each row when (new.decision in ('approved','rejected'))
  execute function private.note_application_mail();

-- As in 20261126040000, plus the email. Repeating a decision that changes
-- nothing (a double click, two admins) tells nobody twice.
create or replace function private.admin_moderate_review(p_id uuid, p_decision text, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_reason text; v_r public.reviews; v_changed boolean;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not private.is_platform_admin() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('hide','restore','dismiss') then perform private.bad_input(); end if;
  v_reason := private.clean_multiline(p_reason, 10, 500);
  if p_decision = 'hide' and (
    v_reason !~ '[[:alpha:]]' or
    lower(v_reason) ~ '(^|[^[:alpha:]])(rating|stars?|score|negative review|bad review)([^[:alpha:]]|$)' or
    lower(v_reason) ~ '^(other|general|unspecified|not applicable|policy (violation|breach)|inappropriate|moderation|no reason)[[:punct:][:space:]]*$'
  ) then perform private.bad_input(); end if;
  select * into v_r from public.reviews r where r.id = p_id for update;
  if not found then perform private.bad_input(); end if;
  if p_decision in ('hide','restore') then
    update public.reviews set status = case when p_decision = 'hide' then 'hidden' else 'visible' end,
      hidden_reason = case when p_decision = 'hide' then v_reason end where id = p_id;
  end if;
  update public.review_reports set resolved_at = now() where review_id = p_id and resolved_at is null;
  v_changed := case p_decision when 'dismiss' then found and v_r.status = 'visible'
    when 'hide' then v_r.status = 'visible' else v_r.status = 'hidden' end;
  insert into public.audit_log(actor_id, organisation_id, action, target_table, target_id, details)
    values (auth.uid(), v_r.organisation_id, 'update', 'reviews', p_id::text,
      jsonb_build_object('decision', p_decision, 'reason', v_reason, 'previous_status', v_r.status));
  if v_changed then
    perform private.want_decision_mail(gen_random_uuid(),
      case p_decision when 'hide' then 'review_hidden' when 'restore' then 'review_restored' else 'review_kept' end,
      v_r.listing_public_id, v_r.organisation_id, p_id, v_r.author_id, v_reason);
  end if;
end $$;

-- What to send now, checked again because things may have changed since. At
-- most 20 of the day's 100 sends; the rest wait, up to 6 days.
create function private.decision_mail_due(p_limit integer)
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

-- Queues one, or with no envelope drops one the sending policy refuses. The
-- row goes in the same transaction, so overlapping runs can't send twice.
create function private.queue_decision_mail(
  p_id uuid, p_recipient_hash text, p_envelope text, p_expires_at timestamptz
) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  delete from private.decision_mail d where d.id = p_id;
  if not found or p_envelope is null then return false; end if;
  begin
    perform private.enqueue_mail('decision/' || p_id::text, 'decision', p_recipient_hash, p_envelope, p_expires_at);
  exception when raise_exception then
    -- The address bounced or complained before: drop it, like any other email.
    if sqlerrm <> 'mail_suppressed' then raise; end if;
    return false;
  end;
  return true;
end $$;

revoke all on function private.want_decision_mail(uuid,text,uuid,uuid,uuid,uuid,text), private.note_application_mail(),
  private.decision_mail_due(integer), private.queue_decision_mail(uuid,text,text,timestamptz)
  from public, anon, authenticated, service_role, forms_server, mail_producer;
grant execute on function private.decision_mail_due(integer),
  private.queue_decision_mail(uuid,text,text,timestamptz) to mail_server;

-- The outbox learns the new template; the rest of enqueue_mail is unchanged.
alter table private.mail_outbox drop constraint mail_outbox_template_check;
alter table private.mail_outbox add constraint mail_outbox_template_check
  check (template in ('invite','security_code','auth_signup','auth_recovery','security_alert','account_deleted','enquiry','decision'));
create or replace function private.enqueue_mail(p_key text, p_template text, p_recipient_hash text,
  p_encrypted_payload text, p_expires_at timestamptz) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(172908, 1);
  if p_key is null or p_key !~ '^[a-z0-9_/-]{1,160}$'
    or p_template is null or p_template not in ('invite','security_code','auth_signup','auth_recovery','security_alert','account_deleted','enquiry','decision')
    or p_recipient_hash is null or p_recipient_hash !~ '^[a-f0-9]{64}$'
    or p_encrypted_payload is null or length(p_encrypted_payload) not between 50 and 8192
    or p_encrypted_payload !~ '^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+$'
    or p_expires_at is null or p_expires_at <= now()
    or p_expires_at > now() + (case when p_template in ('security_code','auth_signup','auth_recovery') then interval '10 minutes' when p_template in ('security_alert','enquiry') then interval '1 day' else interval '7 days' end)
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
