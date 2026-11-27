-- F-331 (20261216010000_petro_production_versions.sql): production keeps every version. Nothing in
-- the production, its loads or the wells each load looked for can be changed or deleted; the
-- current view shows each well's month at its latest version when that version was read, the
-- unreadable view the months whose latest version could not be read; members read them, petro_api
-- writes nothing. One transaction, rolled back. Synthetic data only.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(30);

select ok((select petro.schema_version()) >= 27, 'the schema is at version 27 or later');
select has_column('petro', 'well_production', 'load_id', 'each version names its load');
select has_column('petro', 'well_production', 'state', 'and whether it was read, left the file or could not be read');
select col_is_pk('petro', 'well_production', array['uwi', 'month', 'load_id'],
                 'a well''s month has one version a load');
select has_column('petro', 'production_loads', 'held', 'a load counts the well-months it held');

-- Two loads of made-up figures: the second revises January, withdraws February, adds March, and
-- could not read April, which the first had read.
insert into petro.production_loads (source_url, formation, first_month, last_month, files, wells, well_months)
values ('https://www.petrinex.gov.ab.ca/publicdata/API/Files/AB/Vol/', 'duvernay', '2022-01-01', '2022-04-01', 4, 1, 3);
create temp table first_load on commit drop as select max(id) as id from petro.production_loads;
insert into petro.production_load_wells (load_id, uwi) values ((select id from first_load), '99/01-01-001-01W4/0');
insert into petro.well_production (uwi, month, oil_m3, hours, load_id)
values ('99/01-01-001-01W4/0', '2022-01-01', 100, 700, (select id from first_load)),
       ('99/01-01-001-01W4/0', '2022-02-01', 90, 600, (select id from first_load)),
       ('99/01-01-001-01W4/0', '2022-04-01', 70, 500, (select id from first_load));
insert into petro.production_loads (source_url, formation, first_month, last_month, files, wells, well_months, versions_added, withdrawn, held)
values ('https://www.petrinex.gov.ab.ca/publicdata/API/Files/AB/Vol/', 'duvernay', '2022-01-01', '2022-04-01', 4, 1, 2, 2, 1, 1);
create temp table second_load on commit drop as select max(id) as id from petro.production_loads;
insert into petro.production_load_wells (load_id, uwi) values ((select id from second_load), '99/01-01-001-01W4/0');
insert into petro.well_production (uwi, month, oil_m3, hours, load_id, state)
values ('99/01-01-001-01W4/0', '2022-01-01', 105, 700, (select id from second_load), 'read'),
       ('99/01-01-001-01W4/0', '2022-02-01', null, null, (select id from second_load), 'left_file'),
       ('99/01-01-001-01W4/0', '2022-03-01', 80, 500, (select id from second_load), 'read'),
       ('99/01-01-001-01W4/0', '2022-04-01', null, null, (select id from second_load), 'unreadable');

select is(
  (select string_agg(to_char(month, 'YYYY-MM') || '=' || oil_m3::text, ' ' order by month)
   from petro.well_production_current where uwi = '99/01-01-001-01W4/0'),
  '2022-01=105.000 2022-03=80.000',
  'the view shows each month''s latest version read, leaving out a month gone from the file and one not read'
);
select is(
  (select string_agg(to_char(month, 'YYYY-MM'), ' ') from petro.well_production_unreadable
   where uwi = '99/01-01-001-01W4/0'),
  '2022-04', 'a month whose latest version could not be read is not known, never its older figure'
);
select is(
  (select count(*)::int from petro.well_production where uwi = '99/01-01-001-01W4/0'),
  7, 'every earlier version stays'
);
select throws_ok(
  $$insert into petro.well_production (uwi, month, oil_m3, load_id, state)
    values ('99/01-01-001-01W4/0', '2022-05-01', 1, (select id from second_load), 'left_file')$$,
  '23514', null, 'a version gone from the file carries no figures'
);
select throws_ok(
  $$insert into petro.well_production (uwi, month, hours, load_id, state)
    values ('99/01-01-001-01W4/0', '2022-05-01', 1, (select id from second_load), 'unreadable')$$,
  '23514', null, 'nor does one not read'
);
select throws_ok(
  $$insert into petro.well_production (uwi, month, load_id, state)
    values ('99/01-01-001-01W4/0', '2022-05-01', (select id from second_load), 'guessed')$$,
  '23514', null, 'a version is read, gone from the file, or not read'
);
select throws_ok(
  $$insert into petro.production_load_wells (load_id, uwi) values ((select id from second_load), 'bad')$$,
  '23514', null, 'a load looks for wells by their UWI'
);
select throws_ok(
  $$insert into petro.well_production (uwi, month, oil_m3, load_id) values ('99/01-01-001-01W4/0', '2022-04-01', 1, -1)$$,
  '23503', null, 'a version names a load that exists'
);

-- History is never changed or deleted, even by the owner of the tables.
select throws_ok($$update petro.well_production set oil_m3 = 0$$, 'P0001', null,
                 'no version is changed');
select throws_ok($$delete from petro.well_production$$, 'P0001', null, 'no version is deleted');
select throws_ok($$truncate petro.well_production$$, 'P0001', null, 'the production is not emptied');
select throws_ok($$update petro.production_loads set files = 0$$, 'P0001', null, 'no load is changed');
select throws_ok($$delete from petro.production_loads$$, 'P0001', null, 'no load is deleted');
select throws_ok($$truncate petro.production_loads cascade$$, 'P0001', null, 'the loads are not emptied');
select throws_ok($$delete from petro.production_load_wells$$, 'P0001', null,
                 'nor the wells a load looked for deleted');

-- Who reads the view.
select is(
  (select count(*)::int
   from unnest(array['public', 'anon', 'authenticated', 'service_role']) as r(name),
        unnest(array['petro.well_production_latest', 'petro.well_production_current',
                     'petro.well_production_unreadable', 'petro.production_load_wells']) as t(name),
        unnest(array['select', 'insert', 'update', 'delete']) as p(name)
   where has_table_privilege(r.name, t.name, p.name)),
  0,
  'the Supabase API roles hold nothing on the views or the wells looked for'
);
select ok(has_table_privilege('petro_api', 'petro.well_production_current', 'select')
          and not has_table_privilege('petro_api', 'petro.well_production_current', 'insert'),
          'petro_api reads the view and writes nothing through it');
select ok((select bool_and('security_invoker=true' = any(reloptions)) from pg_class
           where oid in ('petro.well_production_latest'::regclass, 'petro.well_production_current'::regclass,
                         'petro.well_production_unreadable'::regclass)),
          'the views read as their reader, so the table''s row level security applies');
select ok((select relrowsecurity from pg_class where oid = 'petro.production_load_wells'::regclass)
          and has_table_privilege('petro_api', 'petro.production_load_wells', 'select')
          and not has_table_privilege('petro_api', 'petro.production_load_wells', 'insert'),
          'the wells looked for: row level security on, petro_api reads and writes nothing');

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
select is(pg_temp.as_petro($$select count(*)::text from petro.well_production_current where uwi = '99/01-01-001-01W4/0'$$),
          '2', 'a member reads the current production');
select throws_ok(
  $$select pg_temp.as_petro('with d as (delete from petro.well_production returning 1) select count(*)::text from d')$$,
  '42501', null, 'a member deletes no production'
);

select is(pg_temp.as_petro($$select count(*)::text from petro.well_production_unreadable where uwi = '99/01-01-001-01W4/0'$$),
          '1', 'a member reads the months not known');

select pg_temp.be('', '', '', '');
select is(pg_temp.as_petro('select count(*)::text from petro.well_production_current'), '0',
          'without a member nothing is read through the view');
select is(pg_temp.as_petro('select count(*)::text from petro.well_production_unreadable')
          || pg_temp.as_petro('select count(*)::text from petro.production_load_wells'), '00',
          'nor the months not known, nor the wells looked for');
select pg_temp.be('', '', '', 'wells');
select is(pg_temp.as_petro('select count(*)::text from petro.well_production_current'), '0',
          'a job reads no production through the view');

select * from finish();
rollback;
