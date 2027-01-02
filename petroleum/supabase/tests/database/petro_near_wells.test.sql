-- The wells around the parcels on sale and the pools of a commingled pool (F-569-3,
-- 20270102010000_petro_near_wells.sql): members read, nobody but the database's owner (the load)
-- writes. One transaction, rolled back. Made-up data only.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(36);

select ok((select petro.schema_version()) >= 39, 'the schema is at version 39 or later');
select ok(has_table_privilege('petro_api', 'petro.st37_circles', 'select'), 'petro_api reads the circles');
select is(
  (select count(*)::int from unnest(array['insert', 'update', 'delete', 'truncate']) p
   where has_table_privilege('petro_api', 'petro.st37_circles', p)),
  0, 'petro_api writes none: only the load does');
select is(
  (select count(*)::int
   from unnest(array['public', 'anon', 'authenticated', 'service_role']) as r(name),
        unnest(array['select', 'insert', 'update', 'delete', 'truncate']) as p(name)
   where has_table_privilege(r.name, 'petro.st37_circles', p.name)),
  0, 'the Supabase API roles hold nothing on them');
select is(
  (select count(*)::int
   from unnest(array['public', 'anon', 'authenticated', 'service_role', 'petro_api']) as r(name)
   where has_function_privilege(r.name, 'petro.pool_members_ok(text[])', 'execute')),
  0, 'no API role runs the check''s function');
select ok((select relrowsecurity from pg_class where oid = 'petro.st37_circles'::regclass),
  'row level security is on');

-- The pools of a commingled pool.
insert into petro.fields (field_code, name) values (990001, 'EXAMPLE NORTH');
insert into petro.pools (field_code, pool_code, name) values (990001, 1, 'EXAMPLE A');
insert into petro.pools (field_code, pool_code, name, members)
values (990001, 800160, 'COMMINGLED POOL 001', array['EXAMPLE A', 'EXAMPLE B']);
select ok((select members is null from petro.pools where field_code = 990001 and pool_code = 1),
  'a pool written without its members says they are not known');
select is((select members from petro.pools where field_code = 990001 and pool_code = 800160),
  array['EXAMPLE A', 'EXAMPLE B'], 'a commingled pool keeps the pools it brings together');
select lives_ok(
  format('update petro.pools set members = array[%L] where pool_code = 800160', repeat('L', 60)),
  'a name of 60 characters is kept');
select throws_ok(
  format('update petro.pools set members = %s where pool_code = 800160', bad.list),
  '23514', null, bad.what)
from (values
  ('''{}''::text[]', 'an empty list is refused: not known is null'),
  ('array[''EXAMPLE A'', null]', 'a pool without a name is refused'),
  ('array[''EXAMPLE A'', '''']', 'an empty name is refused'),
  ('array[''EXAMPLE A'', ''EXAMPLE A'']', 'the same pool twice is refused'),
  ('array[[''EXAMPLE A''], [''EXAMPLE B'']]', 'a list of lists is refused'),
  ('array[repeat(''L'', 61)]', 'a name over 60 characters is refused')
) bad(list, what);

-- A well written exactly as the loader writes it (scripts/load-st37.js, sqlFor): its temporary table
-- is made like the real one, and neither its copy nor its insert names the new column.
create temporary table st37_incoming (like petro.st37_wells) on commit drop;
select lives_ok(
  $$insert into st37_incoming (uwi, licence_number, status_class, formation, surface_longitude,
      surface_latitude, bottom_longitude, bottom_latitude)
    values ('00/01-01-125-01W6/0', '0999001', 'producing', 'example_play', -119.9, 59.95, -119.91, 59.95)$$,
  'the loader''s temporary table takes a well without the new column');
insert into petro.st37_wells (uwi, licence_number, status_class, formation, surface_longitude,
  surface_latitude, bottom_longitude, bottom_latitude)
select uwi, licence_number, status_class, formation, surface_longitude, surface_latitude,
  bottom_longitude, bottom_latitude from st37_incoming on conflict (uwi) do nothing;
select is((select near_parcel from petro.st37_wells where uwi = '00/01-01-125-01W6/0'), false,
  'a well of a play alone is in no circle');
select lives_ok(
  $$insert into petro.st37_wells (uwi, licence_number, status_class, formation, near_parcel,
      surface_longitude, surface_latitude, bottom_longitude, bottom_latitude)
    values ('00/02-01-125-01W6/0', '0999002', 'producing', 'example_play', true, -119.9, 59.96, -119.91, 59.96),
           ('00/03-01-125-01W6/0', '0999003', 'producing', null, true, -119.9, 59.97, -119.91, 59.97)$$,
  'a well may be in a play and a circle, or in a circle alone');
select throws_ok(
  $$update petro.st37_wells set near_parcel = null where uwi = '00/01-01-125-01W6/0'$$,
  '23514', null, 'whether a well is in a circle is always said');

-- The load and its circles.
insert into petro.st37_loads (source_url, west, south, east, north, wells, formation)
values ('https://static.aer.ca/prd/example.zip', -119.9, 59, -119, 60, 2, 'example_play');
select ok((select circles is null and near_wells is null from petro.st37_loads where formation = 'example_play'),
  'a load without circles says so');
update petro.st37_loads set circles = 1, near_wells = 2 where formation = 'example_play';
select throws_ok(
  $$update petro.st37_loads set near_wells = null where formation = 'example_play'$$,
  '23514', null, 'a load with circles says how many wells they hold');
select throws_ok(
  $$update petro.st37_loads set circles = -1 where formation = 'example_play'$$,
  '23514', null, 'a count is never below zero');

create function pg_temp.circle(lon text, lat text, km text) returns text
language sql as $fn$
  select format('insert into petro.st37_circles (load_id, longitude, latitude, km)
                 select id, %s, %s, %s from petro.st37_loads where formation = ''example_play''', lon, lat, km)
$fn$;
select lives_ok(pg_temp.circle('-119.9', '59.95', '10.1'), 'a circle is kept by its centre and radius');
select throws_ok(pg_temp.circle('-119.9', '59.95', '5'), '23505', null, 'a centre has one circle');
select throws_ok(pg_temp.circle('-100', '59.95', '10'), '23514', null, 'a circle is in Alberta');
select throws_ok(pg_temp.circle('-119.8', '59.95', '0'), '23514', null, 'a circle of no size is refused');
select throws_ok(pg_temp.circle('-119.8', '59.95', 'null'), '23502', null, 'a circle without a radius is refused');
select throws_ok(
  $$insert into petro.st37_circles (load_id, longitude, latitude, km) values (-1, -119.8, 59.95, 10)$$,
  '23503', null, 'a circle belongs to a load');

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

create function pg_temp.try(query text) returns text
language sql as $fn$ select format('select pg_temp.as_petro(%L)', query) $fn$;

create function pg_temp.be(usr text, org text, member_role text, job text) returns void
language sql as $fn$
  select set_config('petro.user_id', usr, true),
         set_config('petro.organization_id', org, true),
         set_config('petro.member_role', member_role, true),
         set_config('petro.job', job, true);
$fn$;

-- A member reads, and writes nothing.
select pg_temp.be('00000000-0000-4000-8000-0000000000a1',
                  '00000000-0000-4000-8000-0000000000b1', 'viewer', '');
select is(pg_temp.as_petro('select count(*)::text from petro.st37_circles where latitude = 59.95'), '1',
  'a member reads the circles');
select is(
  pg_temp.as_petro('select cardinality(members)::text from petro.pools where field_code = 990001 and pool_code = 800160'),
  '1', 'a member reads the pools of a commingled pool');
select is(
  pg_temp.as_petro('select count(*)::text from petro.st37_wells where near_parcel and uwi like ''%-125-01W6/0'''),
  '2', 'a member reads which wells are in a circle');
select throws_ok(
  pg_temp.try('with d as (delete from petro.st37_circles returning 1) select count(*)::text from d'),
  '42501', null, 'a member removes no circle');
select throws_ok(
  pg_temp.try('with u as (update petro.pools set members = null returning 1) select count(*)::text from u'),
  '42501', null, 'a member changes no pool');

-- A role that is none of ours reads nothing.
select pg_temp.be('00000000-0000-4000-8000-0000000000a1',
                  '00000000-0000-4000-8000-0000000000b1', 'admin', '');
select is(pg_temp.as_petro('select count(*)::text from petro.st37_circles'), '0', 'the wrong role reads nothing');

-- Without a member, and as a job, nothing is read.
select pg_temp.be('', '', '', '');
select is(pg_temp.as_petro('select count(*)::text from petro.st37_circles'), '0', 'signed out, nothing is read');
select pg_temp.be('', '', '', 'aer_refresh');
select is(pg_temp.as_petro('select count(*)::text from petro.st37_circles'), '0', 'a job reads no circle');

select * from finish();
rollback;
