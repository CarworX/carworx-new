-- B6 of the full build plan: one email for each real change to a booking or a
-- quote. Same shape as enquiry_mail, decision_mail and fines_mail: the change
-- only notes who should hear; the mail job reads the address and queues it.

create table private.booking_mail (
  id uuid primary key default gen_random_uuid(),
  event text not null check (event in ('requested','accepted','declined','lapsed','hold_expired','confirmed',
    'paid_late','moved','place_moved','cancelled','completed','refunded',
    'quote_requested','quote_sent','quote_approved','quote_declined','quote_withdrawn')),
  side text not null check (side in ('customer','business')),
  booking_id uuid references public.bookings(id) on delete cascade,
  quote_id uuid references public.quotes(id) on delete cascade,
  recipient_user_id uuid not null references auth.users(id) on delete cascade,
  wanted_at timestamptz not null default now(),
  check (num_nonnulls(booking_id, quote_id) = 1)
);
comment on table private.booking_mail is
  'Booking and quote news still to be emailed. A row is deleted once queued or after a day. No address.';
create index booking_mail_wanted on private.booking_mail(wanted_at);
create index booking_mail_recipient on private.booking_mail(recipient_user_id);
create index booking_mail_booking on private.booking_mail(booking_id) where booking_id is not null;
create index booking_mail_quote on private.booking_mail(quote_id) where quote_id is not null;
alter table private.booking_mail enable row level security;
revoke all on private.booking_mail from public, anon, authenticated, service_role, forms_server, mail_server, mail_producer, money_server;

create function private.want_booking_mail(p_event text, p_side text, p_booking uuid, p_quote uuid) returns void
language sql volatile security definer set search_path = '' as $$
  -- Newer news replaces any not yet queued. A refund and a new address are
  -- news of their own; a second new address replaces the first.
  delete from private.booking_mail m where m.side = p_side
    and case when p_event in ('refunded','place_moved') then m.event = 'place_moved' and p_event = 'place_moved'
      else m.event not in ('refunded','place_moved') end
    and m.booking_id is not distinct from p_booking and m.quote_id is not distinct from p_quote;
  insert into private.booking_mail(event, side, booking_id, quote_id, recipient_user_id)
    select p_event, p_side, p_booking, p_quote, r.user_id from (
      select coalesce(b.customer_id, q.customer_id) as customer_id, coalesce(b.organisation_id, q.organisation_id) as org
      from (select 1) one
      left join public.bookings b on b.id = p_booking
      left join public.quotes q on q.id = p_quote) t
    cross join lateral (
      select t.customer_id as user_id where p_side = 'customer' and t.customer_id is not null
      union
      select m.user_id from public.memberships m where p_side = 'business' and m.organisation_id = t.org
        and m.status = 'active' and m.role in ('owner','manager')) r;
$$;

-- Whoever made the change already knows, so only the other side hears. Reading
-- an address, holding a time and assigning staff are never emailed.
create function private.note_booking_mail() returns trigger
language plpgsql volatile security definer set search_path = '' as $$
declare v_by text := new.data->>'by';
begin
  case new.kind
    when 'requested' then perform private.want_booking_mail('requested', 'business', new.booking_id, null);
    when 'accepted' then perform private.want_booking_mail('accepted', 'customer', new.booking_id, null);
    when 'declined' then perform private.want_booking_mail('declined', 'customer', new.booking_id, null);
    when 'lapsed' then perform private.want_booking_mail('lapsed', 'customer', new.booking_id, null);
    when 'hold_expired' then perform private.want_booking_mail('hold_expired', 'customer', new.booking_id, null);
    when 'paid_after_expiry' then perform private.want_booking_mail('paid_late', 'customer', new.booking_id, null);
    when 'completed' then perform private.want_booking_mail('completed', 'customer', new.booking_id, null);
    when 'quote_approved' then perform private.want_booking_mail('quote_approved', 'business', new.booking_id, null);
    when 'confirmed', 'rebooked_after_late_payment' then
      perform private.want_booking_mail('confirmed', s, new.booking_id, null) from unnest(array['customer','business']) s;
    when 'rescheduled', 'cancelled' then
      perform private.want_booking_mail(case new.kind when 'cancelled' then 'cancelled' else 'moved' end, s, new.booking_id, null)
        from unnest(array['customer','business']) s
        where s is distinct from case v_by when 'provider' then 'business' else v_by end;
    else null;
  end case;
  return null;
end $$;
create trigger booking_event_mail after insert on private.booking_event
  for each row execute function private.note_booking_mail();

create function private.note_refund_mail() returns trigger
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.want_booking_mail('refunded', 'customer', new.booking_id, null);
  return null;
end $$;
create trigger payment_event_mail after insert on private.payment_event
  for each row when (new.kind = 'refunded') execute function private.note_refund_mail();

-- A workshop that moves while people have a coming booking there. Jobs at the
-- customer's own place are not affected.
create function private.note_place_mail() returns trigger
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.want_booking_mail('place_moved', 'customer', b.id, null)
    from public.listings l
    join public.service_offers s on s.listing_public_id = l.public_id
    join public.bookings b on b.offer_id = s.id
    where l.branch_public_id = new.public_id and not b.mobile and b.parent_booking_id is null
      and b.state in ('requested','awaiting_payment','confirmed') and lower(b.during) > now();
  return null;
end $$;
create trigger branches_place_mail after update of public_address on public.branches
  for each row when (old.public_address is distinct from new.public_address) execute function private.note_place_mail();

create function private.note_quote_mail() returns trigger
language plpgsql volatile security definer set search_path = '' as $$
begin
  if tg_table_name = 'quote_versions' then
    perform private.want_booking_mail('quote_sent', 'customer', null, new.quote_id);
  elsif tg_op = 'INSERT' then
    perform private.want_booking_mail('quote_requested', 'business', null, new.id);
  else
    perform private.want_booking_mail('quote_' || new.state, case new.state when 'declined' then 'business' else 'customer' end, null, new.id);
  end if;
  return null;
end $$;
-- Extra work starts from the business, so the customer only hears once its
-- price is sent.
create trigger quotes_mail_new after insert on public.quotes
  for each row when (new.parent_booking_id is null and new.state = 'requested') execute function private.note_quote_mail();
create trigger quotes_mail_closed after update of state on public.quotes
  for each row when (new.state in ('declined','withdrawn') and old.state is distinct from new.state) execute function private.note_quote_mail();
create trigger quote_versions_mail after insert on public.quote_versions
  for each row execute function private.note_quote_mail();

-- What to send now, checked again because things may have changed since. At
-- most 30 of the day's 100 sends, so these can't hold up sign-in emails.
create function private.booking_mail_due(p_limit integer)
returns table (id uuid, event text, side text, subject_id uuid, business text, starts_at timestamptz, expires_at timestamptz, email text)
language plpgsql volatile security definer set search_path = '' as $$
declare v_room integer;
begin
  if p_limit is null or p_limit not between 1 and 20 then perform private.bad_input(); end if;
  -- Old news, and news that a later change has overtaken.
  delete from private.booking_mail d where d.id in (
    select m.id from private.booking_mail m
    left join public.bookings b on b.id = m.booking_id
    left join public.bookings p on p.id = b.parent_booking_id
    left join public.reservations h on h.id = b.hold_id
    left join public.quotes q on q.id = m.quote_id
    where m.wanted_at <= now() - interval '24 hours' or not case m.event
      when 'requested' then b.state = 'requested' and b.accept_by > now()
      when 'accepted' then b.state = 'awaiting_payment' and coalesce(h.expires_at > now() + interval '1 minute', false)
      when 'declined' then b.state = 'declined'
      when 'lapsed' then b.state = 'lapsed'
      when 'hold_expired' then b.state = 'payment_expired'
      when 'confirmed' then b.state = 'confirmed'
      when 'moved' then b.state in ('requested','awaiting_payment','confirmed')
      when 'place_moved' then b.state in ('requested','awaiting_payment','confirmed') and lower(b.during) > now()
      when 'paid_late' then b.state = 'paid_after_expiry'
      -- Extra work cancelled or finished together with its booking is one change.
      when 'cancelled' then b.state = 'cancelled' and not coalesce(p.state = 'cancelled' and p.cancelled_at = b.cancelled_at, false)
      when 'completed' then b.state = 'completed' and not coalesce(p.state = 'completed' and p.completed_at = b.completed_at, false)
      when 'quote_approved' then b.state in ('awaiting_payment','payment_expired')
      when 'quote_requested' then q.state = 'requested'
      when 'quote_sent' then q.state = 'quoted'
      when 'quote_declined' then q.state = 'declined'
      when 'quote_withdrawn' then q.state = 'withdrawn'
      else true end
    for update of m skip locked);
  select 30 - count(*) into v_room from private.mail_outbox o
    where o.template = 'booking' and greatest(o.created_at, o.first_attempt_at) > now() - interval '24 hours';
  if v_room <= 0 then return; end if;
  return query
    select m.id, m.event, m.side, coalesce(m.booking_id, m.quote_id), l.display_name, lower(b.during),
      -- An unpaid time is only worth an email while it is still held.
      case when m.event = 'accepted' then h.expires_at end, u.email::text
    from private.booking_mail m
    left join public.bookings b on b.id = m.booking_id
    left join public.reservations h on h.id = b.hold_id
    left join public.quotes q on q.id = m.quote_id
    join public.service_offers s on s.id = coalesce(b.offer_id, q.offer_id)
    join public.listings l on l.public_id = s.listing_public_id
    join auth.users u on u.id = m.recipient_user_id
    where u.email is not null and u.email_confirmed_at is not null and u.deleted_at is null
      and (u.banned_until is null or u.banned_until <= now())
      and not exists (select from private.account_closures c where c.user_id = u.id)
      and case m.side when 'customer' then coalesce(b.customer_id, q.customer_id) = u.id
        else exists (select from public.memberships t where t.organisation_id = l.organisation_id and t.user_id = u.id
          and t.status = 'active' and t.role in ('owner','manager')) end
    -- A held time runs out in minutes, so it goes first.
    order by (m.event = 'accepted') desc, m.wanted_at, m.id limit least(p_limit, v_room);
end $$;

-- Queues one, or with no envelope drops one the sending policy refuses. The
-- row goes in the same transaction, so overlapping runs can't send twice.
create function private.queue_booking_mail(
  p_id uuid, p_recipient_hash text, p_envelope text, p_expires_at timestamptz
) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  delete from private.booking_mail m where m.id = p_id;
  if not found or p_envelope is null then return false; end if;
  begin
    perform private.enqueue_mail('booking/' || p_id::text, 'booking', p_recipient_hash, p_envelope, p_expires_at);
  exception when raise_exception then
    if sqlerrm <> 'mail_suppressed' then raise; end if;
    return false;
  end;
  return true;
end $$;

-- The outbox learns the new template; the rest of enqueue_mail is unchanged.
alter table private.mail_outbox drop constraint mail_outbox_template_check;
alter table private.mail_outbox add constraint mail_outbox_template_check
  check (template in ('invite','security_code','auth_signup','auth_recovery','security_alert','account_deleted','enquiry','decision','fines','booking'));
create or replace function private.enqueue_mail(p_key text, p_template text, p_recipient_hash text,
  p_encrypted_payload text, p_expires_at timestamptz) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(172908, 1);
  if p_key is null or p_key !~ '^[a-z0-9_/-]{1,160}$'
    or p_template is null or p_template not in ('invite','security_code','auth_signup','auth_recovery','security_alert','account_deleted','enquiry','decision','fines','booking')
    or p_recipient_hash is null or p_recipient_hash !~ '^[a-f0-9]{64}$'
    or p_encrypted_payload is null or length(p_encrypted_payload) not between 50 and 8192
    or p_encrypted_payload !~ '^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+$'
    or p_expires_at is null or p_expires_at <= now()
    or p_expires_at > now() + (case when p_template in ('security_code','auth_signup','auth_recovery') then interval '10 minutes' when p_template in ('security_alert','enquiry','fines','booking') then interval '1 day' else interval '7 days' end)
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

revoke all on function private.want_booking_mail(text,text,uuid,uuid), private.note_booking_mail(),
  private.note_refund_mail(), private.note_quote_mail(), private.note_place_mail(), private.booking_mail_due(integer),
  private.queue_booking_mail(uuid,text,text,timestamptz)
  from public, anon, authenticated, service_role, forms_server, mail_producer, money_server;
grant execute on function private.booking_mail_due(integer),
  private.queue_booking_mail(uuid,text,text,timestamptz) to mail_server;
