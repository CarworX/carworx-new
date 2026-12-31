-- A payment keeps what it was for, says when the money went through, and
-- tells the person once the issuer confirms.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant usage on schema extensions to authenticated, mail_server;
grant execute on all functions in schema extensions to authenticated, mail_server;
grant mail_server to postgres with set true, inherit false;
select plan(34);

insert into auth.users(id,email,email_confirmed_at) values
 ('d7400000-0000-4000-8000-000000000001','receipt-one@example.test',now()),
 ('d7400000-0000-4000-8000-000000000002','receipt-two@example.test',now());
insert into private.identity_checks(user_id,provider_session_id,status,attempt) values
 ('d7400000-0000-4000-8000-000000000001','d7410000-0000-4000-8000-000000000001','approved',1);
insert into private.identity_checks(user_id,provider_session_id,status,attempt,decline_reason,decided_by,admin_reason,decided_at) values
 ('d7400000-0000-4000-8000-000000000002','d7410000-0000-4000-8000-000000000002','declined',1,'verification_declined','admin','The photo is cut off.',now());

create function pg_temp.start(p_lines jsonb, p_cents int default 75000) returns uuid language sql as
 $$select private.start_fines_payment('d7400000-0000-4000-8000-000000000001', array['B','A'], p_cents, p_lines)$$;
create function pg_temp.line(p_id text, p_cents int) returns jsonb language sql as
 $$select jsonb_build_object('id',p_id,'issuer','Sample Metro','offence','Speeding','cents',p_cents)$$;

select ok(has_function_privilege('forms_server','private.start_fines_payment(uuid,text[],integer,jsonb)','execute')
  and has_function_privilege('forms_server','private.start_fines_payment(uuid,text[],integer)','execute'), 'the server can start a payment, old and new way');
select ok(not has_function_privilege('authenticated','private.start_fines_payment(uuid,text[],integer,jsonb)','execute')
  and not has_function_privilege('anon','private.start_fines_payment(uuid,text[],integer,jsonb)','execute'), 'clients can not');
select ok(has_function_privilege('authenticated','public.email_fines_receipt(uuid)','execute')
  and not has_function_privilege('anon','public.email_fines_receipt(uuid)','execute'), 'only signed-in people can ask for the email');

-- The lines have to be the notices and the amount.
select throws_ok($$select pg_temp.start(jsonb_build_array(pg_temp.line('A',75000)))$$, '22023', 'invalid_fines_checkout', 'a missing notice is refused');
select throws_ok($$select pg_temp.start(jsonb_build_array(pg_temp.line('A',75000),pg_temp.line('C',0)))$$, '22023', 'invalid_fines_checkout', 'another notice is refused');
select throws_ok($$select pg_temp.start(jsonb_build_array(pg_temp.line('A',45000),pg_temp.line('B',29999)))$$, '22023', 'invalid_fines_checkout', 'a wrong sum is refused');
select throws_ok($$select pg_temp.start(jsonb_build_array(pg_temp.line('A',45000),pg_temp.line('B',30000) || '{"id_number":"x"}'))$$, '22023', 'invalid_fines_checkout', 'an extra field is refused');
select throws_ok($$select pg_temp.start('{"id":"A"}')$$, '22023', 'invalid_fines_checkout', 'an object is refused');
select throws_ok($$select pg_temp.start('[]')$$, '22023', 'invalid_fines_checkout', 'no lines is refused');

select private.start_fines_payment('d7400000-0000-4000-8000-000000000001', array['A','B'], 75000) as old \gset
select is((select lines from public.fines_payments where id = :'old'), null, 'without lines it still starts');
select pg_temp.start(jsonb_build_array(pg_temp.line('A',45000),pg_temp.line('B',30000))) as pay \gset
select is(:'pay'::text, :'old'::text, 'the same checkout is reused');
select is((select jsonb_array_length(lines) from public.fines_payments where id = :'pay'), 2, 'and learns what it is for');
select is((select paid_at from public.fines_payments where id = :'pay'), null, 'nothing is paid yet');

select private.apply_fines_callback(:'pay','pending_issuer');
select ok((select paid_at is not null and settled_at is null from public.fines_payments where id = :'pay'), 'the money went through, the issuer has not confirmed');
select is((select count(*)::int from private.fines_mail where event = 'fine_paid' and subject_id = :'pay'), 0, 'no email yet');
update public.fines_payments set paid_at = now() - interval '2 days' where id = :'pay';
select private.apply_fines_callback(:'pay','paid');
select ok((select settled_at > paid_at from public.fines_payments where id = :'pay'), 'the confirmation keeps the day it was paid');
select is((select pending from private.fines_mail where event = 'fine_paid' and subject_id = :'pay'), true, 'and an email waits');

set local role mail_server;
select is((select count(*)::int from private.fines_mail_due(20) where event = 'fine_paid' and email = 'receipt-one@example.test'), 1, 'the mail job finds it');
reset role;

-- "Email it to me".
create function pg_temp.ask(p_user int) returns void language sql as
 $$select set_config('request.jwt.claims', json_build_object('sub','d7400000-0000-4000-8000-00000000000' || p_user,'role','authenticated')::text, true)$$;
select id as first_mail from private.fines_mail where subject_id = :'pay' \gset
select pg_temp.ask(1);
set local role authenticated;
select is(public.email_fines_receipt(:'pay'), true, 'asking while one waits is fine');
reset role;
select is((select id from private.fines_mail where subject_id = :'pay')::text, :'first_mail', 'and sends no second one');
update private.fines_mail set pending = false, wanted_at = now() - interval '2 hours' where subject_id = :'pay';
select pg_temp.ask(2);
set local role authenticated;
select is(public.email_fines_receipt(:'pay'), false, 'nobody else can ask for it');
reset role;
select is((select pending from private.fines_mail where subject_id = :'pay'), false, 'and nothing is queued');
select pg_temp.ask(1);
set local role authenticated;
select is(public.email_fines_receipt(:'pay'), false, 'one email a day for each payment');
reset role;
update private.fines_mail set wanted_at = now() - interval '25 hours' where subject_id = :'pay';
select pg_temp.ask(1);
set local role authenticated;
select is(public.email_fines_receipt(:'pay'), true, 'the payer can ask again the next day');
reset role;
select ok((select pending and id::text <> :'first_mail' from private.fines_mail where subject_id = :'pay'), 'which queues a new email');

-- Three a day for each person, confirmations included.
create temp table more as select gen_random_uuid() as id from generate_series(1,4);
insert into public.fines_payments(id,user_id,notice_ids,cents,status,provider_ref)
  select id, 'd7400000-0000-4000-8000-000000000001', array['M' || row_number() over ()], 100, 'pending_issuer', 'more-' || id from more;
update public.fines_payments set status = 'paid', receipt_number = 'T' || left(id::text, 8), settled_at = now()
  where id in (select id from more);
select is((select count(*)::int from private.fines_mail where user_id = 'd7400000-0000-4000-8000-000000000001' and event = 'fine_paid'), 3, 'paying many fines queues three emails');
select id as unsent from more where id not in (select subject_id from private.fines_mail) limit 1 \gset
select pg_temp.ask(1);
set local role authenticated;
select is(public.email_fines_receipt(:'unsent'), false, 'a fourth is refused');
reset role;
select is((select count(*)::int from private.fines_mail where subject_id = :'unsent'), 0, 'and not queued');
update private.fines_mail set wanted_at = now() - interval '25 hours' where user_id = 'd7400000-0000-4000-8000-000000000001';
set local role authenticated;
select is(public.email_fines_receipt(:'unsent'), true, 'until a day has passed');
reset role;
delete from public.fines_payments where id in (select id from more);

-- The export has it, without the admin's internal notes.
select is(private.personal_data('d7400000-0000-4000-8000-000000000001')->'fines_payments'->0->'fines'->0->>'offence', 'Speeding', 'the export says what was paid');
select is(private.personal_data('d7400000-0000-4000-8000-000000000001')->'identity_checks'->0->>'note', null, 'an approved check has no note');
select is(private.personal_data('d7400000-0000-4000-8000-000000000002')->'identity_checks'->0->>'note', 'The photo is cut off.', 'a declined one has the reason they were told');

-- Erasing the account keeps the record and drops what it was for.
delete from auth.users where id = 'd7400000-0000-4000-8000-000000000001';
select is((select user_id::text || coalesce(lines::text,'') from public.fines_payments where id = :'pay'), null, 'no owner');
select ok((select lines is null and receipt_number is not null and cents = 75000 from public.fines_payments where id = :'pay'), 'the receipt number and amount stay, the offence goes');

select * from finish();
rollback;
