-- D-103 step 4: tell people about enquiries by email. Never the message text:
-- the email names the business and links to the page. The web request only
-- notes that somebody should be told; the mail job, which already holds the
-- encryption key and sending policy, reads the address and queues the email.
-- So no page or form role ever sees a recipient's address.
create table private.enquiry_mail (
  id uuid primary key default gen_random_uuid(),
  enquiry_id uuid not null references public.enquiries(id) on delete cascade,
  recipient_user_id uuid not null references auth.users(id) on delete cascade,
  event text not null check (event in ('sent','new','reply','answer')),
  -- One row per person and event. While one is pending, more messages join it.
  pending boolean not null default true,
  seq integer not null default 1,
  wanted_at timestamptz not null default now(),
  queued_at timestamptz,
  unique (enquiry_id, recipient_user_id, event)
);
comment on table private.enquiry_mail is
  'Who should get an email about an enquiry (D-103). No address and no message text.';
create index enquiry_mail_pending on private.enquiry_mail(wanted_at) where pending;
create index enquiry_mail_recipient on private.enquiry_mail(recipient_user_id);
alter table private.enquiry_mail enable row level security;
revoke all on private.enquiry_mail from public, anon, authenticated, service_role, forms_server, mail_server, mail_producer;

create function private.want_enquiry_mail(p_enquiry uuid, p_org uuid, p_sender uuid, p_event text) returns void
language sql volatile security definer set search_path = '' as $$
  insert into private.enquiry_mail as n (enquiry_id, recipient_user_id, event)
    select p_enquiry, r.user_id, p_event from (
      select p_sender as user_id where p_event in ('sent','reply') and p_sender is not null
      union
      select m.user_id from public.memberships m
        where p_event in ('new','answer') and m.organisation_id = p_org
          and m.status = 'active' and m.role in ('owner','manager')) r
    order by r.user_id
  on conflict (enquiry_id, recipient_user_id, event) do update set
    seq = case when n.pending then n.seq else n.seq + 1 end,
    -- Joining an old one makes it news again, so the expiry can't drop it.
    wanted_at = case when n.pending and n.wanted_at > now() - interval '12 hours'
      then n.wanted_at else now() end,
    pending = true;
$$;

create function private.note_enquiry_mail() returns trigger
language plpgsql volatile security definer set search_path = '' as $$
declare v_e public.enquiries;
begin
  if tg_table_name = 'enquiries' then
    -- Without an account there is nobody to answer in CarworX.
    if new.sender_user_id is not null then
      perform private.want_enquiry_mail(new.id, new.organisation_id, new.sender_user_id, 'sent');
      perform private.want_enquiry_mail(new.id, new.organisation_id, new.sender_user_id, 'new');
    end if;
  else
    select e.* into v_e from public.enquiries e where e.id = new.enquiry_id;
    perform private.want_enquiry_mail(v_e.id, v_e.organisation_id, v_e.sender_user_id,
      case when new.side = 'business' then 'reply' else 'answer' end);
  end if;
  return null;
end $$;
create trigger enquiries_mail after insert on public.enquiries
  for each row execute function private.note_enquiry_mail();
create trigger enquiry_messages_mail after insert on public.enquiry_messages
  for each row execute function private.note_enquiry_mail();

-- What to send now. Everything is checked again here, because the person, their
-- role or the enquiry may have changed since. At most one email per person,
-- enquiry and event in 10 minutes, and enquiries use at most 60 of the day's
-- 100 sends, so they can't hold up sign-in emails.
create function private.enquiry_mail_due(p_limit integer)
returns table (id uuid, seq integer, event text, enquiry_id uuid, business text, email text)
language plpgsql volatile security definer set search_path = '' as $$
declare v_room integer;
begin
  if p_limit is null or p_limit not between 1 and 20 then perform private.bad_input(); end if;
  update private.enquiry_mail n set pending = false where n.id in (
    select o.id from private.enquiry_mail o
    where o.pending and o.wanted_at <= now() - interval '24 hours' for update skip locked);
  select 60 - count(*) into v_room from private.mail_outbox q
    where q.template = 'enquiry' and greatest(q.created_at, q.first_attempt_at) > now() - interval '24 hours';
  if v_room <= 0 then return; end if;
  return query
    select n.id, n.seq, n.event, n.enquiry_id, l.display_name, u.email::text
    from private.enquiry_mail n
    join public.enquiries e on e.id = n.enquiry_id
    join public.listings l on l.public_id = e.listing_public_id
    join auth.users u on u.id = n.recipient_user_id
    where n.pending
      and (n.queued_at is null or n.queued_at <= now() - interval '10 minutes')
      and u.email is not null and u.email_confirmed_at is not null and u.deleted_at is null
      and (u.banned_until is null or u.banned_until <= now())
      and not exists (select from private.account_closures c where c.user_id = u.id)
      and case n.event
        when 'sent' then e.sender_user_id = u.id
        when 'reply' then e.sender_user_id = u.id and (e.state = 'customer' or e.closed_by = 'business')
        else e.state = 'business' and exists (select from public.memberships m
          where m.organisation_id = e.organisation_id and m.user_id = u.id
            and m.status = 'active' and m.role in ('owner','manager'))
        end
    order by n.wanted_at, n.id limit least(p_limit, v_room);
end $$;

-- Queues one, or with no envelope drops one the sending policy refuses. The
-- caller's key carries id and seq, so two overlapping runs can't send twice.
create function private.queue_enquiry_mail(
  p_id uuid, p_seq integer, p_recipient_hash text, p_envelope text, p_expires_at timestamptz
) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  update private.enquiry_mail n set pending = false,
      queued_at = case when p_envelope is null then n.queued_at else now() end
    where n.id = p_id and n.seq = p_seq and n.pending;
  if not found or p_envelope is null then return false; end if;
  begin
    perform private.enqueue_mail('enquiry/' || p_id::text || '/' || p_seq::text, 'enquiry',
      p_recipient_hash, p_envelope, p_expires_at);
  exception when raise_exception then
    -- The address bounced or complained before: drop it, like any other email.
    if sqlerrm <> 'mail_suppressed' then raise; end if;
    return false;
  end;
  return true;
end $$;

revoke all on function private.want_enquiry_mail(uuid,uuid,uuid,text), private.note_enquiry_mail(),
  private.enquiry_mail_due(integer), private.queue_enquiry_mail(uuid,integer,text,text,timestamptz)
  from public, anon, authenticated, service_role, forms_server, mail_producer;
grant execute on function private.enquiry_mail_due(integer),
  private.queue_enquiry_mail(uuid,integer,text,text,timestamptz) to mail_server;

-- The outbox learns the new template; the rest of enqueue_mail is unchanged.
alter table private.mail_outbox drop constraint mail_outbox_template_check;
alter table private.mail_outbox add constraint mail_outbox_template_check
  check (template in ('invite','security_code','auth_signup','auth_recovery','security_alert','account_deleted','enquiry'));
create or replace function private.enqueue_mail(p_key text, p_template text, p_recipient_hash text,
  p_encrypted_payload text, p_expires_at timestamptz) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(172908, 1);
  if p_key is null or p_key !~ '^[a-z0-9_/-]{1,160}$'
    or p_template is null or p_template not in ('invite','security_code','auth_signup','auth_recovery','security_alert','account_deleted','enquiry')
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
