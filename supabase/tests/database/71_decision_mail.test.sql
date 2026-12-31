-- C1: who gets an email about an application or review decision, once, and
-- that no web role can read an address. SYNTHETIC. Olga owner, Mo manager,
-- Sid staff; Cara wrote the review, Rob reported it; Ada is the admin.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant execute on all functions in schema extensions to authenticated;
select plan(29);

insert into auth.users(id, email, email_confirmed_at) values
  ('d7100000-0000-4000-8000-000000000001','olga71@example.test',now()),
  ('d7100000-0000-4000-8000-000000000002','mo71@example.test',now()),
  ('d7100000-0000-4000-8000-000000000003','sid71@example.test',now()),
  ('d7100000-0000-4000-8000-000000000005','cara71@example.test',now()),
  ('d7100000-0000-4000-8000-000000000006','rob71@example.test',now());
insert into public.categories(slug,name) values ('t71-cat','Step 71 category (synthetic)');
insert into public.services(slug,category_slug,name) values ('t71-main','t71-cat','Main service (synthetic)');
insert into public.organisations(id,name) values ('d7110000-0000-4000-8000-00000000000a','Org 71 (synthetic)');
insert into public.memberships(organisation_id,user_id,role,status) values
  ('d7110000-0000-4000-8000-00000000000a','d7100000-0000-4000-8000-000000000001','owner','active'),
  ('d7110000-0000-4000-8000-00000000000a','d7100000-0000-4000-8000-000000000002','manager','active'),
  ('d7110000-0000-4000-8000-00000000000a','d7100000-0000-4000-8000-000000000003','staff','active');
insert into public.listings(public_id,organisation_id,service_slug,display_name,description,metro,mode,status,provenance_kind,provenance_reference,submitted_at) values
  ('d7120000-0000-4000-8000-000000000001','d7110000-0000-4000-8000-00000000000a','t71-main','Listing 71','Synthetic description','Gauteng','mobile','submitted','provider_application','synthetic-71',now());

-- ===== Grants ===============================================================
select ok((select relrowsecurity from pg_class where oid = 'private.decision_mail'::regclass), 'RLS is on');
select is_empty($$select r from unnest(array['anon','authenticated','service_role','forms_server','mail_server','mail_producer']) r
  where has_table_privilege(r,'private.decision_mail','select,insert,update,delete')$$, 'no role reads or writes the table');
select is_empty($$select r, f from unnest(array['anon','authenticated','service_role','forms_server','mail_producer']) r,
  unnest(array['private.decision_mail_due(integer)','private.queue_decision_mail(uuid,text,text,timestamptz)',
    'private.want_decision_mail(uuid,text,uuid,uuid,uuid,uuid,text)','private.note_application_mail()']) f
  where has_function_privilege(r,f,'execute')$$, 'no web role can learn an address');
select is((select count(*) from unnest(array['private.decision_mail_due(integer)','private.queue_decision_mail(uuid,text,text,timestamptz)',
    'private.want_decision_mail(uuid,text,uuid,uuid,uuid,uuid,text)','private.note_application_mail()']) f
  where has_function_privilege('mail_server',f,'execute')), 2::bigint, 'the mail job gets exactly its two');

-- ===== Applications =========================================================
create temp view due as select * from private.decision_mail_due(20) where listing_public_id = 'd7120000-0000-4000-8000-000000000001';
set local request.jwt.claims = '{"sub":"5eed0000-0000-4000-8000-000000000004","aal":"aal2"}';
set local role authenticated;
select public.admin_decide_application('d7120000-0000-4000-8000-000000000001','reject',null,null,null,'Add your trading hours');
reset role;
select set_eq('select event, side, business, reason, email from due',
  $$values ('application_returned','business','Listing 71','Add your trading hours','olga71@example.test'),
    ('application_returned','business','Listing 71','Add your trading hours','mo71@example.test')$$,
  'sent back: the owner and manager hear why; staff do not');
-- Sent in and back again before the mail job runs: only the last reason is news.
update public.listings set status = 'submitted' where public_id = 'd7120000-0000-4000-8000-000000000001';
set local role authenticated;
select public.admin_decide_application('d7120000-0000-4000-8000-000000000001','reject',null,null,null,'Add a photo of your sign');
reset role;
select is((select string_agg(distinct event||': '||reason, '; ') || ' x' || count(*) from private.decision_mail
    where listing_public_id = 'd7120000-0000-4000-8000-000000000001'),
  'application_returned: Add a photo of your sign x2', 'a newer reason replaces the unsent older one');
update public.listings set status = 'submitted' where public_id = 'd7120000-0000-4000-8000-000000000001';
select is_empty('select 1 from due', 'not once it was sent in again');
select is((select count(*) from private.decision_mail where listing_public_id = 'd7120000-0000-4000-8000-000000000001'), 0::bigint, 'and the old news is gone');
set local role authenticated;
select public.admin_decide_application('d7120000-0000-4000-8000-000000000001','approve','phone_call',null,null,'Private note for the record');
reset role;
select set_eq('select event, reason, email from due',
  $$values ('application_approved',null::text,'olga71@example.test'),('application_approved',null,'mo71@example.test')$$,
  'approved: the same people hear, without the private note');
update public.memberships set role = 'staff' where user_id = 'd7100000-0000-4000-8000-000000000002';
select is((select count(*) from due where email = 'mo71@example.test'), 0::bigint, 'a manager who became staff is not told');
update public.memberships set role = 'manager' where user_id = 'd7100000-0000-4000-8000-000000000002';
update auth.users set banned_until = now() + interval '1 day' where id = 'd7100000-0000-4000-8000-000000000002';
select is((select count(*) from due where email = 'mo71@example.test'), 0::bigint, 'nor is a disabled account');
update auth.users set banned_until = null where id = 'd7100000-0000-4000-8000-000000000002';
select throws_ok('select private.decision_mail_due(21)','22023',null,'the batch is bounded');

-- ===== Queue ================================================================
create temp table ids as select id, email from due;
grant mail_server to postgres with set true, inherit false;
grant select on ids to mail_server;
grant usage on schema extensions to mail_server;
grant execute on all functions in schema extensions to mail_server;
set local role mail_server;
select ok(private.queue_decision_mail((select id from ids where email='olga71@example.test'),repeat('a',64),'v1.AAAAAAAAAAAAAAAA.'||repeat('B',60),now()+interval '6 days'), 'the mail job queues one');
select ok(not private.queue_decision_mail((select id from ids where email='olga71@example.test'),repeat('a',64),'v1.AAAAAAAAAAAAAAAA.'||repeat('B',60),now()+interval '6 days'), 'a second run does not queue it again');
select ok(not private.queue_decision_mail((select id from ids where email='mo71@example.test'),null,null,null), 'no envelope drops one the policy refuses');
reset role;
select is((select count(*) from private.mail_outbox where template='decision'), 1::bigint, 'one email is queued');
select is_empty('select 1 from due', 'nothing is left to send');

-- ===== Reviews ==============================================================
insert into public.reviews(id,listing_public_id,organisation_id,author_id,author_display,rating,body) values
  ('d7130000-0000-4000-8000-000000000001','d7120000-0000-4000-8000-000000000001','d7110000-0000-4000-8000-00000000000a','d7100000-0000-4000-8000-000000000005','Cara S.',2,'Synthetic review text');
insert into public.review_reports(review_id,reporter_id,reason) values
  ('d7130000-0000-4000-8000-000000000001','d7100000-0000-4000-8000-000000000006','Synthetic report reason');
set local role authenticated;
select public.admin_moderate_review('d7130000-0000-4000-8000-000000000001','dismiss','A real visit, fairly told.');
select public.admin_moderate_review('d7130000-0000-4000-8000-000000000001','dismiss','A real visit, fairly told.');
reset role;
select set_eq('select event, side, reason, email from due',
  $$values ('review_kept','author','A real visit, fairly told.','cara71@example.test'),
    ('review_kept','business','A real visit, fairly told.','olga71@example.test'),
    ('review_kept','business','A real visit, fairly told.','mo71@example.test')$$,
  'kept: both sides hear once, however often it is pressed');
select is((select count(*) from due), 3::bigint, 'three emails, no copies');
set local role authenticated;
select public.admin_moderate_review('d7130000-0000-4000-8000-000000000001','hide','It names a private person.');
select public.admin_moderate_review('d7130000-0000-4000-8000-000000000001','hide','It names a private person.');
reset role;
select is((select count(*) from due where event = 'review_hidden'), 3::bigint, 'hidden: both sides hear once');
select is((select count(*) from due where event = 'review_kept'), 0::bigint, 'and no longer that it stays up');
set local role authenticated;
select public.admin_moderate_review('d7130000-0000-4000-8000-000000000001','restore','The name was a business name.');
reset role;
select set_eq('select event, side from due', $$values ('review_restored','author'),('review_restored','business')$$, 'put back up: both sides hear');
select is((select count(*) from public.audit_log where target_table='reviews' and target_id='d7130000-0000-4000-8000-000000000001'), 5::bigint, 'every press is still in the audit log');
select is((select status from public.reviews where id='d7130000-0000-4000-8000-000000000001'), 'visible', 'and the review shows again');

-- Three decisions before the mail job runs once: only the last is news.
insert into public.review_reports(review_id,reporter_id,reason) values
  ('d7130000-0000-4000-8000-000000000001','d7100000-0000-4000-8000-000000000003','Synthetic second report');
set local role authenticated;
select public.admin_moderate_review('d7130000-0000-4000-8000-000000000001','dismiss','Still a fair account.');
select public.admin_moderate_review('d7130000-0000-4000-8000-000000000001','hide','It names a private person.');
select public.admin_moderate_review('d7130000-0000-4000-8000-000000000001','restore','The name is public after all.');
reset role;
select is((select string_agg(distinct event||': '||reason, '; ') || ' x' || count(*) from private.decision_mail
    where review_id = 'd7130000-0000-4000-8000-000000000001'),
  'review_restored: The name is public after all. x3', 'a newer decision replaces the unsent older ones');

-- ===== Limits ===============================================================
insert into private.mail_outbox(logical_key,template,recipient_hash,encrypted_payload,expires_at)
  select 'decision/t71/'||g,'decision',repeat('e',64),null,now()+interval '1 day' from generate_series(1,19) g;
select is_empty('select 1 from due', 'decisions leave room for sign-in emails');
delete from private.mail_outbox where logical_key like 'decision/t71/%';
update private.decision_mail set wanted_at = now() - interval '7 days';
select is_empty('select 1 from due', 'week-old news is not sent');
insert into private.decision_mail(decision_id,event,listing_public_id,review_id,recipient_user_id)
  values (gen_random_uuid(),'review_kept','d7120000-0000-4000-8000-000000000001','d7130000-0000-4000-8000-000000000001','d7100000-0000-4000-8000-000000000005');
insert into private.account_closures(user_id) values ('d7100000-0000-4000-8000-000000000005');
select is_empty('select 1 from due', 'someone closing their account is not emailed');
delete from public.reviews where id = 'd7130000-0000-4000-8000-000000000001';
select is((select count(*) from private.decision_mail where review_id = 'd7130000-0000-4000-8000-000000000001'), 0::bigint, 'deleting the review removes its rows');
select * from finish();
rollback;
