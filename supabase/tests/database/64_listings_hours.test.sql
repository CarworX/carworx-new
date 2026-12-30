-- api.listings_hours: the batch read behind listing cards. catalogue_server
-- only, live listings only, at most 40 IDs. Synthetic fixture; rolls back.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant execute on all functions in schema extensions to anon, authenticated;
select plan(16);

insert into public.organisations(id, name) values
  ('d6400000-0000-4000-8000-000000000010', 'Synthetic batch hours business');
insert into public.categories(slug, name) values ('batch-hours-cat', 'Batch hours category (synthetic)');
insert into public.services(slug, category_slug, name) values ('batch-hours-svc', 'batch-hours-cat', 'Batch hours service');
insert into public.listings(public_id, organisation_id, service_slug, display_name, description, metro, mode, status, provenance_kind, provenance_reference) values
  ('d6401000-0000-4000-8000-000000000001', 'd6400000-0000-4000-8000-000000000010', 'batch-hours-svc', 'Batch live one', 'Synthetic', 'Gauteng', 'mobile', 'live', 'admin_import', 'synthetic-hours'),
  ('d6401000-0000-4000-8000-000000000002', 'd6400000-0000-4000-8000-000000000010', 'batch-hours-svc', 'Batch live two', 'Synthetic', 'Gauteng', 'mobile', 'live', 'admin_import', 'synthetic-hours'),
  ('d6401000-0000-4000-8000-000000000003', 'd6400000-0000-4000-8000-000000000010', 'batch-hours-svc', 'Batch suspended', 'Synthetic', 'Gauteng', 'mobile', 'suspended', 'admin_import', 'synthetic-hours');
insert into public.listing_hours(listing_public_id, organisation_id, day, opens, closes)
select l.public_id, l.organisation_id, d, '08:00', '17:00'
from public.listings l, generate_series(1, 2) d
where l.organisation_id = 'd6400000-0000-4000-8000-000000000010';

select is(pg_get_userbyid((select proowner from pg_proc where oid = 'api.listings_hours(uuid[])'::regprocedure))::text,
  'listing_projection', 'owned by listing_projection');
select ok((select prosecdef and provolatile = 's' and proconfig @> array['search_path=""'] from pg_proc where oid = 'api.listings_hours(uuid[])'::regprocedure),
  'STABLE SECURITY DEFINER with an empty search_path');
select ok(not has_schema_privilege('listing_projection', 'api', 'create'), 'the temporary CREATE on api is gone');
select ok(not pg_has_role('postgres', 'listing_projection', 'set'), 'the temporary SET on listing_projection is gone');
select ok(has_function_privilege('catalogue_server', 'api.listings_hours(uuid[])', 'execute'), 'catalogue_server can execute');
select ok(not has_function_privilege('anon', 'api.listings_hours(uuid[])', 'execute'), 'anon cannot execute');
select ok(not has_function_privilege('authenticated', 'api.listings_hours(uuid[])', 'execute'), 'authenticated cannot execute');
select ok(not has_function_privilege('service_role', 'api.listings_hours(uuid[])', 'execute'), 'service_role cannot execute');
select ok(not has_function_privilege('forms_server', 'api.listings_hours(uuid[])', 'execute'), 'forms_server cannot execute');

grant catalogue_server to postgres with set true, inherit false;
create function pg_temp.h(p uuid[]) returns setof jsonb language plpgsql as $$
begin
  set local role catalogue_server;
  return query select to_jsonb(r) from api.listings_hours(p) r;
  reset role;
end $$;
select is((select count(*)::integer from pg_temp.h(array[
  'd6401000-0000-4000-8000-000000000001', 'd6401000-0000-4000-8000-000000000002',
  'd6401000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000000']::uuid[])),
  4, 'two days each for the two live listings only');
select is((select j from pg_temp.h(array['d6401000-0000-4000-8000-000000000001']::uuid[]) j limit 1),
  '{"public_id": "d6401000-0000-4000-8000-000000000001", "day": 1, "opens": "08:00", "closes": "17:00"}'::jsonb,
  'rows are the public ID, day and HH:MM text');
select is((select count(*)::integer from pg_temp.h(null)), 0, 'null input: nothing');
select is((select count(*)::integer from pg_temp.h('{}'::uuid[])), 0, 'empty input: nothing');
select is((select count(*)::integer from pg_temp.h(array[null]::uuid[])), 0, 'a null ID: nothing');
select is((select count(*)::integer from pg_temp.h(array_fill('d6401000-0000-4000-8000-000000000001'::uuid, array[40]))),
  2, '40 IDs are accepted, and repeats are not repeated rows');
select throws_ok($$select * from pg_temp.h(array_fill('d6401000-0000-4000-8000-000000000001'::uuid, array[41]))$$,
  '22023', 'invalid_input', 'more than 40 IDs are refused');

select * from finish();
rollback;
