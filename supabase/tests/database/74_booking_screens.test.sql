-- B3: what the business's booking screens read and take back: customer names,
-- the staff job list, closures, travel distances and closing a listing.
-- Same people and records as 72_bookings_access. Rolled back. SYNTHETIC.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant usage on schema extensions to booking_contract;
grant execute on all functions in schema extensions to anon, authenticated, booking_contract;
-- Let the test session act as the contract role (rolled back with the rest).
grant booking_contract to postgres;
create schema tests;
grant usage on schema tests to anon, authenticated, booking_contract;
create table tests.ids (k text primary key, v uuid not null);
-- Remember an id under a short key; tests.id() reads it back (any role).
create function tests.put(p_k text, p_v uuid) returns void language sql security definer set search_path = '' as $$
  insert into tests.ids(k, v) values (p_k, p_v) on conflict (k) do update set v = excluded.v $$;
create function tests.id(p_k text) returns uuid language sql stable security definer set search_path = '' as $$
  select v from tests.ids where k = p_k $$;
-- The n-th (0-based) day at least 14 days out that is not an SA public
-- holiday, so every slot is in the future, past the 2-business-hour accept
-- window, and never lands on a holiday whatever the run date.
create function tests.day(p_n int default 0) returns date language sql stable security definer set search_path = '' as $$
  select d::date from generate_series(current_date + 14, current_date + 90, interval '1 day') d
  where not private.is_public_holiday(d::date) order by d offset p_n limit 1 $$;
create function tests.at(p_hhmi text, p_n int default 0) returns timestamptz language sql stable set search_path = '' as $$
  select (tests.day(p_n) + p_hhmi::time) at time zone 'Africa/Johannesburg' $$;
create function tests.span(p_from text, p_to text, p_n int default 0) returns tstzrange language sql stable set search_path = '' as $$
  select tstzrange(tests.at(p_from, p_n), tests.at(p_to, p_n), '[)') $$;
-- Act as a signed-in user (call, then `set local role authenticated`).
create function tests.act(p_user uuid, p_aal text default 'aal1') returns void language sql set search_path = '' as $$
  select null::void from (select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text, true)) s $$;
grant execute on all functions in schema tests to anon, authenticated, booking_contract;

-- People: owner, manager, two staff of org A; owner of org B; two customers; an admin.
insert into auth.users (id, email, email_confirmed_at) values
  ('c0000000-0000-4000-8000-000000000001','olga.owner@example.test',now()),
  ('c0000000-0000-4000-8000-000000000002','mia.manager@example.test',now()),
  ('c0000000-0000-4000-8000-000000000003','sid.staff@example.test',now()),
  ('c0000000-0000-4000-8000-000000000004','sam.staff@example.test',now()),
  ('c0000000-0000-4000-8000-000000000005','bob.otherorg@example.test',now()),
  ('c0000000-0000-4000-8000-000000000006','cara.customer@example.test',now()),
  ('c0000000-0000-4000-8000-000000000007','cody.customer@example.test',now()),
  ('c0000000-0000-4000-8000-000000000008','ada.admin@example.test',now());
insert into private.platform_admins(user_id) values ('c0000000-0000-4000-8000-000000000008');
insert into public.categories(slug,name) values ('bk-cat','Bookings test category (synthetic)');
insert into public.services(slug,category_slug,name) values ('bk-wash','bk-cat','Bookings test wash (synthetic)');
insert into public.organisations(id,name) values
  ('c1000000-0000-4000-8000-00000000000a','Org A Wash (synthetic)'),
  ('c1000000-0000-4000-8000-00000000000b','Org B Wash (synthetic)');
insert into public.memberships(id,organisation_id,user_id,role,status) values
  ('c2000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-00000000000a','c0000000-0000-4000-8000-000000000001','owner','active'),
  ('c2000000-0000-4000-8000-000000000002','c1000000-0000-4000-8000-00000000000a','c0000000-0000-4000-8000-000000000002','manager','active'),
  ('c2000000-0000-4000-8000-000000000003','c1000000-0000-4000-8000-00000000000a','c0000000-0000-4000-8000-000000000003','staff','active'),
  ('c2000000-0000-4000-8000-000000000004','c1000000-0000-4000-8000-00000000000a','c0000000-0000-4000-8000-000000000004','staff','active'),
  ('c2000000-0000-4000-8000-000000000005','c1000000-0000-4000-8000-00000000000b','c0000000-0000-4000-8000-000000000005','owner','active');
insert into public.coordinate_sources(id,organisation_id,source_kind,licence_note) values
  ('c3000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-00000000000a','provider_supplied','Synthetic');
insert into public.branches(public_id,organisation_id,name,public_address,public_latitude,public_longitude,coordinate_source_id) values
  ('c4000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-00000000000a','Synthetic','1 Synthetic Road',-26.1,28.0,'c3000000-0000-4000-8000-000000000001');
insert into public.listings(public_id,organisation_id,service_slug,branch_public_id,display_name,description,metro,mode,status,provenance_kind,provenance_reference) values
  ('c5000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-00000000000a','bk-wash','c4000000-0000-4000-8000-000000000001','Synthetic fixed','Synthetic','Gauteng','fixed','live','admin_import','Synthetic'),
  ('c5000000-0000-4000-8000-000000000002','c1000000-0000-4000-8000-00000000000a','bk-wash',null,'Synthetic mobile','Synthetic','Gauteng','mobile','live','admin_import','Synthetic');
insert into public.service_areas(listing_public_id,organisation_id,centre_latitude,centre_longitude,radius_km,coordinate_source_id) values
  ('c5000000-0000-4000-8000-000000000002','c1000000-0000-4000-8000-00000000000a',-26.1,28.0,40,'c3000000-0000-4000-8000-000000000001');
-- Resources: one bay of capacity 2; two calendars of capacity 1 (A20); one mobile team of capacity 1.
insert into public.resources(id,organisation_id,kind,name,capacity,mobile) values
  ('c6000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-00000000000a','bay','Bay cap 2',2,false),
  ('c6000000-0000-4000-8000-000000000002','c1000000-0000-4000-8000-00000000000a','calendar','Calendar 1',1,false),
  ('c6000000-0000-4000-8000-000000000003','c1000000-0000-4000-8000-00000000000a','calendar','Calendar 2',1,false),
  ('c6000000-0000-4000-8000-000000000004','c1000000-0000-4000-8000-00000000000a','team','Mobile team',1,true);
insert into public.resource_hours(resource_id,organisation_id,weekday,opens,closes)
  select r.id, r.organisation_id, w, '06:00', '20:00' from public.resources r, generate_series(1,7) w
  where r.organisation_id = 'c1000000-0000-4000-8000-00000000000a';
insert into public.service_offers(id,organisation_id,listing_public_id,name,pricing,price_minor,duration_minutes,buffer_minutes,resource_kind) values
  ('c7000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-00000000000a','c5000000-0000-4000-8000-000000000001','Fixed wash (bay)','fixed',25000,60,0,'bay'),
  ('c7000000-0000-4000-8000-000000000002','c1000000-0000-4000-8000-00000000000a','c5000000-0000-4000-8000-000000000001','Quoted repair (bay)','quote',null,60,0,'bay'),
  ('c7000000-0000-4000-8000-000000000003','c1000000-0000-4000-8000-00000000000a','c5000000-0000-4000-8000-000000000001','Detail with 15 min buffer (calendar)','fixed',40000,60,15,'calendar'),
  ('c7000000-0000-4000-8000-000000000004','c1000000-0000-4000-8000-00000000000a','c5000000-0000-4000-8000-000000000002','Mobile wash (team)','fixed',30000,60,0,'team');
insert into public.travel_bands(organisation_id,listing_public_id,up_to_km,travel_minutes,charge_minor) values
  ('c1000000-0000-4000-8000-00000000000a','c5000000-0000-4000-8000-000000000002',10,20,5000),
  ('c1000000-0000-4000-8000-00000000000a','c5000000-0000-4000-8000-000000000002',40,45,15000);
create function tests.hold(p_k text) returns uuid language sql stable security definer set search_path = '' as $$
  select hold_id from public.bookings where id = tests.id(p_k) $$;
-- Rows of a query visible to the current role, or -1 if it has no privilege.
create function tests.rows(stmt text) returns integer language plpgsql set search_path = '' as $$
declare n integer;
begin execute 'select count(*) from (' || stmt || ') s' into n; return n;
exception when insufficient_privilege then return -1; end $$;
grant execute on all functions in schema tests to anon, authenticated, booking_contract;

select plan(27);

update auth.users set raw_user_meta_data = '{}' where id::text like 'c0000000%';
insert into public.profiles(id, display_name) values
  ('c0000000-0000-4000-8000-000000000006','Cara Customer'),('c0000000-0000-4000-8000-000000000007','Cody Other')
  on conflict (id) do update set display_name = excluded.display_name;
select tests.act('c0000000-0000-4000-8000-000000000006'); set local role authenticated;
select tests.put('f1', public.request_booking('c7000000-0000-4000-8000-000000000001', tests.at('09:00')));
reset role; select tests.act('c0000000-0000-4000-8000-000000000001'); set local role authenticated;

-- ===== Customer names =====
select results_eq($$select customer_id, customer_name from public.booking_customers('c1000000-0000-4000-8000-00000000000a')$$,
  $$values ('c0000000-0000-4000-8000-000000000006'::uuid, 'Cara Customer'::text)$$, 'names: the owner sees who booked, and nobody else');
reset role; select tests.act('c0000000-0000-4000-8000-000000000002'); set local role authenticated;
select is((select count(*)::int from public.booking_customers('c1000000-0000-4000-8000-00000000000a')), 1, 'names: so does a manager');
reset role; select tests.act('c0000000-0000-4000-8000-000000000003'); set local role authenticated;
select throws_ok($$select * from public.booking_customers('c1000000-0000-4000-8000-00000000000a')$$, '42501', null, 'names: staff are refused');
reset role; select tests.act('c0000000-0000-4000-8000-000000000005'); set local role authenticated;
select throws_ok($$select * from public.booking_customers('c1000000-0000-4000-8000-00000000000a')$$, '42501', null, 'names: another business is refused');
select is((select count(*)::int from public.booking_customers('c1000000-0000-4000-8000-00000000000b')), 0, 'names: and sees none of its own yet');
reset role; select tests.act('c0000000-0000-4000-8000-000000000006'); set local role authenticated;
select throws_ok($$select * from public.booking_customers('c1000000-0000-4000-8000-00000000000a')$$, '42501', null, 'names: a customer is refused');
reset role;
update public.organisations set team_mfa_policy = 'everyone' where id = 'c1000000-0000-4000-8000-00000000000a';
select tests.act('c0000000-0000-4000-8000-000000000002'); set local role authenticated;
select throws_ok($$select * from public.booking_customers('c1000000-0000-4000-8000-00000000000a')$$, 'P0001', 'mfa_required', 'names: two-step sign-in applies');
select throws_ok($$select public.remove_travel_band('c1000000-0000-4000-8000-00000000000a', gen_random_uuid())$$, 'P0001', 'mfa_required', 'removals: two-step sign-in applies');
reset role;
update public.organisations set team_mfa_policy = 'optional' where id = 'c1000000-0000-4000-8000-00000000000a';

-- ===== The staff job list =====
select tests.act('c0000000-0000-4000-8000-000000000001'); set local role authenticated;
select tests.put('h1', public.accept_booking(tests.id('f1')));
reset role; set local role booking_contract;
select is(private.confirm_paid(tests.hold('f1'), 'c9000000-0000-4000-8000-000000000101'), 'confirmed', 'setup: the booking is paid');
reset role;
insert into private.payment_attempts(id, hold_id, booking_id, organisation_id, amount_minor, subaccount, hold_expires_at, state)
  values ('c9000000-0000-4000-8000-000000000101', tests.hold('f1'), tests.id('f1'), 'c1000000-0000-4000-8000-00000000000a', 25000, 'ACCT_synthetic1', now(), 'paid'); select tests.act('c0000000-0000-4000-8000-000000000001'); set local role authenticated;
do $$ begin perform public.assign_staff(tests.id('f1'), 'c2000000-0000-4000-8000-000000000003'); end $$;
do $$ begin perform public.assign_staff(tests.id('f1'), 'c2000000-0000-4000-8000-000000000001'); end $$;
reset role;
update public.organisations set staff_contact_visibility = 'booking_only' where id = 'c1000000-0000-4000-8000-00000000000a';
select tests.act('c0000000-0000-4000-8000-000000000003'); set local role authenticated;
select results_eq('select service, business, customer_name from public.my_jobs()',
  $$values ('Fixed wash (bay)'::text, 'Org A Wash (synthetic)'::text, null::text)$$, 'jobs: staff see the work, not the name, when the owner says booking only');
reset role; select tests.act('c0000000-0000-4000-8000-000000000001'); set local role authenticated;
select is((select customer_name from public.my_jobs()), 'Cara Customer', 'jobs: the owner sees the name either way');
reset role;
update public.organisations set staff_contact_visibility = 'first_name' where id = 'c1000000-0000-4000-8000-00000000000a';
select tests.act('c0000000-0000-4000-8000-000000000003'); set local role authenticated;
select is((select customer_name from public.my_jobs()), 'Cara', 'jobs: staff get only the first name when the owner allows it');
reset role; select tests.act('c0000000-0000-4000-8000-000000000004'); set local role authenticated;
select is((select count(*)::int from public.my_jobs()), 0, 'jobs: staff who are not on the job see nothing');
reset role;

-- ===== Taking back closures and distances =====
select tests.act('c0000000-0000-4000-8000-000000000001'); set local role authenticated;
select tests.put('c1', public.add_resource_closure('c1000000-0000-4000-8000-00000000000a', 'c6000000-0000-4000-8000-000000000001', tests.at('10:00',1), tests.at('12:00',1), 'Synthetic'));
select tests.put('b1', id) from public.travel_bands where up_to_km = 10;
reset role; select tests.act('c0000000-0000-4000-8000-000000000005'); set local role authenticated;
select throws_ok($$select public.remove_resource_closure('c1000000-0000-4000-8000-00000000000a', tests.id('c1'))$$, '42501', null, 'removals: another business cannot remove a closure');
select throws_ok($$select public.remove_resource_closure('c1000000-0000-4000-8000-00000000000b', tests.id('c1'))$$, 'P0001', 'not_found', 'removals: nor by naming its own business');
select throws_ok($$select public.remove_travel_band('c1000000-0000-4000-8000-00000000000b', tests.id('b1'))$$, 'P0001', 'not_found', 'removals: the same for a distance');
reset role; select tests.act('c0000000-0000-4000-8000-000000000003'); set local role authenticated;
select throws_ok($$select public.remove_resource_closure('c1000000-0000-4000-8000-00000000000a', tests.id('c1'))$$, '42501', null, 'removals: staff cannot remove a closure');
select throws_ok($$select public.remove_travel_band('c1000000-0000-4000-8000-00000000000a', tests.id('b1'))$$, '42501', null, 'removals: or a distance');
reset role; select tests.act('c0000000-0000-4000-8000-000000000002'); set local role authenticated;
select lives_ok($$select public.remove_resource_closure('c1000000-0000-4000-8000-00000000000a', tests.id('c1'))$$, 'removals: a manager removes a closure');
select lives_ok($$select public.remove_travel_band('c1000000-0000-4000-8000-00000000000a', tests.id('b1'))$$, 'removals: and a distance');
select is(tests.rows('select 1 from public.resource_closures') * 10 + tests.rows('select 1 from public.travel_bands'), 1, 'removals: only those two rows went');
reset role;

-- ===== Closing a listing =====
select tests.act('c0000000-0000-4000-8000-000000000001'); set local role authenticated;
select throws_ok($$select public.close_listing('c5000000-0000-4000-8000-000000000001')$$, 'P0001', 'bookings_open', 'closing: refused while a paid booking is open');
reset role;
select is((select status from public.listings where public_id = 'c5000000-0000-4000-8000-000000000001'), 'live', 'closing: the listing stays live');
select tests.act('c0000000-0000-4000-8000-000000000001'); set local role authenticated;
select lives_ok($$select public.close_listing('c5000000-0000-4000-8000-000000000002')$$, 'closing: a listing without bookings closes');
do $$ begin perform public.cancel_booking(tests.id('f1')); end $$;
select lives_ok($$select public.close_listing('c5000000-0000-4000-8000-000000000001')$$, 'closing: allowed once the booking is cancelled');
reset role;

-- ===== Grants =====
select is_empty($$select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where p.proname in ('booking_customers','my_jobs','remove_resource_closure','remove_travel_band','listing_closure_guard')
      and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('service_role', p.oid, 'execute'))$$,
  'grants: signed-out visitors and the service role run none of these');
select ok(not has_function_privilege('authenticated', 'private.listing_closure_guard()', 'execute'), 'grants: nobody calls the guard directly');

select * from finish();
rollback;
