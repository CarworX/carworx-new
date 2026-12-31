-- B9: earnings, booking value and booking history. Every total is compared
-- with the payment records themselves. Synthetic; rolled back.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(39);
insert into auth.users(id,email,email_confirmed_at) select v.id::uuid,v.e,now() from (values
 ('ad800000-0000-4000-8000-000000000001','earn.customer@example.test'),('ad800000-0000-4000-8000-000000000002','earn.owner@example.test'),('ad800000-0000-4000-8000-000000000003','earn.staff@example.test'),
 ('ad800000-0000-4000-8000-000000000004','earn.stranger@example.test'),('ad800000-0000-4000-8000-000000000005','earn.admin@example.test'),('ad800000-0000-4000-8000-000000000006','earn.manager@example.test')) v(id,e);
insert into public.profiles(id,display_name) values('ad800000-0000-4000-8000-000000000001','Cara Customer'),('ad800000-0000-4000-8000-000000000003','Lerato'),('ad800000-0000-4000-8000-000000000002','Sipho')
 on conflict(id) do update set display_name=excluded.display_name;
insert into private.platform_admins(user_id) values('ad800000-0000-4000-8000-000000000005');
insert into public.organisations(id,name) values('ad800000-0000-4000-8000-000000000010','Synthetic earner'),('ad800000-0000-4000-8000-000000000011','Synthetic other earner');
insert into public.memberships(id,organisation_id,user_id,role,status) values
 ('ad800000-0000-4000-8000-000000000012','ad800000-0000-4000-8000-000000000010','ad800000-0000-4000-8000-000000000002','owner','active'),('ad800000-0000-4000-8000-000000000013','ad800000-0000-4000-8000-000000000010','ad800000-0000-4000-8000-000000000003','staff','active'),
 ('ad800000-0000-4000-8000-000000000014','ad800000-0000-4000-8000-000000000011','ad800000-0000-4000-8000-000000000004','owner','active'),('ad800000-0000-4000-8000-000000000015','ad800000-0000-4000-8000-000000000010','ad800000-0000-4000-8000-000000000006','manager','active');
insert into public.categories(slug,name) values('b9-test','Synthetic category');
insert into public.services(slug,category_slug,name) values('b9-test','b9-test','Synthetic service');
insert into public.listings(public_id,organisation_id,service_slug,display_name,description,metro,mode,status,provenance_kind,provenance_reference) values
 ('ad800000-0000-4000-8000-000000000020','ad800000-0000-4000-8000-000000000010','b9-test','Synthetic earner','Synthetic','Gauteng','mobile','live','admin_import','synthetic-b9');
insert into public.service_offers(id,organisation_id,listing_public_id,name,pricing,price_minor,duration_minutes) values
 ('ad800000-0000-4000-8000-000000000030','ad800000-0000-4000-8000-000000000010','ad800000-0000-4000-8000-000000000020','Synthetic wash','fixed',10000,30),('ad800000-0000-4000-8000-000000000031','ad800000-0000-4000-8000-000000000010','ad800000-0000-4000-8000-000000000020','Synthetic valet','fixed',30000,60);
insert into public.resources(id,organisation_id,kind,name,mobile) values('ad800000-0000-4000-8000-000000000032','ad800000-0000-4000-8000-000000000010','bay','Synthetic van',true);
insert into public.bookings(id,organisation_id,customer_id,offer_id,during,accept_by,mobile,state,amount_minor,completed_at,parent_booking_id)
 values('ad800000-0000-4000-8000-000000000060','ad800000-0000-4000-8000-000000000010','ad800000-0000-4000-8000-000000000001','ad800000-0000-4000-8000-000000000030',tstzrange(date_trunc('day',now())-interval '2 days'+interval '0 hours',date_trunc('day',now())-interval '2 days'+interval '0 hours'+interval '30 minutes','[)'),now(),true,'requested',10000,null,null);
insert into public.reservations(id,organisation_id,resource_id,booking_id,during,kind,state,released_at)
 select 'ad800000-0000-4000-8000-000000000160',organisation_id,'ad800000-0000-4000-8000-000000000032',id,during,'booking','released',now() from public.bookings where id='ad800000-0000-4000-8000-000000000060';
update public.bookings set hold_id='ad800000-0000-4000-8000-000000000160',state='completed',completed_at=now()-interval '2 days',confirmed_at=now() where id='ad800000-0000-4000-8000-000000000060';
insert into private.payment_attempts(id,hold_id,booking_id,customer_id,organisation_id,amount_minor,subaccount,hold_expires_at,state)
 values('ad800000-0000-4000-8000-000000000260','ad800000-0000-4000-8000-000000000160','ad800000-0000-4000-8000-000000000060','ad800000-0000-4000-8000-000000000001','ad800000-0000-4000-8000-000000000010',10000,'ACCT_syntheticb9',now(),'paid');
insert into public.bookings(id,organisation_id,customer_id,offer_id,during,accept_by,mobile,state,amount_minor,completed_at,parent_booking_id)
 values('ad800000-0000-4000-8000-000000000061','ad800000-0000-4000-8000-000000000010','ad800000-0000-4000-8000-000000000001','ad800000-0000-4000-8000-000000000030',tstzrange(date_trunc('day',now())-interval '1 days'+interval '1 hours',date_trunc('day',now())-interval '1 days'+interval '1 hours'+interval '30 minutes','[)'),now(),true,'requested',2000,null,'ad800000-0000-4000-8000-000000000060');
insert into public.reservations(id,organisation_id,resource_id,booking_id,during,kind,state,released_at)
 select 'ad800000-0000-4000-8000-000000000161',organisation_id,'ad800000-0000-4000-8000-000000000032',id,during,'booking','released',now() from public.bookings where id='ad800000-0000-4000-8000-000000000061';
update public.bookings set hold_id='ad800000-0000-4000-8000-000000000161',state='confirmed',completed_at=null,confirmed_at=now() where id='ad800000-0000-4000-8000-000000000061';
insert into private.payment_attempts(id,hold_id,booking_id,customer_id,organisation_id,amount_minor,subaccount,hold_expires_at,state)
 values('ad800000-0000-4000-8000-000000000261','ad800000-0000-4000-8000-000000000161','ad800000-0000-4000-8000-000000000061','ad800000-0000-4000-8000-000000000001','ad800000-0000-4000-8000-000000000010',2000,'ACCT_syntheticb9',now(),'paid');
insert into public.bookings(id,organisation_id,customer_id,offer_id,during,accept_by,mobile,state,amount_minor,completed_at,parent_booking_id)
 values('ad800000-0000-4000-8000-000000000062','ad800000-0000-4000-8000-000000000010','ad800000-0000-4000-8000-000000000001','ad800000-0000-4000-8000-000000000031',tstzrange(date_trunc('day',now())-interval '5 days'+interval '2 hours',date_trunc('day',now())-interval '5 days'+interval '2 hours'+interval '30 minutes','[)'),now(),true,'requested',30000,null,null);
insert into public.reservations(id,organisation_id,resource_id,booking_id,during,kind,state,released_at)
 select 'ad800000-0000-4000-8000-000000000162',organisation_id,'ad800000-0000-4000-8000-000000000032',id,during,'booking','released',now() from public.bookings where id='ad800000-0000-4000-8000-000000000062';
update public.bookings set hold_id='ad800000-0000-4000-8000-000000000162',state='completed',completed_at=now()-interval '5 days',confirmed_at=now() where id='ad800000-0000-4000-8000-000000000062';
insert into private.payment_attempts(id,hold_id,booking_id,customer_id,organisation_id,amount_minor,subaccount,hold_expires_at,state)
 values('ad800000-0000-4000-8000-000000000262','ad800000-0000-4000-8000-000000000162','ad800000-0000-4000-8000-000000000062','ad800000-0000-4000-8000-000000000001','ad800000-0000-4000-8000-000000000010',30000,'ACCT_syntheticb9',now(),'paid');
insert into private.payment_refunds(attempt_id,amount_minor,reason,actor,state) values('ad800000-0000-4000-8000-000000000262',12000,'synthetic','test:62','processed');
insert into public.bookings(id,organisation_id,customer_id,offer_id,during,accept_by,mobile,state,amount_minor,completed_at,parent_booking_id)
 values('ad800000-0000-4000-8000-000000000063','ad800000-0000-4000-8000-000000000010','ad800000-0000-4000-8000-000000000001','ad800000-0000-4000-8000-000000000030',tstzrange(date_trunc('day',now())-interval '40 days'+interval '3 hours',date_trunc('day',now())-interval '40 days'+interval '3 hours'+interval '30 minutes','[)'),now(),true,'requested',5000,null,null);
insert into public.reservations(id,organisation_id,resource_id,booking_id,during,kind,state,released_at)
 select 'ad800000-0000-4000-8000-000000000163',organisation_id,'ad800000-0000-4000-8000-000000000032',id,during,'booking','released',now() from public.bookings where id='ad800000-0000-4000-8000-000000000063';
update public.bookings set hold_id='ad800000-0000-4000-8000-000000000163',state='completed',completed_at=now()-interval '40 days',confirmed_at=now() where id='ad800000-0000-4000-8000-000000000063';
insert into private.payment_attempts(id,hold_id,booking_id,customer_id,organisation_id,amount_minor,subaccount,hold_expires_at,state)
 values('ad800000-0000-4000-8000-000000000263','ad800000-0000-4000-8000-000000000163','ad800000-0000-4000-8000-000000000063','ad800000-0000-4000-8000-000000000001','ad800000-0000-4000-8000-000000000010',5000,'ACCT_syntheticb9',now(),'paid');
insert into public.bookings(id,organisation_id,customer_id,offer_id,during,accept_by,mobile,state,amount_minor,completed_at,parent_booking_id)
 values('ad800000-0000-4000-8000-000000000064','ad800000-0000-4000-8000-000000000010','ad800000-0000-4000-8000-000000000001','ad800000-0000-4000-8000-000000000030',tstzrange(date_trunc('day',now())-interval '1 days'+interval '4 hours',date_trunc('day',now())-interval '1 days'+interval '4 hours'+interval '30 minutes','[)'),now(),true,'requested',70000,null,null);
insert into public.reservations(id,organisation_id,resource_id,booking_id,during,kind,state,released_at)
 select 'ad800000-0000-4000-8000-000000000164',organisation_id,'ad800000-0000-4000-8000-000000000032',id,during,'booking','released',now() from public.bookings where id='ad800000-0000-4000-8000-000000000064';
update public.bookings set hold_id='ad800000-0000-4000-8000-000000000164',state='confirmed',completed_at=null,confirmed_at=now() where id='ad800000-0000-4000-8000-000000000064';
insert into private.payment_attempts(id,hold_id,booking_id,customer_id,organisation_id,amount_minor,subaccount,hold_expires_at,state)
 values('ad800000-0000-4000-8000-000000000264','ad800000-0000-4000-8000-000000000164','ad800000-0000-4000-8000-000000000064','ad800000-0000-4000-8000-000000000001','ad800000-0000-4000-8000-000000000010',70000,'ACCT_syntheticb9',now(),'paid');
insert into public.bookings(id,organisation_id,customer_id,offer_id,during,accept_by,mobile,state,amount_minor,completed_at,parent_booking_id)
 values('ad800000-0000-4000-8000-000000000065','ad800000-0000-4000-8000-000000000010','ad800000-0000-4000-8000-000000000001','ad800000-0000-4000-8000-000000000030',tstzrange(date_trunc('day',now())-interval '1 days'+interval '5 hours',date_trunc('day',now())-interval '1 days'+interval '5 hours'+interval '30 minutes','[)'),now(),true,'requested',9000,null,null);
insert into public.reservations(id,organisation_id,resource_id,booking_id,during,kind,state,released_at)
 select 'ad800000-0000-4000-8000-000000000165',organisation_id,'ad800000-0000-4000-8000-000000000032',id,during,'booking','released',now() from public.bookings where id='ad800000-0000-4000-8000-000000000065';
update public.bookings set hold_id='ad800000-0000-4000-8000-000000000165',state='cancelled',completed_at=null,confirmed_at=null where id='ad800000-0000-4000-8000-000000000065';
insert into private.payment_attempts(id,hold_id,booking_id,customer_id,organisation_id,amount_minor,subaccount,hold_expires_at,state)
 values('ad800000-0000-4000-8000-000000000265','ad800000-0000-4000-8000-000000000165','ad800000-0000-4000-8000-000000000065','ad800000-0000-4000-8000-000000000001','ad800000-0000-4000-8000-000000000010',9000,'ACCT_syntheticb9',now(),'paid');
insert into private.payment_refunds(attempt_id,amount_minor,reason,actor,state) values('ad800000-0000-4000-8000-000000000265',9000,'synthetic','test:65','requested');
insert into public.bookings(id,organisation_id,customer_id,offer_id,during,accept_by,mobile,state,amount_minor,completed_at,parent_booking_id)
 values('ad800000-0000-4000-8000-000000000066','ad800000-0000-4000-8000-000000000010','ad800000-0000-4000-8000-000000000001','ad800000-0000-4000-8000-000000000030',tstzrange(date_trunc('day',now())-interval '3 days'+interval '6 hours',date_trunc('day',now())-interval '3 days'+interval '6 hours'+interval '30 minutes','[)'),now(),true,'requested',4000,null,null);
insert into public.reservations(id,organisation_id,resource_id,booking_id,during,kind,state,released_at)
 select 'ad800000-0000-4000-8000-000000000166',organisation_id,'ad800000-0000-4000-8000-000000000032',id,during,'booking','released',now() from public.bookings where id='ad800000-0000-4000-8000-000000000066';
update public.bookings set hold_id='ad800000-0000-4000-8000-000000000166',state='completed',completed_at=now()-interval '3 days',confirmed_at=now() where id='ad800000-0000-4000-8000-000000000066';
insert into private.payment_attempts(id,hold_id,booking_id,customer_id,organisation_id,amount_minor,subaccount,hold_expires_at,state)
 values('ad800000-0000-4000-8000-000000000266','ad800000-0000-4000-8000-000000000166','ad800000-0000-4000-8000-000000000066','ad800000-0000-4000-8000-000000000001','ad800000-0000-4000-8000-000000000010',4000,'ACCT_syntheticb9',now(),'paid');
insert into private.payment_refunds(attempt_id,amount_minor,reason,actor,state) values('ad800000-0000-4000-8000-000000000266',4000,'synthetic','test:66','failed');
create temporary table day as select (now() at time zone 'Africa/Johannesburg')::date as d; grant select on day to public;

select ok(not has_function_privilege(who,f,'execute'),who||' cannot call '||f) from unnest(array['anon','service_role']) who,
 unnest(array['public.business_earnings(uuid,date,date)','public.booking_value(date,date)','public.booking_history(uuid,date,date,text,uuid)','public.booking_timeline(uuid)']) f;
select ok(not has_function_privilege('authenticated',f,'execute'),'nobody calls '||f||' directly') from unnest(array['private.earned(uuid)','private.money_report(uuid,date,date)']) f;

set local role authenticated; set local request.jwt.claims='{"sub":"ad800000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}';
select public.assign_staff('ad800000-0000-4000-8000-000000000064','ad800000-0000-4000-8000-000000000013'); select public.assign_staff('ad800000-0000-4000-8000-000000000064','ad800000-0000-4000-8000-000000000013'); select public.unassign_staff('ad800000-0000-4000-8000-000000000064','ad800000-0000-4000-8000-000000000013');
select public.assign_staff('ad800000-0000-4000-8000-000000000060','ad800000-0000-4000-8000-000000000013');
create temporary table r as select public.business_earnings('ad800000-0000-4000-8000-000000000010',(select d-29 from day),(select d from day)) as v;
select is((select (v#>>'{now,cents}')::bigint from r),34000::bigint,'earned: finished jobs with their extra work, less refunds that did not fail');
select is((select (v#>>'{now,count}')::int from r),3,'extra work is not a booking of its own');
select is((select (v#>>'{before,cents}')::bigint from r),5000::bigint,'the period before');
select is((select (v#>>'{all,cents}')::bigint from r),39000::bigint,'all time');
select is((select sum((x->>'cents')::bigint) from r,jsonb_array_elements(v->'days') x),34000::numeric,'the days add up to it');
select is((select sum((x->>'cents')::bigint) from r,jsonb_array_elements(v->'services') x),34000::numeric,'so do the services');
select is((select v->'people' from r),'[{"name": null, "cents": 22000}, {"name": "Lerato", "cents": 12000}]'::jsonb,'and the people, extra work with its job');
select is((select v->>'test' from r),'true','test payments are named as such');
select is((select count(*)::int from public.booking_history('ad800000-0000-4000-8000-000000000010',(select d-60 from day),(select d from day))),7,'history: every booking');
select is((select array[customer,people,paid_minor::text,refunded_minor::text] from public.booking_history('ad800000-0000-4000-8000-000000000010',(select d-60 from day),(select d from day)) where id='ad800000-0000-4000-8000-000000000060'),array['Cara Customer','Lerato','10000','0'],'with names and amounts');
select is((select count(*)::int from public.booking_history('ad800000-0000-4000-8000-000000000010',(select d-60 from day),(select d from day),'completed')),4,'filtered by status');
select is((select count(*)::int from public.booking_history('ad800000-0000-4000-8000-000000000010',(select d-60 from day),(select d from day),null,'ad800000-0000-4000-8000-000000000013')),2,'or team member, with the extra work');
select results_eq($$select kind,member from public.booking_timeline('ad800000-0000-4000-8000-000000000064')$$,$$select * from (values ('staff_assigned'::text,'Lerato'::text),('staff_removed','Lerato')) x$$,'the record says who was put on and taken off, once');
select throws_ok($$select public.business_earnings('ad800000-0000-4000-8000-000000000010',(select d from day),(select d-1 from day))$$,'22023','invalid_input','a reversed period is refused');
select throws_ok($$select public.business_earnings('ad800000-0000-4000-8000-000000000010',(select d from day),(select d+1 from day))$$,'22023','invalid_input','so is the future');
select throws_ok($$select public.booking_value((select d-1 from day),(select d from day))$$,'42501','not_allowed','an owner cannot see every business');
set local role authenticated; set local request.jwt.claims='{"sub":"ad800000-0000-4000-8000-000000000006","role":"authenticated","aal":"aal1"}';
select lives_ok($$select public.business_earnings('ad800000-0000-4000-8000-000000000010',(select d from day),(select d from day))$$,'a manager can see earnings');
set local role authenticated; set local request.jwt.claims='{"sub":"ad800000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal1"}';
select throws_ok($$select public.business_earnings('ad800000-0000-4000-8000-000000000010',(select d from day),(select d from day))$$,'42501','not_allowed','staff: no earnings');
select throws_ok($$select * from public.booking_history('ad800000-0000-4000-8000-000000000010',(select d from day),(select d from day))$$,'42501','not_allowed','staff: no history');
select throws_ok($$select * from public.booking_timeline('ad800000-0000-4000-8000-000000000060')$$,'42501','not_allowed','staff: no record');
set local role authenticated; set local request.jwt.claims='{"sub":"ad800000-0000-4000-8000-000000000004","role":"authenticated","aal":"aal1"}';
select throws_ok($$select public.business_earnings('ad800000-0000-4000-8000-000000000010',(select d from day),(select d from day))$$,'42501','not_allowed','another business: no earnings');
select throws_ok($$select * from public.booking_history('ad800000-0000-4000-8000-000000000010',(select d from day),(select d from day))$$,'42501','not_allowed','another business: no history');
select throws_ok($$select * from public.booking_timeline('ad800000-0000-4000-8000-000000000060')$$,'42501','not_allowed','another business: no record');
set local role authenticated; set local request.jwt.claims='{"sub":"ad800000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}';
select throws_ok($$select public.business_earnings('ad800000-0000-4000-8000-000000000010',(select d from day),(select d from day))$$,'42501','not_allowed','the customer: no earnings');
select throws_ok($$select * from public.booking_history('ad800000-0000-4000-8000-000000000010',(select d from day),(select d from day))$$,'42501','not_allowed','the customer: no history');
select throws_ok($$select * from public.booking_timeline('ad800000-0000-4000-8000-000000000060')$$,'42501','not_allowed','the customer: no record');
set local role authenticated; set local request.jwt.claims='{"sub":"ad800000-0000-4000-8000-000000000005","role":"authenticated","aal":"aal1"}';
select throws_ok($$select public.booking_value((select d-1 from day),(select d from day))$$,'42501','not_allowed','an admin needs two-step sign-in');
set local role authenticated; set local request.jwt.claims='{"sub":"ad800000-0000-4000-8000-000000000005","role":"authenticated","aal":"aal2"}';
create temporary table a as select public.booking_value((select d-29 from day),(select d from day)) as v;
reset role;
select is((select (v#>>'{now,cents}')::bigint from a),(select sum(p.amount_minor)::bigint-(select coalesce(sum(f.amount_minor),0) from private.payment_refunds f
  join private.payment_attempts q on q.id=f.attempt_id join public.bookings c on c.id=q.booking_id join public.bookings k on k.id=coalesce(c.parent_booking_id,c.id)
  where f.state<>'failed' and k.state='completed' and c.state in ('confirmed','completed') and k.completed_at>=((select d-29 from day)::timestamp at time zone 'Africa/Johannesburg'))::bigint
 from private.payment_attempts p join public.bookings b on b.id=p.booking_id join public.bookings m on m.id=coalesce(b.parent_booking_id,b.id)
 where p.state='paid' and m.state='completed' and b.state in ('confirmed','completed') and m.completed_at>=((select d-29 from day)::timestamp at time zone 'Africa/Johannesburg')),'admins: the value of all bookings matches the payment records');
select ok((select v->'businesses' @> '[{"name":"Synthetic earner","cents":34000}]' from a),'with the top businesses');
select * from finish();
rollback;
