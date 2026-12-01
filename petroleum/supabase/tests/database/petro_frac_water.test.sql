-- A missing frac water volume stays unknown (F-333, 20261222010000_petro_frac_water_unknown.sql).
-- One transaction, rolled back. Synthetic wells only.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(13);

select ok((select petro.schema_version()) >= 33, 'the schema is at version 33 or later');
select col_is_null('petro', 'frac_wells', 'water_m3', 'a water volume may be unknown');
select col_type_is('petro', 'frac_wells', 'water_unknown_reports', 'smallint',
                   'the reports with no volume are counted');
select col_is_null('petro', 'frac_wells', 'water_unknown_reports',
                   'a row loaded before F-333 has no count');

create function pg_temp.well(uwi text, fracs int, water numeric, unknown int) returns void
language sql as $fn$
  insert into petro.frac_wells (uwi, licence_number, first_frac_date, last_frac_date, fracs,
    water_m3, water_unknown_reports, proppant_t, upgrade_hint_t, refrac_proppant_t, suspect)
  values (uwi, '0999999', '2020-01-02', '2020-01-20', fracs, water, unknown, 0, 0, 0, false)
$fn$;

select lives_ok($$select pg_temp.well('00/11-23-030-27W4/0', 3, null, 2)$$,
                'unknown water with the reports that gave none');
select lives_ok($$select pg_temp.well('00/11-23-030-27W4/2', 2, 1500.5, 0)$$,
                'a known water, every report giving one');
select lives_ok($$select pg_temp.well('00/11-23-030-27W4/3', 1, 0, 0)$$,
                'a written 0 is a known 0');
select lives_ok($$select pg_temp.well('00/11-23-030-27W4/4', 1, 800, null)$$,
                'a row as loaded before F-333');
select throws_ok($$select pg_temp.well('00/11-23-030-27W4/5', 2, null, 0)$$,
                 '23514', null, 'unknown water needs a report that gave none');
select throws_ok($$select pg_temp.well('00/11-23-030-27W4/5', 2, 10, 1)$$,
                 '23514', null, 'no water is given when a report gave none');
select throws_ok($$select pg_temp.well('00/11-23-030-27W4/5', 2, null, 3)$$,
                 '23514', null, 'no more reports without water than reports');
select throws_ok($$select pg_temp.well('00/11-23-030-27W4/5', 2, null, -1)$$,
                 '23514', null, 'the count is not negative');
select throws_ok($$select pg_temp.well('00/11-23-030-27W4/5', 2, null, null)$$,
                 '23514', null, 'unknown water always has its count');

select * from finish();
rollback;
