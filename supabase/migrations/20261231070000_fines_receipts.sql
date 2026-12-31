-- Plan step A3: the payment pages, the receipt and its email.
-- A payment keeps what it was for, as the issuer named it at the time, so the
-- receipt stays right after the notice leaves the issuer's list.
alter table public.fines_payments
  add column lines jsonb check (lines is null or jsonb_typeof(lines) = 'array'),
  add column paid_at timestamptz;
comment on column public.fines_payments.lines is
  'What was paid: id, issuer, offence, cents per notice. Removed when the account is erased.';
comment on column public.fines_payments.paid_at is
  'When the money went through. settled_at is when the issuer confirmed it.';
update public.fines_payments set paid_at = settled_at where status = 'paid';

-- An offence is about a person. The five-year record keeps the amount, the
-- notice number and the receipt once the account is gone, not what it was for.
create function private.forget_fines_lines() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.lines := null;
  return new;
end $$;
create trigger fines_payments_forget before update of user_id on public.fines_payments
  for each row when (new.user_id is null and old.user_id is not null)
  execute function private.forget_fines_lines();

-- One line per notice in the payment, adding up to what is charged.
create function private.fines_lines_match(p_lines jsonb, p_notices text[], p_cents integer) returns boolean
language plpgsql immutable set search_path = '' as $$
begin
  if jsonb_typeof(p_lines) <> 'array' or length(p_lines::text) > 16000 then return false; end if;
  if exists (select from jsonb_array_elements(p_lines) l
    where jsonb_typeof(l) <> 'object'
      or jsonb_typeof(l->'id') is distinct from 'string'
      or jsonb_typeof(l->'issuer') is distinct from 'string' or length(l->>'issuer') not between 1 and 200
      or jsonb_typeof(l->'offence') is distinct from 'string' or length(l->>'offence') not between 1 and 300
      or jsonb_typeof(l->'cents') is distinct from 'number' or l->>'cents' !~ '^[0-9]{1,9}$'
      or l - array['id','issuer','offence','cents'] <> '{}'::jsonb)
  then return false; end if;
  return (select array_agg(l->>'id' order by l->>'id') from jsonb_array_elements(p_lines) l)
      is not distinct from (select array_agg(distinct n order by n) from unnest(p_notices) n)
    and (select sum((l->>'cents')::bigint) from jsonb_array_elements(p_lines) l) = p_cents;
end $$;

-- As in 20261231030000, and it stores the lines.
create function private.start_fines_payment(p_user uuid, p_notices text[], p_cents integer, p_lines jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_notices text[]; v_id uuid;
begin
  if p_user is null or p_notices is null or cardinality(p_notices) not between 1 and 20
    or p_cents is null or p_cents <= 0
    or exists (select from unnest(p_notices) n where n is null or n !~ '^[A-Za-z0-9_-]{1,64}$')
  then raise exception 'invalid_fines_checkout' using errcode = '22023'; end if;
  if p_lines is not null and not private.fines_lines_match(p_lines, p_notices, p_cents)
  then raise exception 'invalid_fines_checkout' using errcode = '22023'; end if;
  select array_agg(distinct n order by n) into v_notices from unnest(p_notices) n;
  perform pg_advisory_xact_lock(172912, hashtext(p_user::text));
  perform from private.identity_checks where user_id = p_user and status = 'approved' limit 1 for update;
  if not found or exists (select from private.account_closures where user_id = p_user) then
    raise exception 'identity_required' using errcode = '42501';
  end if;
  -- Money already sent: show that payment again, never open a second one.
  select id into v_id from public.fines_payments
   where user_id = p_user and notice_ids = v_notices and status in ('pending_issuer','paid')
   order by created_at desc, id limit 1;
  if found then return v_id; end if;
  if exists (select from public.fines_payments where user_id = p_user
    and notice_ids && v_notices and status in ('pending_issuer','paid')) then
    raise exception 'fines_checkout_exists' using errcode = 'P0001';
  end if;
  select id into v_id from public.fines_payments
   where user_id = p_user and notice_ids = v_notices and status = 'created'
     and cents = p_cents and created_at > now() - interval '24 hours'
   order by created_at desc, id limit 1;
  if found then
    update public.fines_payments set lines = coalesce(p_lines, lines) where id = v_id;
    return v_id;
  end if;
  -- A real payment partner must also be told to close these checkouts.
  update public.fines_payments set status = 'cancelled', superseded_at = now()
   where user_id = p_user and notice_ids && v_notices and status = 'created';
  loop
    v_id := gen_random_uuid();
    insert into public.fines_payments(id,user_id,notice_ids,cents,provider_ref,lines)
      values(v_id,p_user,v_notices,p_cents,'sandbox:' || v_id::text,p_lines)
      on conflict ((left(id::text, 8))) do nothing;
    if found then return v_id; end if;
  end loop;
end $$;

-- The Worker before this change calls it without lines.
create or replace function private.start_fines_payment(p_user uuid, p_notices text[], p_cents integer) returns uuid
language sql security definer set search_path = '' as $$
  select private.start_fines_payment(p_user, p_notices, p_cents, null::jsonb)
$$;

-- As in 20261231030000, and it notes when the money went through.
create or replace function private.apply_fines_callback(p_payment uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_user uuid; v_notices text[];
begin
  -- The same lock as a new checkout, so the two can't cross.
  select user_id into v_user from public.fines_payments where id = p_payment;
  if v_user is not null then
    perform pg_advisory_xact_lock(172912, hashtext(v_user::text));
  end if;
  update public.fines_payments
  set status = p_status,
      superseded_at = null,
      paid_at = case when p_status in ('paid','pending_issuer') then coalesce(paid_at, now()) end,
      settled_at = case when p_status = 'paid' then now() end,
      receipt_number = case when p_status = 'paid' then 'CXF-' || upper((left(id::text, 8))) end
  where id = p_payment and provider_ref = 'sandbox:' || id::text
    and status <> p_status
    and p_status in ('paid','failed','cancelled','pending_issuer')
    and (status in ('created','pending_issuer')
      -- Paid on a checkout we had replaced: the money moved, so record it.
      or (status = 'cancelled' and superseded_at is not null and p_status in ('paid','pending_issuer')))
  returning user_id, notice_ids into v_user, v_notices;
  -- Close any other unpaid checkout for these fines, so they aren't paid twice.
  if found and p_status in ('paid','pending_issuer') then
    update public.fines_payments set status = 'cancelled', superseded_at = now()
     where user_id = v_user and id <> p_payment and notice_ids && v_notices and status = 'created';
  end if;
end $$;

-- The email that the issuer confirmed a payment.
alter table private.fines_mail drop constraint fines_mail_event_check;
alter table private.fines_mail add constraint fines_mail_event_check
  check (event in ('id_approved','id_declined','fine_paid'));
comment on table private.fines_mail is
  'Who should get an email about their ID check or a confirmed payment. No address, reason, fine or ID detail.';

-- One email a day for each payment and three a day for each person. All fines
-- emails share one daily allowance, so nobody can use up other people's.
-- A replaced row is always older than a day, so counting rows is exact.
create function private.queue_receipt_mail(p_user uuid, p_payment uuid) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('fine_paid/' || p_user::text, 0));
  if exists (select from private.fines_mail where subject_id = p_payment and event = 'fine_paid'
      and wanted_at > now() - interval '24 hours')
    or (select count(*) >= 3 from private.fines_mail where user_id = p_user and event = 'fine_paid'
      and wanted_at > now() - interval '24 hours') then return false; end if;
  delete from private.fines_mail where subject_id = p_payment and event = 'fine_paid';
  insert into private.fines_mail (user_id, event, subject_id) values (p_user, 'fine_paid', p_payment);
  return true;
end $$;

create function private.note_fine_paid_mail() returns trigger
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.queue_receipt_mail(new.user_id, new.id);
  return null;
end $$;
create trigger fines_payments_mail after update of status on public.fines_payments
  for each row when (new.status = 'paid' and old.status is distinct from 'paid' and new.user_id is not null)
  execute function private.note_fine_paid_mail();

-- "Email it to me" on the receipt: true when an email is waiting to go, false
-- when today's was already sent or the day's limit is reached.
create function private.email_fines_receipt(p_payment uuid) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare v_user uuid := (select auth.uid());
begin
  if v_user is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  perform from public.fines_payments
    where id = p_payment and user_id = v_user and status = 'paid' for update;
  if not found then return false; end if;
  return exists (select from private.fines_mail where subject_id = p_payment and event = 'fine_paid'
      and pending and wanted_at > now() - interval '24 hours')
    or private.queue_receipt_mail(v_user, p_payment);
end $$;
create function public.email_fines_receipt(p_payment uuid) returns boolean
language sql volatile security invoker set search_path = '' as $$
  select private.email_fines_receipt(p_payment)
$$;

-- As in the ID check migration, and a payment email needs a paid payment.
create or replace function private.fines_mail_due(p_limit integer)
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
      and case when n.event = 'fine_paid'
        then exists (select from public.fines_payments f
          where f.id = n.subject_id and f.user_id = n.user_id and f.status = 'paid')
        else exists (select from private.identity_checks i
          where i.id = n.subject_id and 'id_' || i.status = n.event) end
    order by n.wanted_at, n.id limit least(p_limit, v_room);
end $$;

-- The Declined list starts with the people who are locked out. An unlock takes
-- them off the top, so none of them stays hidden behind the first 50.
create or replace function private.admin_identity_checks(p_status text, p_id uuid)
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
    order by case when p_status = 'declined' then private.identity_locked(i.user_id) end desc nulls last,
      case when p_status = 'in_review' then i.created_at end,
      coalesce(i.decided_at, i.created_at) desc, i.id
    limit 50;
end $$;

-- The data export gains what a payment was for, and why an ID check was declined.
create or replace function private.personal_data(p_uid uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'format', 'carworx-personal-data-v1',
    'generated_at', now(),
    'account', (select jsonb_build_object('id', u.id, 'email', u.email, 'created_at', u.created_at,
        'display_name', (select p.display_name from public.profiles p where p.id = u.id),
        'mobile', (select p.mobile from public.profiles p where p.id = u.id),
        'profile_photo', (select jsonb_build_object('type', f.content_type, 'width', f.width,
            'height', f.height, 'updated_at', f.updated_at)
          from public.profile_photos f where f.user_id = u.id))
      from auth.users u where u.id = p_uid),
    'notification_settings', (select jsonb_build_object('optional_email', n.optional_email)
      from public.notification_preferences n where n.user_id = p_uid),
    'memberships', coalesce((select jsonb_agg(jsonb_build_object(
        'business', o.name, 'role', m.role, 'status', m.status, 'since', m.created_at,
        'staff_profile', (select jsonb_build_object('first_name', s.first_name,
            'services', s.service_slugs, 'days', s.days)
          from public.staff_profiles s where s.membership_id = m.id))
        order by m.created_at)
      from public.memberships m join public.organisations o on o.id = m.organisation_id
      where m.user_id = p_uid), '[]'::jsonb),
    'enquiries_sent', coalesce((select jsonb_agg(jsonb_build_object(
        'listing', l.display_name, 'name', e.sender_name, 'email', e.sender_email,
        'message', e.message, 'sent_at', e.created_at, 'service', e.service_slug,
        'car', e.car, 'timing', e.timing, 'state', e.state) order by e.created_at)
      from public.enquiries e left join public.listings l on l.public_id = e.listing_public_id
      where e.sender_user_id = p_uid), '[]'::jsonb),
    -- Replies this account wrote, and the replies it received as a customer.
    'enquiry_messages', coalesce((select jsonb_agg(jsonb_build_object(
        'listing', l.display_name, 'from', m.side, 'kind', m.kind, 'body', m.body,
        'price_from_cents', m.price_from_cents, 'price_to_cents', m.price_to_cents,
        'sent_at', m.created_at) order by m.created_at, m.id)
      from public.enquiry_messages m join public.enquiries e on e.id = m.enquiry_id
      join public.listings l on l.public_id = e.listing_public_id
      where m.author_id = p_uid or e.sender_user_id = p_uid), '[]'::jsonb),
    'consents', coalesce((select jsonb_agg(jsonb_build_object(
        'purpose', c.purpose, 'notice_version', c.notice_version, 'method', c.method,
        'granted_at', c.granted_at, 'withdrawn_at', c.withdrawn_at) order by c.granted_at)
      from public.consents c
      -- Under the current email, and (PR 6: the email can now change) the
      -- consents given with enquiries this account sent under an older one.
      where c.user_id = p_uid
         or (c.user_id is null and c.subject_email = (select pg_catalog.lower(u.email) from auth.users u where u.id = p_uid))
         or c.id in (select e.consent_id from public.enquiries e where e.sender_user_id = p_uid)), '[]'::jsonb),
    'identity_checks', coalesce((select jsonb_agg(jsonb_build_object(
        'status', i.status, 'id_last4', i.id_last4, 'decided_at', i.decided_at,
        'reason', i.decline_reason,
        -- What the person was told. An approval's note is internal.
        'note', case when i.status = 'declined' and i.decided_by = 'admin' then i.admin_reason end)
        order by i.created_at, i.id)
      from private.identity_checks i where i.user_id = p_uid), '[]'::jsonb),
    'fines_payments', coalesce((select jsonb_agg(jsonb_build_object(
        'notice_ids', f.notice_ids, 'cents', f.cents, 'status', f.status,
        'receipt_number', f.receipt_number, 'created_at', f.created_at, 'settled_at', f.settled_at,
        'paid_at', f.paid_at, 'fines', f.lines)
        order by f.created_at, f.id)
      from public.fines_payments f where f.user_id = p_uid), '[]'::jsonb),
    'reviews', coalesce((select jsonb_agg(jsonb_build_object(
        'listing', l.display_name, 'rating', r.rating, 'body', r.body,
        'service_slug', r.service_slug, 'status', r.status, 'hidden_reason', r.hidden_reason,
        'created_at', r.created_at, 'edited_at', r.edited_at) order by r.created_at, r.id)
      from public.reviews r join public.listings l on l.public_id = r.listing_public_id
      where r.author_id = p_uid), '[]'::jsonb),
    'review_replies', coalesce((select jsonb_agg(jsonb_build_object(
        'listing', l.display_name, 'body', rr.body, 'created_at', rr.created_at,
        'edited_at', rr.edited_at) order by rr.created_at, rr.review_id)
      from public.review_replies rr join public.reviews r on r.id = rr.review_id
      join public.listings l on l.public_id = r.listing_public_id
      where rr.author_id = p_uid), '[]'::jsonb),
    'review_reports', coalesce((select jsonb_agg(jsonb_build_object(
        'listing', l.display_name, 'reason', rr.reason, 'created_at', rr.created_at,
        'resolved_at', rr.resolved_at) order by rr.created_at, rr.review_id)
      from public.review_reports rr join public.reviews r on r.id = rr.review_id
      join public.listings l on l.public_id = r.listing_public_id
      where rr.reporter_id = p_uid), '[]'::jsonb),
    'provider_applications', coalesce((select jsonb_agg(jsonb_build_object(
        'business_name', a.business_name, 'services', a.service_slugs, 'mode', a.mode,
        'metro', a.metro, 'description', a.description, 'public_address', a.public_address,
        'hours', a.hours, 'applicant_role', a.applicant_role, 'submitted_at', a.submitted_at,
        'created_at', a.created_at) order by a.created_at)
      from public.provider_applications a where a.user_id = p_uid), '[]'::jsonb),
    'claims_made', coalesce((select jsonb_agg(jsonb_build_object(
        'listing', l.display_name, 'status', c.status, 'evidence_kind', c.evidence_kind,
        'made_at', c.created_at, 'decided_at', c.decided_at) order by c.created_at)
      from public.listing_claims c left join public.listings l on l.public_id = c.listing_public_id
      where c.claimant_id = p_uid), '[]'::jsonb),
    'team_history', coalesce((select jsonb_agg(jsonb_build_object(
        'at', a.occurred_at, 'business', o.name, 'change', a.action,
        'role', a.details->>'role', 'status', a.details->>'status',
        'previous_role', a.details->>'old_role', 'previous_status', a.details->>'old_status')
        order by a.occurred_at, a.id)
      from public.audit_log a left join public.organisations o on o.id = a.organisation_id
      where a.target_table = 'memberships' and a.details->>'user_id' = p_uid::text), '[]'::jsonb)
  );
$$;

revoke all on function private.forget_fines_lines(), private.fines_lines_match(jsonb,text[],integer),
  private.start_fines_payment(uuid,text[],integer,jsonb), private.note_fine_paid_mail(),
  private.queue_receipt_mail(uuid,uuid), private.email_fines_receipt(uuid), public.email_fines_receipt(uuid)
  from public, anon, authenticated, service_role, forms_server, mail_server, mail_producer;
grant execute on function private.start_fines_payment(uuid,text[],integer,jsonb) to forms_server;
grant execute on function private.email_fines_receipt(uuid), public.email_fines_receipt(uuid) to authenticated;
