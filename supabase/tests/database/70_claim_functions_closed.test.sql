-- "Claim a business" is closed (D-106): no signed-in person, admin included,
-- can call its functions. The records stay. Synthetic; rolls back.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant execute on all functions in schema extensions to anon, authenticated;
select plan(6);

select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private')
    and p.proname in ('claim_listing', 'dispute_claim', 'admin_decide_claim', 'admin_resolve_dispute')), 8,
  'the functions are kept');
select is_empty($$
  select r.rolname, p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    cross join (values ('anon'), ('authenticated'), ('service_role')) r(rolname)
  where n.nspname in ('public', 'private')
    and p.proname in ('claim_listing', 'dispute_claim', 'admin_decide_claim', 'admin_resolve_dispute')
    and has_function_privilege(r.rolname, p.oid, 'execute')
$$, 'no API role can call them');

set local role authenticated;
set local request.jwt.claims = '{"sub":"d7000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}';
select throws_ok($$select public.claim_listing(gen_random_uuid(), 'document', 'Synthetic')$$, '42501', null, 'a claim is refused');
select throws_ok($$select public.dispute_claim(gen_random_uuid(), 'Synthetic reason')$$, '42501', null, 'a dispute is refused');
select throws_ok($$select public.admin_decide_claim(gen_random_uuid(), 'approve', 'phone_call', null)$$, '42501', null, 'a decision is refused');
select throws_ok($$select public.admin_resolve_dispute(gen_random_uuid(), 'uphold', 'Synthetic')$$, '42501', null, 'a dispute outcome is refused');
reset role;

select * from finish();
rollback;
