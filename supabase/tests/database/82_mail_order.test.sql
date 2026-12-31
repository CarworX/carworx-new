-- Which waiting email goes first. Synthetic; rolled back.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(6);
delete from private.mail_delivery_events; delete from private.mail_outbox;
do $$ declare r record; begin
  for r in select * from (values ('o82/old','enquiry',interval '20 hours','a'),('o82/new','enquiry',interval '20 hours','b'),
    ('o82/hold','booking',interval '14 minutes','c'),('o82/sign-in','auth_signup',interval '9 minutes','d')) v(k,t,lasts,h) loop
    perform private.enqueue_mail(r.k,r.t,repeat(r.h,64),'v1.AAAAAAAAAAAAAAAA.'||repeat('B',60),now()+r.lasts);
  end loop;
end $$;
update private.mail_outbox set available_at=now()-interval '3 hours',created_at=now()-interval '3 hours' where logical_key='o82/old';
update private.mail_outbox set available_at=now()-interval '1 hour',created_at=now()-interval '1 hour' where logical_key='o82/new';
-- Fifteen more that are older than the held time, and one that has ended.
insert into private.mail_outbox(logical_key,template,recipient_hash,encrypted_payload,expires_at,available_at,created_at)
 select 'o82/queue-'||n,'enquiry',repeat('e',64),'v1.AAAAAAAAAAAAAAAA.'||repeat('B',60),now()+interval '20 hours',now()-interval '30 minutes',now()-interval '30 minutes' from generate_series(1,15) n;
do $$ begin perform private.enqueue_mail('o82/later-hold','booking',repeat('f',64),'v1.AAAAAAAAAAAAAAAA.'||repeat('B',60),now()+interval '25 minutes');
 perform private.enqueue_mail('o82/ended','booking',repeat('0',64),'v1.AAAAAAAAAAAAAAAA.'||repeat('B',60),now()+interval '5 minutes'); end $$;
update private.mail_outbox set available_at=now()-interval '2 hours' where logical_key='o82/later-hold';
update private.mail_outbox set created_at=now()-interval '1 day',expires_at=now()-interval '1 second' where logical_key='o82/ended';
select is((select logical_key from private.claim_mail(100)),'o82/sign-in','sign-in emails stay first');
select is((select logical_key from private.claim_mail(100)),'o82/hold','then the one that ends soonest, past fifteen older ones');
select is((select logical_key from private.claim_mail(100)),'o82/later-hold','then the next to end');
select is((select logical_key from private.claim_mail(100)),'o82/old','then the oldest');
select is((select logical_key from private.claim_mail(100)),'o82/new','then the rest in order');
select is((select state||(first_attempt_at is null)::text from private.mail_outbox where logical_key='o82/ended'),'failedtrue','an email that has ended is never sent');
select * from finish();
rollback;
