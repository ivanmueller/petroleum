-- The ground around the parcels on offer (F-557-5, 20261231010000_petro_ground.sql). Members read,
-- nobody but the database's owner (the manual load) writes. One transaction, rolled back.
-- Made-up data only.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(17);

create temp table ours (name text) on commit drop;
insert into ours values
  ('ground_loads'), ('ground_squares'), ('ground_roads'), ('ground_sites'), ('reserves');

select ok((select petro.schema_version()) >= 38, 'the schema is at version 38 or later');
select is(
  (select count(*)::int from ours join pg_class c on c.oid = ('petro.' || name)::regclass
   where c.relrowsecurity),
  5, 'row level security is on for each table'
);
select is(
  (select array_agg(distinct p order by p) from ours,
     unnest(array['select', 'insert', 'update', 'delete', 'truncate']) p
   where has_table_privilege('petro_api', 'petro.' || name, p)),
  array['select'], 'petro_api reads and writes nothing: only the manual load does'
);
select is(
  (select count(*)::int from ours,
     unnest(array['public', 'anon', 'authenticated', 'service_role']) r,
     unnest(array['select', 'insert', 'update', 'delete']) p
   where has_table_privilege(r, 'petro.' || name, p)),
  0, 'the Supabase API roles hold nothing on them'
);

-- The owner (the manual load) writes. Emptied first, inside this transaction only.
truncate petro.ground_loads, petro.ground_squares, petro.ground_roads, petro.ground_sites, petro.reserves;
insert into petro.ground_loads (parcels, wells_date) values (1, '1990-01-02');
insert into petro.ground_squares values
  (1, 1, '1990-01-01', 0.5, decode(repeat('ff', 200), 'hex')), (1, 2, null, 0, null);
insert into petro.ground_roads (source, kind, seen, bounds, path) values
  ('map', 'gravel', null, '(1,1),(0,0)', '{0,0,100000,100000}'),
  ('picture', null, '1990-01-01', '(1,1),(0,0)', '{0,0,100000,100000}');
insert into petro.ground_sites (seen, at, bounds, hectares, wells)
  values ('1990-01-01', '(0.5,0.5)', '(1,1),(0,0)', 1.2, 0);
insert into petro.reserves (code, name, nation, bounds, path)
  values ('00001', 'Example Reserve', 'Example Nation', '(1,1),(0,0)', '{0,0,100000,0,100000,100000}');

select throws_ok(
  $$insert into petro.ground_squares values (1, 3, '1990-01-01', 1, null)$$,
  '23514', null, 'a square with a day has its picture'
);
select throws_ok(
  $$insert into petro.ground_squares values (1, 3, null, 0.4, null)$$,
  '23514', null, 'nothing is read without a picture'
);
select throws_ok(
  $$insert into petro.ground_roads (source, kind, seen, bounds, path)
    values ('picture', 'paved', '1990-01-01', '(1,1),(0,0)', '{0,0,1,1}')$$,
  '23514', null, 'a road from the picture claims no kind'
);
select throws_ok(
  $$insert into petro.ground_roads (source, seen, bounds, path)
    values ('picture', null, '(1,1),(0,0)', '{0,0,1,1}')$$,
  '23514', null, 'a road from the picture has its day'
);
select throws_ok(
  $$insert into petro.ground_sites (seen, at, bounds, hectares, wells)
    values ('1990-01-01', '(0,0)', '(1,1),(0,0)', 1, null)$$,
  '23502', null, 'a site says how many wells are listed on it'
);
select throws_ok(
  $$insert into petro.reserves (code, name, nation, bounds, path)
    values ('00002', '', 'Example Nation', '(1,1),(0,0)', '{0,0,100000,0,100000,100000}')$$,
  '23514', null, 'a reserve has its name'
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
create function pg_temp.seen() returns text language sql as $fn$
  select pg_temp.as_petro($q$select concat_ws(' ',
    (select count(*) from petro.ground_loads), (select count(*) from petro.ground_squares),
    (select count(*) from petro.ground_roads), (select count(*) from petro.ground_sites),
    (select count(*) from petro.reserves))$q$);
$fn$;

select pg_temp.be('00000000-0000-4000-8000-0000000000a1',
                  '00000000-0000-4000-8000-0000000000b1', 'viewer', '');
select is(pg_temp.seen(), '1 2 2 1 1', 'a member reads each table');
select throws_ok(
  $$select pg_temp.as_petro('with d as (delete from petro.reserves returning 1) select count(*)::text from d')$$,
  '42501', null, 'a member removes no reserve'
);
select throws_ok(
  $$select pg_temp.as_petro('with u as (update petro.ground_sites set wells = 9 returning 1) select count(*)::text from u')$$,
  '42501', null, 'a member changes no site'
);
select throws_ok(
  $$select pg_temp.as_petro('with i as (insert into petro.ground_loads (parcels) values (1) returning 1) select count(*)::text from i')$$,
  '42501', null, 'a member records no load'
);
select pg_temp.be('', '', '', '');
select is(pg_temp.seen(), '0 0 0 0 0', 'without a member nothing is read');
select pg_temp.be('', '', '', 'wells');
select is(pg_temp.seen(), '0 0 0 0 0', 'a job reads nothing');
-- The data is public: any member the Worker names reads the same.
select pg_temp.be('00000000-0000-4000-8000-0000000000a2',
                  '00000000-0000-4000-8000-0000000000b2', 'org_admin', '');
select is(pg_temp.seen(), '1 2 2 1 1', 'a member of another organization reads the same public data');

select * from finish();
rollback;
