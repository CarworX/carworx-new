-- Plan step C3: a person's saved businesses. Private: only they can read,
-- add or remove a row; no admin or business policy. Gone with the account.
create table public.saved_listings (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  listing_public_id uuid not null references public.listings(public_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, listing_public_id)
);
create index saved_listings_listing on public.saved_listings(listing_public_id);
alter table public.saved_listings enable row level security;
revoke all on public.saved_listings from public, anon, authenticated, service_role;
grant select, delete on public.saved_listings to authenticated;
grant insert (listing_public_id) on public.saved_listings to authenticated;
create policy saved_listings_read on public.saved_listings for select to authenticated
  using (user_id = (select auth.uid()));
create policy saved_listings_remove on public.saved_listings for delete to authenticated
  using (user_id = (select auth.uid()));
create policy saved_listings_add on public.saved_listings for insert to authenticated
  with check (user_id = (select auth.uid()) and private.review_listing_live(listing_public_id));

-- 200 at most, so one account can't fill the table. The lock makes the count
-- right when two saves arrive together.
create function private.limit_saved_listings() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(172909, pg_catalog.hashtext(new.user_id::text));
  if (select count(*) from public.saved_listings s where s.user_id = new.user_id
      and s.listing_public_id <> new.listing_public_id) >= 200 then
    raise exception 'saved_limit' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function private.limit_saved_listings() from public, anon, authenticated, service_role;
create trigger saved_listings_limit before insert on public.saved_listings
  for each row execute function private.limit_saved_listings();

-- "Download my data" gains the list; the rest is unchanged.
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
      where a.target_table = 'memberships' and a.details->>'user_id' = p_uid::text), '[]'::jsonb)
  );
$$;
