-- A21/A24/A25/A26/A29 local money contract. Synthetic; rolled back.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(25);
insert into auth.users(id,email) values
 ('ad210000-0000-4000-8000-000000000001','money.customer@example.test'),
 ('ad210000-0000-4000-8000-000000000002','money.other@example.test');
insert into public.organisations(id,name) values('ad210000-0000-4000-8000-000000000003','Synthetic money fixture');
insert into public.categories(slug,name) values('p3-money-test','Synthetic money category');
insert into public.services(slug,category_slug,name) values('p3-money-test','p3-money-test','Synthetic service');
insert into public.listings(public_id,organisation_id,service_slug,display_name,description,metro,mode,provenance_kind,provenance_reference)
 values('ad210000-0000-4000-8000-000000000004','ad210000-0000-4000-8000-000000000003','p3-money-test','Synthetic money provider','Synthetic fixture','Gauteng','mobile','provider_application','synthetic-money');
update public.listings set status='live' where public_id='ad210000-0000-4000-8000-000000000004';
insert into public.service_offers(id,organisation_id,listing_public_id,name,pricing,price_minor,duration_minutes)
 values('ad210000-0000-4000-8000-000000000005','ad210000-0000-4000-8000-000000000003','ad210000-0000-4000-8000-000000000004','Synthetic wash','fixed',12500,30);
insert into public.resources(id,organisation_id,kind,name)
 values('ad210000-0000-4000-8000-000000000006','ad210000-0000-4000-8000-000000000003','bay','Synthetic bay');
insert into public.bookings(id,organisation_id,customer_id,offer_id,during,accept_by,mobile)
 values('ad210000-0000-4000-8000-000000000007','ad210000-0000-4000-8000-000000000003','ad210000-0000-4000-8000-000000000001','ad210000-0000-4000-8000-000000000005',tstzrange(now()+interval '1 day',now()+interval '1 day 30 minutes','[)'),now()+interval '2 hours',true);
insert into public.reservations(id,organisation_id,resource_id,booking_id,during,kind,expires_at)
 select 'ad210000-0000-4000-8000-000000000008',organisation_id,'ad210000-0000-4000-8000-000000000006',id,during,'hold',now()+interval '15 minutes' from public.bookings where id='ad210000-0000-4000-8000-000000000007';
update public.bookings set hold_id='ad210000-0000-4000-8000-000000000008',amount_minor=12500,state='awaiting_payment' where id='ad210000-0000-4000-8000-000000000007';
insert into private.payment_accounts(organisation_id,subaccount) values('ad210000-0000-4000-8000-000000000003','ACCT_synthetic');
create temporary table money_first as select private.prepare_payment('ad210000-0000-4000-8000-000000000008','ad210000-0000-4000-8000-000000000001') as value;
create temporary table money_second as select private.prepare_payment('ad210000-0000-4000-8000-000000000008','ad210000-0000-4000-8000-000000000001') as value;
select is((select value->>'dispatch' from money_first),'true','A21 first initialisation dispatches');
select is((select value->>'dispatch' from money_second),'false','A21 repeated initialisation does not dispatch');
select is((select value->>'reference' from money_first),(select value->>'reference' from money_second),'A21 reference is durable');
select is((select count(*) from private.payment_attempts where hold_id='ad210000-0000-4000-8000-000000000008'),1::bigint,'A21 one attempt per hold');
select throws_ok($$select private.prepare_payment('ad210000-0000-4000-8000-000000000008','ad210000-0000-4000-8000-000000000002')$$,'42501','not_allowed','A21 other customer cannot initialise');
-- A25 rejected mismatches leave the durable inbox empty.
select throws_ok($$select private.enqueue_payment_event(repeat('a',64),(select value->>'reference' from money_first),'charge.success','123',12501,'ZAR','success')$$,'P0001','payment_event_invalid','A25 rejects amount mismatch');
select throws_ok($$select private.enqueue_payment_event(repeat('a',64),(select value->>'reference' from money_first),'charge.success','123',12500,'USD','success')$$,'P0001','payment_event_invalid','A25 rejects currency mismatch');
select throws_ok($$select private.enqueue_payment_event(repeat('a',64),'cx_'||repeat('f',32),'charge.success','123',12500,'ZAR','success')$$,'P0001','payment_event_invalid','A25 rejects unknown reference');
select lives_ok($$select private.enqueue_payment_event(repeat('a',64),(select value->>'reference' from money_first),'charge.success','123',12500,'ZAR','success')$$,'A24 stores valid event');
select lives_ok($$select private.enqueue_payment_event(repeat('a',64),(select value->>'reference' from money_first),'charge.success','123',12500,'ZAR','success')$$,'A24 duplicate reception is safe');
select is((select count(*) from private.payment_inbox where event_key=repeat('a',64)),1::bigint,'A24 reception stores one row');
select is((select count(*) from private.pending_payment_events() where event_key=repeat('a',64)),1::bigint,'A26 stored event survives until drain');
select throws_ok($$select private.stage_verified_charge(repeat('a',64),(select value->>'reference' from money_first),'999',12500,'ZAR')$$,'P0001','payment_verification_invalid','A25 provider ID mismatch cannot apply');
savepoint before_effect;
do $$begin perform private.stage_verified_charge(repeat('a',64),(select value->>'reference' from money_first),'123',12500,'ZAR'); end$$;
do $$begin perform private.confirm_paid('ad210000-0000-4000-8000-000000000008',(select (value->>'id')::uuid from money_first)); end$$;
rollback to before_effect;
select is((select state from public.bookings where id='ad210000-0000-4000-8000-000000000007'),'awaiting_payment','A26 interrupted transaction rolls back booking confirmation');
select is((select count(*) from private.payment_effects where attempt_id=(select (value->>'id')::uuid from money_first)),0::bigint,'A26 interrupted effect leaves no partial money record');
do $$begin perform private.stage_verified_charge(repeat('a',64),(select value->>'reference' from money_first),'123',12500,'ZAR'); end$$;
do $$begin perform private.finish_charge_effect(repeat('a',64),(select (value->>'id')::uuid from money_first),'123',private.confirm_paid('ad210000-0000-4000-8000-000000000008',(select (value->>'id')::uuid from money_first))); end$$;
select is((select state from public.bookings where id='ad210000-0000-4000-8000-000000000007'),'confirmed','A26 replay completes booking');
select is((select private.stage_verified_charge(repeat('a',64),(select value->>'reference' from money_first),'123',12500,'ZAR')->>'duplicate'),'true','A24 applied charge replay is identified');
select is((select count(*) from private.payment_effects where attempt_id=(select (value->>'id')::uuid from money_first)),1::bigint,'A24 charge has one business effect');
create temporary table money_refund as select private.request_refund('ad210000-0000-4000-8000-000000000007',1000,'Synthetic partial refund','test/refund') as id;
select is(private.request_refund('ad210000-0000-4000-8000-000000000007',1000,'Synthetic partial refund','test/refund'),(select id from money_refund),'A29 refund idempotency key collapses replay');
select throws_ok($$select private.request_refund('ad210000-0000-4000-8000-000000000007',2000,'Synthetic partial refund','test/refund')$$,'P0001','refund_key_conflict','A29 conflicting refund replay fails');
insert into private.payment_disputes(provider_id,attempt_id,amount_minor,state) values('777',(select (value->>'id')::uuid from money_first),12500,'open');
select is((select count(*) from private.claim_refunds()),0::bigint,'a disputed payment is not refunded as well');
update private.payment_disputes set state='resolved' where provider_id='777';
select is((select count(*) from private.claim_refunds()),0::bigint,'nor by itself once the dispute is over: the bank may have paid it back');
delete from private.payment_disputes where provider_id='777';
select is((select amount_minor from private.claim_refunds()),1000::bigint,'without a dispute the refund goes out');
select ok(not has_table_privilege('money_server','private.payment_attempts','select'),'money login has no direct ledger read');
select ok(pg_has_role('money_server','booking_contract','usage'),'money login inherits booking contract');
select * from finish();
rollback;
