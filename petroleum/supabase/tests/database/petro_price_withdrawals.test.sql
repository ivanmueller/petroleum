-- F-355 (20261220010000_petro_price_withdrawals.sql): a price version filed under the wrong month is
-- withdrawn by a new record. The current view shows nothing for a month whose latest version is
-- withdrawn (no older version comes back); a newer version shows. The withdrawal function takes,
-- by rule, the versions on show from one named file, only when they are exactly the series
-- expected and each equals its series' price of the month the file is really for. Nothing recorded
-- can be changed or deleted; members read it, petro_api writes nothing and runs no function.
-- One transaction, rolled back. Synthetic prices only, in years no load reaches.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(36);

select ok((select petro.schema_version()) >= 31, 'the schema is at version 31 or later');
select col_is_pk('petro', 'price_withdrawals', array['series', 'month', 'load_id'],
                 'a version is withdrawn once');
select is(
  (select string_agg(attname, ',' order by attnum) from pg_attribute
   where attrelid = 'petro.reference_prices_current'::regclass and attnum > 0
     and not attisdropped),
  'series,month,price,unit,source_url,load_id,kept_from',
  'the view keeps its columns, in order'
);

create temp table six on commit drop as
select unnest(array['butanes_floor', 'butanes_reference', 'pentanes_plus_par',
                    'pentanes_plus_reference', 'propane_floor', 'propane_reference']) as series;
create function pg_temp.url(file text) returns text language sql as $fn$
  select 'https://open.alberta.ca/dataset/x/resource/y/download/' || file
$fn$;

-- One made-up load. 2998-11's six series from the file listed for it, each equal to 2999-11's from
-- that month's own file; 2998-11's gas from the gas page. 2997-11: five of the six and one other
-- series from its file, all equal to 2999-11's. 2996-11: the six, one of them different.
insert into petro.price_loads (prices, first_month, last_month, versions_added, revised, kept, sources_changed)
values (30, '2996-11-01', '2999-11-01', 30, 0, 0, 0);
create temp table first_load on commit drop as select max(id) as id from petro.price_loads;
insert into petro.reference_prices (series, month, price, unit, source_url, load_id)
select s.series, m.month::date, 1.25, '$/m3', pg_temp.url(m.file), (select id from first_load)
from six s,
     (values ('2998-11-01', 'synthetic-2998-11.pdf'), ('2999-11-01', 'synthetic-2999-11.pdf'),
             ('2996-11-01', 'synthetic-2996-11.pdf')) as m(month, file);
insert into petro.reference_prices (series, month, price, unit, source_url, load_id)
select s.series, '2997-11-01', 1.25, '$/m3', pg_temp.url('synthetic-2997-11.pdf'), (select id from first_load)
from six s where s.series <> 'propane_floor';
insert into petro.reference_prices (series, month, price, unit, source_url, load_id)
values
  ('ethane_reference', '2997-11-01', 1.25, '$/m3', pg_temp.url('synthetic-2997-11.pdf'), (select id from first_load)),
  ('ethane_reference', '2999-11-01', 1.25, '$/m3', pg_temp.url('synthetic-2999-11.pdf'), (select id from first_load)),
  ('gas_reference', '2998-11-01', 2.50, '$/GJ', 'https://www.alberta.ca/alberta-natural-gas-reference-price', (select id from first_load));
-- 2996-11: one of the six differs from 2999-11's (a version of the first load cannot be changed,
-- so the 2996-11 propane price was written apart, at another price).
insert into petro.price_loads (prices, first_month, last_month, versions_added, revised, kept, sources_changed)
values (1, '2996-11-01', '2996-11-01', 1, 1, 0, 0);
insert into petro.reference_prices (series, month, price, unit, source_url, load_id)
values ('propane_reference', '2996-11-01', 1.30, '$/m3', pg_temp.url('synthetic-2996-11.pdf'),
        (select max(id) from petro.price_loads));

create function pg_temp.withdraw(p_month text, p_file text, p_series text[] default null) returns integer
language sql as $fn$
  select petro.withdraw_misfiled_prices(p_month::date, '2999-11-01', p_file,
    coalesce(p_series, (select array_agg(s.series) from pg_temp.six s)), 'F-355 test')
$fn$;

-- The guards.
select throws_ok($$select petro.withdraw_misfiled_prices('2998-11-01', '2998-11-01', 'synthetic-2998-11.pdf', array['propane_reference'], 'x')$$,
                 'P0001', null, 'refused: the month and the month it is really for are one');
select throws_ok($$select petro.withdraw_misfiled_prices('2998-11-01', '2999-11-01', '../x.pdf', array['propane_reference'], 'x')$$,
                 'P0001', null, 'refused: a file name that is not a plain name');
select throws_ok($$select petro.withdraw_misfiled_prices('2998-11-01', '2999-11-01', 'synthetic-2998-11.pdf', '{}', 'x')$$,
                 'P0001', null, 'refused: no series expected');
select is(pg_temp.withdraw('2998-11-01', 'synthetic-none.pdf'), 0,
          'no version from that file: nothing withdrawn');
select throws_ok($$select pg_temp.withdraw('2997-11-01', 'synthetic-2997-11.pdf')$$,
                 'P0001', null, 'refused: five of the series expected and one other, though all equal');
select throws_ok($$select pg_temp.withdraw('2998-11-01', 'synthetic-2998-11.pdf', array['propane_reference', 'butanes_reference'])$$,
                 'P0001', null, 'refused: more series on show from the file than expected');
select throws_ok($$select pg_temp.withdraw('2996-11-01', 'synthetic-2996-11.pdf')$$,
                 'P0001', null, 'refused: one price differs from the month the file is for');
select is((select count(*)::int from petro.price_withdrawals where month >= '2996-01-01'), 0,
          'a refusal withdraws nothing');

select is(pg_temp.withdraw('2998-11-01', 'synthetic-2998-11.pdf'), 6, 'the six are withdrawn');
select is((select count(*)::int from petro.reference_prices_current where month = '2998-11-01'
           and series in (select series from six)), 0, 'and no longer on show');
select is((select series from petro.reference_prices_current where month = '2998-11-01'), 'gas_reference',
          'the month''s gas price, from another page, stays');
select is((select count(*)::int from petro.reference_prices_current where month = '2999-11-01'), 7,
          'the month the file is for is untouched');
select is((select count(*)::int from petro.reference_prices where month = '2998-11-01'), 7,
          'every version is still recorded');
select is(pg_temp.withdraw('2998-11-01', 'synthetic-2998-11.pdf'), 0,
          'run again, it finds nothing on show and withdraws nothing');

-- A newer version after a withdrawal shows, with its own address.
insert into petro.price_loads (prices, first_month, last_month, versions_added, revised, kept, sources_changed)
values (1, '2998-11-01', '2998-11-01', 1, 0, 0, 0);
create temp table later_load on commit drop as select max(id) as id from petro.price_loads;
insert into petro.reference_prices (series, month, price, unit, source_url, load_id)
values ('propane_reference', '2998-11-01', 1.10, '$/m3', pg_temp.url('synthetic-2998-11-new.pdf'), (select id from later_load));
select is(
  (select price::text || ' ' || source_url || ' ' || (kept_from is null)::text
   from petro.reference_prices_current where series = 'propane_reference' and month = '2998-11-01'),
  '1.1000 ' || pg_temp.url('synthetic-2998-11-new.pdf') || ' true',
  'a newer version after the withdrawal shows, with its own address'
);

-- A newer version withdrawn, after a source change and a month kept: nothing shows, not the older
-- version with the newer one's address or date (F-355-D1-03).
insert into petro.price_loads (prices, first_month, last_month, versions_added, revised, kept, sources_changed)
values (1, '2998-11-01', '2998-11-01', 0, 0, 0, 1);
insert into petro.price_source_changes (load_id, series, month, source_url)
values ((select max(id) from petro.price_loads), 'propane_reference', '2998-11-01', pg_temp.url('synthetic-moved.pdf'));
insert into petro.price_loads (prices, first_month, last_month, versions_added, revised, kept, sources_changed)
values (0, null, null, 0, 0, 1, 0);
insert into petro.price_load_kept (load_id, series, month, last_read_load_id)
values ((select max(id) from petro.price_loads), 'propane_reference', '2998-11-01', (select max(id) - 1 from petro.price_loads));
select is((select source_url from petro.reference_prices_current where series = 'propane_reference' and month = '2998-11-01'),
          pg_temp.url('synthetic-moved.pdf'), 'before: the newer version, at its moved address');
insert into petro.price_withdrawals (series, month, load_id, reason)
values ('propane_reference', '2998-11-01', (select id from later_load), 'F-355 test');
select is((select count(*)::int from petro.reference_prices_current where series = 'propane_reference' and month = '2998-11-01'),
          0, 'the newer version withdrawn: nothing shows, the older does not come back');

-- Two versions, only the newer withdrawn: the older stays eligible and still does not show
-- (F-355-R1-02). Two versions, only the older withdrawn: the newer shows.
insert into petro.price_loads (prices, first_month, last_month, versions_added, revised, kept, sources_changed)
values (2, '2998-11-01', '2999-11-01', 2, 2, 0, 0);
create temp table revising_load on commit drop as select max(id) as id from petro.price_loads;
insert into petro.reference_prices (series, month, price, unit, source_url, load_id)
values
  ('ethane_reference', '2999-11-01', 1.40, '$/m3', pg_temp.url('synthetic-2999-11-new.pdf'), (select id from revising_load)),
  ('gas_reference', '2998-11-01', 2.60, '$/GJ', 'https://www.alberta.ca/alberta-natural-gas-reference-price', (select id from revising_load));
insert into petro.price_withdrawals (series, month, load_id, reason)
values ('ethane_reference', '2999-11-01', (select id from revising_load), 'F-355 test');
select is((select count(*)::int from petro.price_withdrawals
           where series = 'ethane_reference' and month = '2999-11-01'), 1,
          'of two versions, only the newer is withdrawn');
select is((select count(*)::int from petro.reference_prices_current where series = 'ethane_reference' and month = '2999-11-01'),
          0, 'the newer withdrawn: nothing shows, though the older is not withdrawn');
insert into petro.price_withdrawals (series, month, load_id, reason)
values ('gas_reference', '2998-11-01', (select id from first_load), 'F-355 test');
select is((select price::text from petro.reference_prices_current where series = 'gas_reference' and month = '2998-11-01'),
          '2.6000', 'the older withdrawn: the newer shows');

select throws_ok($$insert into petro.price_withdrawals (series, month, load_id, reason) values ('gas_reference', '2998-11-01', -1, 'x')$$,
                 '23503', null, 'only a version that exists is withdrawn');
select throws_ok($$insert into petro.price_withdrawals (series, month, load_id, reason) values ('gas_reference', '2998-11-01', (select id from first_load), '')$$,
                 '23514', null, 'a withdrawal says why');
select throws_ok($$update petro.price_withdrawals set reason = 'y'$$, 'P0001', null, 'no withdrawal is changed');
select throws_ok($$delete from petro.price_withdrawals$$, 'P0001', null, 'nor deleted');
select throws_ok($$truncate petro.price_withdrawals$$, 'P0001', null, 'nor emptied');

-- Who reads and runs what.
select is(
  (select count(*)::int
   from unnest(array['public', 'anon', 'authenticated', 'service_role']) as r(name),
        unnest(array['select', 'insert', 'update', 'delete']) as p(name)
   where has_table_privilege(r.name, 'petro.price_withdrawals', p.name)),
  0, 'the Supabase API roles hold nothing on the withdrawals'
);
select ok((select relrowsecurity from pg_class where oid = 'petro.price_withdrawals'::regclass)
          and has_table_privilege('petro_api', 'petro.price_withdrawals', 'select')
          and not has_table_privilege('petro_api', 'petro.price_withdrawals', 'insert')
          and not has_table_privilege('petro_api', 'petro.price_withdrawals', 'update')
          and not has_table_privilege('petro_api', 'petro.price_withdrawals', 'delete'),
          'row level security on; petro_api reads and writes nothing');
select is(
  (select count(*)::int
   from unnest(array['public', 'anon', 'authenticated', 'service_role', 'petro_api']) as r(name)
   where has_function_privilege(r.name, 'petro.withdraw_misfiled_prices(date, date, text, text[], text)', 'execute')),
  0, 'no API role runs the withdrawal'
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
select is(pg_temp.as_petro($$select count(*)::text from petro.price_withdrawals where month >= '2996-01-01'$$),
          '9', 'a member reads the withdrawals');
select throws_ok(
  $$select pg_temp.as_petro('with d as (delete from petro.price_withdrawals returning 1) select count(*)::text from d')$$,
  '42501', null, 'a member deletes no withdrawal'
);
select throws_ok(
  $$select pg_temp.as_petro('select petro.withdraw_misfiled_prices(''2998-11-01'', ''2999-11-01'', ''x.pdf'', array[''x''], ''x'')::text')$$,
  '42501', null, 'a member runs no withdrawal'
);

select pg_temp.be('', '', '', '');
select is(pg_temp.as_petro('select count(*)::text from petro.price_withdrawals'), '0',
          'without a member nothing is read');
select pg_temp.be('', '', '', 'wells');
select is(pg_temp.as_petro('select count(*)::text from petro.price_withdrawals'), '0',
          'a job reads no withdrawal');

select * from finish();
rollback;
