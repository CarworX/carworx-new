-- C4: backup codes, the admin reset and the team's two-step rule. SYNTHETIC.
-- Olga owner, Mo manager, Sid staff; Ada and Abe are admins.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant execute on all functions in schema extensions to authenticated;
select plan(50);

insert into auth.users(id, email, email_confirmed_at, encrypted_password) values
  ('d7400000-0000-4000-8000-000000000001','olga74@example.test',now(),'x'),
  ('d7400000-0000-4000-8000-000000000002','mo74@example.test',now(),'x'),
  ('d7400000-0000-4000-8000-000000000003','sid74@example.test',now(),'x'),
  ('d7400000-0000-4000-8000-000000000004','ada74@example.test',now(),'x'),
  ('d7400000-0000-4000-8000-000000000005','abe74@example.test',now(),'x');
insert into private.platform_admins(user_id) values
  ('d7400000-0000-4000-8000-000000000004'),('d7400000-0000-4000-8000-000000000005');
insert into auth.sessions(id, user_id, created_at, updated_at) values
  ('d7410000-0000-4000-8000-000000000002','d7400000-0000-4000-8000-000000000002',now(),now()),
  ('d7410000-0000-4000-8000-00000000002b','d7400000-0000-4000-8000-000000000002',now(),now()),
  ('d7410000-0000-4000-8000-000000000003','d7400000-0000-4000-8000-000000000003',now(),now()),
  ('d7410000-0000-4000-8000-000000000005','d7400000-0000-4000-8000-000000000005',now(),now());
create function pg_temp.give_app(p uuid) returns void language sql as $$
  insert into auth.mfa_factors(id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
    values (gen_random_uuid(), p, 'App', 'totp', 'verified', now(), now(), 'synthetic') $$;
do $$ begin perform pg_temp.give_app('d7400000-0000-4000-8000-000000000002'), pg_temp.give_app('d7400000-0000-4000-8000-000000000005'); end $$;
insert into public.organisations(id,name) values ('d7420000-0000-4000-8000-00000000000a','Org 74 (synthetic)');
insert into public.memberships(id,organisation_id,user_id,role,status) values
  ('d7430000-0000-4000-8000-000000000001','d7420000-0000-4000-8000-00000000000a','d7400000-0000-4000-8000-000000000001','owner','active'),
  ('d7430000-0000-4000-8000-000000000002','d7420000-0000-4000-8000-00000000000a','d7400000-0000-4000-8000-000000000002','manager','active'),
  ('d7430000-0000-4000-8000-000000000003','d7420000-0000-4000-8000-00000000000a','d7400000-0000-4000-8000-000000000003','staff','active');
insert into public.listings(public_id,organisation_id,service_slug,display_name,description,metro,mode,status,provenance_kind,provenance_reference)
  select 'd7440000-0000-4000-8000-000000000001','d7420000-0000-4000-8000-00000000000a',s.slug,'Mobile 74','A synthetic listing','Gauteng','mobile','submitted','provider_application','synthetic-74'
  from public.services s order by s.slug limit 1;
create function pg_temp.act(p_user text, p_session text, p_aal text, p_method text default 'password', p_ago integer default 10)
returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'session_id', p_session, 'aal', p_aal,
    'amr', jsonb_build_array(jsonb_build_object('method', p_method, 'timestamp', floor(extract(epoch from clock_timestamp()))::bigint - p_ago)))::text, true) $$;
create function pg_temp.answer(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return 'allowed'; exception when others then return sqlerrm; end $$;
create temp table codes(n bigint, code text);
grant select, insert, delete on codes to authenticated;
grant execute on all functions in schema pg_temp to authenticated;

-- ===== Grants ===============================================================
select ok(not has_table_privilege('authenticated','private.recovery_codes','select')
  and not has_table_privilege('service_role','private.recovery_codes','select')
  and not has_table_privilege('mail_server','private.security_notices','select'), 'nobody reads the tables');
select is_empty($$select p.oid::regprocedure from pg_proc p where p.proname in ('create_recovery_codes','recovery_codes_left','redeem_recovery_code',
  'admin_find_two_step','admin_reset_two_step','my_two_step_rules','clear_two_step','security_event','security_notices_due','queue_security_notice')
  and has_function_privilege('anon',p.oid,'execute')$$, 'signed-out visitors can run none of it');
select is_empty($$select p.oid::regprocedure from pg_proc p where p.proname in ('clear_two_step','security_event','recovery_code_hash',
  'lock_account_security','security_notices_due','queue_security_notice')
  and has_function_privilege('authenticated',p.oid,'execute')$$, 'the inner steps are internal');

-- ===== Making codes =========================================================
set local role authenticated;
select pg_temp.act('d7400000-0000-4000-8000-000000000002','d7410000-0000-4000-8000-000000000002','aal1');
select throws_ok('select public.create_recovery_codes()','42501',null,'a password alone makes no codes');
select pg_temp.act('d7400000-0000-4000-8000-000000000003','d7410000-0000-4000-8000-000000000003','aal2');
select throws_ok('select public.create_recovery_codes()','42501',null,'nor does an account with no app');
select pg_temp.act('d7400000-0000-4000-8000-000000000002','d7410000-0000-4000-8000-000000000009','aal2');
select throws_ok('select public.create_recovery_codes()','42501',null,'nor a token whose session has ended');
select pg_temp.act('d7400000-0000-4000-8000-000000000002','d7410000-0000-4000-8000-000000000002','aal2');
insert into codes select n, c from unnest(public.create_recovery_codes()) with ordinality t(c, n);
select is((select count(distinct code)::int from codes where code ~ '^([A-Z0-9]{4}-){3}[A-Z0-9]{4}$'), 8, 'eight different codes');
select is(public.recovery_codes_left(), 8, 'counted for their owner');
reset role;
select is_empty($$select 1 from private.recovery_codes r join codes c on r.code_hash = convert_to(c.code,'UTF8')$$, 'only hashes are kept');
create temp table old as select code from codes; grant select on old to authenticated;
set local role authenticated;
delete from codes;
insert into codes select n, c from unnest(public.create_recovery_codes()) with ordinality t(c, n);
select is(public.recovery_codes_left(), 8, 'a new set replaces the old one');

-- ===== Using one ============================================================
select pg_temp.act('d7400000-0000-4000-8000-000000000002','d7410000-0000-4000-8000-000000000002','aal1');
select is(public.redeem_recovery_code((select code from old limit 1)), false, 'an old code is refused');
select is(public.redeem_recovery_code('AAAA-AAAA-AAAA-AAAA'), false, 'and a wrong one');
select is(public.redeem_recovery_code(null), false, 'and none');
select pg_temp.act('d7400000-0000-4000-8000-000000000002','d7410000-0000-4000-8000-000000000002','aal1','password',600);
select throws_ok($$select public.redeem_recovery_code((select code from codes where n=1))$$,'P0001','sign_in_again','an old sign-in is not enough');
select pg_temp.act('d7400000-0000-4000-8000-000000000002','d7410000-0000-4000-8000-000000000002','aal1','otp');
select throws_ok($$select public.redeem_recovery_code((select code from codes where n=1))$$,'P0001','sign_in_again','nor an email link');
do $$ begin perform set_config('request.jwt.claims','{"sub":"d7400000-0000-4000-8000-000000000002","session_id":"d7410000-0000-4000-8000-000000000002","aal":"aal1"}',true); end $$;
select throws_ok($$select public.redeem_recovery_code((select code from codes where n=1))$$,'P0001','sign_in_again','nor a token that says nothing');
select pg_temp.act('d7400000-0000-4000-8000-000000000002','d7410000-0000-4000-8000-000000000003','aal1');
select throws_ok($$select public.redeem_recovery_code((select code from codes where n=1))$$,'42501',null,'nor somebody else''s session');
select pg_temp.act('d7400000-0000-4000-8000-000000000003','d7410000-0000-4000-8000-000000000003','aal1');
select is(public.redeem_recovery_code((select code from codes where n=1)), false, 'a code is worth nothing to another account');
reset role;
insert into private.mfa_stepups(user_id,session_id,issued_at,expires_at) values
  ('d7400000-0000-4000-8000-000000000002','d7410000-0000-4000-8000-000000000002',now(),now()+interval '1 hour');
set local role authenticated;
select pg_temp.act('d7400000-0000-4000-8000-000000000002','d7410000-0000-4000-8000-000000000002','aal1','oauth');
select is(public.redeem_recovery_code((select lower(replace(code,'-',' ')) from codes where n=1)), true, 'a fresh Google sign-in and a code, typed loosely');
select is(public.redeem_recovery_code((select code from codes where n=1)), false, 'which works once');
select is(public.recovery_codes_left(), 0, 'and ends the whole set');
reset role;
select is((select count(*)::int from auth.mfa_factors where user_id='d7400000-0000-4000-8000-000000000002'), 0, 'the app is off');
select results_eq($$select id from auth.sessions where user_id='d7400000-0000-4000-8000-000000000002'$$,
  array['d7410000-0000-4000-8000-000000000002'::uuid], 'other devices are signed out, this one is not');
select isnt((select revoked_at from private.mfa_stepups where user_id='d7400000-0000-4000-8000-000000000002'), null, 'an email proof ends too');
select results_eq($$select details->>'event' from public.audit_log where target_table='two_step' and target_id='d7400000-0000-4000-8000-000000000002' order by id$$,
  array['codes_created','codes_created','code_used'], 'all of it is in the audit log');

-- ===== Admin reset ==========================================================
set local role authenticated;
select pg_temp.act('d7400000-0000-4000-8000-000000000004','d7410000-0000-4000-8000-000000000004','aal1');
select throws_ok($$select * from public.admin_find_two_step('abe74@example.test')$$,'42501',null,'an admin without the app sees nobody');
select throws_ok($$select public.admin_reset_two_step('d7400000-0000-4000-8000-000000000005','Checked by phone')$$,'42501',null,'and resets nobody');
select pg_temp.act('d7400000-0000-4000-8000-000000000001','d7410000-0000-4000-8000-000000000001','aal2');
select throws_ok($$select public.admin_reset_two_step('d7400000-0000-4000-8000-000000000003','Checked by phone')$$,'42501',null,'an owner is not an admin');
select pg_temp.act('d7400000-0000-4000-8000-000000000004','d7410000-0000-4000-8000-000000000004','aal2');
select results_eq($$select has_app, codes_left, is_admin from public.admin_find_two_step(' ABE74@example.test ')$$,
  $$values (true, 0, true)$$, 'an admin finds an account by its exact email');
select is_empty($$select * from public.admin_find_two_step('abe74')$$, 'part of one finds nothing');
select throws_ok($$select public.admin_reset_two_step('d7400000-0000-4000-8000-000000000004','Checked by phone')$$,'42501',null,'never their own');
select throws_ok($$select public.admin_reset_two_step('d7400000-0000-4000-8000-000000000005','x')$$,'22023',null,'a reason is needed');
select throws_ok($$select public.admin_reset_two_step('d7400000-0000-4000-8000-000000000003','Checked by phone')$$,'22023',null,'and something to reset');
select lives_ok($$select public.admin_reset_two_step('d7400000-0000-4000-8000-000000000005','Checked by phone')$$,'another admin resets a locked-out one');
reset role;
select is((select count(*)::int from auth.mfa_factors where user_id='d7400000-0000-4000-8000-000000000005')
  + (select count(*)::int from auth.sessions where user_id='d7400000-0000-4000-8000-000000000005'), 0, 'app off, signed out everywhere');

-- ===== Emails ===============================================================
delete from private.security_notices where user_id not in (select id from auth.users where email like '%74@example.test');
select ok(has_function_privilege('mail_server','private.security_notices_due(integer)','execute')
  and has_function_privilege('mail_server','private.queue_security_notice(uuid,text,text,timestamptz)','execute'), 'the mail job may read and queue them');
select results_eq($$select event, email from private.security_notices_due(20) order by email, event$$,
  $$values ('two_step_reset','abe74@example.test'),('code_used','mo74@example.test'),('codes_created','mo74@example.test'),('codes_created','mo74@example.test')$$,
  'each person hears about their own account');
select is(private.queue_security_notice((select id from private.security_notices_due(20) where event='code_used'),null,null,null), false, 'an address staging may not email is dropped');
select is(private.queue_security_notice((select id from private.security_notices_due(20) where event='two_step_reset'),repeat('a',64),'v1.'||repeat('A',16)||'.'||repeat('B',60),now()+interval '1 day'), true, 'the rest is queued');
reset role;
select is((select count(*)::int from private.mail_outbox where template='security_alert' and recipient_hash=repeat('a',64)), 1, 'once');

-- ===== The team's rule ======================================================
set local role authenticated;
select pg_temp.act('d7400000-0000-4000-8000-000000000002','d7410000-0000-4000-8000-000000000002','aal1');
select throws_ok($$select public.set_team_settings('d7420000-0000-4000-8000-00000000000a','{"team_mfa_policy":"optional"}')$$,'42501',null,'a manager can not set the rule');
select pg_temp.act('d7400000-0000-4000-8000-000000000001','d7410000-0000-4000-8000-000000000001','aal1');
select lives_ok($$select public.set_team_settings('d7420000-0000-4000-8000-00000000000a','{"team_mfa_policy":"managers"}')$$,'the owner can');
select lives_ok($$select * from public.team_members('d7420000-0000-4000-8000-00000000000a')$$,'and is not covered by it');
select pg_temp.act('d7400000-0000-4000-8000-000000000003','d7410000-0000-4000-8000-000000000003','aal1');
select lives_ok($$select * from public.team_members('d7420000-0000-4000-8000-00000000000a')$$,'nor is staff, under "managers"');
select is_empty('select * from public.my_two_step_rules()', 'who sees no rule');
select pg_temp.act('d7400000-0000-4000-8000-000000000002','d7410000-0000-4000-8000-000000000002','aal1');
select results_eq('select name from public.my_two_step_rules()', array['Org 74 (synthetic)'], 'the manager sees whose rule it is');
select is_empty($$
  select f from (values
    ($q$select * from public.team_members('d7420000-0000-4000-8000-00000000000a')$q$),
    ($q$select * from public.closed_listings('d7420000-0000-4000-8000-00000000000a')$q$),
    ($q$select public.set_listing_hours('d7440000-0000-4000-8000-000000000001','[]')$q$),
    ($q$select public.set_listing_cover('d7440000-0000-4000-8000-000000000001','x','x',1,1,1)$q$),
    ($q$select public.remove_listing_cover('d7440000-0000-4000-8000-000000000001')$q$),
    ($q$select public.set_listing_services('d7440000-0000-4000-8000-000000000001',array['x'])$q$)
  ) t(f) where pg_temp.answer(f) <> 'mfa_required' $$, 'and is stopped everywhere until they use an app');
select is((select count(*)::int from public.listings where organisation_id='d7420000-0000-4000-8000-00000000000a'), 0, 'its records are hidden too');
select pg_temp.act('d7400000-0000-4000-8000-000000000002','d7410000-0000-4000-8000-000000000002','aal2');
select is((select count(*)::int from public.team_members('d7420000-0000-4000-8000-00000000000a')), 3, 'with an app all is open again');
select is((select count(*)::int from public.listings where organisation_id='d7420000-0000-4000-8000-00000000000a'), 1, 'records included');
reset role;
select * from finish();
rollback;
