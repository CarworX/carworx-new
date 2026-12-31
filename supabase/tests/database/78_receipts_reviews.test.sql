-- B7: receipts for the payer, reviews after a finished booking, and monthly
-- invoices that stay off until commission starts. Synthetic; rolled back.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(51);
insert into auth.users(id,email) values
 ('ad780000-0000-4000-8000-000000000001','receipt.customer@example.test'),
 ('ad780000-0000-4000-8000-000000000002','receipt.owner@example.test');
insert into public.organisations(id,name) values('ad780000-0000-4000-8000-000000000003','Synthetic money fixture');
insert into public.categories(slug,name) values('p3-receipt-test','Synthetic money category');
insert into public.services(slug,category_slug,name) values('p3-receipt-test','p3-receipt-test','Synthetic service');
insert into public.listings(public_id,organisation_id,service_slug,display_name,description,metro,mode,provenance_kind,provenance_reference)
 values('ad780000-0000-4000-8000-000000000004','ad780000-0000-4000-8000-000000000003','p3-receipt-test','Synthetic money provider','Synthetic fixture','Gauteng','mobile','provider_application','synthetic-receipt');
insert into public.service_offers(id,organisation_id,listing_public_id,name,pricing,price_minor,duration_minutes)
 values('ad780000-0000-4000-8000-000000000005','ad780000-0000-4000-8000-000000000003','ad780000-0000-4000-8000-000000000004','Synthetic wash','fixed',12500,30);
insert into public.resources(id,organisation_id,kind,name)
 values('ad780000-0000-4000-8000-000000000006','ad780000-0000-4000-8000-000000000003','bay','Synthetic bay');
update auth.users set email_confirmed_at=now() where id in ('ad780000-0000-4000-8000-000000000001','ad780000-0000-4000-8000-000000000002');
insert into auth.users(id,email,email_confirmed_at) values('ad780000-0000-4000-8000-000000000009','receipt.staff@example.test',now());
insert into public.memberships(organisation_id,user_id,role,status) values('ad780000-0000-4000-8000-000000000003','ad780000-0000-4000-8000-000000000002','owner','active'),('ad780000-0000-4000-8000-000000000003','ad780000-0000-4000-8000-000000000009','staff','active');
insert into auth.users(id,email) values('ad780000-0000-4000-8000-000000000012','receipt.admin@example.test'),('ad780000-0000-4000-8000-000000000013','receipt.stranger@example.test');
insert into private.platform_admins(user_id) values('ad780000-0000-4000-8000-000000000012');
update public.listings set status='live' where public_id='ad780000-0000-4000-8000-000000000004';
insert into public.bookings(id,organisation_id,customer_id,offer_id,during,accept_by,mobile)
 values('ad780000-0000-4000-8000-000000000007','ad780000-0000-4000-8000-000000000003','ad780000-0000-4000-8000-000000000001','ad780000-0000-4000-8000-000000000005',tstzrange(now()+interval '3 days',now()+interval '3 days 30 minutes','[)'),now()+interval '2 hours',true);
insert into public.reservations(id,organisation_id,resource_id,booking_id,during,kind,expires_at)
 select 'ad780000-0000-4000-8000-000000000008',organisation_id,'ad780000-0000-4000-8000-000000000006',id,during,'hold',now()+interval '15 minutes' from public.bookings where id='ad780000-0000-4000-8000-000000000007';
update public.bookings set hold_id='ad780000-0000-4000-8000-000000000008',amount_minor=12500,state='awaiting_payment' where id='ad780000-0000-4000-8000-000000000007';
insert into private.payment_accounts(organisation_id,subaccount) values('ad780000-0000-4000-8000-000000000003','ACCT_synthetic');
create temporary table att as select private.prepare_payment('ad780000-0000-4000-8000-000000000008','ad780000-0000-4000-8000-000000000001') as v;
create temporary table r as select 'CX-'||upper(substring(v->>'reference' from 4 for 12)) as ref from att;
grant select on r to authenticated, anon;

select ok(not has_function_privilege(who,f,'execute'),who||' cannot call '||f)
 from unnest(array['anon','service_role']) who, unnest(array['private.customer_receipt(text)', 'public.customer_receipt(text)', 'private.booking_afterwards(uuid)', 'public.booking_afterwards(uuid)', 'public.provider_invoices()', 'public.provider_invoice(text)', 'public.set_billing_settings(boolean,boolean,text)']) f;
select ok(not has_function_privilege('authenticated',f,'execute'),'signed-in people cannot call '||f) from unnest(array['private.issue_invoices_for(date)', 'private.issue_monthly_invoices()', 'private.purge_old_invoices()', 'private.may_read_invoice(uuid)', 'private.invoices_enabled()']) f;
select ok(has_function_privilege('money_server','private.issue_monthly_invoices()','execute') and has_function_privilege('retention_server','private.purge_old_invoices()','execute'),'the daily jobs can');

-- The receipt.
set local role authenticated;
set local request.jwt.claims='{"sub":"ad780000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}';
select is(public.customer_receipt((select ref from r)),null,'an unpaid booking has no receipt');
select is(public.booking_afterwards('ad780000-0000-4000-8000-000000000007')->>'receipt',null,'and the page offers none');
reset role;
do $$begin perform private.enqueue_payment_event(repeat('e',64),(select v->>'reference' from att),'charge.success','7801',12500,'ZAR','success');
 perform private.stage_verified_charge(repeat('e',64),(select v->>'reference' from att),'7801',12500,'ZAR');
 perform private.finish_charge_effect(repeat('e',64),(select (v->>'id')::uuid from att),'7801',private.confirm_paid('ad780000-0000-4000-8000-000000000008',(select (v->>'id')::uuid from att))); end$$;
set local role authenticated;
select is(public.booking_afterwards('ad780000-0000-4000-8000-000000000007'),jsonb_build_object('receipt',(select ref from r),'review',null),'a paid booking has a receipt and no review yet');
select is((public.customer_receipt((select ref from r))->>'amount_minor')::bigint,12500::bigint,'the payer reads the receipt');
select is(public.customer_receipt('CX-000000000000'),null,'an unknown number is null');
select is(public.customer_receipt((select ref from r)||''' or 1=1'),null,'so is a malformed one');
set local request.jwt.claims='{"sub":"ad780000-0000-4000-8000-000000000013","role":"authenticated","aal":"aal1"}';
select is(public.customer_receipt((select ref from r)),null,'a stranger gets the same null');
select is(public.booking_afterwards('ad780000-0000-4000-8000-000000000007'),null,'and nothing about the booking');
set local request.jwt.claims='{"sub":"ad780000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}';
select is(public.customer_receipt((select ref from r)),null,'so does the business');
set local request.jwt.claims='{"sub":"ad780000-0000-4000-8000-000000000012","role":"authenticated","aal":"aal2"}';
select is(public.customer_receipt((select ref from r)),null,'and an admin');

-- The review.
set local request.jwt.claims='{"sub":"ad780000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}';
select is(public.can_review('ad780000-0000-4000-8000-000000000004'),false,'a booking that is not finished earns no review');
reset role;
update public.bookings set state='completed',completed_at=now() where id='ad780000-0000-4000-8000-000000000007';
set local role authenticated;
select is(public.can_review('ad780000-0000-4000-8000-000000000004'),true,'a finished one does');
select is(public.booking_afterwards('ad780000-0000-4000-8000-000000000007')->>'review','ad780000-0000-4000-8000-000000000004','and the page offers it');
select lives_ok($$select public.upsert_review('ad780000-0000-4000-8000-000000000004',5::smallint,'Synthetic review after a finished booking',null)$$,'the review is saved');
set local request.jwt.claims='{"sub":"ad780000-0000-4000-8000-000000000013","role":"authenticated","aal":"aal1"}';
select is(public.can_review('ad780000-0000-4000-8000-000000000004'),false,'a stranger still cannot review');
set local request.jwt.claims='{"sub":"ad780000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}';
select is(public.can_review('ad780000-0000-4000-8000-000000000004'),false,'nor can the owner');

-- Invoices: off, then on.
select is(public.provider_invoices(),'{"enabled": false, "invoices": []}'::jsonb,'invoices are off without a settings row');
select throws_ok($$select public.set_billing_settings(true,false,null)$$,'42501','not_allowed','an owner cannot switch them on');
set local request.jwt.claims='{"sub":"ad780000-0000-4000-8000-000000000012","role":"authenticated","aal":"aal1"}';
select throws_ok($$select public.set_billing_settings(true,false,null)$$,'42501','not_allowed','nor an admin without the second step');
reset role;
select is(private.issue_monthly_invoices(),0,'nothing is issued while off');
set local role authenticated;
set local request.jwt.claims='{"sub":"ad780000-0000-4000-8000-000000000012","role":"authenticated","aal":"aal2"}';
select lives_ok($$select public.set_billing_settings(true,true,'4000000000')$$,'an admin switches them on');
reset role;
select is((select count(*) from public.audit_log where target_table='billing_settings'),1::bigint,'which is audited');
select is(private.issue_monthly_invoices(),0,'a month without commission gives no invoice');
insert into private.provider_invoices(organisation_id,business_name,period_start,period_end,lines,jobs,gross_minor,total_minor,vat_registered,vat_number,vat_rate_bp,vat_minor)
 values('ad780000-0000-4000-8000-000000000003','Synthetic','2026-11-01','2026-11-30','[{"date":"2026-11-02","label":"Wash","gross_minor":12500,"fee_minor":1150}]',1,12500,1150,true,'4000000000',1500,150);
create temporary table inv as select ref from private.provider_invoices where organisation_id='ad780000-0000-4000-8000-000000000003';
grant select on inv to authenticated;
select throws_ok($$update private.provider_invoices set total_minor=1$$,'42501','append_only','an issued invoice never changes');
set local role authenticated;
set local request.jwt.claims='{"sub":"ad780000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}';
select is(jsonb_array_length(public.provider_invoices()->'invoices'),1,'the owner sees it');
select is((public.provider_invoice((select ref from inv))->>'vat_minor')::int,150,'and can open it');
set local request.jwt.claims='{"sub":"ad780000-0000-4000-8000-000000000009","role":"authenticated","aal":"aal1"}';
select is(public.provider_invoice((select ref from inv)),null,'staff cannot');
select is(jsonb_array_length(public.provider_invoices()->'invoices'),0,'nor see it listed');
set local request.jwt.claims='{"sub":"ad780000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}';
select is(public.provider_invoice((select ref from inv)),null,'a customer cannot');
reset role;
insert into private.account_closures(user_id) values('ad780000-0000-4000-8000-000000000002');
set local role authenticated;
set local request.jwt.claims='{"sub":"ad780000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}';
select is(public.provider_invoice((select ref from inv)),null,'nor an owner whose account is closing');
reset role;
select is(private.purge_old_invoices(),0,'a recent invoice is kept');
select * from finish();
rollback;
