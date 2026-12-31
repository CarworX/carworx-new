-- Closing an account queues the person at Didit, and only then.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant usage on schema extensions to retention_server;
grant execute on all functions in schema extensions to retention_server;
grant retention_server to postgres with set true, inherit false;
select plan(16);

delete from private.didit_user_deletions;
delete from private.didit_session_deletions;
insert into auth.users(id,email) values
 ('d7500000-0000-4000-8000-000000000001','erase-one@example.test'),
 ('d7500000-0000-4000-8000-000000000002','erase-two@example.test');
insert into private.identity_checks(user_id,provider_session_id,status,attempt) values
 ('d7500000-0000-4000-8000-000000000001','d7510000-0000-4000-8000-000000000001','abandoned',1),
 ('d7500000-0000-4000-8000-000000000001','d7510000-0000-4000-8000-000000000002','approved',2),
 ('d7500000-0000-4000-8000-000000000002','d7510000-0000-4000-8000-000000000003','approved',1);

select ok(has_function_privilege('retention_server','public.claim_didit_user_deletions(integer)','execute')
  and has_function_privilege('retention_server','public.complete_didit_user_deletion(uuid,uuid,boolean)','execute'), 'the clean-up job can run both');
select ok(not has_function_privilege('authenticated','public.claim_didit_user_deletions(integer)','execute')
  and not has_function_privilege('anon','public.complete_didit_user_deletion(uuid,uuid,boolean)','execute')
  and not has_function_privilege('service_role','public.claim_didit_user_deletions(integer)','execute'), 'nobody else can');
select ok(not has_table_privilege('authenticated','private.didit_user_deletions','select')
  and not has_table_privilege('retention_server','private.didit_user_deletions','select'), 'the queue has no direct access');

delete from private.identity_checks where provider_session_id = 'd7510000-0000-4000-8000-000000000003';
select is((select count(*)::int from private.didit_user_deletions), 0, 'removing a check while the account stays queues nobody');

insert into private.account_closures(user_id,requested_at,delete_after,claimed_at)
 values ('d7500000-0000-4000-8000-000000000001',now()-interval '16 days',now()-interval '2 days',now());
set local role retention_server;
select is(public.finalize_account_deletion('d7500000-0000-4000-8000-000000000001'), true, 'the account closes');
reset role;
select is((select count(*)::int from private.didit_user_deletions where provider_user_id = 'd7500000-0000-4000-8000-000000000001'), 1, 'one person to erase');
select is((select cardinality(provider_session_ids) from private.didit_user_deletions), 2, 'with both checks');
select is((select count(*)::int from private.didit_session_deletions), 2, 'the checks stay queued too, until Didit confirms');

set local role retention_server;
select id, claim_id from public.claim_didit_user_deletions(10) \gset
select is((select count(*)::int from public.claim_didit_user_deletions(10)), 0, 'a claimed person is not handed out twice');
select is(public.complete_didit_user_deletion(:'id', gen_random_uuid(), true), false, 'a stale claim changes nothing');
reset role;
select is((select count(*)::int from private.didit_session_deletions), 2, 'nor for the checks');
set local role retention_server;
select is(public.complete_didit_user_deletion(:'id', :'claim_id', true), true, 'the right one finishes');
reset role;
select is((select count(*)::int from private.didit_user_deletions), 0, 'the person leaves the queue');
select is((select count(*)::int from private.didit_session_deletions), 0, 'and their checks with them');
select ok((select details::text not like '%d7500000%' from public.audit_log where target_table = 'didit_user_deletions' and target_id = :'id'), 'the audit row does not name the person');

-- Not found at Didit: the checks are still deleted one by one.
insert into private.identity_checks(user_id,provider_session_id,status,attempt) values
 ('d7500000-0000-4000-8000-000000000002','d7510000-0000-4000-8000-000000000004','approved',1);
insert into private.didit_session_deletions(provider_session_id) values ('d7510000-0000-4000-8000-000000000004');
delete from auth.users where id = 'd7500000-0000-4000-8000-000000000002';
select id, claim_id from private.claim_didit_user_deletions(10) \gset
select private.complete_didit_user_deletion(:'id', :'claim_id', false) as done \gset
select is((select count(*)::int from private.didit_session_deletions), 1, 'without a profile there, the checks stay queued');

select * from finish();
rollback;
