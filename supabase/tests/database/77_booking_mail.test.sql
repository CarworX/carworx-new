-- B6: each real change to a booking or quote tells the right side once.
-- Synthetic; rolled back.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(50);
insert into auth.users(id,email) values
 ('ad770000-0000-4000-8000-000000000001','mail.customer@example.test'),
 ('ad770000-0000-4000-8000-000000000002','mail.owner@example.test');
insert into public.organisations(id,name) values('ad770000-0000-4000-8000-000000000003','Synthetic money fixture');
insert into public.categories(slug,name) values('p3-mail-test','Synthetic money category');
insert into public.services(slug,category_slug,name) values('p3-mail-test','p3-mail-test','Synthetic service');
insert into public.listings(public_id,organisation_id,service_slug,display_name,description,metro,mode,provenance_kind,provenance_reference)
 values('ad770000-0000-4000-8000-000000000004','ad770000-0000-4000-8000-000000000003','p3-mail-test','Synthetic money provider','Synthetic fixture','Gauteng','mobile','provider_application','synthetic-mail');
update public.listings set status='live' where public_id='ad770000-0000-4000-8000-000000000004';
insert into public.service_offers(id,organisation_id,listing_public_id,name,pricing,price_minor,duration_minutes)
 values('ad770000-0000-4000-8000-000000000005','ad770000-0000-4000-8000-000000000003','ad770000-0000-4000-8000-000000000004','Synthetic wash','fixed',12500,30);
insert into public.resources(id,organisation_id,kind,name)
 values('ad770000-0000-4000-8000-000000000006','ad770000-0000-4000-8000-000000000003','bay','Synthetic bay');
update auth.users set email_confirmed_at=now() where id in ('ad770000-0000-4000-8000-000000000001','ad770000-0000-4000-8000-000000000002');
insert into auth.users(id,email,email_confirmed_at) values('ad770000-0000-4000-8000-000000000009','mail.staff@example.test',now());
insert into public.memberships(organisation_id,user_id,role,status) values('ad770000-0000-4000-8000-000000000003','ad770000-0000-4000-8000-000000000002','owner','active'),('ad770000-0000-4000-8000-000000000003','ad770000-0000-4000-8000-000000000009','staff','active');
create function pg_temp.said() returns text language sql as $$
  select coalesce(string_agg(event||'>'||side||'>'||split_part(split_part(email,'@',1),'.',2),' ' order by event,side),'') from private.booking_mail_due(20)
   where email like 'mail.%' $$;
create function pg_temp.say(p text, p_data jsonb default '{}') returns text language plpgsql as $$
declare v text; begin
  perform private.booking_log('ad770000-0000-4000-8000-000000000007',p,p_data); v:=pg_temp.said(); delete from private.booking_mail; return v; end $$;
insert into public.bookings(id,organisation_id,customer_id,offer_id,during,accept_by,mobile)
 values('ad770000-0000-4000-8000-000000000007','ad770000-0000-4000-8000-000000000003','ad770000-0000-4000-8000-000000000001','ad770000-0000-4000-8000-000000000005',tstzrange(now()+interval '3 days',now()+interval '3 days 30 minutes','[)'),now()+interval '2 hours',true);
delete from private.booking_mail;

-- Rights.
select ok(not has_function_privilege(r,f,'execute'),r||' cannot call '||f)
 from unnest(array['anon','authenticated','service_role','mail_producer','money_server']) r,
 unnest(array['private.booking_mail_due(integer)','private.queue_booking_mail(uuid,text,text,timestamptz)']) f;
select ok(has_function_privilege('mail_server','private.booking_mail_due(integer)','execute'),'the mail job can');
select ok(not has_table_privilege('mail_server','private.booking_mail','select'),'but not read the table');

-- Things that are not news.
select is(pg_temp.say(k),'',k||' sends nothing') from unnest(array['address_read','admin_address_read','hold_placed','staff_assigned','travel_confirmed','refund_pending']) k;

-- A request, then its answers. The state decides what is still true.
select is(pg_temp.say('requested'),'requested>business>owner','a request tells the owner, not staff or the customer');
select is(pg_temp.say('declined'),'','news the booking no longer matches is dropped');
insert into public.reservations(id,organisation_id,resource_id,booking_id,during,kind,expires_at)
 select 'ad770000-0000-4000-8000-000000000008',organisation_id,'ad770000-0000-4000-8000-000000000006',id,during,'hold',now()+interval '15 minutes' from public.bookings where id='ad770000-0000-4000-8000-000000000007';
update public.bookings set hold_id='ad770000-0000-4000-8000-000000000008',amount_minor=12500,state='awaiting_payment' where id='ad770000-0000-4000-8000-000000000007';
select is(pg_temp.say('accepted'),'accepted>customer>customer','an accepted request tells the customer');
select lives_ok($$select private.booking_log('ad770000-0000-4000-8000-000000000007','accepted')$$,'accept once more');
select is((select expires_at from private.booking_mail_due(20) where event='accepted'),(select expires_at from public.reservations where id='ad770000-0000-4000-8000-000000000008'),'that email ends with the held time');
update public.reservations set expires_at=now()+interval '30 seconds' where id='ad770000-0000-4000-8000-000000000008';
select is(pg_temp.said(),'','and is dropped when the time is as good as gone');
update public.bookings set state='confirmed',confirmed_at=now() where id='ad770000-0000-4000-8000-000000000007';
select is(pg_temp.say('confirmed'),'confirmed>business>owner confirmed>customer>customer','a payment tells both');
select is(pg_temp.say('rescheduled','{"by":"customer"}'),'moved>business>owner','a customer''s move tells the business');
select is(pg_temp.say('rescheduled','{"by":"provider"}'),'moved>customer>customer','a business''s move tells the customer');
-- Twice the same kind of news before the mail job runs is one email.
do $$begin perform private.booking_log('ad770000-0000-4000-8000-000000000007','rescheduled','{"by":"provider"}'); perform private.booking_log('ad770000-0000-4000-8000-000000000007','rescheduled','{"by":"provider"}'); end$$;
select is(pg_temp.said(),'moved>customer>customer','two quick moves are one email');
insert into private.payment_event(booking_id,kind) values('ad770000-0000-4000-8000-000000000007','refunded'),('ad770000-0000-4000-8000-000000000007','disputed'),('ad770000-0000-4000-8000-000000000007','refund_requested');
select is(pg_temp.said(),'moved>customer>customer refunded>customer>customer','a refund is news of its own; disputes and requests are not');
delete from private.booking_mail;
update public.bookings set state='cancelled',cancelled_at=now(),cancelled_by='admin' where id='ad770000-0000-4000-8000-000000000007';
select is(pg_temp.say('cancelled','{"by":"admin"}'),'cancelled>business>owner cancelled>customer>customer','when CarworX cancels, both hear');
select is(pg_temp.say('cancelled','{"by":"customer"}'),'cancelled>business>owner','when the customer cancels, the business hears');
-- Extra work that goes with its booking is not a second email.
insert into public.bookings(id,organisation_id,customer_id,offer_id,during,accept_by,parent_booking_id,state,cancelled_at)
 select 'ad770000-0000-4000-8000-000000000010',organisation_id,customer_id,offer_id,during,accept_by,id,'cancelled',cancelled_at from public.bookings where id='ad770000-0000-4000-8000-000000000007';
delete from private.booking_mail;
do $$begin perform private.booking_log('ad770000-0000-4000-8000-000000000010','cancelled','{"by":"provider"}'); perform private.booking_log('ad770000-0000-4000-8000-000000000007','cancelled','{"by":"provider"}'); end$$;
select is(pg_temp.said(),'cancelled>customer>customer','extra work cancelled with its booking adds no email');
delete from private.booking_mail;

-- Quotes.
insert into public.quotes(id,organisation_id,customer_id,offer_id,state) values('ad770000-0000-4000-8000-000000000011','ad770000-0000-4000-8000-000000000003','ad770000-0000-4000-8000-000000000001','ad770000-0000-4000-8000-000000000005','requested');
select is(pg_temp.said(),'quote_requested>business>owner','a quote request tells the business');
delete from private.booking_mail;
insert into public.quote_versions(quote_id,organisation_id,version,lines,total_minor,duration_minutes,valid_until)
 values('ad770000-0000-4000-8000-000000000011','ad770000-0000-4000-8000-000000000003',1,'[{"label":"Synthetic","amount_minor":10000}]',10000,60,now()+interval '7 days');
update public.quotes set state='quoted' where id='ad770000-0000-4000-8000-000000000011';
select is(pg_temp.said(),'quote_sent>customer>customer','a sent quote tells the customer');
delete from private.booking_mail;
update public.quotes set state='declined' where id='ad770000-0000-4000-8000-000000000011';
select is(pg_temp.said(),'quote_declined>business>owner','a refused quote tells the business');
delete from private.booking_mail;

-- People who may not be mailed, or no longer.
update public.bookings set state='confirmed' where id='ad770000-0000-4000-8000-000000000007';
do $$begin perform private.booking_log('ad770000-0000-4000-8000-000000000007','confirmed'); end$$;
savepoint people;
update public.memberships set status='revoked' where user_id='ad770000-0000-4000-8000-000000000002';
select is(pg_temp.said(),'confirmed>customer>customer','an owner who lost access is not told');
rollback to people;
update auth.users set banned_until=now()+interval '1 day' where id='ad770000-0000-4000-8000-000000000001';
select is(pg_temp.said(),'confirmed>business>owner','a blocked account is not told');
rollback to people;

-- A job and its extra work finished in one go.
savepoint finished;
delete from private.booking_mail;
update public.bookings set state='completed',completed_at=now() where id='ad770000-0000-4000-8000-000000000007';
insert into public.bookings(id,organisation_id,customer_id,offer_id,during,accept_by,mobile,amount_minor,state,completed_at,parent_booking_id)
 select 'ad770000-0000-4000-8000-000000000023',organisation_id,customer_id,offer_id,during,now(),true,5000,'completed',now(),id from public.bookings where id='ad770000-0000-4000-8000-000000000007';
delete from private.booking_mail;
do $$begin perform private.booking_log('ad770000-0000-4000-8000-000000000007','completed'); perform private.booking_log('ad770000-0000-4000-8000-000000000023','completed'); end$$;
select is(pg_temp.said(),'completed>customer>customer','finishing a job with its extra work is one email');
rollback to finished;

-- A workshop that moves.
savepoint place;
delete from private.booking_mail;
insert into public.coordinate_sources(id,organisation_id,source_kind,licence_note) values('ad770000-0000-4000-8000-000000000021','ad770000-0000-4000-8000-000000000003','provider_supplied','Synthetic');
insert into public.branches(public_id,organisation_id,name,public_address,public_latitude,public_longitude,coordinate_source_id)
 values('ad770000-0000-4000-8000-000000000022','ad770000-0000-4000-8000-000000000003','W','1 Synthetic Road',-26.1,28.0,'ad770000-0000-4000-8000-000000000021');
update public.listings set mode='both',branch_public_id='ad770000-0000-4000-8000-000000000022' where public_id='ad770000-0000-4000-8000-000000000004';
update public.bookings set mobile=false where id='ad770000-0000-4000-8000-000000000007';
update public.branches set name='W2' where public_id='ad770000-0000-4000-8000-000000000022';
select is(pg_temp.said(),'','a change that is not the address is no news');
do $$begin perform private.booking_log('ad770000-0000-4000-8000-000000000007','confirmed'); end$$;
update public.branches set public_address='2 Synthetic Road' where public_id='ad770000-0000-4000-8000-000000000022';
update public.branches set public_address='3 Synthetic Road' where public_id='ad770000-0000-4000-8000-000000000022';
select is(pg_temp.said(),'confirmed>business>owner confirmed>customer>customer place_moved>customer>customer','a new address tells the customer once, beside other news');
do $$begin perform private.booking_log('ad770000-0000-4000-8000-000000000007','rescheduled','{"by":"provider"}'); end$$;
select ok(pg_temp.said() like '%place_moved>customer>customer%','later news does not hide it');
update public.bookings set state='completed',completed_at=now() where id='ad770000-0000-4000-8000-000000000007';
select ok(pg_temp.said() not like '%place_moved%','a finished job does not need it');
update public.bookings set state='confirmed',completed_at=null,mobile=true where id='ad770000-0000-4000-8000-000000000007'; delete from private.booking_mail;
update public.branches set public_address='4 Synthetic Road' where public_id='ad770000-0000-4000-8000-000000000022';
select is(pg_temp.said(),'','nor does a job at the customer''s own place');
rollback to place;

-- Into the outbox, once.
create temporary table one as select id from private.booking_mail_due(1);
select is((select private.queue_booking_mail(id,repeat('a',64),'v1.'||repeat('A',16)||'.'||repeat('B',60),now()+interval '1 hour') from one),true,'one is queued');
select is((select private.queue_booking_mail(id,repeat('a',64),'v1.'||repeat('A',16)||'.'||repeat('B',60),now()+interval '1 hour') from one),false,'and not a second time');
select is((select count(*) from private.mail_outbox o join one on o.logical_key='booking/'||one.id where o.template='booking'),1::bigint,'it is in the outbox');
select is((select count(*) from private.booking_mail b join one using(id)),0::bigint,'and no longer waiting');
insert into private.mail_outbox(logical_key,template,recipient_hash,encrypted_payload,expires_at)
 select 'booking/fill'||g,'booking',repeat('c',64),'v1.'||repeat('A',16)||'.'||repeat('B',60),now()+interval '1 hour' from generate_series(1,30) g;
select is(pg_temp.said(),'','after 30 in a day the rest wait');
update private.booking_mail set wanted_at=now()-interval '25 hours';
select is(pg_temp.said(),'','day-old news is never sent');
select is((select count(*) from private.booking_mail),0::bigint,'and is cleared');
select * from finish();
rollback;
