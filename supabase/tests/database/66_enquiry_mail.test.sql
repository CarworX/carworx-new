-- Enquiry flow step 4: who gets an email, when, and that no web role can read
-- an address. SYNTHETIC. Olga owner, Mo manager, Sid staff; Cara the customer.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant execute on all functions in schema extensions to authenticated, forms_server;
select plan(32);

insert into auth.users(id, email, email_confirmed_at) values
  ('d6600000-0000-4000-8000-000000000001','olga66@example.test',now()),
  ('d6600000-0000-4000-8000-000000000002','mo66@example.test',now()),
  ('d6600000-0000-4000-8000-000000000003','sid66@example.test',now()),
  ('d6600000-0000-4000-8000-000000000005','cara66@example.test',now());
insert into public.categories(slug,name) values ('t66-cat','Step 66 category (synthetic)');
insert into public.services(slug,category_slug,name) values ('t66-main','t66-cat','Main service (synthetic)');
insert into public.organisations(id,name) values ('d6610000-0000-4000-8000-00000000000a','Org 66 (synthetic)');
insert into public.memberships(organisation_id,user_id,role,status) values
  ('d6610000-0000-4000-8000-00000000000a','d6600000-0000-4000-8000-000000000001','owner','active'),
  ('d6610000-0000-4000-8000-00000000000a','d6600000-0000-4000-8000-000000000002','manager','active'),
  ('d6610000-0000-4000-8000-00000000000a','d6600000-0000-4000-8000-000000000003','staff','active');
insert into public.listings(public_id,organisation_id,service_slug,display_name,description,metro,mode,status,provenance_kind,provenance_reference) values
  ('d6620000-0000-4000-8000-000000000001','d6610000-0000-4000-8000-00000000000a','t66-main','Listing 66','Synthetic description','Gauteng','mobile','live','provider_application','synthetic-66');

-- ===== Grants ===============================================================
select ok((select relrowsecurity from pg_class where oid = 'private.enquiry_mail'::regclass), 'RLS is on');
select is_empty($$select r from unnest(array['anon','authenticated','service_role','forms_server','mail_server','mail_producer']) r
  where has_table_privilege(r,'private.enquiry_mail','select,insert,update,delete')$$, 'no role reads or writes the table');
select is_empty($$select r, f from unnest(array['anon','authenticated','service_role','forms_server','mail_producer']) r,
  unnest(array['private.enquiry_mail_due(integer)','private.queue_enquiry_mail(uuid,integer,text,text,timestamptz)',
    'private.want_enquiry_mail(uuid,uuid,uuid,text)','private.note_enquiry_mail()']) f
  where has_function_privilege(r,f,'execute')$$, 'no web role can learn an address');
select is((select count(*) from unnest(array['private.enquiry_mail_due(integer)','private.queue_enquiry_mail(uuid,integer,text,text,timestamptz)',
    'private.want_enquiry_mail(uuid,uuid,uuid,text)','private.note_enquiry_mail()']) f
  where has_function_privilege('mail_server',f,'execute')), 2::bigint, 'the mail job gets exactly its two');

-- ===== A new enquiry ========================================================
create temp table due as select * from private.enquiry_mail_due(20) with no data;
select lives_ok($$select private.submit_enquiry_details('d6620000-0000-4000-8000-000000000001','d6600000-0000-4000-8000-000000000005','Synthetic brakes question',true,'privacy-2026-11-11',null,null,null)$$, 'a customer sends an enquiry');
create temp table e66 as select id from public.enquiries where listing_public_id = 'd6620000-0000-4000-8000-000000000001';
select set_eq($$select event, email, business from private.enquiry_mail_due(20) where enquiry_id = (select id from e66)$$,
  $$values ('sent','cara66@example.test','Listing 66'),('new','olga66@example.test','Listing 66'),('new','mo66@example.test','Listing 66')$$,
  'the customer, owner and manager are told; staff are not');
select throws_ok($$select private.enquiry_mail_due(21)$$,'22023',null,'the batch is bounded');
update public.memberships set role = 'staff' where user_id = 'd6600000-0000-4000-8000-000000000002';
select is((select count(*) from private.enquiry_mail_due(20) where email = 'mo66@example.test'), 0::bigint, 'a manager who became staff is not');
update public.memberships set role = 'manager' where user_id = 'd6600000-0000-4000-8000-000000000002';
update auth.users set banned_until = now() + interval '1 day' where id = 'd6600000-0000-4000-8000-000000000002';
select is((select count(*) from private.enquiry_mail_due(20) where email = 'mo66@example.test'), 0::bigint, 'nor is a disabled account');
update auth.users set banned_until = null where id = 'd6600000-0000-4000-8000-000000000002';

-- ===== Queue ================================================================
insert into due select * from private.enquiry_mail_due(20) where enquiry_id = (select id from e66);
grant mail_server to postgres with set true, inherit false;
grant select on due to mail_server;
grant usage on schema extensions to mail_server;
grant execute on all functions in schema extensions to mail_server;
set local role mail_server;
select ok(private.queue_enquiry_mail((select id from due where event='sent'),1,repeat('c',64),'v1.AAAAAAAAAAAAAAAA.'||repeat('B',60),now()+interval '23 hours'), 'the mail job queues one');
select ok(not private.queue_enquiry_mail((select id from due where event='sent'),1,repeat('c',64),'v1.AAAAAAAAAAAAAAAA.'||repeat('B',60),now()+interval '23 hours'), 'a second run does not queue it again');
select throws_ok($$select private.queue_enquiry_mail((select id from due where email='olga66@example.test'),1,repeat('d',64),'v1.AAAAAAAAAAAAAAAA.'||repeat('B',60),now()+interval '2 days')$$,'22023',null,'an enquiry email lives at most a day');
select ok(private.queue_enquiry_mail((select id from due where email='olga66@example.test'),1,repeat('d',64),'v1.AAAAAAAAAAAAAAAA.'||repeat('B',60),now()+interval '23 hours'), 'a refused queue can be tried again');
select ok(not private.queue_enquiry_mail((select id from due where email='mo66@example.test'),1,null,null,null), 'no envelope drops one the policy refuses');
reset role;
select is((select count(*) from private.mail_outbox where template='enquiry' and recipient_hash in (repeat('c',64),repeat('d',64))), 2::bigint, 'two emails are queued');
select is_empty($$select 1 from private.enquiry_mail_due(20) where enquiry_id = (select id from e66)$$, 'nothing is left to send');

-- ===== Replies ==============================================================
insert into public.enquiry_messages(enquiry_id, side, body) values ((select id from e66),'business','Synthetic answer');
update public.enquiries set state = 'customer' where id = (select id from e66);
select results_eq($$select event, email from private.enquiry_mail_due(20) where enquiry_id = (select id from e66)$$, $$values ('reply','cara66@example.test')$$, 'the customer hears about a reply');
insert into public.enquiry_messages(enquiry_id, side, body) values ((select id from e66),'business','Synthetic second answer');
select is((select seq from private.enquiry_mail where enquiry_id = (select id from e66) and event = 'reply'), 1, 'a second reply joins the waiting email');
update public.enquiries set state = 'business' where id = (select id from e66);
select is_empty($$select 1 from private.enquiry_mail_due(20) where enquiry_id = (select id from e66)$$, 'not when they have already answered');
update public.enquiries set state = 'closed', closed_by = 'business', closed_at = now() where id = (select id from e66);
select is((select count(*) from private.enquiry_mail_due(20) where enquiry_id = (select id from e66)), 1::bigint, 'a decline is still told');
update public.enquiries set state = 'customer', closed_by = null, closed_at = null where id = (select id from e66);
select ok(private.queue_enquiry_mail((select id from private.enquiry_mail where enquiry_id=(select id from e66) and event='reply'),1,repeat('c',64),'v1.AAAAAAAAAAAAAAAA.'||repeat('B',60),now()+interval '23 hours'), 'the reply email is queued');
insert into public.enquiry_messages(enquiry_id, side, body) values ((select id from e66),'business','Synthetic third answer');
select is((select seq from private.enquiry_mail where enquiry_id = (select id from e66) and event = 'reply'), 2, 'a later reply is a new email');
select is_empty($$select 1 from private.enquiry_mail_due(20) where enquiry_id = (select id from e66)$$, 'but not within 10 minutes');
update private.enquiry_mail set queued_at = now() - interval '11 minutes' where enquiry_id = (select id from e66);
select is((select count(*) from private.enquiry_mail_due(20) where enquiry_id = (select id from e66)), 1::bigint, 'after that it goes');

-- ===== Limits ===============================================================
insert into private.mail_outbox(logical_key,template,recipient_hash,encrypted_payload,expires_at)
  select 'enquiry/t66/'||g,'enquiry',repeat('e',64),null,now()+interval '1 day' from generate_series(1,60) g;
select is_empty($$select 1 from private.enquiry_mail_due(20)$$, 'enquiries leave room for sign-in emails');
update private.mail_outbox set created_at = now() - interval '30 hours', first_attempt_at = now() - interval '20 hours' where logical_key like 'enquiry/t66/%';
select is_empty($$select 1 from private.enquiry_mail_due(20)$$, 'late sends from a backlog still count');
delete from private.mail_outbox where logical_key like 'enquiry/t66/%';
update private.mail_outbox set state = 'bounced', encrypted_payload = null where recipient_hash = repeat('c',64);
select ok(not private.queue_enquiry_mail((select id from private.enquiry_mail where enquiry_id=(select id from e66) and event='reply'),2,repeat('c',64),'v1.AAAAAAAAAAAAAAAA.'||repeat('B',60),now()+interval '23 hours'), 'a bounced address is dropped quietly');
update private.enquiry_mail set pending = true, wanted_at = now() - interval '25 hours' where enquiry_id = (select id from e66);
insert into public.enquiry_messages(enquiry_id, side, body) values ((select id from e66),'business','Synthetic late answer');
select is((select array_agg(event) from private.enquiry_mail where enquiry_id = (select id from e66) and wanted_at = now()), array['reply'], 'a new message makes a waiting email news again');
update private.enquiry_mail set wanted_at = now() - interval '25 hours' where enquiry_id = (select id from e66);
select is_empty($$select 1 from private.enquiry_mail_due(20) where enquiry_id = (select id from e66)$$, 'day-old news is not sent');
select is((select count(*) from private.enquiry_mail where enquiry_id = (select id from e66) and pending), 0::bigint, 'and is forgotten');

-- ===== Before accounts ======================================================
insert into public.consents(id, purpose, notice_version, subject_email) values
  ('d6640000-0000-4000-8000-000000000001','enquiry_share_with_provider','privacy-2026-11-11','old66@example.test');
insert into public.enquiries(id, listing_public_id, organisation_id, sender_name, sender_email, message, consent_id)
  select 'd6630000-0000-4000-8000-000000000001', listing_public_id, organisation_id, 'Old Sender', 'old66@example.test', 'Synthetic old message', 'd6640000-0000-4000-8000-000000000001'
  from public.enquiries where id = (select id from e66);
select is((select count(*) from private.enquiry_mail where enquiry_id = 'd6630000-0000-4000-8000-000000000001'), 0::bigint, 'an enquiry without an account tells nobody');
delete from public.enquiries where id = (select id from e66);
select is((select count(*) from private.enquiry_mail where enquiry_id = (select id from e66)), 0::bigint, 'deleting the enquiry removes its rows');
select * from finish();
rollback;
