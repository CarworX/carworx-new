-- Readable business addresses. Synthetic fixture; rolls back.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
grant execute on all functions in schema extensions to anon, authenticated;
select plan(28);

-- The address text ----------------------------------------------------------
select is(private.listing_slug_base('Van Wyk Motors', 'Pretoria / Tshwane'), 'van-wyk-motors-pretoria', 'name, then the first town');
select is(private.listing_slug_base('Thabo''s Café & Wash', 'Durban / eThekwini'), 'thabos-cafe-and-wash-durban', 'apostrophes, accents and & are written out');
select is(private.listing_slug_base('Cape Town Tyres', 'Cape Town'), 'cape-town-tyres', 'a town already in the name is not repeated');
select is(private.listing_slug_base('洗车', 'Gauteng'), 'business-gauteng', 'a name without Latin letters still gets an address');
select ok(length(private.listing_slug_base(repeat('Long name ', 16), repeat('town', 30))) <= 81, 'long names are cut');
select ok(private.listing_slug_base('0b0b5f4e-2f8c-4b55-9a52-6a5f3c7d1e20', 'Gauteng')
  !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', 'an address never looks like a listing ID');

-- Fixtures ------------------------------------------------------------------
insert into public.organisations(id, name) values ('d6800000-0000-4000-8000-000000000010', 'Synthetic address business');
insert into public.categories(slug, name) values ('address-cat', 'Address category (synthetic)');
insert into public.services(slug, category_slug, name) values ('address-svc', 'address-cat', 'Address service');
create function pg_temp.add(p_n integer, p_name text, p_status text) returns uuid language sql as $$
  insert into public.listings(public_id, organisation_id, service_slug, display_name, description, metro, mode, status, provenance_kind, provenance_reference, slug)
  values (('d6801000-0000-4000-8000-00000000000' || p_n)::uuid, 'd6800000-0000-4000-8000-000000000010', 'address-svc', p_name,
    'Synthetic', 'Pretoria / Tshwane', 'mobile', p_status, 'admin_import', 'synthetic-address', 'forged-address')
  returning public_id;
$$;
create function pg_temp.slug(p_n integer) returns text language sql as $$
  select slug from public.listings where public_id = ('d6801000-0000-4000-8000-00000000000' || p_n)::uuid;
$$;
do $$ begin perform pg_temp.add(1, 'Zebra Wash', 'live'); end $$;
do $$ begin perform pg_temp.add(2, 'Zebra wash', 'live'); end $$;
do $$ begin perform pg_temp.add(3, 'Zebra Wash', 'submitted'); end $$;

select is(pg_temp.slug(1), 'zebra-wash-pretoria', 'a live listing gets its address; a sent value is ignored');
select is(pg_temp.slug(2), 'zebra-wash-pretoria-2', 'the same name in the same town gets a number');
select is(pg_temp.slug(3), null, 'an application has no address');
update public.listings set status = 'live' where public_id = 'd6801000-0000-4000-8000-000000000003';
select is(pg_temp.slug(3), 'zebra-wash-pretoria-3', 'going live gives the address');

update public.listings set status = 'suspended' where public_id = 'd6801000-0000-4000-8000-000000000003';
update public.listings set status = 'live' where public_id = 'd6801000-0000-4000-8000-000000000003';
select is(pg_temp.slug(3), 'zebra-wash-pretoria-3', 'suspension and reinstatement keep the address');
update public.listings set description = 'Changed' where public_id = 'd6801000-0000-4000-8000-000000000002';
select is(pg_temp.slug(2), 'zebra-wash-pretoria-2', 'other edits keep the address');
update public.listings set slug = 'forged', former_slugs = '{forged}' where public_id = 'd6801000-0000-4000-8000-000000000001';
select is(pg_temp.slug(1), 'zebra-wash-pretoria', 'the address cannot be written directly');

-- Renames -------------------------------------------------------------------
update public.listings set display_name = 'Lion Wash' where public_id = 'd6801000-0000-4000-8000-000000000001';
select is(pg_temp.slug(1), 'lion-wash-pretoria', 'a renamed business gets a new address');
select is((select former_slugs from public.listings where public_id = 'd6801000-0000-4000-8000-000000000001'),
  array['zebra-wash-pretoria'], 'the old address is kept for forwarding');
do $$ begin perform pg_temp.add(4, 'Zebra Wash', 'live'); end $$;
select is(pg_temp.slug(4), 'zebra-wash-pretoria-4', 'an old address is never given to another business');
update public.listings set display_name = 'Zebra Wash' where public_id = 'd6801000-0000-4000-8000-000000000001';
select is(pg_temp.slug(1), 'zebra-wash-pretoria', 'renaming back returns the first address');
select is((select former_slugs from public.listings where public_id = 'd6801000-0000-4000-8000-000000000001'),
  array['lion-wash-pretoria'], 'and the current address is never also a former one');
update public.listings set status = 'draft', display_name = 'Closed Wash' where public_id = 'd6801000-0000-4000-8000-000000000002';
select is(pg_temp.slug(2), 'zebra-wash-pretoria-2', 'a rename while not live changes nothing yet');

delete from public.listings where public_id = 'd6801000-0000-4000-8000-000000000004';
do $$ begin perform pg_temp.add(5, 'Zebra Wash', 'live'); end $$;
select is(pg_temp.slug(5), 'zebra-wash-pretoria-5', 'a deleted listing''s address is not given to another business');

-- Who can see and change it ---------------------------------------------------
select ok(not has_column_privilege('authenticated', 'public.listings', 'slug', 'update')
  and not has_column_privilege('authenticated', 'public.listings', 'former_slugs', 'update'), 'clients cannot update either column');
select ok(not has_table_privilege('anon', 'private.listing_slugs', 'select')
  and not has_table_privilege('authenticated', 'private.listing_slugs', 'select')
  and not has_table_privilege('service_role', 'private.listing_slugs', 'select'), 'the address register is private');
select ok(not has_function_privilege('authenticated', 'private.assign_listing_slug()', 'execute'), 'clients cannot run the trigger function');
select ok(not pg_has_role('postgres', 'listing_projection', 'set'), 'the temporary SET on listing_projection is gone');
select is(pg_get_userbyid((select relowner from pg_class where oid = 'public.listing_public'::regclass))::text, 'listing_projection', 'the view keeps its owner');
set local role anon;
select is((select public_id from public.listing_public where slug = 'zebra-wash-pretoria'), 'd6801000-0000-4000-8000-000000000001'::uuid, 'a visitor finds a live listing by address');
select is((select slug from public.listing_public where former_slugs @> array['lion-wash-pretoria']), 'zebra-wash-pretoria', 'and by a former address');
select is_empty($$select 1 from public.listing_public where slug = 'zebra-wash-pretoria-2'$$, 'a listing that is not live is not found by address');
reset role;

select * from finish();
rollback;
