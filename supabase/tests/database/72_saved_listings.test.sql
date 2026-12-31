-- C3: a person's saved businesses are theirs alone. SYNTHETIC. Ann and Ben
-- are customers; Olga owns the listing; Ada is the admin.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant execute on all functions in schema extensions to authenticated, anon;
select plan(17);

insert into auth.users(id, email, email_confirmed_at) values
  ('d7200000-0000-4000-8000-000000000001','olga72@example.test',now()),
  ('d7200000-0000-4000-8000-000000000002','ann72@example.test',now()),
  ('d7200000-0000-4000-8000-000000000003','ben72@example.test',now());
insert into public.categories(slug,name) values ('t72-cat','Step 72 category (synthetic)');
insert into public.services(slug,category_slug,name) values ('t72-main','t72-cat','Main service (synthetic)');
insert into public.organisations(id,name) values ('d7210000-0000-4000-8000-00000000000a','Org 72 (synthetic)');
insert into public.memberships(organisation_id,user_id,role,status) values
  ('d7210000-0000-4000-8000-00000000000a','d7200000-0000-4000-8000-000000000001','owner','active');
insert into public.listings(public_id,organisation_id,service_slug,display_name,description,metro,mode,status,provenance_kind,provenance_reference) values
  ('d7220000-0000-4000-8000-000000000001','d7210000-0000-4000-8000-00000000000a','t72-main','Listing 72','Synthetic description','Gauteng','mobile','draft','provider_application','synthetic-72'),
  ('d7220000-0000-4000-8000-000000000002','d7210000-0000-4000-8000-00000000000a','t72-main','Draft 72','Synthetic description','Gauteng','mobile','draft','provider_application','synthetic-72b');
set local session_replication_role = replica;
update public.listings set status = 'live' where public_id = 'd7220000-0000-4000-8000-000000000001';
set local session_replication_role = origin;

select ok((select relrowsecurity from pg_class where oid = 'public.saved_listings'::regclass), 'RLS is on');
select ok(not has_table_privilege('anon','public.saved_listings','select,insert,update,delete'), 'signed-out visitors have no access');
select ok(not has_table_privilege('authenticated','public.saved_listings','update'), 'a row is never changed');
select ok(not has_column_privilege('authenticated','public.saved_listings','user_id','insert'), 'nobody names whose list it is');
select ok(not has_function_privilege('authenticated','private.limit_saved_listings()','execute'), 'the limit is only a trigger');

set local role authenticated;
set local request.jwt.claims = '{"sub":"d7200000-0000-4000-8000-000000000002"}';
select lives_ok($$insert into public.saved_listings(listing_public_id) values ('d7220000-0000-4000-8000-000000000001')$$, 'Ann saves a live business');
select throws_ok($$insert into public.saved_listings(listing_public_id) values ('d7220000-0000-4000-8000-000000000001')$$, '23505', null, 'once only');
select throws_ok($$insert into public.saved_listings(listing_public_id) values ('d7220000-0000-4000-8000-000000000002')$$, '42501', null, 'not one that is not live');
select throws_ok($$insert into public.saved_listings(user_id, listing_public_id) values ('d7200000-0000-4000-8000-000000000003','d7220000-0000-4000-8000-000000000001')$$, '42501', null, 'not into another list');
select is((select count(*) from public.saved_listings), 1::bigint, 'Ann sees her one');

set local request.jwt.claims = '{"sub":"d7200000-0000-4000-8000-000000000003"}';
select is((select count(*) from public.saved_listings), 0::bigint, 'Ben sees nothing of it');
delete from public.saved_listings;
set local request.jwt.claims = '{"sub":"d7200000-0000-4000-8000-000000000001"}';
select is((select count(*) from public.saved_listings), 0::bigint, 'nor does the business owner');
set local request.jwt.claims = '{"sub":"5eed0000-0000-4000-8000-000000000004","aal":"aal2"}';
select is((select count(*) from public.saved_listings), 0::bigint, 'nor an admin');
reset role;
select is((select count(*) from public.saved_listings), 1::bigint, 'and Ben could not remove it');
select is((select d->'saved_businesses'->0->>'listing' || ' ' || jsonb_array_length(d->'saved_businesses')
  from private.personal_data('d7200000-0000-4000-8000-000000000002') d), 'Listing 72 1', 'the download lists it');

-- The 200 limit.
set local session_replication_role = replica;
insert into public.saved_listings(user_id, listing_public_id)
  select 'd7200000-0000-4000-8000-000000000003', gen_random_uuid() from generate_series(1,200);
set local session_replication_role = origin;
set local role authenticated;
set local request.jwt.claims = '{"sub":"d7200000-0000-4000-8000-000000000003"}';
select throws_ok($$insert into public.saved_listings(listing_public_id) values ('d7220000-0000-4000-8000-000000000001')$$, 'P0001', 'saved_limit', '200 is the most');
reset role;
delete from auth.users where id = 'd7200000-0000-4000-8000-000000000002';
select is((select count(*) from public.saved_listings where user_id = 'd7200000-0000-4000-8000-000000000002'), 0::bigint, 'deleting the account deletes the list');
select * from finish();
rollback;
