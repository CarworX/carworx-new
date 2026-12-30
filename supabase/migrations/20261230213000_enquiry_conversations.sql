-- Enquiry flow, step 1 (owner decision 2026-12-30): what the customer needs,
-- whose turn it is, and replies inside CarworX.
--
-- * enquiries gains optional details (service, car, timing) and a state. The
--   state names who has to act next: 'business', 'customer' or 'closed'.
-- * enquiry_messages holds what follows the first message. The first message
--   stays in enquiries.message.
-- * Writes go only through the functions below. Reads: the business's owners
--   and managers and admin aal2 through enquiries' own RLS, and the sender.
-- * Senders read enquiries through functions, not a policy: /provider lists
--   whatever RLS returns, so a sender policy would mix sent with received.
-- * Kept 12 months from the first message, as the consent text says. Replies
--   go with their enquiry.

alter table public.enquiries
  add column service_slug text references public.services(slug),
  add column car text check (char_length(car) between 2 and 80),
  add column timing text check (timing in ('asap','this_week','flexible')),
  add column state text not null default 'business' check (state in ('business','customer','closed')),
  add column closed_by text check (closed_by in ('customer','business')),
  add column closed_at timestamptz,
  add column last_activity_at timestamptz;
update public.enquiries set last_activity_at = created_at;
alter table public.enquiries
  alter column last_activity_at set default now(),
  alter column last_activity_at set not null,
  add constraint enquiries_closed_check
    check ((state = 'closed') = (closed_at is not null) and (state = 'closed') = (closed_by is not null));
comment on column public.enquiries.state is 'Who acts next: business, customer, or closed.';
create index enquiries_org_state_idx on public.enquiries(organisation_id, state, last_activity_at desc, id desc);
create index enquiries_sender_activity_idx on public.enquiries(sender_user_id, last_activity_at desc, id desc)
  where sender_user_id is not null;
drop index public.enquiries_sender_user_idx;
create index enquiries_service_idx on public.enquiries(service_slug) where service_slug is not null;

-- Audit rows say whose turn it became, so a reply, a decline and a close can
-- be told apart. Still kinds and states only, never message text.
create or replace function private.write_forms_audit() returns trigger language plpgsql security definer set search_path = '' as $$
declare rec jsonb; detail jsonb; org uuid; begin
  rec := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  detail := case tg_table_name
    when 'enquiries' then jsonb_build_object('listing_public_id', rec->'listing_public_id', 'state', rec->'state', 'closed_by', rec->'closed_by')
    when 'demand_requests' then jsonb_build_object('category_slug', rec->'category_slug')
    when 'consents' then jsonb_build_object('purpose', rec->'purpose', 'withdrawn', rec->'withdrawn_at' <> 'null'::jsonb, 'ended', rec->'processing_ended_at' <> 'null'::jsonb)
    else jsonb_build_object('topic', rec->'topic', 'status', rec->'status') end;
  if tg_op = 'UPDATE' and tg_table_name = 'support_cases' then
    detail := detail || jsonb_build_object('old_status', to_jsonb(old)->'status');
  end if;
  org := case when tg_table_name = 'enquiries' then (rec->>'organisation_id')::uuid end;
  insert into public.audit_log(actor_id, organisation_id, action, target_table, target_id, details)
  values(auth.uid(), org, lower(tg_op), tg_table_name, rec->>'id', detail);
  return null;
end $$;

create table public.enquiry_messages (
  id uuid primary key default gen_random_uuid(),
  enquiry_id uuid not null references public.enquiries(id) on delete cascade,
  side text not null check (side in ('customer','business')),
  author_id uuid references auth.users(id) on delete set null,
  kind text not null default 'message' check (kind in ('message','price_range','decline')),
  body text not null check (char_length(body) between 2 and 1000),
  price_from_cents integer check (price_from_cents between 100 and 100000000),
  price_to_cents integer check (price_to_cents between 100 and 100000000),
  created_at timestamptz not null default clock_timestamp(),
  check (kind = 'message' or side = 'business'),
  check ((kind = 'price_range') = (price_from_cents is not null) and (kind = 'price_range') = (price_to_cents is not null)),
  check (price_from_cents <= price_to_cents)
);
comment on table public.enquiry_messages is 'Replies on an enquiry. A price range is an estimate, never a quote. Written by private functions only; deleted with the enquiry.';
create index enquiry_messages_enquiry_idx on public.enquiry_messages(enquiry_id, created_at, id);
create index enquiry_messages_author_idx on public.enquiry_messages(author_id) where author_id is not null;

create function private.is_enquiry_sender(p_enquiry uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from public.enquiries e where e.id = p_enquiry and e.sender_user_id = auth.uid())
$$;
revoke all on function private.is_enquiry_sender(uuid) from public, anon, authenticated, service_role;
grant execute on function private.is_enquiry_sender(uuid) to authenticated;

alter table public.enquiry_messages enable row level security;
revoke all on public.enquiry_messages from public, anon, authenticated, service_role,
  listing_projection, listing_eligibility, catalogue_server, forms_server;
-- author_id stays private: each side sees which side wrote, not which account.
grant select (id, enquiry_id, side, kind, body, price_from_cents, price_to_cents, created_at)
  on public.enquiry_messages to authenticated;
-- enquiries' own policies (role, organisation MFA, admin aal2) decide here.
create policy enquiry_messages_received on public.enquiry_messages for select to authenticated
  using (exists (select from public.enquiries e where e.id = enquiry_id));
create policy enquiry_messages_sender on public.enquiry_messages for select to authenticated
  using ((select private.is_enquiry_sender(enquiry_id)));

-- ---------------------------------------------------------------------------
-- Submit (forms_server only). The 5-argument form stays for the current app.
-- ---------------------------------------------------------------------------
create function private.submit_enquiry_details(
  p_listing uuid, p_user_id uuid, p_message text, p_consent boolean, p_notice text,
  p_service text, p_car text, p_timing text
) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare v_email text; v_display text; v_name text; v_message text; v_car text; v_org uuid; v_consent uuid; v_id uuid;
begin
  if p_user_id is null then
    raise exception 'account_required' using errcode = 'P0001';
  end if;
  -- A confirmed, active account with an email address.
  select u.email, pr.display_name into v_email, v_display
  from auth.users u
  left join public.profiles pr on pr.id = u.id
  where u.id = p_user_id
    and u.email is not null
    and u.email_confirmed_at is not null
    and u.deleted_at is null
    and (u.banned_until is null or u.banned_until <= now());
  if not found then
    raise exception 'account_required' using errcode = 'P0001';
  end if;
  perform private.require_consent(p_consent, p_notice);
  v_email := private.clean_email(v_email);
  -- The account's display name, or the address when it has none usable.
  v_display := pg_catalog.btrim(coalesce(v_display, ''));
  v_name := case
    when char_length(v_display) between 2 and 80 and v_display !~ '[[:cntrl:]]' then v_display
    else pg_catalog.left(v_email, 80) end;
  v_message := private.clean_multiline(p_message, 10, 1000);
  if p_car is not null then v_car := private.clean_text(p_car, 2, 80); end if;
  if p_timing is not null and p_timing not in ('asap','this_week','flexible') then perform private.bad_input(); end if;
  select l.organisation_id into v_org from public.listings l where l.public_id = p_listing and l.status = 'live';
  if v_org is null then raise exception 'listing_not_available' using errcode = 'P0001'; end if;
  if p_service is not null
    and not exists (select from public.listings l where l.public_id = p_listing and l.service_slug = p_service)
    and not exists (select from public.listing_services s where s.listing_public_id = p_listing and s.service_slug = p_service) then
    perform private.bad_input();
  end if;
  insert into public.consents(purpose, notice_version, subject_email)
    values ('enquiry_share_with_provider', p_notice, v_email) returning id into v_consent;
  insert into public.enquiries(listing_public_id, organisation_id, sender_name, sender_email, message, consent_id,
      sender_user_id, service_slug, car, timing)
    values (p_listing, v_org, v_name, v_email, v_message, v_consent, p_user_id, p_service, v_car, p_timing)
    returning id into v_id;
  return v_id;
end $$;

create or replace function private.submit_enquiry(
  p_listing uuid, p_user_id uuid, p_message text, p_consent boolean, p_notice text
) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.submit_enquiry_details(p_listing, p_user_id, p_message, p_consent, p_notice, null, null, null);
end $$;

create function public.submit_enquiry_details(
  p_listing uuid, p_user_id uuid, p_message text, p_consent boolean, p_notice text,
  p_service text, p_car text, p_timing text
) returns uuid
language sql volatile security invoker set search_path = '' as $$
  select private.submit_enquiry_details(p_listing, p_user_id, p_message, p_consent, p_notice, p_service, p_car, p_timing)
$$;
revoke all on function
  private.submit_enquiry_details(uuid,uuid,text,boolean,text,text,text,text),
  public.submit_enquiry_details(uuid,uuid,text,boolean,text,text,text,text)
  from public, anon, authenticated, service_role;
grant execute on function
  private.submit_enquiry_details(uuid,uuid,text,boolean,text,text,text,text),
  public.submit_enquiry_details(uuid,uuid,text,boolean,text,text,text,text)
  to forms_server;

-- ---------------------------------------------------------------------------
-- Conversation (signed in)
-- ---------------------------------------------------------------------------
-- At most 20 messages a side in 24 hours. Callers hold the enquiry row lock,
-- so parallel sends can't slip past the count.
create function private.enquiry_send_limit(p_enquiry uuid, p_side text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if (select count(*) from public.enquiry_messages m
      where m.enquiry_id = p_enquiry and m.side = p_side and m.created_at > now() - interval '24 hours') >= 20 then
    raise exception 'too_many_messages' using errcode = 'P0001';
  end if;
end $$;
revoke all on function private.enquiry_send_limit(uuid,text) from public, anon, authenticated, service_role;

create function private.enquiry_business_reply(
  p_enquiry uuid, p_kind text, p_body text, p_from_cents integer, p_to_cents integer
) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_e public.enquiries; v_body text; v_now timestamptz;
begin
  select e.* into v_e from public.enquiries e
    join public.memberships m on m.organisation_id = e.organisation_id
    where e.id = p_enquiry and m.user_id = v_user and m.status = 'active' and m.role in ('owner','manager')
    for update of e for share of m;
  if not found or exists (select from private.account_closures where user_id = v_user) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform private.require_org_mfa(v_e.organisation_id);
  if p_kind is null or p_kind not in ('message','price_range','decline') then perform private.bad_input(); end if;
  if p_kind = 'price_range' then
    if p_from_cents is null or p_to_cents is null or p_from_cents not between 100 and 100000000
      or p_to_cents not between 100 and 100000000 or p_from_cents > p_to_cents then perform private.bad_input(); end if;
  elsif p_from_cents is not null or p_to_cents is not null then perform private.bad_input();
  end if;
  v_body := private.clean_multiline(p_body, 2, 1000);
  if v_e.state = 'closed' then raise exception 'enquiry_closed' using errcode = 'P0001'; end if;
  -- Sent before accounts were required: there is nobody to show the reply to.
  if v_e.sender_user_id is null then raise exception 'sender_unavailable' using errcode = 'P0001'; end if;
  perform private.enquiry_send_limit(p_enquiry, 'business');
  -- Read after the row lock: now() is when the transaction began, so a send
  -- that waited would sort before the one it waited for.
  v_now := clock_timestamp();
  insert into public.enquiry_messages(enquiry_id, side, author_id, kind, body, price_from_cents, price_to_cents, created_at)
    values (p_enquiry, 'business', v_user, p_kind, v_body, p_from_cents, p_to_cents, v_now);
  update public.enquiries set last_activity_at = v_now,
    state = case when p_kind = 'decline' then 'closed' else 'customer' end,
    closed_by = case when p_kind = 'decline' then 'business' end,
    closed_at = case when p_kind = 'decline' then v_now end
    where id = p_enquiry;
end $$;

create function private.enquiry_customer_reply(p_enquiry uuid, p_body text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_state text; v_body text; v_now timestamptz;
begin
  select e.state into v_state from public.enquiries e
    where e.id = p_enquiry and e.sender_user_id = v_user for update;
  if not found or exists (select from private.account_closures where user_id = v_user) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  v_body := private.clean_multiline(p_body, 2, 1000);
  if v_state = 'closed' then raise exception 'enquiry_closed' using errcode = 'P0001'; end if;
  perform private.enquiry_send_limit(p_enquiry, 'customer');
  v_now := clock_timestamp();
  insert into public.enquiry_messages(enquiry_id, side, author_id, body, created_at)
    values (p_enquiry, 'customer', v_user, v_body, v_now);
  update public.enquiries set last_activity_at = v_now, state = 'business' where id = p_enquiry;
end $$;

-- Either side closes. p_side says which, because one account can be both.
create function private.close_enquiry(p_enquiry uuid, p_side text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_org uuid; v_state text;
begin
  if p_side = 'customer' then
    select e.state into v_state from public.enquiries e
      where e.id = p_enquiry and e.sender_user_id = v_user for update;
  elsif p_side = 'business' then
    select e.state, e.organisation_id into v_state, v_org from public.enquiries e
      join public.memberships m on m.organisation_id = e.organisation_id
      where e.id = p_enquiry and m.user_id = v_user and m.status = 'active' and m.role in ('owner','manager')
      for update of e for share of m;
  else perform private.bad_input();
  end if;
  if v_state is null or exists (select from private.account_closures where user_id = v_user) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_org is not null then perform private.require_org_mfa(v_org); end if;
  if v_state = 'closed' then return; end if;
  update public.enquiries set state = 'closed', closed_by = p_side, closed_at = clock_timestamp(), last_activity_at = clock_timestamp()
    where id = p_enquiry;
end $$;

-- The sender's own enquiries, newest activity first. One id, or a page.
create function private.my_enquiries(
  p_id uuid, p_closed boolean, p_before timestamptz, p_before_id uuid, p_limit integer
) returns table (
  id uuid, listing_public_id uuid, listing_name text, service_name text, car text, timing text, message text,
  state text, closed_by text, created_at timestamptz, last_activity_at timestamptz,
  last_side text, last_kind text, last_body text, price_from_cents integer, price_to_cents integer
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_limit is null or p_limit not between 1 and 50 or (p_before is null) <> (p_before_id is null) then
    perform private.bad_input();
  end if;
  return query
    select e.id, e.listing_public_id, l.display_name, s.name, e.car, e.timing, e.message,
      e.state, e.closed_by, e.created_at, e.last_activity_at,
      m.side, m.kind, m.body, m.price_from_cents, m.price_to_cents
    from public.enquiries e
    join public.listings l on l.public_id = e.listing_public_id
    left join public.services s on s.slug = e.service_slug
    left join lateral (select x.side, x.kind, x.body, x.price_from_cents, x.price_to_cents
      from public.enquiry_messages x where x.enquiry_id = e.id
      order by x.created_at desc, x.id desc limit 1) m on true
    where e.sender_user_id = auth.uid()
      and (p_id is null or e.id = p_id)
      and (p_closed is null or (e.state = 'closed') = p_closed)
      and (p_before is null or (e.last_activity_at, e.id) < (p_before, p_before_id))
    order by e.last_activity_at desc, e.id desc limit p_limit;
end $$;

create function public.enquiry_business_reply(
  p_enquiry uuid, p_kind text, p_body text, p_from_cents integer default null, p_to_cents integer default null
) returns void language sql volatile security invoker set search_path = '' as $$
  select private.enquiry_business_reply(p_enquiry, p_kind, p_body, p_from_cents, p_to_cents)
$$;
create function public.enquiry_customer_reply(p_enquiry uuid, p_body text) returns void
language sql volatile security invoker set search_path = '' as $$
  select private.enquiry_customer_reply(p_enquiry, p_body)
$$;
create function public.close_enquiry(p_enquiry uuid, p_side text) returns void
language sql volatile security invoker set search_path = '' as $$
  select private.close_enquiry(p_enquiry, p_side)
$$;
create function public.my_enquiries(
  p_id uuid default null, p_closed boolean default null, p_before timestamptz default null,
  p_before_id uuid default null, p_limit integer default 21
) returns table (
  id uuid, listing_public_id uuid, listing_name text, service_name text, car text, timing text, message text,
  state text, closed_by text, created_at timestamptz, last_activity_at timestamptz,
  last_side text, last_kind text, last_body text, price_from_cents integer, price_to_cents integer
) language sql stable security invoker set search_path = '' as $$
  select * from private.my_enquiries(p_id, p_closed, p_before, p_before_id, p_limit)
$$;

revoke all on function
  private.enquiry_business_reply(uuid,text,text,integer,integer), public.enquiry_business_reply(uuid,text,text,integer,integer),
  private.enquiry_customer_reply(uuid,text), public.enquiry_customer_reply(uuid,text),
  private.close_enquiry(uuid,text), public.close_enquiry(uuid,text),
  private.my_enquiries(uuid,boolean,timestamptz,uuid,integer), public.my_enquiries(uuid,boolean,timestamptz,uuid,integer)
  from public, anon, authenticated, service_role;
grant execute on function
  private.enquiry_business_reply(uuid,text,text,integer,integer), public.enquiry_business_reply(uuid,text,text,integer,integer),
  private.enquiry_customer_reply(uuid,text), public.enquiry_customer_reply(uuid,text),
  private.close_enquiry(uuid,text), public.close_enquiry(uuid,text),
  private.my_enquiries(uuid,boolean,timestamptz,uuid,integer), public.my_enquiries(uuid,boolean,timestamptz,uuid,integer)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Account deletion and "download my data": same functions, new columns.
-- ---------------------------------------------------------------------------
create or replace function private.finalize_account_deletion(p_user uuid) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_user is null then perform private.bad_input(); end if;
  perform from private.account_closures c
    where c.user_id = p_user and c.delete_after <= now() and c.claimed_at is not null for update;
  if not found then return false; end if;
  update public.enquiries set sender_name = 'Deleted account',
    sender_email = 'deleted-account@carworx.invalid', sender_user_id = null, car = null,
    -- Nobody is left to answer, so an open enquiry closes.
    state = 'closed', closed_by = coalesce(closed_by, 'customer'), closed_at = coalesce(closed_at, now())
    where sender_user_id = p_user;
  -- Their export files go to the R2 deletion queue before the rows cascade.
  insert into private.media_deletions(object_key, reason)
    select d.object_key, 'export_expired' from private.data_exports d where d.user_id = p_user
    on conflict (object_key) do nothing;
  -- Invites they made or used would block the delete (no-action foreign keys).
  delete from public.invites where created_by = p_user or used_by = p_user;
  -- Queue provider erasure before the local identity rows cascade. Payments
  -- keep their receipts and lose their account link through their own FK.
  insert into private.didit_session_deletions(provider_session_id)
    select i.provider_session_id from private.identity_checks i where i.user_id = p_user
    on conflict (provider_session_id) do nothing;
  delete from auth.users where id = p_user;
  return true;
end $$;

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
        'status', i.status, 'id_last4', i.id_last4, 'decided_at', i.decided_at)
        order by i.created_at, i.id)
      from private.identity_checks i where i.user_id = p_uid), '[]'::jsonb),
    'fines_payments', coalesce((select jsonb_agg(jsonb_build_object(
        'notice_ids', f.notice_ids, 'cents', f.cents, 'status', f.status,
        'receipt_number', f.receipt_number, 'created_at', f.created_at, 'settled_at', f.settled_at)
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
