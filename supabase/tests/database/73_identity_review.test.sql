-- Plan steps A1 and A4: what a person and an admin see about an ID check, the
-- admin's unlock, and who gets the result email. SYNTHETIC.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant execute on all functions in schema extensions to authenticated;
select plan(39);

insert into auth.users(id, email, email_confirmed_at) values
  ('d7300000-0000-4000-8000-000000000001','pat73@example.test',now()),
  ('d7300000-0000-4000-8000-000000000002','admin73@example.test',now()),
  ('d7300000-0000-4000-8000-000000000003','una73@example.test',now()),
  ('d7300000-0000-4000-8000-000000000004','quit73@example.test',now());
insert into public.profiles(id, display_name) values ('d7300000-0000-4000-8000-000000000001','Pat Synthetic')
  on conflict (id) do update set display_name = excluded.display_name;
insert into private.platform_admins(user_id) values ('d7300000-0000-4000-8000-000000000002');

-- ===== Grants ===============================================================
select ok((select relrowsecurity from pg_class where oid = 'private.fines_mail'::regclass), 'RLS is on');
select is_empty($$select r from unnest(array['anon','authenticated','service_role','forms_server','mail_server','mail_producer']) r
  where has_table_privilege(r,'private.fines_mail','select,insert,update,delete')$$, 'no role reads or writes the table');
select is_empty($$select r, f from unnest(array['anon','authenticated','service_role','forms_server','mail_producer']) r,
  unnest(array['private.fines_mail_due(integer)','private.queue_fines_mail(uuid,text,text,timestamptz)','private.note_identity_mail()',
    'private.identity_locked(uuid)','private.identity_tries_used(uuid)']) f
  where has_function_privilege(r,f,'execute')$$, 'no web role can learn an address or another person''s tries');
select is_empty($$select r, f from unnest(array['anon','service_role','forms_server','mail_server']) r,
  unnest(array['public.admin_identity_checks(text,uuid)','public.admin_identity_counts()','public.admin_unlock_identity(uuid,text)']) f
  where has_function_privilege(r,f,'execute')$$, 'admin functions are for signed-in people only');

-- Other tests' notes would fill the batch; this is rolled back.
delete from private.fines_mail;

-- ===== Three tries, each ending differently =================================
insert into private.identity_checks(id,user_id,provider_session_id,status,attempt,id_last4,created_at) values
  ('d7310000-0000-4000-8000-000000000001','d7300000-0000-4000-8000-000000000001','d7320000-0000-4000-8000-000000000001','in_progress',1,null,now()-interval '3 hours'),
  ('d7310000-0000-4000-8000-000000000002','d7300000-0000-4000-8000-000000000001','d7320000-0000-4000-8000-000000000002','abandoned',2,null,now()-interval '2 hours'),
  ('d7310000-0000-4000-8000-000000000003','d7300000-0000-4000-8000-000000000001','d7320000-0000-4000-8000-000000000003','in_review',3,'0823',now()-interval '1 hour');
select private.identity_apply_webhook('d7320000-0000-4000-8000-000000000001','declined','face_mismatch',null);

set local request.jwt.claims = '{"sub":"d7300000-0000-4000-8000-000000000001","aal":"aal1"}';
set local role authenticated;
select is((select state from public.my_identity_status()), 'in_review', 'the person sees it is in review');
select is((select note from public.my_identity_status()), null, 'no admin words before a decision');
select matches((select reference from public.my_identity_status()), '^VR-\d{4}-D7310000$', 'a reference to quote to support');
select ok((select started_at is not null from public.my_identity_status()), 'and when it was sent');
select throws_ok($$select * from public.admin_identity_checks('in_review')$$, '42501', 'not_allowed', 'a customer cannot list checks');
select throws_ok($$select * from public.admin_identity_counts()$$, '42501', 'not_allowed', 'or count them');
select throws_ok($$select public.admin_unlock_identity('d7310000-0000-4000-8000-000000000001','Let me in')$$, '42501', 'not_allowed', 'or unlock themselves');
reset role;

set local request.jwt.claims = '{"sub":"d7300000-0000-4000-8000-000000000002","aal":"aal1"}';
set local role authenticated;
select throws_ok($$select * from public.admin_identity_checks('in_review')$$, '42501', 'not_allowed', 'an admin without the second step cannot either');
reset role;
set local request.jwt.claims = '{"sub":"d7300000-0000-4000-8000-000000000002","aal":"aal2"}';
set local role authenticated;
select results_eq($$select account_name, email, id_last4, provider_session_id, locked from public.admin_identity_checks('in_review') where user_id = 'd7300000-0000-4000-8000-000000000001'$$,
  $$values ('Pat Synthetic','pat73@example.test','0823','d7320000-0000-4000-8000-000000000003',false)$$, 'an admin sees who and which session');
select is((select status from public.admin_identity_checks(p_id => 'd7310000-0000-4000-8000-000000000001')), 'declined', 'one check by its id');
select throws_ok($$select * from public.admin_identity_checks('abandoned')$$, '22023', 'invalid_input', 'only the three lists');
select throws_ok($$select * from public.admin_identity_checks()$$, '22023', 'invalid_input', 'never everything at once');
select throws_ok($$select public.admin_unlock_identity('d7310000-0000-4000-8000-000000000003','Too early')$$, 'P0001', 'identity_not_locked', 'nothing to unlock during a review');
select lives_ok($$select public.admin_decide_identity('d7310000-0000-4000-8000-000000000003','declined','Name doesn''t match the account. Use your own ID.')$$, 'the admin declines it');
reset role;

set local request.jwt.claims = '{"sub":"d7300000-0000-4000-8000-000000000001","aal":"aal1"}';
set local role authenticated;
select is((select state from public.my_identity_status()), 'locked', 'the third decline locks');
select is((select note from public.my_identity_status()), 'Name doesn''t match the account. Use your own ID.', 'the person sees the admin''s reason');
select is((select id_last4 from public.my_identity_status()), null, 'and no ID digits for a declined check');
reset role;

-- ===== Unlock ===============================================================
set local request.jwt.claims = '{"sub":"d7300000-0000-4000-8000-000000000002","aal":"aal2"}';
set local role authenticated;
select ok((select locked from public.admin_identity_checks(p_id => 'd7310000-0000-4000-8000-000000000003')), 'the admin sees they are locked');
select throws_ok($$select public.admin_unlock_identity('d7310000-0000-4000-8000-000000000003','  ')$$, '22023', 'invalid_identity_decision', 'an unlock needs a reason');
select lives_ok($$select public.admin_unlock_identity('d7310000-0000-4000-8000-000000000003','Checked by phone')$$, 'the admin unlocks');
select throws_ok($$select public.admin_unlock_identity('d7310000-0000-4000-8000-000000000003','Again')$$, 'P0001', 'identity_not_locked', 'once');
reset role;
select is((select details->>'reason' from public.audit_log where target_id = 'd7310000-0000-4000-8000-000000000003' and details ? 'unlocked'), 'Checked by phone', 'the unlock is audited');
select is(private.identity_next_attempt('d7300000-0000-4000-8000-000000000001'), 1::smallint, 'the next try is the first of three');
set local request.jwt.claims = '{"sub":"d7300000-0000-4000-8000-000000000001","aal":"aal1"}';
set local role authenticated;
select results_eq($$select state, tries_left from public.my_identity_status()$$, $$values ('none',3)$$, 'the person can start again');
reset role;

-- Somebody who never finished three checks can be found and unlocked too.
insert into private.identity_checks(user_id,provider_session_id,status,attempt,created_at)
  select 'd7300000-0000-4000-8000-000000000004', 'd7320000-0000-4000-8000-00000000004'||n, 'abandoned', n, now()-interval '1 day'*(4-n) from generate_series(1,3) n;
set local request.jwt.claims = '{"sub":"d7300000-0000-4000-8000-000000000002","aal":"aal2"}';
set local role authenticated;
select results_eq($$select status, attempt, locked from public.admin_identity_checks('declined') where user_id = 'd7300000-0000-4000-8000-000000000004'$$,
  $$values ('abandoned',3::smallint,true)$$, 'their last check is on the Declined list');
select is((select declined from public.admin_identity_counts()), (select count(*)::integer from public.admin_identity_checks('declined')), 'the count matches the list');
reset role;

-- ===== The result email =====================================================
select results_eq($$select event, email from private.fines_mail_due(20) where email like '%73@example.test' order by id$$,
  $$select 'id_declined'::text, 'pat73@example.test'::text from generate_series(1,2)$$, 'each decided check is told once, by Didit or an admin');
insert into private.identity_checks(id,user_id,provider_session_id,status,attempt) values
  ('d7310000-0000-4000-8000-000000000005','d7300000-0000-4000-8000-000000000003','d7320000-0000-4000-8000-000000000005','not_started',1);
select private.identity_apply_webhook('d7320000-0000-4000-8000-000000000005','approved',null,'1234');
select private.identity_apply_webhook('d7320000-0000-4000-8000-000000000005','approved',null,'1234');
select results_eq($$select event from private.fines_mail_due(20) where email = 'una73@example.test'$$, $$values ('id_approved')$$, 'an approval is told once');
select private.identity_apply_webhook('d7320000-0000-4000-8000-000000000005','expired',null,null);
select is_empty($$select 1 from private.fines_mail_due(20) where email = 'una73@example.test'$$, 'but not once it has expired');
select throws_ok($$select private.fines_mail_due(21)$$, '22023', null, 'the batch is bounded');

create temp table due73 as select id from private.fines_mail where user_id = 'd7300000-0000-4000-8000-000000000001' order by id;
select ok(private.queue_fines_mail((select id from due73 limit 1),repeat('7',64),'v1.AAAAAAAAAAAAAAAA.'||repeat('B',60),now()+interval '23 hours'), 'the mail job queues one');
select ok(not private.queue_fines_mail((select id from due73 limit 1),repeat('7',64),'v1.AAAAAAAAAAAAAAAA.'||repeat('B',60),now()+interval '23 hours'), 'a second run does not queue it again');
select ok(not private.queue_fines_mail((select id from due73 offset 1),null,null,null), 'no envelope drops one the policy refuses');
select is((select count(*) from private.mail_outbox where template = 'fines' and recipient_hash = repeat('7',64)), 1::bigint, 'one email is queued');
delete from auth.users where id = 'd7300000-0000-4000-8000-000000000001';
select is_empty($$select 1 from private.fines_mail where user_id = 'd7300000-0000-4000-8000-000000000001'$$, 'and the notes go with the account');

select * from finish();
rollback;
