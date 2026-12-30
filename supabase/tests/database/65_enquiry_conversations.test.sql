-- Enquiry flow step 1: details, turns, replies, closing, who may read and
-- write, the owner/manager and MFA rules, deletion and export. SYNTHETIC.
--
-- Actors: Olga owner, Mo manager, Sid staff of org X; Oren owner of org Y;
-- Cara the customer; Max unrelated; Ada admin.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant execute on all functions in schema extensions to anon, authenticated, forms_server;
select plan(72);

insert into auth.users(id, email, email_confirmed_at) values
  ('d6500000-0000-4000-8000-000000000001','olga65@example.test',now()),
  ('d6500000-0000-4000-8000-000000000002','mo65@example.test',now()),
  ('d6500000-0000-4000-8000-000000000003','sid65@example.test',now()),
  ('d6500000-0000-4000-8000-000000000004','oren65@example.test',now()),
  ('d6500000-0000-4000-8000-000000000005','cara65@example.test',now()),
  ('d6500000-0000-4000-8000-000000000006','max65@example.test',now()),
  ('d6500000-0000-4000-8000-000000000007','ada65@example.test',now());
insert into public.profiles(id,display_name) values ('d6500000-0000-4000-8000-000000000005','Cara Customer')
  on conflict (id) do update set display_name = excluded.display_name;
insert into private.platform_admins(user_id) values ('d6500000-0000-4000-8000-000000000007');
insert into public.categories(slug,name) values ('t65-cat','Step 65 category (synthetic)');
insert into public.services(slug,category_slug,name) values
  ('t65-main','t65-cat','Main service (synthetic)'),('t65-extra','t65-cat','Extra service (synthetic)'),('t65-other','t65-cat','Other service (synthetic)');
insert into public.organisations(id,name) values
  ('d6510000-0000-4000-8000-00000000000a','Org X 65 (synthetic)'),('d6510000-0000-4000-8000-00000000000b','Org Y 65 (synthetic)');
insert into public.memberships(organisation_id,user_id,role,status) values
  ('d6510000-0000-4000-8000-00000000000a','d6500000-0000-4000-8000-000000000001','owner','active'),
  ('d6510000-0000-4000-8000-00000000000a','d6500000-0000-4000-8000-000000000002','manager','active'),
  ('d6510000-0000-4000-8000-00000000000a','d6500000-0000-4000-8000-000000000003','staff','active'),
  ('d6510000-0000-4000-8000-00000000000b','d6500000-0000-4000-8000-000000000004','owner','active');
insert into public.listings(public_id,organisation_id,service_slug,display_name,description,metro,mode,status,provenance_kind,provenance_reference) values
  ('d6520000-0000-4000-8000-000000000001','d6510000-0000-4000-8000-00000000000a','t65-main','Listing X 65','Synthetic description','Gauteng','mobile','live','provider_application','synthetic-65');
insert into public.listing_services(listing_public_id,organisation_id,service_slug,position) values
  ('d6520000-0000-4000-8000-000000000001','d6510000-0000-4000-8000-00000000000a','t65-extra',0);

-- ===== Grants ===============================================================
select ok(has_function_privilege('forms_server','public.submit_enquiry_details(uuid,uuid,text,boolean,text,text,text,text)','execute'), 'forms_server submits');
select is_empty($$select r from unnest(array['anon','authenticated','service_role']) r
  where has_function_privilege(r,'public.submit_enquiry_details(uuid,uuid,text,boolean,text,text,text,text)','execute')
     or has_function_privilege(r,'private.submit_enquiry_details(uuid,uuid,text,boolean,text,text,text,text)','execute')$$,
  'no API role can submit past the human check');
select is_empty($$select r, f from unnest(array['anon','service_role','forms_server']) r,
  unnest(array['public.enquiry_business_reply(uuid,text,text,integer,integer)','public.enquiry_customer_reply(uuid,text)',
    'public.close_enquiry(uuid,text)','public.my_enquiries(uuid,boolean,timestamptz,uuid,integer)']) f
  where has_function_privilege(r,f,'execute')$$, 'conversation functions need a signed-in user');
select ok(not has_table_privilege('authenticated','public.enquiry_messages','insert,update,delete')
  and not has_any_column_privilege('anon','public.enquiry_messages','select'), 'messages: no direct writes, nothing for anon');
select ok(not has_column_privilege('authenticated','public.enquiry_messages','author_id','select'), 'the author account id is not readable');
select ok(not has_function_privilege('authenticated','private.enquiry_send_limit(uuid,text)','execute'), 'the limit helper is internal');

-- ===== Submit ===============================================================
grant forms_server to postgres with set true, inherit false;
grant usage on schema extensions to forms_server;
set local role forms_server;
select throws_ok($$select public.submit_enquiry_details('d6520000-0000-4000-8000-000000000001','d6500000-0000-4000-8000-000000000005','Synthetic brakes question',true,'privacy-2026-11-11','t65-other',null,null)$$,
  '22023',null,'a service this listing does not offer is refused');
select throws_ok($$select public.submit_enquiry_details('d6520000-0000-4000-8000-000000000001','d6500000-0000-4000-8000-000000000005','Synthetic brakes question',true,'privacy-2026-11-11',null,null,'someday')$$,
  '22023',null,'an unknown timing is refused');
select throws_ok($$select public.submit_enquiry_details('d6520000-0000-4000-8000-000000000001','d6500000-0000-4000-8000-000000000005','Synthetic brakes question',true,'privacy-2026-11-11',null,'x',null)$$,
  '22023',null,'a too-short car is refused');
select throws_ok($$select public.submit_enquiry_details('d6520000-0000-4000-8000-000000000001','d6500000-0000-4000-8000-000000000005','Synthetic brakes question',false,'privacy-2026-11-11',null,null,null)$$,
  'P0001','consent_required','consent is still required');
select throws_ok($$select public.submit_enquiry_details('d6520000-0000-4000-8000-000000000001',null,'Synthetic brakes question',true,'privacy-2026-11-11',null,null,null)$$,
  'P0001','account_required','an account is still required');
select public.submit_enquiry_details('d6520000-0000-4000-8000-000000000001','d6500000-0000-4000-8000-000000000005','Synthetic brakes question',true,'privacy-2026-11-11','t65-extra','2019 Synthetic Hatch','this_week') as e \gset
select lives_ok($$select public.submit_enquiry('d6520000-0000-4000-8000-000000000001','d6500000-0000-4000-8000-000000000006','Synthetic older form message',true,'privacy-2026-11-11')$$,
  'the current app''s five-argument form still works');
reset role;
select is((select service_slug||'|'||car||'|'||timing||'|'||state from public.enquiries where id=:'e'),
  't65-extra|2019 Synthetic Hatch|this_week|business','details stored; the business acts first');
select set_config('t65.e', :'e', true) as ignored \gset

create function pg_temp.act_as(p_user text, p_aal text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub',p_user,'aal',p_aal,'role','authenticated')::text, true) $$;
create function pg_temp.e() returns uuid language sql as $$ select current_setting('t65.e')::uuid $$;
grant execute on all functions in schema pg_temp to authenticated;

-- ===== Business reply =======================================================
select pg_temp.act_as('d6500000-0000-4000-8000-000000000003');
set local role authenticated;
select throws_ok($$select public.enquiry_business_reply(pg_temp.e(),'message','Staff reply text')$$,'42501','not_allowed','staff cannot reply');
select throws_ok($$select public.close_enquiry(pg_temp.e(),'business')$$,'42501','not_allowed','staff cannot close');
reset role;
select pg_temp.act_as('d6500000-0000-4000-8000-000000000004');
set local role authenticated;
select throws_ok($$select public.enquiry_business_reply(pg_temp.e(),'message','Other business reply')$$,'42501','not_allowed','another business cannot reply');
select throws_ok($$select public.close_enquiry(pg_temp.e(),'business')$$,'42501','not_allowed','another business cannot close');
reset role;
select pg_temp.act_as('d6500000-0000-4000-8000-000000000005');
set local role authenticated;
select throws_ok($$select public.enquiry_business_reply(pg_temp.e(),'message','Customer as business')$$,'42501','not_allowed','the customer cannot reply as the business');
select throws_ok($$select public.close_enquiry(pg_temp.e(),'business')$$,'42501','not_allowed','the customer cannot close as the business');
reset role;
select pg_temp.act_as('d6500000-0000-4000-8000-000000000001');
set local role authenticated;
select throws_ok($$select public.enquiry_business_reply(pg_temp.e(),'price_range','A price with no numbers')$$,'22023',null,'a price range needs both prices');
select throws_ok($$select public.enquiry_business_reply(pg_temp.e(),'price_range','Upside down',140000,85000)$$,'22023',null,'from cannot exceed to');
select throws_ok($$select public.enquiry_business_reply(pg_temp.e(),'message','A price hidden in a message',85000,140000)$$,'22023',null,'only a price range carries prices');
select throws_ok($$select public.enquiry_business_reply(pg_temp.e(),'quote','Not a kind')$$,'22023',null,'an unknown kind is refused');
select throws_ok($$select public.enquiry_business_reply(pg_temp.e(),'message',' ')$$,'22023',null,'an empty reply is refused');
select lives_ok($$select public.enquiry_business_reply(pg_temp.e(),'price_range','Sounds like worn pads',85000,140000)$$,'the owner sends a price range');
select throws_ok($$select public.enquiry_customer_reply(pg_temp.e(),'Business as customer')$$,'42501','not_allowed','the business cannot reply as the customer');
reset role;
select is((select state from public.enquiries where id=:'e'),'customer','now the customer acts');

-- ===== Customer =============================================================
select pg_temp.act_as('d6500000-0000-4000-8000-000000000005');
set local role authenticated;
select is((select listing_name||'|'||service_name||'|'||state||'|'||last_side||'|'||price_from_cents||'|'||price_to_cents from public.my_enquiries()),
  'Listing X 65|Extra service (synthetic)|customer|business|85000|140000','My enquiries shows the latest reply');
select is((select count(*)::int from public.my_enquiries(p_id => pg_temp.e())),1,'one enquiry by id');
select is((select count(*)::int from public.my_enquiries(p_closed => true)),0,'nothing closed yet');
select is((select count(*)::int from public.enquiries),0,'the sender gets no row from the business''s table');
select is((select body from public.enquiry_messages where enquiry_id=pg_temp.e()),'Sounds like worn pads','the sender reads the reply');
select throws_ok($$select author_id from public.enquiry_messages$$,'42501',null,'but not the author''s account');
select throws_ok($$insert into public.enquiry_messages(enquiry_id,side,body) values (pg_temp.e(),'business','Forged reply')$$,'42501',null,'and cannot write directly');
select lives_ok($$select public.enquiry_customer_reply(pg_temp.e(),'Thursday works')$$,'the customer answers');
select throws_ok($$select public.my_enquiries(p_limit => 51)$$,'22023',null,'the page size is bounded');
reset role;
select is((select state from public.enquiries where id=:'e'),'business','back to the business');

-- ===== Reads by everyone else ==============================================
select pg_temp.act_as('d6500000-0000-4000-8000-000000000006');
set local role authenticated;
select is((select count(*)::int from public.enquiry_messages),0,'an unrelated person reads no messages');
select is((select count(*)::int from public.my_enquiries(p_id => pg_temp.e())),0,'nor someone else''s enquiry by id');
select throws_ok($$select public.enquiry_customer_reply(pg_temp.e(),'Not my enquiry')$$,'42501','not_allowed','nor replies to it');
select throws_ok($$select public.close_enquiry(pg_temp.e(),'customer')$$,'42501','not_allowed','nor closes it');
reset role;
select pg_temp.act_as('d6500000-0000-4000-8000-000000000003');
set local role authenticated;
select is((select count(*)::int from public.enquiry_messages),0,'staff read no messages');
reset role;
select pg_temp.act_as('d6500000-0000-4000-8000-000000000004');
set local role authenticated;
select is((select count(*)::int from public.enquiry_messages),0,'another business reads no messages');
reset role;
select pg_temp.act_as('d6500000-0000-4000-8000-000000000007');
set local role authenticated;
select is((select count(*)::int from public.enquiry_messages),0,'an admin without two-step reads none');
reset role;
select pg_temp.act_as('d6500000-0000-4000-8000-000000000007','aal2');
set local role authenticated;
select is((select count(*)::int from public.enquiry_messages where enquiry_id=pg_temp.e()),2,'an admin with two-step reads them');
reset role;
set local role anon;
select throws_ok($$select id from public.enquiry_messages$$,'42501',null,'signed out reads nothing');
reset role;

-- ===== Manager, limits, organisation MFA ===================================
select pg_temp.act_as('d6500000-0000-4000-8000-000000000002');
set local role authenticated;
select is((select count(*)::int from public.enquiry_messages where enquiry_id=pg_temp.e()),2,'a manager reads the conversation');
select lives_ok($$select public.enquiry_business_reply(pg_temp.e(),'message','Thursday at nine')$$,'and replies');
reset role;
insert into public.enquiry_messages(enquiry_id,side,body) select :'e','business','Synthetic filler' from generate_series(1,18);
set local role authenticated;
select throws_ok($$select public.enquiry_business_reply(pg_temp.e(),'message','The twenty-first')$$,'P0001','too_many_messages','twenty a side a day');
reset role;
update public.organisations set team_mfa_policy='managers' where id='d6510000-0000-4000-8000-00000000000a';
set local role authenticated;
select is((select count(*)::int from public.enquiry_messages),0,'with team two-step on, a manager without it reads nothing');
select throws_ok($$select public.enquiry_business_reply(pg_temp.e(),'message','Without two-step')$$,'P0001','mfa_required','cannot reply');
select throws_ok($$select public.close_enquiry(pg_temp.e(),'business')$$,'P0001','mfa_required','and cannot close');
reset role;
update public.organisations set team_mfa_policy='optional' where id='d6510000-0000-4000-8000-00000000000a';

-- ===== Closing ==============================================================
select pg_temp.act_as('d6500000-0000-4000-8000-000000000005');
set local role authenticated;
select throws_ok($$select public.close_enquiry(pg_temp.e(),'nobody')$$,'22023',null,'an unknown side is refused');
select lives_ok($$select public.close_enquiry(pg_temp.e(),'customer')$$,'the customer closes');
select lives_ok($$select public.close_enquiry(pg_temp.e(),'customer')$$,'closing twice is fine');
select throws_ok($$select public.enquiry_customer_reply(pg_temp.e(),'One more thing')$$,'P0001','enquiry_closed','a closed enquiry takes no replies');
select is((select closed_by from public.my_enquiries(p_closed => true)),'customer','it moves to Closed');
reset role;
select id as e2 from public.enquiries where sender_user_id='d6500000-0000-4000-8000-000000000006' \gset
select set_config('t65.e2', :'e2', true) as ignored \gset
select pg_temp.act_as('d6500000-0000-4000-8000-000000000001');
set local role authenticated;
select lives_ok($$select public.enquiry_business_reply(current_setting('t65.e2')::uuid,'decline','Sorry, we do not do this work')$$,'a business declines');
reset role;
select is((select state||'|'||closed_by from public.enquiries where id=:'e2'),'closed|business','declining closes it');

select is((select details->>'state' || '|' || (details->>'closed_by') from public.audit_log where target_table='enquiries' and target_id=:'e2' order by id desc limit 1),
  'closed|business','the audit log says how it ended');
update public.enquiries set state='business', closed_by=null, closed_at=null, sender_user_id=null where id=:'e2';
set local role authenticated;
select throws_ok($$select public.enquiry_business_reply(current_setting('t65.e2')::uuid,'message','Anyone there?')$$,'P0001','sender_unavailable','no reply to an enquiry without an account');
select lives_ok($$select public.close_enquiry(current_setting('t65.e2')::uuid,'business')$$,'but the business can close it');
reset role;
update public.memberships set status='revoked' where user_id='d6500000-0000-4000-8000-000000000002';
select pg_temp.act_as('d6500000-0000-4000-8000-000000000002');
set local role authenticated;
select is((select count(*)::int from public.enquiry_messages),0,'a removed manager reads nothing');
select throws_ok($$select public.enquiry_business_reply(pg_temp.e(),'message','I have left')$$,'42501','not_allowed','and cannot reply');
reset role;

-- ===== Export and account deletion =========================================
select is((select d->'enquiries_sent'->0->>'car' from private.personal_data('d6500000-0000-4000-8000-000000000005') d),'2019 Synthetic Hatch','the export has the details');
select is((select jsonb_array_length(d->'enquiry_messages') from private.personal_data('d6500000-0000-4000-8000-000000000005') d),21,'and the whole conversation');
select is((select jsonb_array_length(d->'enquiry_messages') from private.personal_data('d6500000-0000-4000-8000-000000000002') d),1,'a manager''s export has only their own replies');
insert into private.account_closures(user_id,requested_at,delete_after,claimed_at) values ('d6500000-0000-4000-8000-000000000005',now()-interval '15 days',now()-interval '1 day',now());
select pg_temp.act_as('d6500000-0000-4000-8000-000000000005');
set local role authenticated;
select throws_ok($$select public.enquiry_customer_reply(pg_temp.e(),'While closing')$$,'42501','not_allowed','an account being closed cannot write');
reset role;
update public.enquiries set state='customer', closed_by=null, closed_at=null where id=:'e';
select ok(private.finalize_account_deletion('d6500000-0000-4000-8000-000000000005'),'the account is deleted');
select is((select sender_name||'|'||coalesce(car,'-')||'|'||state from public.enquiries where id=:'e'),'Deleted account|-|closed','its enquiry loses name and car, and closes');
select is_empty($$select id from public.audit_log where target_table in ('enquiries','enquiry_messages')
  and details::text ~* 'cara|hatch|thursday|pads'$$,'the audit log holds no message or detail');
delete from public.enquiries where id=:'e';
select is((select count(*)::int from public.enquiry_messages where enquiry_id=:'e'),0,'replies go with their enquiry');

select * from finish();
rollback;
