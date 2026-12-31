-- B4: what the customer's booking screens read, free start times that can really
-- be booked, mobile jobs only for teams that travel, and closing an account.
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

select plan(41);

create function tests.pay(p_k text) returns text language plpgsql set search_path = '' as $$
declare v uuid := gen_random_uuid(); h uuid;
begin
  insert into private.payment_attempts(id, hold_id, booking_id, customer_id, organisation_id, amount_minor, subaccount, hold_expires_at, state)
    select v, hold_id, id, customer_id, organisation_id, amount_minor, 'ACCT_synthetic1', now() + interval '10 minutes', 'paid'
    from public.bookings where id = tests.id(p_k) returning hold_id into h;
  return private.confirm_paid(h, v);
end $$;

-- ===== Can it be booked? (server login only) =====
select ok(api.takes_bookings('c5000000-0000-4000-8000-000000000001'), 'takes bookings: a live listing with a service and hours');
select ok(not api.takes_bookings('c5000000-0000-4000-8000-0000000000ff'), 'takes bookings: not an unknown one');
select ok(has_function_privilege('catalogue_server','api.takes_bookings(uuid)','execute')
  and not has_function_privilege('anon','api.takes_bookings(uuid)','execute')
  and not has_function_privilege('authenticated','api.takes_bookings(uuid)','execute'), 'takes bookings: only the server login may ask');

-- ===== Free times =====
select tests.act('c0000000-0000-4000-8000-000000000006'); set local role authenticated;
select ok(exists(select from public.request_slots('c7000000-0000-4000-8000-000000000001', tests.day(), false) where starts_at = tests.at('09:00')),
  'times: 09:00 is free');
select is((select count(*) from public.request_slots('c7000000-0000-4000-8000-000000000001', tests.day(), false)),
  (select count(distinct starts_at) from public.request_slots('c7000000-0000-4000-8000-000000000001', tests.day(), false)), 'times: each start once');
select is((select count(*)::int from public.request_slots('c7000000-0000-4000-8000-000000000001', (now() at time zone 'Africa/Johannesburg')::date, false)
  where starts_at < now() + interval '2 hours'), 0, 'times: none the business has no time to answer');
select is((select max(starts_at) from public.request_slots('c7000000-0000-4000-8000-000000000004', tests.day(), true)), tests.at('18:15'),
  'times: a mobile job leaves room for the longest travel (60 + 45 min before 20:00)');
select throws_ok($$select * from public.request_slots('c7000000-0000-4000-8000-000000000002', tests.day(), false)$$, 'P0001', 'offer_unavailable',
  'times: quoted work has none before a quote');
select throws_ok($$select * from public.request_slots('c7000000-0000-4000-8000-000000000001', current_date + 80, false)$$, '22023', null,
  'times: not beyond 60 days');

-- ===== My bookings =====
select tests.put('b1', public.request_booking('c7000000-0000-4000-8000-000000000001', tests.at('09:00'), 'Blue car'));
select tests.put('q1', public.request_quote('c7000000-0000-4000-8000-000000000002', 'Dent in the door'));
select results_eq($$select state, starts_at, minutes, service, business, amount_minor, customer_note, refund_minor from public.my_bookings()$$,
  $$values ('requested'::text, tests.at('09:00'), 60, 'Fixed wash (bay)'::text, 'Synthetic fixed'::text, 25000::bigint, 'Blue car'::text, 0::bigint)$$,
  'mine: the customer sees the booking in full');
select results_eq($$select state, service, business, customer_note, booking_id from public.my_quotes()$$,
  $$values ('requested'::text, 'Quoted repair (bay)'::text, 'Synthetic fixed'::text, 'Dent in the door'::text, null::uuid)$$, 'mine: and the quote');
reset role; select tests.act('c0000000-0000-4000-8000-000000000007'); set local role authenticated;
select is((select count(*)::int from public.my_bookings(tests.id('b1'))) + (select count(*)::int from public.my_quotes(tests.id('q1'))), 0,
  'mine: another customer sees neither, even by id');
select throws_ok($$select * from public.move_slots(tests.id('b1'), tests.day())$$, '42501', null, 'move: another customer gets no times');
reset role;
select ok(not has_function_privilege('anon','public.my_bookings(uuid)','execute') and not has_function_privilege('anon','public.request_slots(uuid,date,boolean)','execute'),
  'mine: signed-out visitors can call none of it');

-- ===== Quote times and approval =====
select tests.act('c0000000-0000-4000-8000-000000000001'); set local role authenticated;
select tests.put('v1', public.issue_quote_version(tests.id('q1'), '[{"label":"Panel work","amount_minor":90000}]', 120, 7, null));
select throws_ok($$select * from public.quote_slots(tests.id('v1'), tests.day())$$, '42501', null, 'quote times: only for its customer');
reset role; select tests.act('c0000000-0000-4000-8000-000000000006'); set local role authenticated;
select is((select max(starts_at) from public.quote_slots(tests.id('v1'), tests.day())), tests.at('18:00'), 'quote times: as long as the quoted work');
select tests.put('qb', public.approve_quote_version(tests.id('v1'), tests.at('12:00')));
select is((select booking_state from public.my_quotes(tests.id('q1'))), 'awaiting_payment', 'quote: it points to the booking to pay for');
select ok((select hold_expires_at > now() and quote_id = tests.id('q1') from public.my_bookings(tests.id('qb'))), 'mine: how long the time is held');

-- ===== Closing an account =====
reset role;
select throws_ok($$insert into private.account_closures(user_id) values ('c0000000-0000-4000-8000-000000000006')$$, 'P0001', 'bookings_open',
  'closing: not while a payment is running');
select is(tests.pay('qb'), 'confirmed', 'paid');
select throws_ok($$insert into private.account_closures(user_id) values ('c0000000-0000-4000-8000-000000000006')$$, 'P0001', 'bookings_open',
  'closing: nor with a paid job ahead');
select lives_ok($$insert into private.account_closures(user_id) values ('c0000000-0000-4000-8000-000000000007')$$, 'closing: fine without one');

-- ===== Moving =====
select tests.act('c0000000-0000-4000-8000-000000000006'); set local role authenticated;
select ok(exists(select from public.move_slots(tests.id('qb'), tests.day(1)) where starts_at = tests.at('10:00', 1)), 'move: the customer gets free times');
select lives_ok($$select public.reschedule_booking(tests.id('qb'), tests.at('10:00', 1))$$, 'move: and one of them works');
reset role; select tests.act('c0000000-0000-4000-8000-000000000002'); set local role authenticated;
select ok(exists(select from public.move_slots(tests.id('qb'), tests.day(2))), 'move: the manager gets them too');

-- ===== A mobile job needs a team that travels =====
reset role;
insert into public.listings(public_id,organisation_id,service_slug,branch_public_id,display_name,description,metro,mode,status,provenance_kind,provenance_reference) values
  ('c5000000-0000-4000-8000-000000000003','c1000000-0000-4000-8000-00000000000a','bk-wash','c4000000-0000-4000-8000-000000000001','Synthetic both','Synthetic','Gauteng','both','live','admin_import','Synthetic');
insert into public.service_areas(listing_public_id,organisation_id,listing_mode,centre_latitude,centre_longitude,radius_km,coordinate_source_id) values
  ('c5000000-0000-4000-8000-000000000003','c1000000-0000-4000-8000-00000000000a','both',-26.1,28.0,40,'c3000000-0000-4000-8000-000000000001');
insert into public.service_offers(id,organisation_id,listing_public_id,name,pricing,price_minor,duration_minutes,buffer_minutes,resource_kind) values
  ('c7000000-0000-4000-8000-000000000005','c1000000-0000-4000-8000-00000000000a','c5000000-0000-4000-8000-000000000003','Wash there or here (team)','fixed',30000,60,0,'team');
update public.resources set mobile = false where id = 'c6000000-0000-4000-8000-000000000004';
select tests.act('c0000000-0000-4000-8000-000000000006'); set local role authenticated;
select is((select count(*)::int from public.request_slots('c7000000-0000-4000-8000-000000000005', tests.day(), true)), 0, 'mobile: no times without one');
select tests.put('m1', public.request_mobile_booking('c7000000-0000-4000-8000-000000000005', tests.at('14:00'), 'Rosebank', '1 Synthetic Street', -26.12, 28.02));
reset role; select tests.act('c0000000-0000-4000-8000-000000000001'); set local role authenticated;
select public.set_travel_buffer(tests.id('m1'), 20, 5000);
select throws_ok($$select public.accept_booking(tests.id('m1'))$$, 'P0001', 'capacity_full', 'mobile: nor can the job be given to one that stays');
reset role;
update public.resources set mobile = true where id = 'c6000000-0000-4000-8000-000000000004';
select tests.act('c0000000-0000-4000-8000-000000000001'); set local role authenticated;
select lives_ok($$select public.accept_booking(tests.id('m1'))$$, 'mobile: a team that travels can take it');

-- ===== A new time after a late payment =====
reset role;
update public.reservations set state = 'expired', released_at = now() where id = tests.hold('m1');
update public.bookings set state = 'payment_expired' where id = tests.id('m1');
do $$ begin perform tests.pay('m1'); end $$;
savepoint late;
update public.bookings set state = 'cancelled' where id = tests.id('qb');
select throws_ok($$insert into private.account_closures(user_id) values ('c0000000-0000-4000-8000-000000000006')$$, 'P0001', 'bookings_open', 'late payment: the account stays open until it is settled');
insert into private.payment_refunds(attempt_id, amount_minor, reason, actor, state)
  select id, amount_minor, 'synthetic', 'test:late', 'pending' from private.payment_attempts where booking_id = tests.id('m1') and state = 'paid';
select ok(not private.late_payment_returned(tests.id('m1')), 'late payment: a refund on its way is not settled yet');
update private.payment_refunds set state = 'processed' where actor = 'test:late';
select lives_ok($$insert into private.account_closures(user_id) values ('c0000000-0000-4000-8000-000000000006')$$, 'late payment: refunded in full, the account can close');
select lives_ok($$insert into private.listing_closures(listing_public_id, organisation_id) values ('c5000000-0000-4000-8000-000000000003', 'c1000000-0000-4000-8000-00000000000a')$$, 'late payment: and so can the listing');
rollback to late;
select tests.act('c0000000-0000-4000-8000-000000000006'); set local role authenticated;
select public.rebook_at(tests.id('m1'), tests.at('15:00'));
select results_eq($$select state, starts_at from public.my_bookings(tests.id('m1'))$$, $$values ('confirmed'::text, tests.at('15:00'))$$,
  'late payment: the customer picks a new time');
reset role;

-- ===== One refund decision for a job and its extra work =====
-- The business moved the job close to now, then sold extra work.
update public.bookings set moved_by_business = true where id = tests.id('m1');
select tests.act('c0000000-0000-4000-8000-000000000001'); set local role authenticated;
select tests.put('x1q', public.start_change_quote(tests.id('m1')));
select tests.put('x1v', public.issue_quote_version(tests.id('x1q'), '[{"label":"Synthetic extra","amount_minor":20000}]', 15));
reset role; select tests.act('c0000000-0000-4000-8000-000000000006'); set local role authenticated;
select tests.put('x1', public.approve_quote_version(tests.id('x1v')));
reset role;
do $$ begin perform tests.pay('x1'); end $$;
savepoint done;
update public.bookings set during = tstzrange(now() - interval '1 hour', now() + interval '1 hour', '[)') where id in (tests.id('m1'), tests.id('x1'));
select tests.act('c0000000-0000-4000-8000-000000000001'); set local role authenticated;
select lives_ok($$select public.complete_booking(tests.id('m1'))$$, 'done: the owner finishes the job');
reset role;
select is((select state from public.bookings where id = tests.id('x1')), 'completed', 'done: its paid extra work is finished with it');
update public.bookings set state = 'confirmed', completed_at = null where id = tests.id('x1');
select tests.act('c0000000-0000-4000-8000-000000000001'); set local role authenticated;
select lives_ok($$select public.complete_booking(tests.id('x1'))$$, 'done: extra work paid later is finished by itself');
rollback to done;
update public.bookings set during = tstzrange(now() + interval '10 hours', now() + interval '11 hours', '[)'), moved_by_business = (id = tests.id('m1'))
  where id in (tests.id('m1'), tests.id('x1'));
select tests.act('c0000000-0000-4000-8000-000000000006'); set local role authenticated;
select lives_ok($$select public.cancel_booking(tests.id('m1'))$$, 'refund: the customer cancels a job the business moved');
reset role;
select is((select array_agg(r.amount_minor order by r.amount_minor) from private.payment_refunds r join private.payment_attempts p on p.id = r.attempt_id
  where p.booking_id in (tests.id('m1'), tests.id('x1'))), (select array[20000, amount_minor] from public.bookings where id = tests.id('m1')), 'refund: the extra work comes back too');
-- The customer moved this one late: no refund, for later extra work either.
select tests.act('c0000000-0000-4000-8000-000000000001'); set local role authenticated;
select tests.put('x2q', public.start_change_quote(tests.id('qb')));
select tests.put('x2v', public.issue_quote_version(tests.id('x2q'), '[{"label":"Synthetic extra","amount_minor":20000}]', 15));
reset role; select tests.act('c0000000-0000-4000-8000-000000000006'); set local role authenticated;
select tests.put('x2', public.approve_quote_version(tests.id('x2v')));
reset role;
do $$ begin perform tests.pay('x2'); end $$;
update public.bookings set moved_by_business = false, moved_late = (id = tests.id('qb')) where id in (tests.id('qb'), tests.id('x2'));
select tests.act('c0000000-0000-4000-8000-000000000006'); set local role authenticated;
select is(public.cancel_booking(tests.id('qb')), 'cancelled', 'refund: none after the customer''s own late move');
reset role;
select is((select count(*)::int from private.payment_refunds r join private.payment_attempts p on p.id = r.attempt_id
  where p.booking_id in (tests.id('qb'), tests.id('x2'))), 0, 'refund: nor for the extra work');

-- ===== A closed listing takes no waiting requests =====
select tests.act('c0000000-0000-4000-8000-000000000006'); set local role authenticated;
select tests.put('w1', public.request_booking('c7000000-0000-4000-8000-000000000001', tests.at('11:00', 3)));
reset role;
update public.listings set status = 'suspended' where public_id = 'c5000000-0000-4000-8000-000000000001';
select tests.act('c0000000-0000-4000-8000-000000000001'); set local role authenticated;
select throws_ok($$select public.accept_booking(tests.id('w1'))$$, 'P0001', 'offer_unavailable', 'closed listing: its waiting request can''t be accepted');
reset role;

select * from finish();
rollback;
