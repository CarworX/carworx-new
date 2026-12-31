-- Waiting dispute messages hold refunds, and money that went back without us
-- opens one case. Synthetic; rolled back.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(24);
insert into auth.users(id,email) values
 ('ad810000-0000-4000-8000-000000000001','surprise.customer@example.test'),
 ('ad810000-0000-4000-8000-000000000002','surprise.admin@example.test');
insert into public.organisations(id,name) values('ad810000-0000-4000-8000-000000000003','Synthetic money fixture');
insert into public.categories(slug,name) values('p3-surprise-test','Synthetic money category');
insert into public.services(slug,category_slug,name) values('p3-surprise-test','p3-surprise-test','Synthetic service');
insert into public.listings(public_id,organisation_id,service_slug,display_name,description,metro,mode,provenance_kind,provenance_reference)
 values('ad810000-0000-4000-8000-000000000004','ad810000-0000-4000-8000-000000000003','p3-surprise-test','Synthetic money provider','Synthetic fixture','Gauteng','mobile','provider_application','synthetic-surprise');
update public.listings set status='live' where public_id='ad810000-0000-4000-8000-000000000004';
insert into public.service_offers(id,organisation_id,listing_public_id,name,pricing,price_minor,duration_minutes)
 values('ad810000-0000-4000-8000-000000000005','ad810000-0000-4000-8000-000000000003','ad810000-0000-4000-8000-000000000004','Synthetic wash','fixed',12500,30);
insert into public.resources(id,organisation_id,kind,name)
 values('ad810000-0000-4000-8000-000000000006','ad810000-0000-4000-8000-000000000003','bay','Synthetic bay');
insert into public.bookings(id,organisation_id,customer_id,offer_id,during,accept_by,mobile)
 values('ad810000-0000-4000-8000-000000000007','ad810000-0000-4000-8000-000000000003','ad810000-0000-4000-8000-000000000001','ad810000-0000-4000-8000-000000000005',tstzrange(now()+interval '1 day',now()+interval '1 day 30 minutes','[)'),now()+interval '2 hours',true);
insert into public.reservations(id,organisation_id,resource_id,booking_id,during,kind,expires_at)
 select 'ad810000-0000-4000-8000-000000000008',organisation_id,'ad810000-0000-4000-8000-000000000006',id,during,'hold',now()+interval '15 minutes' from public.bookings where id='ad810000-0000-4000-8000-000000000007';
update public.bookings set hold_id='ad810000-0000-4000-8000-000000000008',amount_minor=12500,state='awaiting_payment' where id='ad810000-0000-4000-8000-000000000007';
insert into private.payment_accounts(organisation_id,subaccount) values('ad810000-0000-4000-8000-000000000003','ACCT_synthetic');
create temporary table money_first as select private.prepare_payment('ad810000-0000-4000-8000-000000000008','ad810000-0000-4000-8000-000000000001') as value;
insert into private.platform_admins(user_id) values('ad810000-0000-4000-8000-000000000002');
do $$begin perform private.enqueue_payment_event(repeat('b',64),(select value->>'reference' from money_first),'charge.success','8101',12500,'ZAR','success');
 perform private.stage_verified_charge(repeat('b',64),(select value->>'reference' from money_first),'8101',12500,'ZAR');
 perform private.finish_charge_effect(repeat('b',64),(select (value->>'id')::uuid from money_first),'8101',private.confirm_paid('ad810000-0000-4000-8000-000000000008',(select (value->>'id')::uuid from money_first))); end$$;
select is((select state from public.bookings where id='ad810000-0000-4000-8000-000000000007'),'confirmed','the fixture booking is paid');
create temporary table ids as select (value->>'id')::uuid as attempt, value->>'reference' as reference from money_first;
grant select on ids to authenticated;


select ok(not has_function_privilege(r,'private.note_reversal(uuid)','execute'),r||' cannot note a reversal') from unnest(array['anon','authenticated','service_role']) r;
select ok(not has_function_privilege('authenticated','private.refund_waits_for(private.payment_refunds)','execute'),'nobody signed in reads the hold rule directly');
select ok(has_function_privilege('money_server','private.note_reversal(uuid)','execute'),'the payment job can');

-- An unexplained reversal opens one case; closing it settles the matter.
select private.note_reversal((select attempt from ids));
select is((select count(*) from private.payment_cases where attempt_id=(select attempt from ids) and kind='returned_elsewhere' and status='open'),1::bigint,'a reversal we cannot explain opens a case');
update private.payment_cases set status='resolved',resolved_at=now() where kind='returned_elsewhere';
select private.note_reversal((select attempt from ids));
select is((select status from private.payment_cases where kind='returned_elsewhere'),'resolved','a closed case is not opened again');
delete from private.payment_cases;

-- A part refund of ours doesn't explain a full reversal.
savepoint part;
insert into private.payment_refunds(attempt_id,amount_minor,reason,actor,state,provider_id) values((select attempt from ids),5000,'Synthetic','system/part','processed','8110');
select private.note_reversal((select attempt from ids));
select is((select kind from private.payment_cases),'returned_elsewhere','a part refund does not explain a full reversal');
rollback to part;

-- A stored dispute message holds a refund before anyone has handled it.
insert into private.payment_refunds(id,attempt_id,amount_minor,reason,actor) values('ad810000-0000-4000-8000-0000000000e1',(select attempt from ids),12500,'Synthetic','system/synthetic');
savepoint waiting;
select is((select count(*) from private.claim_refunds()),1::bigint,'without a message the refund goes out');
select private.note_reversal((select attempt from ids));
select is((select count(*) from private.payment_cases),0::bigint,'a reversal our own full refund explains opens no case');
rollback to waiting;
do $$begin perform private.enqueue_payment_event(repeat('c',64),(select reference from ids),'charge.dispute.create','8102',12500,'ZAR','create'); end$$;
select is((select count(*) from private.claim_refunds()),0::bigint,'a waiting dispute message holds the refund');
select private.note_reversal((select attempt from ids));
select is((select count(*) from private.payment_cases),0::bigint,'a waiting message may explain the reversal, so no case yet');
set local role authenticated;
set local request.jwt.claims='{"sub":"ad810000-0000-4000-8000-000000000002","aal":"aal2"}';
select is((select x->>'waits_for' from jsonb_array_elements(public.money_operations()->'refunds') x),'message','the money page says a message is waiting');
select throws_ok($$select public.admin_decide_refund('ad810000-0000-4000-8000-0000000000e1',true,'Synthetic')$$,'P0001','dispute_unread','an admin cannot send it yet');
reset role;
update private.payment_refunds set released_at=clock_timestamp();
select is((select count(*) from private.claim_refunds()),0::bigint,'and it holds even a refund an admin sent on');
update private.payment_refunds set released_at=null;
-- We give up on the message after twelve tries.
do $$begin for i in 1..12 loop perform private.defer_payment_event(repeat('c',64)); end loop; end$$;
select is((select state from private.payment_inbox where event_key=repeat('c',64)),'reconcile','the message is given up');
select is((select count(*) from private.claim_refunds()),0::bigint,'the refund still waits for an admin');
select is((select kind from private.payment_cases),'provider_unavailable','who is asked to look');
set local role authenticated;
set local request.jwt.claims='{"sub":"ad810000-0000-4000-8000-000000000002","aal":"aal2"}';
select is((select x->>'waits_for' from jsonb_array_elements(public.money_operations()->'refunds') x),'unread','the money page says we could not read it');
select lives_ok($$select public.admin_decide_refund('ad810000-0000-4000-8000-0000000000e1',true,'Synthetic')$$,'now an admin may send it');
reset role;
select is((select count(*) from private.claim_refunds()),1::bigint,'and it goes out');
update private.payment_refunds set state='requested';
do $$begin perform private.enqueue_payment_event(repeat('e',64),(select reference from ids),'charge.dispute.resolve','8102',12500,'ZAR','resolve'); end$$;
select is((select count(*) from private.claim_refunds()),0::bigint,'a message that comes after that holds it again');
rollback to waiting;

-- A refund made by hand in Paystack's dashboard.
delete from private.payment_refunds;
do $$begin perform private.enqueue_payment_event(repeat('d',64),(select reference from ids),'refund.processed','8103',5000,'ZAR','processed');
 for i in 1..12 loop perform private.defer_payment_event(repeat('d',64)); end loop; end$$;
select is((select kind from private.payment_cases),'returned_elsewhere','a refund that is not ours says so');
select * from finish();
rollback;
