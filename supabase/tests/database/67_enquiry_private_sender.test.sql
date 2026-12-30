-- Businesses see a customer's name, never their address or account. SYNTHETIC.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant execute on all functions in schema extensions to authenticated;
select plan(9);
insert into auth.users(id, email, email_confirmed_at) values
  ('d6700000-0000-4000-8000-000000000001','olga67@example.test',now()),
  ('d6700000-0000-4000-8000-000000000005','cara67@example.test',now());
insert into public.categories(slug,name) values ('t67-cat','Step 67 category (synthetic)');
insert into public.services(slug,category_slug,name) values ('t67-main','t67-cat','Main service (synthetic)');
insert into public.organisations(id,name) values ('d6710000-0000-4000-8000-00000000000a','Org 67 (synthetic)');
insert into public.memberships(organisation_id,user_id,role,status) values
  ('d6710000-0000-4000-8000-00000000000a','d6700000-0000-4000-8000-000000000001','owner','active');
insert into public.listings(public_id,organisation_id,service_slug,display_name,description,metro,mode,status,provenance_kind,provenance_reference) values
  ('d6720000-0000-4000-8000-000000000001','d6710000-0000-4000-8000-00000000000a','t67-main','Listing 67','Synthetic description','Gauteng','mobile','live','provider_application','synthetic-67');
delete from public.profiles where id = 'd6700000-0000-4000-8000-000000000005';
select lives_ok($$select private.submit_enquiry_details('d6720000-0000-4000-8000-000000000001','d6700000-0000-4000-8000-000000000005','Synthetic brakes question',true,'privacy-2026-11-11',null,null,null)$$, 'a customer without a display name sends an enquiry');
select is((select sender_name||'|'||sender_email from public.enquiries where listing_public_id = 'd6720000-0000-4000-8000-000000000001'),
  'CarworX customer|cara67@example.test', 'the name holds no address; the row still has it');
select set_eq($$select attname::text from pg_attribute where attrelid = 'public.enquiries'::regclass and attnum > 0 and not attisdropped
    and not has_column_privilege('authenticated', attrelid, attnum, 'select')$$,
  array['sender_email','sender_user_id','consent_id'], 'exactly the private columns are closed');
select ok(not has_any_column_privilege('anon','public.enquiries','select'), 'anonymous visitors read nothing');
select is_empty($$select r from unnest(array['anon','authenticated','service_role','forms_server']) r
  where has_function_privilege(r,'private.hide_sender_address()','execute')$$, 'the trigger function is internal');
set local request.jwt.claims = '{"role":"authenticated","sub":"d6700000-0000-4000-8000-000000000001","aal":"aal1"}';
set local role authenticated;
select results_eq($$select sender_name, message from public.enquiries where listing_public_id = 'd6720000-0000-4000-8000-000000000001'$$,
  $$values ('CarworX customer','Synthetic brakes question')$$, 'the owner reads the enquiry');
select throws_ok($$select sender_email from public.enquiries$$, '42501', null, 'the owner cannot read the address');
select throws_ok($$select id from public.enquiries where sender_user_id = 'd6700000-0000-4000-8000-000000000005'$$, '42501', null, 'nor search by account');
select throws_ok($$select id from public.enquiries order by sender_email$$, '42501', null, 'nor sort by address');
reset role;
select * from finish();
rollback;
