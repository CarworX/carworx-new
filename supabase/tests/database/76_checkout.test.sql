-- B5: held refunds, admin decisions on refunds and cases, and the money page's
-- figures. Synthetic; rolled back.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(41);
insert into auth.users(id,email) values
 ('ad760000-0000-4000-8000-000000000001','checkout.customer@example.test'),
 ('ad760000-0000-4000-8000-000000000002','checkout.admin@example.test');
insert into public.organisations(id,name) values('ad760000-0000-4000-8000-000000000003','Synthetic money fixture');
insert into public.categories(slug,name) values('p3-checkout-test','Synthetic money category');
insert into public.services(slug,category_slug,name) values('p3-checkout-test','p3-checkout-test','Synthetic service');
insert into public.listings(public_id,organisation_id,service_slug,display_name,description,metro,mode,provenance_kind,provenance_reference)
 values('ad760000-0000-4000-8000-000000000004','ad760000-0000-4000-8000-000000000003','p3-checkout-test','Synthetic money provider','Synthetic fixture','Gauteng','mobile','provider_application','synthetic-checkout');
update public.listings set status='live' where public_id='ad760000-0000-4000-8000-000000000004';
insert into public.service_offers(id,organisation_id,listing_public_id,name,pricing,price_minor,duration_minutes)
 values('ad760000-0000-4000-8000-000000000005','ad760000-0000-4000-8000-000000000003','ad760000-0000-4000-8000-000000000004','Synthetic wash','fixed',12500,30);
insert into public.resources(id,organisation_id,kind,name)
 values('ad760000-0000-4000-8000-000000000006','ad760000-0000-4000-8000-000000000003','bay','Synthetic bay');
insert into public.bookings(id,organisation_id,customer_id,offer_id,during,accept_by,mobile)
 values('ad760000-0000-4000-8000-000000000007','ad760000-0000-4000-8000-000000000003','ad760000-0000-4000-8000-000000000001','ad760000-0000-4000-8000-000000000005',tstzrange(now()+interval '1 day',now()+interval '1 day 30 minutes','[)'),now()+interval '2 hours',true);
insert into public.reservations(id,organisation_id,resource_id,booking_id,during,kind,expires_at)
 select 'ad760000-0000-4000-8000-000000000008',organisation_id,'ad760000-0000-4000-8000-000000000006',id,during,'hold',now()+interval '15 minutes' from public.bookings where id='ad760000-0000-4000-8000-000000000007';
update public.bookings set hold_id='ad760000-0000-4000-8000-000000000008',amount_minor=12500,state='awaiting_payment' where id='ad760000-0000-4000-8000-000000000007';
insert into private.payment_accounts(organisation_id,subaccount) values('ad760000-0000-4000-8000-000000000003','ACCT_synthetic');
create temporary table money_first as select private.prepare_payment('ad760000-0000-4000-8000-000000000008','ad760000-0000-4000-8000-000000000001') as value;
insert into private.platform_admins(user_id) values('ad760000-0000-4000-8000-000000000002');
do $$begin perform private.enqueue_payment_event(repeat('b',64),(select value->>'reference' from money_first),'charge.success','7601',12500,'ZAR','success');
 perform private.stage_verified_charge(repeat('b',64),(select value->>'reference' from money_first),'7601',12500,'ZAR');
 perform private.finish_charge_effect(repeat('b',64),(select (value->>'id')::uuid from money_first),'7601',private.confirm_paid('ad760000-0000-4000-8000-000000000008',(select (value->>'id')::uuid from money_first))); end$$;
select is((select state from public.bookings where id='ad760000-0000-4000-8000-000000000007'),'confirmed','the fixture booking is paid');
create temporary table ids as select (value->>'id')::uuid as attempt, value->>'reference' as reference from money_first;
grant select on ids to authenticated;

-- Who may call what.
select ok(not has_function_privilege(r,f,'execute'),r||' cannot call '||f)
 from unnest(array['anon','service_role']) r, unnest(array['public.admin_decide_refund(uuid,boolean,text)','public.admin_close_payment_case(uuid,text)',
 'private.admin_decide_refund(uuid,boolean,text)','private.admin_close_payment_case(uuid,text)']) f;
select ok(not has_function_privilege('authenticated','private.refund_held(private.payment_refunds)','execute'),'nobody signed in reads the hold rule directly');
set local role authenticated;
set local request.jwt.claims='{"sub":"ad760000-0000-4000-8000-000000000001","aal":"aal2"}';
select throws_ok($$select public.admin_decide_refund(gen_random_uuid(),true,'Synthetic')$$,'42501','not_allowed','a customer cannot decide a refund');
select throws_ok($$select public.admin_close_payment_case(gen_random_uuid(),'Synthetic')$$,'42501','not_allowed','a customer cannot close a case');
select throws_ok($$select public.money_operations()$$,'42501','not_allowed','a customer cannot read the money page');
set local request.jwt.claims='{"sub":"ad760000-0000-4000-8000-000000000002","aal":"aal1"}';
select throws_ok($$select public.admin_decide_refund(gen_random_uuid(),true,'Synthetic')$$,'42501','not_allowed','an admin without the second step cannot decide a refund');
select throws_ok($$select public.admin_close_payment_case(gen_random_uuid(),'Synthetic')$$,'42501','not_allowed','nor close a case');
set local request.jwt.claims='{"sub":"ad760000-0000-4000-8000-000000000002","aal":"aal2"}';

-- An ordinary refund is not held, and an admin has nothing to decide about it.
create temporary table refund as select public.request_payment_refund('ad760000-0000-4000-8000-000000000007',1000,'Synthetic partial refund','ad760000-0000-4000-8000-0000000000a1') as id;
select is(public.request_payment_refund('ad760000-0000-4000-8000-000000000007',1000,'Synthetic partial refund','ad760000-0000-4000-8000-0000000000a1'),(select id from refund),'the same request again is the same refund');
select throws_ok($$select public.admin_decide_refund((select id from refund),true,'Synthetic')$$,'P0001','wrong_state','a refund that is not held needs no decision');
reset role;
select is((select count(*) from public.audit_log where target_table='payment_refunds' and target_id=(select id::text from refund) and action='insert'),1::bigint,'one audit row for one refund request');

-- A dispute holds it.
insert into private.payment_disputes(provider_id,attempt_id,amount_minor,state,updated_at) values('7602',(select attempt from ids),12500,'open',clock_timestamp());
select is((select count(*) from private.claim_refunds()),0::bigint,'a dispute holds the refund');
set local role authenticated;
select is((select x->>'state' from jsonb_array_elements(public.money_operations()->'refunds') x where x->>'id'=(select id::text from refund)),'held','the money page shows it as held');
select throws_ok($$select public.admin_decide_refund((select id from refund),true,'Synthetic')$$,'P0001','dispute_open','it cannot be sent while the dispute is open');
select throws_ok($$select public.admin_decide_refund((select id from refund),true,'x')$$,'22023','invalid_input','a decision needs a reason');
select throws_ok($$select public.admin_decide_refund((select id from refund),null,'Synthetic')$$,'22023','invalid_input','a decision needs an answer');
select throws_ok($$select public.admin_decide_refund(gen_random_uuid(),true,'Synthetic')$$,'22023','invalid_input','an unknown refund is refused');
reset role;
update private.payment_disputes set state='resolved',updated_at=clock_timestamp() where provider_id='7602';
select is((select count(*) from private.claim_refunds()),0::bigint,'it still waits once the dispute is over');
set local role authenticated;
select lives_ok($$select public.admin_decide_refund((select id from refund),true,'The bank did not pay it back')$$,'an admin sends it');
select throws_ok($$select public.admin_decide_refund((select id from refund),true,'Again')$$,'P0001','wrong_state','and cannot decide twice');
reset role;
select is((select details->>'decision' from public.audit_log where target_table='payment_refunds' and target_id=(select id::text from refund) and action='update'),'sent','the decision is in the audit log');
-- A dispute that changes after the decision holds it again.
savepoint released;
update private.payment_disputes set updated_at=clock_timestamp() where provider_id='7602';
select is((select count(*) from private.claim_refunds()),0::bigint,'a dispute that changes later holds it again');
rollback to released;
select is((select amount_minor from private.claim_refunds()),1000::bigint,'a sent refund goes out once');
select is((select count(*) from private.claim_refunds()),0::bigint,'and not again');

-- Closing a held refund frees its amount.
set local role authenticated;
create temporary table second as select public.request_payment_refund('ad760000-0000-4000-8000-000000000007',11500,'Synthetic rest','ad760000-0000-4000-8000-0000000000a2') as id;
select is((select (x->>'refundable_minor')::bigint from jsonb_array_elements(public.money_operations()->'payments') x where x->>'reference'=(select reference from ids)),0::bigint,'nothing is left to refund');
select lives_ok($$select public.admin_decide_refund((select id from second),false,'The bank paid it back already')$$,'an admin closes a held refund');
select is((select (x->>'refundable_minor')::bigint from jsonb_array_elements(public.money_operations()->'payments') x where x->>'reference'=(select reference from ids)),11500::bigint,'its amount can be refunded again');
select is((select x->>'state' from jsonb_array_elements(public.money_operations()->'refunds') x where x->>'id'=(select id::text from second)),'closed','the money page shows it as closed');
reset role;
select is((select count(*) from private.claim_refunds()),0::bigint,'a closed refund never goes out');
select is((select count(*) from private.payment_event where booking_id='ad760000-0000-4000-8000-000000000007' and kind='refund_closed'),1::bigint,'closing it is in the booking''s payment log');

-- Repeated dispute messages add one log line.
do $$begin perform private.enqueue_payment_event(repeat(c,64),(select reference from ids),'charge.dispute.create','7603',12500,'ZAR','open'),
 private.apply_verified_adjustment(repeat(c,64),(select reference from ids),'7603',12500,'open') from unnest(array['c','d']) c; end$$;
select is((select count(*) from private.payment_event where booking_id='ad760000-0000-4000-8000-000000000007' and kind='disputed'),1::bigint,'two messages about one dispute are logged once');

-- Cases.
insert into private.payment_cases(id,attempt_id,kind) values('ad760000-0000-4000-8000-0000000000c1',(select attempt from ids),'settlement_mismatch') on conflict do nothing;
set local role authenticated;
select lives_ok($$select public.admin_close_payment_case('ad760000-0000-4000-8000-0000000000c1','Checked with Paystack')$$,'an admin closes a case');
select throws_ok($$select public.admin_close_payment_case('ad760000-0000-4000-8000-0000000000c1','Checked with Paystack')$$,'P0001','wrong_state','a case closes once');
reset role;
select is((select details->>'reason' from public.audit_log where target_table='payment_cases' and target_id='ad760000-0000-4000-8000-0000000000c1'),'Checked with Paystack','with its reason in the audit log');
select * from finish();
rollback;
