-- F-332 (20261218010000_petro_price_versions.sql): the royalty prices keep every version. Nothing
-- in the prices, their loads or the months each load kept can be changed or deleted; the current
-- view shows each series' month at its latest version and, when the latest load did not read it,
-- when the load that last did ran; members read it, petro_api writes nothing. One transaction,
-- rolled back. Synthetic prices only, in a year no load reaches.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(34);

select ok((select petro.schema_version()) >= 29, 'the schema is at version 29 or later');
select has_column('petro', 'reference_prices', 'load_id', 'each version names its load');
select col_is_pk('petro', 'reference_prices', array['series', 'month', 'load_id'],
                 'a series'' month has one version a load');
select has_column('petro', 'price_loads', 'versions_added', 'a load counts the versions it added');
select has_column('petro', 'price_loads', 'revised', 'and those that revised a price on show');
select has_column('petro', 'price_loads', 'kept', 'and the months on show it did not read');
select col_is_pk('petro', 'price_load_kept', array['load_id', 'series', 'month'],
                 'a load keeps a series'' month once');

-- Three loads of made-up prices. The first reads January and February; the second revises
-- January and cannot read February, which it keeps; the third reads January only, keeping
-- February again, as last read by the first.
insert into petro.price_loads (prices, first_month, last_month, versions_added, revised, kept)
values (2, '2999-01-01', '2999-02-01', 2, 0, 0);
create temp table first_load on commit drop as select max(id) as id from petro.price_loads;
insert into petro.reference_prices (series, month, price, unit, source_url, load_id)
values ('gas_reference', '2999-01-01', 1.11, '$/GJ', 'https://www.alberta.ca/example', (select id from first_load)),
       ('gas_reference', '2999-02-01', 2.22, '$/GJ', 'https://www.alberta.ca/example', (select id from first_load));
insert into petro.price_loads (prices, first_month, last_month, versions_added, revised, kept)
values (1, '2999-01-01', '2999-01-01', 1, 1, 1);
create temp table second_load on commit drop as select max(id) as id from petro.price_loads;
insert into petro.reference_prices (series, month, price, unit, source_url, load_id)
values ('gas_reference', '2999-01-01', 1.15, '$/GJ', 'https://www.alberta.ca/example', (select id from second_load));
insert into petro.price_load_kept (load_id, series, month, last_read_load_id)
values ((select id from second_load), 'gas_reference', '2999-02-01', (select id from first_load));

select is(
  (select string_agg(to_char(month, 'YYYY-MM') || '=' || price::text
                     || case when kept_from is null then '' else ' kept' end, ' ' order by month)
   from petro.reference_prices_current where series = 'gas_reference' and month >= '2999-01-01'),
  '2999-01=1.1500 2999-02=2.2200 kept',
  'the view shows each month''s latest version, and marks the month the latest load kept'
);
select is(
  (select kept_from from petro.reference_prices_current
   where series = 'gas_reference' and month = '2999-02-01'),
  (select loaded_at from petro.price_loads where id = (select id from first_load)),
  'a kept month says when the load that last read it ran'
);
select is(
  (select count(*)::int from petro.reference_prices where month >= '2999-01-01'),
  3, 'every earlier version stays'
);

insert into petro.price_loads (prices, first_month, last_month, versions_added, revised, kept)
values (1, '2999-01-01', '2999-01-01', 0, 0, 1);
create temp table third_load on commit drop as select max(id) as id from petro.price_loads;
insert into petro.price_load_kept (load_id, series, month, last_read_load_id)
values ((select id from third_load), 'gas_reference', '2999-02-01', (select id from first_load));
select is(
  (select string_agg(to_char(month, 'YYYY-MM') || coalesce(' ' || load_id::text, ''), ' ' order by month)
   from petro.reference_prices_current where series = 'gas_reference' and month >= '2999-01-01'
     and (kept_from is null or kept_from = (select loaded_at from petro.price_loads where id = (select id from first_load)))),
  '2999-01 ' || (select id from second_load)::text || ' 2999-02 ' || (select id from first_load)::text,
  'only the latest load''s kept months are marked, each with its own version'
);

select throws_ok(
  $$insert into petro.price_load_kept (load_id, series, month, last_read_load_id)
    values ((select id from first_load), 'gas_reference', '2999-03-01', (select id from third_load))$$,
  '23514', null, 'a kept month was last read by an earlier load'
);
select throws_ok(
  $$insert into petro.price_load_kept (load_id, series, month, last_read_load_id)
    values ((select id from third_load), 'gas_reference', '2999-03-01', -1)$$,
  '23503', null, 'by a load that exists'
);
select throws_ok(
  $$insert into petro.reference_prices (series, month, price, unit, source_url, load_id)
    values ('gas_reference', '2999-03-01', 1, '$/GJ', 'https://www.alberta.ca/x', -1)$$,
  '23503', null, 'a version names a load that exists'
);
select throws_ok(
  $$insert into petro.price_loads (prices, versions_added, revised) values (1, 1, 2)$$,
  '23514', null, 'a load revises no more prices than it added versions'
);

-- History is never changed or deleted, even by the owner of the tables.
select throws_ok($$update petro.reference_prices set price = 0$$, 'P0001', null,
                 'no price is changed');
select throws_ok($$delete from petro.reference_prices$$, 'P0001', null, 'no price is deleted');
select throws_ok($$truncate petro.reference_prices cascade$$, 'P0001', null, 'the prices are not emptied');
select throws_ok($$update petro.price_loads set prices = 0$$, 'P0001', null, 'no load is changed');
select throws_ok($$delete from petro.price_loads$$, 'P0001', null, 'no load is deleted');
select throws_ok($$truncate petro.price_loads cascade$$, 'P0001', null, 'the loads are not emptied');
select throws_ok($$delete from petro.price_load_kept$$, 'P0001', null,
                 'nor the months a load kept deleted');
select throws_ok($$truncate petro.price_load_kept$$, 'P0001', null, 'nor emptied');

-- Who reads the view and the months kept.
select is(
  (select count(*)::int
   from unnest(array['public', 'anon', 'authenticated', 'service_role']) as r(name),
        unnest(array['petro.reference_prices_current', 'petro.price_load_kept']) as t(name),
        unnest(array['select', 'insert', 'update', 'delete']) as p(name)
   where has_table_privilege(r.name, t.name, p.name)),
  0,
  'the Supabase API roles hold nothing on the view or the months kept'
);
select ok(has_table_privilege('petro_api', 'petro.reference_prices_current', 'select')
          and not has_table_privilege('petro_api', 'petro.reference_prices_current', 'insert'),
          'petro_api reads the view and writes nothing through it');
select ok((select 'security_invoker=true' = any(reloptions) from pg_class
           where oid = 'petro.reference_prices_current'::regclass),
          'the view reads as its reader, so the tables'' row level security applies');
select ok((select relrowsecurity from pg_class where oid = 'petro.price_load_kept'::regclass)
          and has_table_privilege('petro_api', 'petro.price_load_kept', 'select')
          and not has_table_privilege('petro_api', 'petro.price_load_kept', 'insert'),
          'the months kept: row level security on, petro_api reads and writes nothing');
select is(
  (select count(*)::int
   from unnest(array['public', 'anon', 'authenticated', 'service_role', 'petro_api']) as r(name)
   where has_function_privilege(r.name, 'petro.price_history_kept()', 'execute')),
  0, 'no API role runs the history''s trigger function'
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
select is(pg_temp.as_petro($$select count(*)::text from petro.reference_prices_current where month >= '2999-01-01'$$),
          '2', 'a member reads the current prices');
select is(pg_temp.as_petro($$select count(*)::text from petro.reference_prices_current where kept_from is not null and month >= '2999-01-01'$$),
          '1', 'and which were kept');
select throws_ok(
  $$select pg_temp.as_petro('with d as (delete from petro.price_load_kept returning 1) select count(*)::text from d')$$,
  '42501', null, 'a member deletes no kept month'
);

select pg_temp.be('', '', '', '');
select is(pg_temp.as_petro('select count(*)::text from petro.reference_prices_current'), '0',
          'without a member nothing is read through the view');
select is(pg_temp.as_petro('select count(*)::text from petro.price_load_kept'), '0',
          'nor the months kept');
select pg_temp.be('', '', '', 'wells');
select is(pg_temp.as_petro('select count(*)::text from petro.reference_prices_current'), '0',
          'a job reads no price through the view');

select * from finish();
rollback;
