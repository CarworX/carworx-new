-- BK-1 drill fixture: at least one SYNTHETIC row in every public/private
-- table the seed leaves empty, so the drill proves each one survives export
-- and restore. Loaded after supabase/seed.sql on the drill's throwaway source
-- stack only. Never run against a hosted project.
insert into public.listing_hours(listing_public_id, organisation_id, day, opens, closes) values
  ('ca7c1000-0000-4000-8000-000000000001','5eed0000-0000-4000-8000-0000000000a1',1,'08:00','17:00');
insert into public.listing_services(listing_public_id, organisation_id, service_slug, position) values
  ('ca7c1000-0000-4000-8000-000000000001','5eed0000-0000-4000-8000-0000000000a1','service',0);
insert into public.listing_decisions(listing_public_id, organisation_id, decision, review_method, labels, decided_by) values
  ('ca7c1000-0000-4000-8000-000000000001','5eed0000-0000-4000-8000-0000000000a1','approved','phone_call','{identity_checked}','5eed0000-0000-4000-8000-000000000004');
insert into public.listing_claims(id, listing_public_id, organisation_id, claimant_id, evidence_kind, email_domain, status, review_method, review_note, decided_by, decided_at) values
  ('bac10000-0000-4000-8000-000000000001','ca7c1000-0000-4000-8000-000000000003','5eed0000-0000-4000-8000-0000000000b2','5eed0000-0000-4000-8000-000000000003','business_email','example.test','rejected','phone_call','Synthetic review note','5eed0000-0000-4000-8000-000000000004', now());
insert into public.claim_disputes(claim_id, organisation_id, raised_by, reason) values
  ('bac10000-0000-4000-8000-000000000001','5eed0000-0000-4000-8000-0000000000b2','5eed0000-0000-4000-8000-000000000001','Synthetic dispute reason');
insert into public.consents(id, purpose, notice_version, subject_email) values
  ('bac20000-0000-4000-8000-000000000001','enquiry_share_with_provider','privacy-2026-11-01','bk1.enquiry@example.test'),
  ('bac20000-0000-4000-8000-000000000002','demand_notify','privacy-2026-11-01','bk1.demand@example.test');
insert into public.enquiries(listing_public_id, organisation_id, sender_name, sender_email, message, consent_id) values
  ('ca7c1000-0000-4000-8000-000000000001','5eed0000-0000-4000-8000-0000000000a1','Synthetic Sender','bk1.enquiry@example.test','Synthetic enquiry message','bac20000-0000-4000-8000-000000000001');
insert into public.enquiry_messages(enquiry_id, side, body)
  select id, 'business', 'Synthetic enquiry reply' from public.enquiries where sender_email = 'bk1.enquiry@example.test';
insert into private.enquiry_mail(enquiry_id, recipient_user_id, event, pending)
  select id, '5eed0000-0000-4000-8000-000000000003', 'reply', false from public.enquiries where sender_email = 'bk1.enquiry@example.test';
insert into public.demand_requests(email, category_slug, province, consent_id, expires_at, last_activity_at) values
  ('bk1.demand@example.test','wash-and-detailing','gauteng','bac20000-0000-4000-8000-000000000002', date_trunc('second', now()) + interval '12 months', date_trunc('second', now()));
insert into public.support_cases(email, topic, message) values
  ('bk1.support@example.test','other','Synthetic support message');
insert into public.invites(organisation_id, role, token_hash, email, created_by, control_generation, expires_at) values
  ('5eed0000-0000-4000-8000-0000000000a1','staff', decode(repeat('ab', 32), 'hex'),'bk1.invite@example.test','5eed0000-0000-4000-8000-000000000001', (select control_generation from public.organisations where id = '5eed0000-0000-4000-8000-0000000000a1'), now() + interval '3 days');
insert into public.provider_applications(user_id, business_name, mode, metro, description, public_address, radius_km, hours, team_size_band, applicant_role, probing_notice_version) values
  ('5eed0000-0000-4000-8000-000000000003','Synthetic Applicant','mobile','Gauteng','Synthetic application description','2 Synthetic Road, Exampleville',10,'[]','solo','owner','probing-2026-11-01');
insert into public.staff_profiles(membership_id, organisation_id, first_name, service_slugs, days)
  select id, organisation_id, 'Synthetic', '{service}', '{1,2}' from public.memberships
  where user_id = '5eed0000-0000-4000-8000-000000000002' and organisation_id = '5eed0000-0000-4000-8000-0000000000a1';
-- O5 mail outbox (#84). Applied only once those tables exist; opaque
-- synthetic values, no address or payload in plaintext.
do $$ begin
  if to_regclass('private.mail_outbox') is not null then
    execute $q$insert into private.mail_outbox(logical_key, template, recipient_hash, encrypted_payload, expires_at)
      values ('bk1/synthetic-invite', 'invite', repeat('0', 64),
        'v1.' || repeat('A', 16) || '.' || repeat('B', 60), now() + interval '1 day')$q$;
  end if;
  if to_regclass('private.mail_delivery_events') is not null then
    execute $q$insert into private.mail_delivery_events(provider_id, event)
      values ('00000000-0000-4000-8000-0000000000b1', 'email.bounced')$q$;
  end if;
end $$;

-- Persisted preferences must survive the same restore as the account.
insert into public.notification_preferences(user_id, optional_email) values
  ('5eed0000-0000-4000-8000-000000000001', true);

-- Cover photos (finish-build PR 3, D-098): one cover row and one queued
-- deletion, so both tables are really restored. Synthetic keys only.
insert into public.listing_covers(listing_public_id, organisation_id, object_key, content_type, bytes, width, height)
  select l.public_id, l.organisation_id, 'covers/' || repeat('b', 32) || '.jpg', 'image/jpeg', 1024, 640, 360
  from public.listings l where l.public_id = 'ca7c1000-0000-4000-8000-000000000001';
insert into private.media_deletions(object_key, reason)
  values ('covers/' || repeat('c', 32) || '.png', 'replaced');

-- Data exports (finish-build PR 4a, D-098): one pending export row, so the
-- table is really restored. Synthetic key and token hash only.
insert into private.data_exports(user_id, object_key, token_hash)
  values ('5eed0000-0000-4000-8000-000000000001', 'exports/' || repeat('d', 32) || '.json',
    extensions.digest('bk1-synthetic-export-token', 'sha256'));

-- Account closures (finish-build PR 4b, D-098): one closing account, so the
-- table is really restored. The synthetic seed customer, synthetic dates.
insert into private.account_closures(user_id)
  values ('5eed0000-0000-4000-8000-000000000001');

-- Profile fields (finish-build PR 6, D-098): one profile photo row, so the
-- table is really restored. Synthetic key, synthetic seed customer.
insert into public.profile_photos(user_id, object_key, content_type, bytes, width, height)
  values ('5eed0000-0000-4000-8000-000000000001', 'avatars/' || repeat('e', 32) || '.jpg', 'image/jpeg', 1024, 256, 256);

-- Business tab (finish-build PR 5, D-098): one open ownership offer and one
-- closed listing, so both tables are really restored. Synthetic rows only.
insert into private.ownership_offers(organisation_id, from_user, to_membership, to_user)
  select m.organisation_id, '5eed0000-0000-4000-8000-000000000001', m.id, m.user_id
  from public.memberships m
  where m.user_id = '5eed0000-0000-4000-8000-000000000002' and m.organisation_id = '5eed0000-0000-4000-8000-0000000000a1';
insert into private.listing_closures(listing_public_id, organisation_id)
  select l.public_id, l.organisation_id from public.listings l
  where l.public_id = 'ca7c1000-0000-4000-8000-000000000003';

-- K2: one synthetic identity outcome to verify export and restore.
insert into private.identity_checks(user_id, provider_session_id, status, attempt)
  values ('5eed0000-0000-4000-8000-000000000001', 'b1900000-0000-4000-8000-000000000001', 'in_review', 1);
-- Its result email, already handled so the mail job leaves it alone.
insert into private.fines_mail(user_id, event, subject_id, pending)
  values ('5eed0000-0000-4000-8000-000000000001', 'id_approved', 'b1900000-0000-4000-8000-000000000001', false);

-- K3: one unpaid synthetic checkout to verify export and restore.
insert into public.fines_payments(id,user_id,notice_ids,cents,provider_ref,lines)
  values ('b2000000-0000-4000-8000-000000000001','5eed0000-0000-4000-8000-000000000001',
    array['GP-2026-118452'],45000,'sandbox:b2000000-0000-4000-8000-000000000001',
    '[{"id":"GP-2026-118452","issuer":"Sample Metro","offence":"Sample","cents":45000}]');

-- K5: synthetic review, business reply and report for recovery coverage.
insert into public.reviews(id,listing_public_id,organisation_id,author_id,author_display,rating,body)
  values ('b2100000-0000-4000-8000-000000000001','ca7c1000-0000-4000-8000-000000000001',
    '5eed0000-0000-4000-8000-0000000000a1','5eed0000-0000-4000-8000-000000000003','Mila W.',4,'Synthetic review for the recovery drill.');
insert into public.review_replies(review_id,author_id,body)
  values ('b2100000-0000-4000-8000-000000000001','5eed0000-0000-4000-8000-000000000001','Synthetic business reply.');
insert into public.review_reports(review_id,reporter_id,reason)
  values ('b2100000-0000-4000-8000-000000000001','5eed0000-0000-4000-8000-000000000002','Synthetic report for the recovery drill.');

-- K4: a queued synthetic request survives restore until Didit has confirmed erasure.
insert into private.didit_session_deletions(id,provider_session_id)
  values ('b2200000-0000-4000-8000-000000000001','b2210000-0000-4000-8000-000000000001');
-- A5: and the synthetic person that request belongs to.
insert into private.didit_user_deletions(id,provider_user_id,provider_session_ids)
  values ('b2200000-0000-4000-8000-000000000002','b2210000-0000-4000-8000-000000000002',
    array['b2210000-0000-4000-8000-000000000001']);

-- Phase 3 bookings (#99): one synthetic row per bookings table.
insert into public.resources(id, organisation_id, kind, name) values
  ('b0c00000-0000-4000-8000-000000000001','5eed0000-0000-4000-8000-0000000000a1','bay','Synthetic Bay');
insert into public.resource_hours(resource_id, organisation_id, weekday, opens, closes) values
  ('b0c00000-0000-4000-8000-000000000001','5eed0000-0000-4000-8000-0000000000a1',1,'08:00','17:00');
insert into public.resource_closures(resource_id, organisation_id, during, reason) values
  ('b0c00000-0000-4000-8000-000000000001','5eed0000-0000-4000-8000-0000000000a1','[2030-01-02 08:00+02,2030-01-02 12:00+02)','Synthetic closure');
insert into public.public_holiday_extras(day, name) values ('2030-01-03','Synthetic holiday');
insert into public.service_offers(id, organisation_id, listing_public_id, name, pricing, price_minor, duration_minutes) values
  ('b0c00000-0000-4000-8000-000000000002','5eed0000-0000-4000-8000-0000000000a1','ca7c1000-0000-4000-8000-000000000001','Synthetic Wash','fixed',45000,60);
insert into public.bookings(id, organisation_id, customer_id, offer_id, during, accept_by, amount_minor, state) values
  ('b0c00000-0000-4000-8000-000000000003','5eed0000-0000-4000-8000-0000000000a1','5eed0000-0000-4000-8000-000000000003','b0c00000-0000-4000-8000-000000000002','[2030-01-07 09:00+02,2030-01-07 10:00+02)','2030-01-06 12:00+02',45000,'lapsed');
insert into public.reservations(resource_id, organisation_id, during, kind, booking_id) values
  ('b0c00000-0000-4000-8000-000000000001','5eed0000-0000-4000-8000-0000000000a1','[2030-01-07 09:00+02,2030-01-07 10:00+02)','booking','b0c00000-0000-4000-8000-000000000003');
insert into private.booking_event(booking_id, kind) values ('b0c00000-0000-4000-8000-000000000003','requested');
insert into private.booking_addresses(booking_id, address) values ('b0c00000-0000-4000-8000-000000000003','1 Synthetic Street, Exampleville');
insert into public.booking_assignments(booking_id, membership_id, organisation_id, assigned_by)
  select 'b0c00000-0000-4000-8000-000000000003', id, organisation_id, '5eed0000-0000-4000-8000-000000000001' from public.memberships
  where user_id = '5eed0000-0000-4000-8000-000000000002' and organisation_id = '5eed0000-0000-4000-8000-0000000000a1';
insert into public.quotes(id, organisation_id, customer_id, offer_id) values
  ('b0c00000-0000-4000-8000-000000000004','5eed0000-0000-4000-8000-0000000000a1','5eed0000-0000-4000-8000-000000000003','b0c00000-0000-4000-8000-000000000002');
insert into public.quote_versions(quote_id, organisation_id, version, lines, total_minor, duration_minutes, valid_until, issued_by) values
  ('b0c00000-0000-4000-8000-000000000004','5eed0000-0000-4000-8000-0000000000a1',1,'[{"label":"Synthetic line","amount_minor":45000}]',45000,60,'2030-01-10 00:00+02','5eed0000-0000-4000-8000-000000000001');
insert into public.travel_bands(organisation_id, listing_public_id, up_to_km, travel_minutes) values
  ('5eed0000-0000-4000-8000-0000000000a1','ca7c1000-0000-4000-8000-000000000001',10,15);

-- Saved businesses (C3) and a new wording waiting for a check (C2).
insert into public.saved_listings(user_id, listing_public_id) values
  ('5eed0000-0000-4000-8000-000000000003','ca7c1000-0000-4000-8000-000000000001');
insert into public.listing_edits(listing_public_id, organisation_id, display_name, description) values
  ('ca7c1000-0000-4000-8000-000000000001','5eed0000-0000-4000-8000-0000000000a1','Synthetic Wash Edited','Synthetic new description');
-- Payments (B2): one synthetic row per money table.
insert into private.payment_accounts(organisation_id,subaccount) values('5eed0000-0000-4000-8000-0000000000a1','ACCT_BK1synthetic');
insert into private.payment_attempts(id,hold_id,booking_id,customer_id,organisation_id,amount_minor,subaccount,hold_expires_at,state,provider_id,reference)
values('bac30000-0000-4000-8000-000000000001','bac30000-0000-4000-8000-000000000002','bac30000-0000-4000-8000-000000000003',
'5eed0000-0000-4000-8000-000000000001','5eed0000-0000-4000-8000-0000000000a1',10000,'ACCT_BK1synthetic',now()+interval '1 hour','paid','9900000001','cx_bac30000000040008000000000000001');
insert into private.payment_inbox(event_key,reference,kind,provider_id,amount_minor,currency,status,state,applied_at)
values(repeat('b',64),'cx_bac30000000040008000000000000001','charge.success','9900000001',10000,'ZAR','success','applied',now());
insert into private.payment_effects(attempt_id,provider_id,event_key)
values('bac30000-0000-4000-8000-000000000001','9900000001',repeat('b',64));
insert into private.payment_event(booking_id,kind) values('bac30000-0000-4000-8000-000000000003','paid');
insert into private.payment_cases(attempt_id,kind) values('bac30000-0000-4000-8000-000000000001','settlement_mismatch');
insert into private.payment_refunds(id,attempt_id,amount_minor,reason,actor,state,provider_id)
values('bac30000-0000-4000-8000-000000000004','bac30000-0000-4000-8000-000000000001',1000,'Synthetic BK-1 refund','bk1/refund','processed','9900000002');
insert into private.payment_disputes(provider_id,attempt_id,amount_minor,state)
values('9900000003','bac30000-0000-4000-8000-000000000001',9000,'open');
-- The settlements cursor is created on first use, not by a migration;
-- give BK-1 non-default progress so the restore proves it survives.
insert into private.payment_reconcile_cursor(job,page,checked_at) values('settlements',3,'2026-11-13T12:00:00Z') on conflict(job) do nothing;
insert into private.payment_settlements(provider_id,gross_minor,fees_minor,net_minor,state)
values('9900000004',10000,300,9700,'matched');
insert into private.payment_settlement_lines(settlement_id,provider_id,reference,amount_minor,fees_minor,subaccount)
values('9900000004','9900000001','cx_bac30000000040008000000000000001',10000,300,'ACCT_BK1synthetic');
-- Two-step recovery (C4): one code hash and one notice waiting to be emailed.
insert into private.recovery_codes(user_id, code_hash) values
  ('5eed0000-0000-4000-8000-000000000003', decode(repeat('ab', 32), 'hex'));
insert into private.security_notices(id, user_id, event) values
  ('c4000000-0000-4000-8000-000000000001','5eed0000-0000-4000-8000-000000000003','codes_created');
-- Booking emails, invoices (B6, B7): one waiting email, the switch (off) and one invoice.
insert into private.booking_mail(id, event, side, booking_id, recipient_user_id) values
  ('b6000000-0000-4000-8000-000000000001','confirmed','customer','b0c00000-0000-4000-8000-000000000003','5eed0000-0000-4000-8000-000000000001');
insert into private.billing_settings(id, invoices_enabled) values (true, false);
insert into private.provider_invoices(id, organisation_id, business_name, period_start, period_end, lines, jobs, gross_minor, total_minor, vat_registered) values
  ('b7000000-0000-4000-8000-000000000001','5eed0000-0000-4000-8000-0000000000a1','Synthetic Wash','2026-11-01','2026-11-30','[{"date":"2026-11-13","service":"Synthetic wash","amount_minor":10000}]',1,10000,1000,false);
