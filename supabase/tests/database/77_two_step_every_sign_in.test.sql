-- A password alone opens nothing for someone with an authenticator app.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(15);

select ok((select 'pgrst.db_pre_request=public.two_step_gate' = any(rolconfig) from pg_roles where rolname = 'authenticator'), 'the API runs the check first');

insert into auth.users(id, email) values
  ('d7600000-0000-4000-8000-000000000001', 'app@example.test'),
  ('d7600000-0000-4000-8000-000000000002', 'plain@example.test');
insert into auth.mfa_factors(id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
  values (gen_random_uuid(), 'd7600000-0000-4000-8000-000000000001', 'a', 'totp', 'verified', now(), now(), 'x'),
         (gen_random_uuid(), 'd7600000-0000-4000-8000-000000000002', 'b', 'totp', 'unverified', now(), now(), 'x');

insert into auth.sessions(id, user_id, created_at, updated_at, aal)
  values ('d7600000-0000-4000-8000-0000000000aa', 'd7600000-0000-4000-8000-000000000001', now(), now(), 'aal1');
update auth.users set encrypted_password = 'x', updated_at = now() - interval '1 hour'
  where id = 'd7600000-0000-4000-8000-000000000001';
update auth.mfa_factors set created_at = now() - interval '1 hour'
  where user_id = 'd7600000-0000-4000-8000-000000000001';

create function pg_temp.ask(p_user text, p_aal text, p_path text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal,
    'session_id', 'd7600000-0000-4000-8000-0000000000aa')::text, true);
  perform set_config('request.path', p_path, true);
  perform public.two_step_gate();
end $$;
grant execute on function pg_temp.ask(text,text,text) to authenticated;

set local role authenticated;
select throws_ok($$select pg_temp.ask('d7600000-0000-4000-8000-000000000001','aal1','/profiles')$$, 'PT403', 'two_step_required', 'a password alone reads nothing');
select throws_ok($$select pg_temp.ask('d7600000-0000-4000-8000-000000000001','aal1','/rpc/create_recovery_codes')$$, 'PT403', 'two_step_required', 'and calls nothing');
select lives_ok($$select pg_temp.ask('d7600000-0000-4000-8000-000000000001','aal2','/profiles')$$, 'the code opens it');
select lives_ok($$select pg_temp.ask('d7600000-0000-4000-8000-000000000001','aal1','/rpc/redeem_recovery_code')$$, 'a backup code still works');
select lives_ok($$select pg_temp.ask('d7600000-0000-4000-8000-000000000001','aal1','/rpc/accept_account_terms')$$, 'a Google sign-in records the terms');
select throws_ok($$select pg_temp.ask('d7600000-0000-4000-8000-000000000001','aal1','/rpc/decline_terms_and_close')$$, 'PT403', 'two_step_required', 'but cannot close the account');
select lives_ok($$select pg_temp.ask('d7600000-0000-4000-8000-000000000001','aal1','/rpc/account_closure_status')$$, 'so does the sign-in itself');
select lives_ok($$select pg_temp.ask('d7600000-0000-4000-8000-000000000002','aal1','/profiles')$$, 'an unfinished set-up asks for nothing');
reset role;
-- An emailed code opens this sign-in.
insert into private.mfa_stepups(user_id, session_id, issued_at, expires_at)
  values ('d7600000-0000-4000-8000-000000000001', 'd7600000-0000-4000-8000-0000000000aa', now(), now() + interval '1 hour');
set local role authenticated;
select lives_ok($$select pg_temp.ask('d7600000-0000-4000-8000-000000000001','aal1','/profiles')$$, 'an emailed code opens it');
reset role;
update private.mfa_stepups set revoked_at = now();
set local role authenticated;
select throws_ok($$select pg_temp.ask('d7600000-0000-4000-8000-000000000001','aal1','/profiles')$$, 'PT403', 'two_step_required', 'until it is revoked');
reset role;
update private.mfa_stepups set revoked_at = null;
insert into private.platform_admins(user_id) values ('d7600000-0000-4000-8000-000000000001');
update auth.users set encrypted_password = '' where id = 'd7600000-0000-4000-8000-000000000001';
update private.mfa_stepups set issued_at = now();
set local role authenticated;
select lives_ok($$select pg_temp.ask('d7600000-0000-4000-8000-000000000001','aal1','/profiles')$$, 'for an admin and a Google-only account too');
reset role;
-- A Google-only admin can ask for a code, proven by their Google sign-in.
update private.mfa_stepups set revoked_at = now();
insert into auth.identities(id, user_id, provider, provider_id, identity_data, created_at, updated_at)
  values (gen_random_uuid(), 'd7600000-0000-4000-8000-000000000001', 'google', 'g-1', '{"sub":"g-1"}', now(), now());
update auth.users set updated_at = now() - interval '1 hour' where id = 'd7600000-0000-4000-8000-000000000001';
do $$ begin perform private.record_primary_auth_receipt('d7600000-0000-4000-8000-000000000001', 'd7600000-0000-4000-8000-0000000000aa', 'oauth'); end $$;
select ok(private.issue_email_stepup('d7600000-0000-4000-8000-000000000001', 'd7600000-0000-4000-8000-0000000000aa',
  gen_random_uuid(), decode(repeat('ab', 32), 'hex'),
  encode(extensions.digest(convert_to('app@example.test', 'UTF8'), 'sha256'), 'hex'),
  'v1.abcdefghijklmnop.abcdefghijklmnopqrstuvwxyz0123456789', now() + interval '5 minutes'), 'a code is issued');
-- The same person after setting a password: the Google proof still counts.
update private.mfa_email_challenges set created_at = now() - interval '5 minutes', expires_at = now() + interval '4 minutes';
update auth.users set encrypted_password = 'x', updated_at = now() - interval '1 hour' where id = 'd7600000-0000-4000-8000-000000000001';
do $$ begin perform private.record_primary_auth_receipt('d7600000-0000-4000-8000-000000000001', 'd7600000-0000-4000-8000-0000000000aa', 'oauth'); end $$;
select ok(private.issue_email_stepup('d7600000-0000-4000-8000-000000000001', 'd7600000-0000-4000-8000-0000000000aa',
  gen_random_uuid(), decode(repeat('cd', 32), 'hex'),
  encode(extensions.digest(convert_to('app@example.test', 'UTF8'), 'sha256'), 'hex'),
  'v1.abcdefghijklmnop.abcdefghijklmnopqrstuvwxyz0123456789', now() + interval '5 minutes'), 'also with a password added later');
set local role anon;
do $$ begin perform set_config('request.jwt.claims', '{"role":"anon"}', true); end $$;
select lives_ok($$select public.two_step_gate()$$, 'visitors pass');

select * from finish();
rollback;
