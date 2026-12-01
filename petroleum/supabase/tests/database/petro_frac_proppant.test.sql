-- A proppant left out makes the well's proppant unknown (F-360,
-- 20261223010000_petro_frac_proppant_unknown.sql). One transaction, rolled back. Synthetic wells only.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(16);

select ok((select petro.schema_version()) >= 34, 'the schema is at version 34 or later');
select col_is_null('petro', 'frac_wells', 'proppant_t', 'a first-completion proppant may be unknown');
select col_is_null('petro', 'frac_wells', 'upgrade_hint_t', 'its hint may be unknown with it');
select col_is_null('petro', 'frac_wells', 'refrac_proppant_t', 'a later proppant may be unknown');
select col_type_is('petro', 'frac_wells', 'proppant_unknown_components', 'smallint',
                   'the first completion''s components left out are counted');
select col_type_is('petro', 'frac_wells', 'refrac_unknown_components', 'smallint',
                   'the later fracs'' components left out are counted');

create function pg_temp.well(uwi text, proppant numeric, hint numeric, refrac numeric,
                             unknown int, refrac_unknown int) returns void
language sql as $fn$
  insert into petro.frac_wells (uwi, licence_number, first_frac_date, last_frac_date, fracs,
    water_m3, water_unknown_reports, proppant_t, upgrade_hint_t, refrac_proppant_t,
    proppant_unknown_components, refrac_unknown_components, suspect)
  values (uwi, '0999999', '2020-01-02', '2020-01-20', 1, 10, 0, proppant, hint, refrac, unknown,
    refrac_unknown, false)
$fn$;

select lives_ok($$select pg_temp.well('00/11-23-030-27W4/0', null, null, 5, 2, 0)$$,
                'a first completion unknown, with its components left out');
select lives_ok($$select pg_temp.well('00/11-23-030-27W4/2', 100, 10, null, 0, 1)$$,
                'later fracs unknown, the first completion known');
select lives_ok($$select pg_temp.well('00/11-23-030-27W4/3', 100, 0, 0, 0, 0)$$,
                'everything known');
select lives_ok($$select pg_temp.well('00/11-23-030-27W4/4', 100, 0, 0, null, null)$$,
                'a row as loaded before F-360');
select throws_ok($$select pg_temp.well('00/11-23-030-27W4/5', null, null, 0, 0, 0)$$,
                 '23514', null, 'an unknown total needs a component left out');
select throws_ok($$select pg_temp.well('00/11-23-030-27W4/5', 100, 0, 0, 1, 0)$$,
                 '23514', null, 'no total is given when a component was left out');
select throws_ok($$select pg_temp.well('00/11-23-030-27W4/5', 100, null, 0, 0, 0)$$,
                 '23514', null, 'the hint is known with the total');
select throws_ok($$select pg_temp.well('00/11-23-030-27W4/5', 100, 0, 0, 0, null)$$,
                 '23514', null, 'both counts or neither');
select throws_ok($$select pg_temp.well('00/11-23-030-27W4/5', null, null, 0, null, null)$$,
                 '23514', null, 'an unknown total always has its count');
select throws_ok($$select pg_temp.well('00/11-23-030-27W4/5', null, null, 0, -1, 0)$$,
                 '23514', null, 'the count is not negative');

select * from finish();
rollback;
