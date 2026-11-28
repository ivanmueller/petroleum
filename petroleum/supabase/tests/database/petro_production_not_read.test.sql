-- F-338 (20261217010000_petro_production_not_read.sql): a well's month Petrinex's file could not be
-- read is a version of its own, 'not_read', with no figures. The current view leaves it out; the
-- not-read view lists it while it is the latest version; members read it, petro_api writes
-- nothing. One transaction, rolled back. Synthetic data only.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(19);

select ok((select petro.schema_version()) >= 28, 'the schema is at version 28 or later');
select has_column('petro', 'production_loads', 'not_read', 'a load counts the well-months it could not read');
select is(
  (select count(*)::int from pg_constraint
   where conrelid = 'petro.well_production'::regclass and contype = 'c'
     and pg_get_constraintdef(oid) like '%state%' and pg_get_constraintdef(oid) not like '%oil_m3%'),
  1, 'one check on the state'
);

-- Made-up loads: the first reads January and February; the second cannot read January and reads
-- February again; the third reads February's line no more (left the file) and still cannot read
-- January; then a fourth reads January again.
insert into petro.production_loads (source_url, formation, first_month, last_month, files, wells, well_months, versions_added, withdrawn, not_read)
values ('https://www.petrinex.gov.ab.ca/publicdata/API/Files/AB/Vol/', 'duvernay', '2022-01-01', '2022-02-01', 2, 1, 2, 2, 0, 0);
create temp table load1 on commit drop as select max(id) as id from petro.production_loads;
insert into petro.well_production (uwi, month, oil_m3, hours, load_id, state)
values ('99/01-01-001-01W4/0', '2022-01-01', 100, 700, (select id from load1), 'read'),
       ('99/01-01-001-01W4/0', '2022-02-01', 90, 600, (select id from load1), 'read');

insert into petro.production_loads (source_url, formation, first_month, last_month, files, wells, well_months, versions_added, withdrawn, not_read)
values ('https://www.petrinex.gov.ab.ca/publicdata/API/Files/AB/Vol/', 'duvernay', '2022-01-01', '2022-02-01', 2, 1, 1, 0, 0, 1);
create temp table load2 on commit drop as select max(id) as id from petro.production_loads;
insert into petro.well_production (uwi, month, load_id, state)
values ('99/01-01-001-01W4/0', '2022-01-01', (select id from load2), 'not_read');

select is(
  (select string_agg(to_char(month, 'YYYY-MM'), ' ' order by month)
   from petro.well_production_current where uwi = '99/01-01-001-01W4/0'),
  '2022-02', 'the current view leaves out a month not read, never showing its older figure'
);
select is(
  (select string_agg(to_char(month, 'YYYY-MM'), ' ' order by month)
   from petro.well_production_not_read where uwi = '99/01-01-001-01W4/0'),
  '2022-01', 'the not-read view lists it'
);

insert into petro.production_loads (source_url, formation, first_month, last_month, files, wells, well_months, versions_added, withdrawn, not_read)
values ('https://www.petrinex.gov.ab.ca/publicdata/API/Files/AB/Vol/', 'duvernay', '2022-01-01', '2022-02-01', 2, 1, 1, 0, 1, 1);
create temp table load3 on commit drop as select max(id) as id from petro.production_loads;
insert into petro.well_production (uwi, month, load_id, state)
values ('99/01-01-001-01W4/0', '2022-02-01', (select id from load3), 'left_file');

insert into petro.production_loads (source_url, formation, first_month, last_month, files, wells, well_months, versions_added, withdrawn, not_read)
values ('https://www.petrinex.gov.ab.ca/publicdata/API/Files/AB/Vol/', 'duvernay', '2022-01-01', '2022-02-01', 2, 1, 1, 1, 0, 0);
create temp table load4 on commit drop as select max(id) as id from petro.production_loads;
insert into petro.well_production (uwi, month, oil_m3, hours, load_id, state)
values ('99/01-01-001-01W4/0', '2022-01-01', 101, 700, (select id from load4), 'read');

select is(
  (select count(*)::int from petro.well_production_not_read where uwi = '99/01-01-001-01W4/0'),
  0, 'a month read again is not listed as not read'
);
select is(
  (select string_agg(to_char(month, 'YYYY-MM') || '=' || oil_m3::text, ' ' order by month)
   from petro.well_production_current where uwi = '99/01-01-001-01W4/0'),
  '2022-01=101.000', 'it shows its new figure, and a month gone from the file stays out'
);
select is(
  (select count(*)::int from petro.well_production where uwi = '99/01-01-001-01W4/0'),
  5, 'every version stays'
);

select throws_ok(
  $$insert into petro.well_production (uwi, month, oil_m3, load_id, state)
    values ('99/01-01-001-01W4/0', '2022-03-01', 1, (select id from load4), 'not_read')$$,
  '23514', null, 'a version not read carries no figures'
);
select throws_ok(
  $$insert into petro.well_production (uwi, month, load_id, state)
    values ('99/01-01-001-01W4/0', '2022-03-01', (select id from load4), 'guessed')$$,
  '23514', null, 'a version is read, gone from the file, or not read'
);
select throws_ok(
  $$insert into petro.production_loads (source_url, formation, first_month, last_month, files, wells, well_months, not_read)
    values ('https://www.petrinex.gov.ab.ca/publicdata/API/Files/AB/Vol/', 'duvernay', '2022-01-01', '2022-02-01', 2, 1, 1, -1)$$,
  '23514', null, 'a load counts no fewer than none not read'
);
select throws_ok($$update petro.well_production set state = 'read'$$, 'P0001', null,
                 'a version not read is never changed');
select throws_ok($$delete from petro.well_production where state = 'not_read'$$, 'P0001', null,
                 'nor deleted');

-- Who reads the view.
select is(
  (select count(*)::int
   from unnest(array['public', 'anon', 'authenticated', 'service_role']) as r(name),
        unnest(array['select', 'insert', 'update', 'delete']) as p(name)
   where has_table_privilege(r.name, 'petro.well_production_not_read', p.name)),
  0, 'the Supabase API roles hold nothing on the not-read view'
);
select ok(has_table_privilege('petro_api', 'petro.well_production_not_read', 'select')
          and not has_table_privilege('petro_api', 'petro.well_production_not_read', 'insert'),
          'petro_api reads the not-read view and writes nothing through it');
select ok((select 'security_invoker=true' = any(reloptions) from pg_class
           where oid = 'petro.well_production_not_read'::regclass),
          'the view reads as its reader, so the table''s row level security applies');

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

-- A second made-up well, not read in the latest load, for the readers below.
insert into petro.well_production (uwi, month, load_id, state)
values ('99/02-01-001-01W4/0', '2022-01-01', (select id from load4), 'not_read');

select pg_temp.be('00000000-0000-4000-8000-0000000000a1',
                  '00000000-0000-4000-8000-0000000000b1', 'viewer', '');
select is(pg_temp.as_petro($$select count(*)::text from petro.well_production_not_read where uwi like '99/%'$$),
          '1', 'a member reads the months not read');

select pg_temp.be('', '', '', '');
select is(pg_temp.as_petro('select count(*)::text from petro.well_production_not_read'), '0',
          'without a member nothing is read through the not-read view');
select pg_temp.be('', '', '', 'wells');
select is(pg_temp.as_petro('select count(*)::text from petro.well_production_not_read'), '0',
          'a job reads nothing through it');

select * from finish();
rollback;
