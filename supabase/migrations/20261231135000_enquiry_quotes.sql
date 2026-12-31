-- B8 of the full build plan: a business can turn an enquiry into a formal
-- quote, and a person's downloaded data includes bookings, quotes and payments.

-- One quote per enquiry. The quote outlives the enquiry, which is deleted
-- sooner.
alter table public.quotes add column enquiry_id uuid unique references public.enquiries(id) on delete set null;
comment on column public.quotes.enquiry_id is 'The enquiry the business answered with this quote, if any.';
alter table public.quotes add column from_enquiry boolean not null default false;
comment on column public.quotes.from_enquiry is 'The business started this quote, not the customer. Stays true after the enquiry is deleted.';

-- Starts the quote and returns it; asking again returns the same one. Nothing
-- reaches the customer until the business sends a priced version.
create function private.quote_from_enquiry(p_enquiry uuid, p_offer uuid) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare e public.enquiries; o record; v_id uuid;
begin
  select * into e from public.enquiries where id = p_enquiry for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  perform private.require_org_manager(e.organisation_id);
  select id into v_id from public.quotes where enquiry_id = e.id;
  if found then return v_id; end if;
  if e.state = 'closed' then raise exception 'enquiry_closed' using errcode = 'P0001'; end if;
  if e.sender_user_id is null then raise exception 'sender_unavailable' using errcode = 'P0001'; end if;
  select so.id, l.mode into o from public.service_offers so
    join public.listings l on l.public_id = so.listing_public_id and l.status = 'live'
    where so.id = p_offer and so.active and so.pricing = 'quote' and so.organisation_id = e.organisation_id
      and so.listing_public_id = e.listing_public_id;
  if not found then raise exception 'offer_unavailable' using errcode = 'P0001'; end if;
  if o.mode = 'mobile' then raise exception 'mobile_quote_unavailable' using errcode = 'P0001'; end if;
  insert into public.quotes(organisation_id, customer_id, offer_id, enquiry_id, from_enquiry)
    values (e.organisation_id, e.sender_user_id, o.id, e.id, true) returning id into v_id;
  return v_id;
end $$;
create function public.quote_from_enquiry(p_enquiry uuid, p_offer uuid) returns uuid
language sql volatile security invoker set search_path = '' as $$ select private.quote_from_enquiry(p_enquiry, p_offer) $$;
revoke all on function private.quote_from_enquiry(uuid, uuid), public.quote_from_enquiry(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.quote_from_enquiry(uuid, uuid), public.quote_from_enquiry(uuid, uuid) to authenticated;

-- The business started this one, so it needs no "new quote request" email.
drop trigger quotes_mail_new on public.quotes;
create trigger quotes_mail_new after insert on public.quotes
  for each row when (new.parent_booking_id is null and not new.from_enquiry and new.state = 'requested')
  execute function private.note_quote_mail();
-- Nor does the customer hear that a quote is withdrawn that they never saw.
create or replace function private.note_quote_mail() returns trigger
language plpgsql volatile security definer set search_path = '' as $$
begin
  if tg_table_name = 'quote_versions' then
    perform private.want_booking_mail('quote_sent', 'customer', null, new.quote_id);
  elsif tg_op = 'INSERT' then
    perform private.want_booking_mail('quote_requested', 'business', null, new.id);
  elsif not new.from_enquiry or exists (select from public.quote_versions v where v.quote_id = new.id) then
    perform private.want_booking_mail('quote_' || new.state, case new.state when 'declined' then 'business' else 'customer' end, null, new.id);
  end if;
  return null;
end $$;

-- As before, but a quote the business never priced isn't shown to the
-- customer: they didn't ask for it, so an empty one would only confuse.
create or replace function private.my_quotes(p_id uuid default null)
returns table(id uuid, state text, service text, business text, address text, mobile_only boolean, customer_note text,
  parent_id uuid, booking_id uuid, booking_state text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select q.id, q.state, so.name, l.display_name, case when l.status = 'live' then l.slug end, l.mode = 'mobile',
    q.customer_note, q.parent_booking_id, b.id, b.state, q.created_at
  from public.quotes q
  join public.service_offers so on so.id = q.offer_id
  join public.listings l on l.public_id = so.listing_public_id
  left join lateral (
    select bk.id, bk.state from public.bookings bk join public.quote_versions v on v.id = bk.quote_version_id
    where v.quote_id = q.id order by bk.created_at desc, bk.id limit 1) b on true
  where q.customer_id = auth.uid() and (p_id is null or q.id = p_id)
    and (not q.from_enquiry or exists (select from public.quote_versions v where v.quote_id = q.id))
  order by q.created_at desc, q.id limit 200
$$;

-- As before, plus the last three keys.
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
    'saved_businesses', coalesce((select jsonb_agg(jsonb_build_object(
        'listing', l.display_name, 'saved_at', s.created_at) order by s.created_at, l.public_id)
      from public.saved_listings s join public.listings l on l.public_id = s.listing_public_id
      where s.user_id = p_uid), '[]'::jsonb),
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
      where a.target_table = 'memberships' and a.details->>'user_id' = p_uid::text), '[]'::jsonb),
    -- B8: what this account booked, asked prices for and paid.
    'bookings', coalesce((select jsonb_agg(jsonb_build_object(
        'business', l.display_name, 'service', o.name, 'state', b.state,
        'starts_at', lower(b.during), 'ends_at', upper(b.during),
        'price_cents', b.amount_minor, 'travel_cents', b.travel_charge_minor,
        'note', b.customer_note, 'suburb', b.suburb, 'distance_km', b.distance_km,
        'address', (select jsonb_build_object('address', x.address, 'access_notes', x.access_notes)
          from private.booking_addresses x where x.booking_id = b.id),
        'booked_at', b.created_at, 'cancelled_at', b.cancelled_at, 'cancelled_by', b.cancelled_by,
        'completed_at', b.completed_at) order by b.created_at, b.id)
      from public.bookings b join public.service_offers o on o.id = b.offer_id
      join public.listings l on l.public_id = o.listing_public_id
      where b.customer_id = p_uid), '[]'::jsonb),
    'quotes', coalesce((select jsonb_agg(jsonb_build_object(
        'business', l.display_name, 'service', o.name, 'state', q.state,
        'note', q.customer_note, 'asked_at', q.created_at,
        'versions', coalesce((select jsonb_agg(jsonb_build_object(
            'version', v.version, 'lines', v.lines, 'total_cents', v.total_minor,
            'note', v.note, 'state', v.state, 'sent_at', v.issued_at, 'valid_until', v.valid_until)
            order by v.version)
          from public.quote_versions v where v.quote_id = q.id), '[]'::jsonb)) order by q.created_at, q.id)
      from public.quotes q join public.service_offers o on o.id = q.offer_id
      join public.listings l on l.public_id = o.listing_public_id
      where q.customer_id = p_uid), '[]'::jsonb),
    'booking_payments', coalesce((select jsonb_agg(jsonb_build_object(
        'business', g.name, 'cents', p.amount_minor, 'test', p.mode <> 'live',
        'state', p.state, 'receipt', case when p.state = 'paid'
          then 'CX-' || upper(substring(p.reference from 4 for 12)) end,
        'started_at', p.created_at,
        'refunds', coalesce((select jsonb_agg(jsonb_build_object(
            'cents', r.amount_minor, 'state', r.state, 'asked_at', r.created_at)
            order by r.created_at, r.id)
          from private.payment_refunds r where r.attempt_id = p.id), '[]'::jsonb)) order by p.created_at, p.id)
      from private.payment_attempts p join public.organisations g on g.id = p.organisation_id
      where p.customer_id = p_uid), '[]'::jsonb)
  );
$$;
