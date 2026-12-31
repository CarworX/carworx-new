-- An unfinished checkout never keeps an old price, and money is never lost.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant usage on schema extensions to forms_server;
grant execute on all functions in schema extensions to forms_server;
grant forms_server to postgres with set true, inherit false;
select plan(21);

insert into auth.users(id,email) values
 ('d6900000-0000-4000-8000-000000000001','fines-price@example.test'),
 ('d6900000-0000-4000-8000-000000000002','fines-other@example.test');
insert into private.identity_checks(user_id,provider_session_id,status,attempt) values
 ('d6900000-0000-4000-8000-000000000001','d6910000-0000-4000-8000-000000000001','approved',1),
 ('d6900000-0000-4000-8000-000000000002','d6910000-0000-4000-8000-000000000002','approved',1);

create function pg_temp.start(p_notices text[], p_cents int, p_user int default 1) returns uuid language sql as
 $$select private.start_fines_payment(('d6900000-0000-4000-8000-00000000000' || p_user)::uuid, p_notices, p_cents)$$;
create function pg_temp.state(p_id uuid) returns text language sql as
 $$select status || '|' || cents || '|' || (superseded_at is not null) from public.fines_payments where id = p_id$$;

select ok(has_function_privilege('forms_server','private.start_fines_payment(uuid,text[],integer)','execute')
  and has_function_privilege('forms_server','private.apply_fines_callback(uuid,text)','execute'), 'the server can still run both');
select ok(not has_function_privilege('authenticated','private.start_fines_payment(uuid,text[],integer)','execute')
  and not has_function_privilege('authenticated','private.apply_fines_callback(uuid,text)','execute')
  and not has_function_privilege('anon','private.apply_fines_callback(uuid,text)','execute'), 'clients can run neither');

-- Price goes up, then down.
select pg_temp.start(array['A'],30000,2) as other \gset
select pg_temp.start(array['A'],30000) as a1 \gset
select is(pg_temp.start(array['A'],30000)::text, :'a1', 'same fine and price: the same checkout');
select pg_temp.start(array['A'],60000) as a2 \gset
select isnt(:'a2'::text, :'a1'::text, 'a higher price opens a new checkout');
select is(pg_temp.state(:'a2'), 'created|60000|false', 'at the new price');
select is(pg_temp.state(:'a1'), 'cancelled|30000|true', 'and the old one is cancelled');
select pg_temp.start(array['A'],30000) as a3 \gset
select is(pg_temp.state(:'a3'), 'created|30000|false', 'a lower price is used too');
select is(pg_temp.state(:'other'), 'created|30000|false', 'another customer is untouched');

-- An abandoned checkout doesn't block paying the fine with another one.
select pg_temp.start(array['A','B'],55000) as ab \gset
select is(pg_temp.state(:'ab'), 'created|55000|false', 'the fine can be paid together with another');
select is(pg_temp.state(:'a3'), 'cancelled|30000|true', 'its own checkout is cancelled');

-- Expiry.
update public.fines_payments set created_at = now() - interval '25 hours' where id = :'ab';
select pg_temp.start(array['A','B'],55000) as ab2 \gset
select isnt(:'ab2'::text, :'ab'::text, 'a checkout older than 24 hours is not reused');

-- Money that arrives on a replaced checkout is recorded and closes the new one.
select private.apply_fines_callback(:'a3','failed');
select is(pg_temp.state(:'a3'), 'cancelled|30000|true', 'a late failure changes nothing');
select private.apply_fines_callback(:'a3','pending_issuer');
select is(pg_temp.state(:'a3'), 'pending_issuer|30000|false', 'late money on a replaced checkout is recorded');
select is(pg_temp.state(:'ab2'), 'cancelled|55000|true', 'and the open checkout is closed');
select is(pg_temp.start(array['A'],60000)::text, :'a3', 'a payment in progress is shown again at any price');
select throws_ok($$select pg_temp.start(array['A','B'],55000)$$, 'P0001', 'fines_checkout_exists', 'and never paid twice');
select private.apply_fines_callback(:'a3','paid');
select ok((select status = 'paid' and settled_at is not null and receipt_number is not null
  from public.fines_payments where id = :'a3'), 'then settles with a receipt');

-- Both checkouts paid: both are recorded, so the extra one can be refunded.
select private.apply_fines_callback(:'ab2','paid');
select is(pg_temp.state(:'ab2'), 'paid|55000|false', 'a second payment is recorded, not lost');
select is(pg_temp.state(:'a3'), 'paid|30000|false', 'and the first stays paid');

-- A checkout the partner cancelled stays cancelled.
select pg_temp.start(array['C'],1000) as c1 \gset
select private.apply_fines_callback(:'c1','cancelled');
select private.apply_fines_callback(:'c1','paid');
select is(pg_temp.state(:'c1'), 'cancelled|1000|false', 'a partner cancellation is final');
select is(pg_temp.state(:'other'), 'created|30000|false', 'another customer is still untouched');

select * from finish();
rollback;
