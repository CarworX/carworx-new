-- B8: a business turns an enquiry into a formal quote, and a person's
-- downloaded data has their bookings, quotes and payments. Synthetic.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(30);
insert into auth.users(id,email,email_confirmed_at) values
 ('ad790000-0000-4000-8000-000000000001','enq.customer@example.test',now()),('ad790000-0000-4000-8000-000000000002','enq.owner@example.test',now()),
 ('ad790000-0000-4000-8000-000000000003','enq.staff@example.test',now()),('ad790000-0000-4000-8000-000000000004','enq.stranger@example.test',now());
insert into public.organisations(id,name) values('ad790000-0000-4000-8000-000000000010','Synthetic enquiry fixture'),('ad790000-0000-4000-8000-000000000011','Synthetic other business');
insert into public.memberships(organisation_id,user_id,role,status) values
 ('ad790000-0000-4000-8000-000000000010','ad790000-0000-4000-8000-000000000002','owner','active'),('ad790000-0000-4000-8000-000000000010','ad790000-0000-4000-8000-000000000003','staff','active'),('ad790000-0000-4000-8000-000000000011','ad790000-0000-4000-8000-000000000004','owner','active');
insert into public.categories(slug,name) values('b8-test','Synthetic category');
insert into public.services(slug,category_slug,name) values('b8-test','b8-test','Synthetic service');
insert into public.coordinate_sources(id,organisation_id,source_kind,licence_note) values('ad790000-0000-4000-8000-000000000070','ad790000-0000-4000-8000-000000000010','provider_supplied','Synthetic');
insert into public.branches(public_id,organisation_id,name,public_address,public_latitude,public_longitude,coordinate_source_id)
 values('ad790000-0000-4000-8000-000000000071','ad790000-0000-4000-8000-000000000010','Workshop','1 Synthetic Road',-26.1,28.0,'ad790000-0000-4000-8000-000000000070');
insert into public.listings(public_id,organisation_id,branch_public_id,service_slug,display_name,description,metro,mode,status,provenance_kind,provenance_reference) values
 ('ad790000-0000-4000-8000-000000000020','ad790000-0000-4000-8000-000000000010','ad790000-0000-4000-8000-000000000071','b8-test','Synthetic workshop','Synthetic','Gauteng','both','live','admin_import','synthetic-b8'),
 ('ad790000-0000-4000-8000-000000000021','ad790000-0000-4000-8000-000000000010',null,'b8-test','Synthetic van','Synthetic','Gauteng','mobile','live','admin_import','synthetic-b8');
insert into public.service_offers(id,organisation_id,listing_public_id,name,pricing,price_minor,duration_minutes) values
 ('ad790000-0000-4000-8000-000000000030','ad790000-0000-4000-8000-000000000010','ad790000-0000-4000-8000-000000000020','Synthetic brakes','quote',null,60),
 ('ad790000-0000-4000-8000-000000000031','ad790000-0000-4000-8000-000000000010','ad790000-0000-4000-8000-000000000020','Synthetic wash','fixed',12500,30),
 ('ad790000-0000-4000-8000-000000000032','ad790000-0000-4000-8000-000000000010','ad790000-0000-4000-8000-000000000021','Synthetic van job','quote',null,60);
insert into public.consents(id,purpose,notice_version,subject_email) select ('ad790000-0000-4000-8000-0000000000'||n)::uuid,'enquiry_share_with_provider','test','enq.customer@example.test' from generate_series(40,43) n;
insert into public.enquiries(id,listing_public_id,organisation_id,sender_name,sender_email,message,consent_id,sender_user_id) values
 ('ad790000-0000-4000-8000-000000000050','ad790000-0000-4000-8000-000000000020','ad790000-0000-4000-8000-000000000010','Synthetic Sender','enq.customer@example.test','My brakes grind (synthetic)','ad790000-0000-4000-8000-000000000040','ad790000-0000-4000-8000-000000000001'),
 ('ad790000-0000-4000-8000-000000000051','ad790000-0000-4000-8000-000000000020','ad790000-0000-4000-8000-000000000010','Synthetic Guest','enq.guest@example.test','My brakes grind (synthetic)','ad790000-0000-4000-8000-000000000041',null),
 ('ad790000-0000-4000-8000-000000000052','ad790000-0000-4000-8000-000000000021','ad790000-0000-4000-8000-000000000010','Synthetic Sender','enq.customer@example.test','Come to me please (synthetic)','ad790000-0000-4000-8000-000000000042','ad790000-0000-4000-8000-000000000001'),
 ('ad790000-0000-4000-8000-000000000053','ad790000-0000-4000-8000-000000000020','ad790000-0000-4000-8000-000000000010','Synthetic Sender','enq.customer@example.test','An older one (synthetic)','ad790000-0000-4000-8000-000000000043','ad790000-0000-4000-8000-000000000001');
update public.enquiries set state='closed',closed_by='customer',closed_at=now() where id='ad790000-0000-4000-8000-000000000053';
create temporary table q(id uuid); grant all on q to authenticated;

select ok(not has_function_privilege(who,f,'execute'),who||' cannot call '||f)
 from unnest(array['anon','service_role']) who, unnest(array['private.quote_from_enquiry(uuid,uuid)','public.quote_from_enquiry(uuid,uuid)']) f;

set local role authenticated;
set local request.jwt.claims='{"sub":"ad790000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal1"}';
select throws_ok($$select public.quote_from_enquiry('ad790000-0000-4000-8000-000000000050','ad790000-0000-4000-8000-000000000030')$$,'42501','not_allowed','staff cannot start a quote');
set local request.jwt.claims='{"sub":"ad790000-0000-4000-8000-000000000004","role":"authenticated","aal":"aal1"}';
select throws_ok($$select public.quote_from_enquiry('ad790000-0000-4000-8000-000000000050','ad790000-0000-4000-8000-000000000030')$$,'42501','not_allowed','nor can another business');
set local request.jwt.claims='{"sub":"ad790000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}';
select throws_ok($$select public.quote_from_enquiry('ad790000-0000-4000-8000-000000000050','ad790000-0000-4000-8000-000000000030')$$,'42501','not_allowed','nor can the customer');
set local request.jwt.claims='{"sub":"ad790000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}';
select throws_ok($$select public.quote_from_enquiry('ad790000-0000-4000-8000-000000000051','ad790000-0000-4000-8000-000000000030')$$,'P0001','sender_unavailable','a sender without an account cannot get one');
set local request.jwt.claims='{"sub":"ad790000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}';
select throws_ok($$select public.quote_from_enquiry('ad790000-0000-4000-8000-000000000053','ad790000-0000-4000-8000-000000000030')$$,'P0001','enquiry_closed','nor can a closed enquiry');
set local request.jwt.claims='{"sub":"ad790000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}';
select throws_ok($$select public.quote_from_enquiry('ad790000-0000-4000-8000-000000000050','ad790000-0000-4000-8000-000000000031')$$,'P0001','offer_unavailable','a fixed price service is not quoted');
set local request.jwt.claims='{"sub":"ad790000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}';
select throws_ok($$select public.quote_from_enquiry('ad790000-0000-4000-8000-000000000050','ad790000-0000-4000-8000-000000000032')$$,'P0001','offer_unavailable','nor is another listings service');
set local request.jwt.claims='{"sub":"ad790000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}';
select throws_ok($$select public.quote_from_enquiry('ad790000-0000-4000-8000-000000000052','ad790000-0000-4000-8000-000000000032')$$,'P0001','mobile_quote_unavailable','a travelling business cannot quote yet');
set local request.jwt.claims='{"sub":"ad790000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}';
select throws_ok($$select public.quote_from_enquiry('ad790000-0000-4000-8000-000000000059','ad790000-0000-4000-8000-000000000030')$$,'P0001','not_found','an unknown enquiry is refused');
insert into q select public.quote_from_enquiry('ad790000-0000-4000-8000-000000000050','ad790000-0000-4000-8000-000000000030');
select is(public.quote_from_enquiry('ad790000-0000-4000-8000-000000000050','ad790000-0000-4000-8000-000000000030'),(select id from q),'asking again gives the same quote');
reset role;
select is((select array[customer_id::text,enquiry_id::text,state] from public.quotes where id=(select id from q)),array['ad790000-0000-4000-8000-000000000001','ad790000-0000-4000-8000-000000000050','requested'],'it belongs to the enquiry and its sender');
select is((select count(*)::int from private.booking_mail where quote_id=(select id from q)),0,'the business gets no email about its own quote');
set local role authenticated;
set local request.jwt.claims='{"sub":"ad790000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}';
select is_empty($$select * from public.my_quotes()$$,'the customer sees nothing before it is priced');
reset role;
savepoint gone;
delete from public.enquiries where id='ad790000-0000-4000-8000-000000000050';
set local role authenticated;
set local request.jwt.claims='{"sub":"ad790000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}';
select is_empty($$select * from public.my_quotes()$$,'nor once the enquiry is deleted');
reset role;
update public.quotes set state='withdrawn' where id=(select id from q);
set local role authenticated;
set local request.jwt.claims='{"sub":"ad790000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}';
select is((select count(*)::int from public.my_quotes()),0,'nor when it is withdrawn unpriced');
reset role;
select is((select count(*)::int from private.booking_mail where quote_id=(select id from q)),0,'and that sends no email');
rollback to gone;
set local role authenticated;
set local request.jwt.claims='{"sub":"ad790000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}';
set local request.jwt.claims='{"sub":"ad790000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}';
select lives_ok($$select public.issue_quote_version((select id from q),'[{"label":"Pads","amount_minor":120000}]',90,7,null)$$,'the business sends its prices');
set local request.jwt.claims='{"sub":"ad790000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}';
select is((select state from public.my_quotes((select id from q))),'quoted','now the customer sees it');
reset role;
select is((select count(*)::int from private.booking_mail where quote_id=(select id from q)),1,'and one email is due');

-- Their downloaded data.
insert into public.bookings(id,organisation_id,customer_id,offer_id,during,accept_by,mobile,customer_note)
 values('ad790000-0000-4000-8000-000000000060','ad790000-0000-4000-8000-000000000010','ad790000-0000-4000-8000-000000000001','ad790000-0000-4000-8000-000000000031',tstzrange(now()+interval '3 days',now()+interval '3 days 30 minutes','[)'),now()+interval '2 hours',true,'Blue car (synthetic)');
insert into private.booking_addresses(booking_id,address,access_notes) values('ad790000-0000-4000-8000-000000000060','1 Synthetic Road','Gate 2');
insert into public.resources(id,organisation_id,kind,name,mobile) values('ad790000-0000-4000-8000-000000000061','ad790000-0000-4000-8000-000000000010','bay','Synthetic bay',true);
insert into public.reservations(id,organisation_id,resource_id,booking_id,during,kind,expires_at)
 select 'ad790000-0000-4000-8000-000000000062',organisation_id,'ad790000-0000-4000-8000-000000000061',id,during,'hold',now()+interval '15 minutes' from public.bookings where id='ad790000-0000-4000-8000-000000000060';
update public.bookings set hold_id='ad790000-0000-4000-8000-000000000062',amount_minor=12500,state='awaiting_payment' where id='ad790000-0000-4000-8000-000000000060';
insert into private.payment_accounts(organisation_id,subaccount) values('ad790000-0000-4000-8000-000000000010','ACCT_syntheticb8');
do $$begin perform private.prepare_payment('ad790000-0000-4000-8000-000000000062','ad790000-0000-4000-8000-000000000001'); end$$;
create temporary table d as select private.personal_data('ad790000-0000-4000-8000-000000000001') as v;
select is((select v#>>'{bookings,0,address,address}' from d),'1 Synthetic Road','the export has the booking and its address');
select is((select v#>>'{bookings,0,note}' from d),'Blue car (synthetic)','and the note');
select is((select v#>>'{quotes,0,versions,0,total_cents}' from d),'120000','the quote with its prices');
select is((select v#>>'{booking_payments,0,cents}' from d),'12500','and the payment');
select ok((select v::text not like '%ACCT_%' and v::text not like '%cx\_%' from d),'but no payment provider details');
select is((select jsonb_array_length(v->'bookings')+jsonb_array_length(v->'quotes')+jsonb_array_length(v->'booking_payments') from private.personal_data('ad790000-0000-4000-8000-000000000002') v),0,'the business owner''s own export has none of it');

-- The enquiry goes after 12 months; the quote stays.
delete from public.enquiries where id='ad790000-0000-4000-8000-000000000050';
select is((select array[enquiry_id::text,state] from public.quotes where id=(select id from q)),array[null,'quoted'],'the quote outlives the enquiry');
select * from finish();
rollback;
