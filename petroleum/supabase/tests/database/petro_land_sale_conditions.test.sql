-- What a Crown land sale's restrictions mean, and the land they cover (F-555,
-- 20261230010000_petro_land_sale_conditions.sql). Members read, nobody but the database's owner
-- (the manual load) writes. One transaction, rolled back. Synthetic data only.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(14);

select ok((select petro.schema_version()) >= 37, 'the schema is at version 37 or later');
select ok(
  (select relrowsecurity from pg_class where oid = 'petro.land_sale_conditions'::regclass),
  'row level security is on'
);
select is(
  (select array_agg(p order by p) from unnest(array['select', 'insert', 'update', 'delete', 'truncate']) p
   where has_table_privilege('petro_api', 'petro.land_sale_conditions', p)),
  array['select'],
  'petro_api reads and writes nothing: only the manual load does'
);
select is(
  (select count(*)::int
   from unnest(array['public', 'anon', 'authenticated', 'service_role']) as r(name),
        unnest(array['select', 'insert', 'update', 'delete']) as p(name)
   where has_table_privilege(r.name, 'petro.land_sale_conditions', p.name)),
  0,
  'the Supabase API roles hold nothing on it'
);
select is(
  (select count(*)::int
   from unnest(array['public', 'anon', 'authenticated', 'service_role']) as r(name),
        unnest(array['conditions', 'closed_path', 'closed_rings', 'closed_whole']) as c(name)
   where has_column_privilege(r.name, 'petro.land_sale_parcels', c.name, 'select')),
  0,
  'nor on the parcels'' new columns'
);

-- The owner (the manual load) writes.
insert into petro.land_sale_conditions (sale_date, code, says, access)
values ('1990-03-07', 'TST000101', 'ALL LAND(S) IS/ARE WITHIN AN EXAMPLE AREA.',
        'SURFACE ACCESS IS NOT PERMITTED');
select throws_ok(
  $$insert into petro.land_sale_conditions (sale_date, code, says)
    values ('1990-03-07', 'TST000101', 'ANOTHER MEANING.')$$,
  '23505', null, 'a code means one thing in a sale'
);
select throws_ok(
  $$insert into petro.land_sale_conditions (sale_date, code, says)
    values ('1990-03-07', 'TST000201', '')$$,
  '23514', null, 'no words is no row, never an empty text'
);

create function pg_temp.parcel(no text, conditions text, path integer[], rings integer[], whole boolean)
returns void language sql as $fn$
  insert into petro.land_sale_parcels
    (sale_date, contract_no, land, conditions, closed_path, closed_rings, closed_whole, bounds, path)
  values ('1990-03-07', no, '51806024', conditions::jsonb, path, rings, whole, '(1,1),(0,0)',
          '{0,0,100000,0,100000,100000}');
$fn$;
select lives_ok(
  $$select pg_temp.parcel('B0001', '[{"code": "TST000101", "all": true}]',
                          '{0,0,100000,0,100000,100000}', '{}', true)$$,
  'a parcel keeps its conditions and the land they close'
);
select throws_ok(
  $$select pg_temp.parcel('B0002', '[]', null, null, null)$$,
  '23514', null, 'no condition is null, not an empty list'
);
select throws_ok(
  $$select pg_temp.parcel('B0003', '["TST000101"]', null, null, null)$$,
  '23514', null, 'each condition is an object'
);
select throws_ok(
  $$select pg_temp.parcel('B0004', null, '{0,0,100000,0,100000,100000}', '{}', null)$$,
  '23514', null, 'a closed shape says whether it is all of it'
);

grant petro_api to current_user;

create function pg_temp.as_petro(query text) returns text
language plpgsql as $fn$
declare
  result text;
begin
  set local role petro_api;
  execute query into result;
  reset role;
  return result;
end
$fn$;

create function pg_temp.be(usr text, org text, member_role text, job text) returns void
language sql as $fn$
  select set_config('petro.user_id', usr, true),
         set_config('petro.organization_id', org, true),
         set_config('petro.member_role', member_role, true),
         set_config('petro.job', job, true);
$fn$;

select pg_temp.be('00000000-0000-4000-8000-0000000000a1',
                  '00000000-0000-4000-8000-0000000000b1', 'viewer', '');
select is(
  pg_temp.as_petro($$select access from petro.land_sale_conditions where sale_date = '1990-03-07'$$),
  'SURFACE ACCESS IS NOT PERMITTED',
  'a member reads what a restriction means'
);
select pg_temp.be('00000000-0000-4000-8000-0000000000a1',
                  '00000000-0000-4000-8000-0000000000b1', 'stranger', '');
select is(
  pg_temp.as_petro($$select count(*)::text from petro.land_sale_conditions where sale_date = '1990-03-07'$$),
  '0',
  'a role not known reads nothing'
);
select pg_temp.be('', '', '', '');
select is(
  pg_temp.as_petro($$select count(*)::text from petro.land_sale_conditions where sale_date = '1990-03-07'$$),
  '0',
  'without a member nothing is read'
);

select * from finish();
rollback;
