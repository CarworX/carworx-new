-- C2: changing a live listing. SYNTHETIC. Olga owner, Mo manager, Sid staff,
-- Zed a stranger; Ada is the admin.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant execute on all functions in schema extensions to authenticated;
select plan(40);

insert into auth.users(id, email, email_confirmed_at) values
  ('d7300000-0000-4000-8000-000000000001','olga73@example.test',now()),
  ('d7300000-0000-4000-8000-000000000002','mo73@example.test',now()),
  ('d7300000-0000-4000-8000-000000000003','sid73@example.test',now()),
  ('d7300000-0000-4000-8000-000000000004','zed73@example.test',now());
insert into public.categories(slug,name) values ('t73-cat','Step 73 category (synthetic)');
insert into public.services(slug,category_slug,name) values
  ('t73-a','t73-cat','A (synthetic)'),('t73-b','t73-cat','B (synthetic)'),('t73-c','t73-cat','C (synthetic)');
insert into public.organisations(id,name) values ('d7310000-0000-4000-8000-00000000000a','Org 73 (synthetic)');
insert into public.memberships(organisation_id,user_id,role,status) values
  ('d7310000-0000-4000-8000-00000000000a','d7300000-0000-4000-8000-000000000001','owner','active'),
  ('d7310000-0000-4000-8000-00000000000a','d7300000-0000-4000-8000-000000000002','manager','active'),
  ('d7310000-0000-4000-8000-00000000000a','d7300000-0000-4000-8000-000000000003','staff','active');
insert into public.coordinate_sources(id,organisation_id,source_kind,licence_note) values
  ('d7330000-0000-4000-8000-000000000001','d7310000-0000-4000-8000-00000000000a','provider_supplied','synthetic');
insert into public.branches(public_id,organisation_id,name,public_address,public_latitude,public_longitude,coordinate_source_id) values
  ('d7340000-0000-4000-8000-000000000001','d7310000-0000-4000-8000-00000000000a','Shop','1 Old Street',-26.1,28.1,'d7330000-0000-4000-8000-000000000001');
insert into public.listings(public_id,organisation_id,service_slug,branch_public_id,display_name,description,metro,mode,status,provenance_kind,provenance_reference) values
  ('d7320000-0000-4000-8000-000000000001','d7310000-0000-4000-8000-00000000000a','t73-a','d7340000-0000-4000-8000-000000000001','Old Name 73','The old description','Gauteng','fixed','live','provider_application','synthetic-73'),
  ('d7320000-0000-4000-8000-000000000002','d7310000-0000-4000-8000-00000000000a','t73-a',null,'Mobile 73','A mobile description','Gauteng','mobile','live','provider_application','synthetic-73b'),
  ('d7320000-0000-4000-8000-000000000003','d7310000-0000-4000-8000-00000000000a','t73-a',null,'Sent 73','A submitted description','Gauteng','mobile','submitted','provider_application','synthetic-73c');
insert into public.listing_services(listing_public_id,organisation_id,service_slug,position) values
  ('d7320000-0000-4000-8000-000000000001','d7310000-0000-4000-8000-00000000000a','t73-a',0);
insert into public.service_areas(listing_public_id,listing_mode,organisation_id,centre_latitude,centre_longitude,radius_km,coordinate_source_id) values
  ('d7320000-0000-4000-8000-000000000002','mobile','d7310000-0000-4000-8000-00000000000a',-26.2,28.2,20,'d7330000-0000-4000-8000-000000000001');
insert into public.verifications(organisation_id,listing_public_id,method,verified_by,evidence_reference) values
  ('d7310000-0000-4000-8000-00000000000a','d7320000-0000-4000-8000-000000000001','premises_visited','5eed0000-0000-4000-8000-000000000004','synthetic'),
  ('d7310000-0000-4000-8000-00000000000a','d7320000-0000-4000-8000-000000000001','identity_checked','5eed0000-0000-4000-8000-000000000004','synthetic');

-- ===== Grants ===============================================================
select ok((select relrowsecurity from pg_class where oid='public.listing_edits'::regclass), 'RLS is on');
select ok(not has_table_privilege('authenticated','public.listing_edits','insert,update,delete')
  and not has_table_privilege('anon','public.listing_edits','select'), 'nobody writes the table directly');
select is_empty($$select f from unnest(array['public.propose_listing_text(uuid,text,text)','public.withdraw_listing_text(uuid)',
  'public.admin_decide_listing_text(uuid,timestamptz,boolean,text)','public.set_listing_services(uuid,text[])',
  'public.set_listing_place(uuid,text,text,double precision,double precision,text,integer)',
  'private.listing_to_edit(uuid,text[])','private.drop_listing_edit()']) f where has_function_privilege('anon',f,'execute')$$, 'signed-out visitors can run none of it');
select ok(not has_function_privilege('authenticated','private.listing_to_edit(uuid,text[])','execute'), 'the shared check is internal');

-- ===== Words ================================================================
create temp view shown as select display_name, description from public.listings where public_id='d7320000-0000-4000-8000-000000000001';
grant select on shown to authenticated;
set local role authenticated;
set local request.jwt.claims = '{"sub":"d7300000-0000-4000-8000-000000000003"}';
select throws_ok($$select public.propose_listing_text('d7320000-0000-4000-8000-000000000001','New Name 73','The new description')$$,'42501',null,'staff can not propose');
set local request.jwt.claims = '{"sub":"d7300000-0000-4000-8000-000000000004"}';
select throws_ok($$select public.propose_listing_text('d7320000-0000-4000-8000-000000000001','New Name 73','The new description')$$,'42501',null,'nor a stranger');
select throws_ok($$select public.propose_listing_text('d7320000-0000-4000-8000-00000000ffff','New Name 73','The new description')$$,'42501',null,'who learns nothing about which listings exist');
set local request.jwt.claims = '{"sub":"d7300000-0000-4000-8000-000000000002"}';
select lives_ok($$select public.propose_listing_text('d7320000-0000-4000-8000-000000000001','New Name 73','The new description')$$,'a manager can');
select throws_ok($$select public.propose_listing_text('d7320000-0000-4000-8000-000000000001','x','The new description')$$,'22023',null,'within the usual limits');
select throws_ok($$select public.propose_listing_text('d7320000-0000-4000-8000-000000000003','New Name 73','The new description')$$,'P0001','not_editable','and only while it is live');
reset role;
select row_eq('select * from shown', row('Old Name 73'::text,'The old description'::text), 'the old words stay up');
set local role authenticated;
select is((select status from public.listing_edits), 'waiting', 'the business sees its proposal waiting');
set local request.jwt.claims = '{"sub":"d7300000-0000-4000-8000-000000000003"}';
select is((select count(*) from public.listing_edits), 0::bigint, 'staff do not');
set local request.jwt.claims = '{"sub":"d7300000-0000-4000-8000-000000000004"}';
select is((select count(*) from public.listing_edits), 0::bigint, 'nor does a stranger');
set local request.jwt.claims = '{"sub":"5eed0000-0000-4000-8000-000000000004","aal":"aal1"}';
select is((select count(*) from public.listing_edits), 0::bigint, 'nor an admin without their second step');
select throws_ok($$select public.admin_decide_listing_text('d7320000-0000-4000-8000-000000000001',now(),true,null)$$,'42501',null,'who can not decide either');
set local request.jwt.claims = '{"sub":"d7300000-0000-4000-8000-000000000001","aal":"aal2"}';
select throws_ok($$select public.admin_decide_listing_text('d7320000-0000-4000-8000-000000000001',(select submitted_at from public.listing_edits),true,null)$$,'42501',null,'nor can the owner approve their own words');

set local request.jwt.claims = '{"sub":"5eed0000-0000-4000-8000-000000000004","aal":"aal2"}';
select throws_ok($$select public.admin_decide_listing_text('d7320000-0000-4000-8000-000000000001',now() - interval '1 hour',true,null)$$,'P0001','edit_changed','words the admin did not read are not approved');
select throws_ok($$select public.admin_decide_listing_text('d7320000-0000-4000-8000-000000000001',(select submitted_at from public.listing_edits),false,null)$$,'22023',null,'sending back needs a reason');
select lives_ok($$select public.admin_decide_listing_text('d7320000-0000-4000-8000-000000000001',(select submitted_at from public.listing_edits),false,'Leave the phone number out')$$,'the admin sends it back');
set local request.jwt.claims = '{"sub":"d7300000-0000-4000-8000-000000000001"}';
select is((select status||': '||reason from public.listing_edits), 'returned: Leave the phone number out', 'the owner sees why');
reset role;
select set_eq($$select event, side, reason, email from private.decision_mail_due(20) where listing_public_id='d7320000-0000-4000-8000-000000000001'$$,
  $$values ('text_returned','business','Leave the phone number out','olga73@example.test'),('text_returned','business','Leave the phone number out','mo73@example.test')$$,'and is emailed');
set local role authenticated;
select public.propose_listing_text('d7320000-0000-4000-8000-000000000001','New Name 73','The newer description');
set local request.jwt.claims = '{"sub":"5eed0000-0000-4000-8000-000000000004","aal":"aal2"}';
select public.admin_decide_listing_text('d7320000-0000-4000-8000-000000000001',(select submitted_at from public.listing_edits),true,null);
reset role;
select row_eq('select * from shown', row('New Name 73'::text,'The newer description'::text), 'approved words go up');
select ok((select slug = 'new-name-73-gauteng' and former_slugs @> array['old-name-73-gauteng'] from public.listings where public_id='d7320000-0000-4000-8000-000000000001'), 'and the old address still forwards');
select is((select count(*) from public.listing_edits), 0::bigint, 'nothing is left waiting');
select is((select string_agg(distinct event,',') from private.decision_mail where listing_public_id='d7320000-0000-4000-8000-000000000001'),'text_approved','one email says so, in place of the older one');

set local role authenticated;
set local request.jwt.claims = '{"sub":"d7300000-0000-4000-8000-000000000001"}';
select public.propose_listing_text('d7320000-0000-4000-8000-000000000001','Third Name 73','The newer description');
select public.withdraw_listing_text('d7320000-0000-4000-8000-000000000001');
select is((select count(*) from public.listing_edits), 0::bigint, 'a proposal can be taken back');

-- ===== Services =============================================================
select throws_ok($$select public.set_listing_services('d7320000-0000-4000-8000-000000000001',array['t73-b','t73-b'])$$,'22023',null,'no service twice');
select throws_ok($$select public.set_listing_services('d7320000-0000-4000-8000-000000000001','{}')$$,'22023',null,'at least one');
select throws_ok($$select public.set_listing_services('d7320000-0000-4000-8000-000000000003',array['t73-b'])$$,'P0001','not_editable','not while an admin is reading the application');
select lives_ok($$select public.set_listing_services('d7320000-0000-4000-8000-000000000001',array['t73-b','t73-c','t73-a'])$$,'services change at once');
reset role;
select is((select l.service_slug||' '||(select string_agg(s.service_slug,',' order by position) from public.listing_services s where s.listing_public_id=l.public_id)
  from public.listings l where public_id='d7320000-0000-4000-8000-000000000001'),'t73-b t73-b,t73-c,t73-a','and the first is the main one');

-- ===== Place ================================================================
set local role authenticated;
select throws_ok($$select public.set_listing_place('d7320000-0000-4000-8000-000000000001','Call 082 000 0000 Now','2 New Street',null,null,null,null)$$,'22023',null,'a metro is from the list, never free text');
select throws_ok($$select public.set_listing_place('d7320000-0000-4000-8000-000000000001','Gauteng','2 New Street',51.5,0.1,'tap',null)$$,'22023',null,'only in South Africa');
select throws_ok($$select public.set_listing_place('d7320000-0000-4000-8000-000000000002','Gauteng','2 New Street',null,null,null,30)$$,'22023',null,'a mobile business has no public address to give away');
select public.set_listing_place('d7320000-0000-4000-8000-000000000001','Gauteng','1 Old Street',null,null,null,null);
reset role;
select is((select count(*) from public.verifications where listing_public_id='d7320000-0000-4000-8000-000000000001' and revoked_at is null),2::bigint,'saving the same place keeps the labels');
set local role authenticated;
select public.set_listing_place('d7320000-0000-4000-8000-000000000001','Limpopo','2 New Street',-23.9,29.45,'tap',null);
select public.set_listing_place('d7320000-0000-4000-8000-000000000002','Gauteng',null,null,null,null,35);
reset role;
select is((select l.metro||' '||b.public_address||' '||b.public_latitude from public.listings l join public.branches b on b.public_id=l.branch_public_id
  where l.public_id='d7320000-0000-4000-8000-000000000001'),'Limpopo 2 New Street -23.9','a new place shows at once');
select is((select string_agg(method,',') from public.verifications where listing_public_id='d7320000-0000-4000-8000-000000000001' and revoked_at is null),'identity_checked','and the premises label goes until somebody visits');
select is((select radius_km||' '||centre_latitude from public.service_areas where listing_public_id='d7320000-0000-4000-8000-000000000002'),'35 -26.2','a mobile business changes its distance and keeps its base');

-- ===== Leaving live ==========================================================
set local role authenticated;
select public.propose_listing_text('d7320000-0000-4000-8000-000000000001','Fourth Name 73','The newer description');
select public.close_listing('d7320000-0000-4000-8000-000000000001');
select is((select count(*) from public.listing_edits), 0::bigint, 'closing a listing drops the waiting words');
reset role;
select * from finish();
rollback;
