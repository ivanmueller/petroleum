-- F-332-4 (20261219010000_petro_price_sources.sql): a price's source is the file that last gave
-- it. A month read at the price on show from another address is recorded, not a new version; the
-- current view gives the address of the latest change after the version on show, else the
-- version's own. Nothing recorded can be changed or deleted; members read it, petro_api writes
-- nothing. One transaction, rolled back. Synthetic prices only, in a year no load reaches.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(22);

select ok((select petro.schema_version()) >= 30, 'the schema is at version 30 or later');
select col_is_pk('petro', 'price_source_changes', array['load_id', 'series', 'month'],
                 'a load records a series'' month''s address once');
select has_column('petro', 'price_loads', 'sources_changed',
                  'a load counts the addresses it changed');
select is(
  (select string_agg(attname, ',' order by attnum) from pg_attribute
   where attrelid = 'petro.reference_prices_current'::regclass and attnum > 0
     and not attisdropped),
  'series,month,price,unit,source_url,load_id,kept_from',
  'the view keeps F-332''s columns, in order'
);

-- Made-up loads. The first writes January at address a; the second reads it at the same price
-- from address b; the third keeps it (not read); the fourth revises it at address c.
insert into petro.price_loads (prices, first_month, last_month, versions_added, revised, kept, sources_changed)
values (1, '2999-01-01', '2999-01-01', 1, 0, 0, 0);
create temp table first_load on commit drop as select max(id) as id from petro.price_loads;
insert into petro.reference_prices (series, month, price, unit, source_url, load_id)
values ('gas_reference', '2999-01-01', 1.11, '$/GJ', 'https://www.alberta.ca/a', (select id from first_load));
select is(
  (select source_url from petro.reference_prices_current
   where series = 'gas_reference' and month = '2999-01-01'),
  'https://www.alberta.ca/a', 'with no change, the version''s own address'
);

insert into petro.price_loads (prices, first_month, last_month, versions_added, revised, kept, sources_changed)
values (1, '2999-01-01', '2999-01-01', 0, 0, 0, 1);
create temp table second_load on commit drop as select max(id) as id from petro.price_loads;
insert into petro.price_source_changes (load_id, series, month, source_url)
values ((select id from second_load), 'gas_reference', '2999-01-01', 'https://www.alberta.ca/b');
select is(
  (select source_url || ' ' || load_id::text || ' ' || price::text from petro.reference_prices_current
   where series = 'gas_reference' and month = '2999-01-01'),
  'https://www.alberta.ca/b ' || (select id from first_load)::text || ' 1.1100',
  'read again from another address: that address, the same version and price'
);

insert into petro.price_loads (prices, first_month, last_month, versions_added, revised, kept, sources_changed)
values (1, '2999-02-01', '2999-02-01', 0, 0, 1, 0);
create temp table third_load on commit drop as select max(id) as id from petro.price_loads;
insert into petro.price_load_kept (load_id, series, month, last_read_load_id)
values ((select id from third_load), 'gas_reference', '2999-01-01', (select id from second_load));
select is(
  (select source_url from petro.reference_prices_current
   where series = 'gas_reference' and month = '2999-01-01'),
  'https://www.alberta.ca/b', 'kept, it keeps the address it was last read from'
);
select is(
  (select kept_from from petro.reference_prices_current
   where series = 'gas_reference' and month = '2999-01-01'),
  (select loaded_at from petro.price_loads where id = (select id from second_load)),
  'beside the date of the load that read it there'
);

insert into petro.price_loads (prices, first_month, last_month, versions_added, revised, kept, sources_changed)
values (1, '2999-01-01', '2999-01-01', 1, 1, 0, 0);
create temp table fourth_load on commit drop as select max(id) as id from petro.price_loads;
insert into petro.reference_prices (series, month, price, unit, source_url, load_id)
values ('gas_reference', '2999-01-01', 1.15, '$/GJ', 'https://www.alberta.ca/c', (select id from fourth_load));
select is(
  (select source_url || ' ' || price::text from petro.reference_prices_current
   where series = 'gas_reference' and month = '2999-01-01'),
  'https://www.alberta.ca/c 1.1500',
  'a revision starts again from its own address; the older change no longer counts'
);

select throws_ok(
  $$insert into petro.price_source_changes (load_id, series, month, source_url)
    values ((select id from fourth_load), 'gas_reference', '2999-01-01', 'https://example.com/x')$$,
  '23514', null, 'an address only on the province''s sites'
);
select throws_ok(
  $$insert into petro.price_source_changes (load_id, series, month, source_url)
    values (-1, 'gas_reference', '2999-01-01', 'https://www.alberta.ca/x')$$,
  '23503', null, 'recorded by a load that exists'
);
select throws_ok(
  $$insert into petro.price_loads (prices, sources_changed) values (1, -1)$$,
  '23514', null, 'a load changes no fewer than no addresses'
);

-- Never changed or deleted, even by the owner of the tables.
select throws_ok($$update petro.price_source_changes set source_url = 'https://www.alberta.ca/z'$$,
                 'P0001', null, 'no address recorded is changed');
select throws_ok($$delete from petro.price_source_changes$$, 'P0001', null, 'nor deleted');
select throws_ok($$truncate petro.price_source_changes$$, 'P0001', null, 'nor emptied');

-- Who reads it.
select is(
  (select count(*)::int
   from unnest(array['public', 'anon', 'authenticated', 'service_role']) as r(name),
        unnest(array['petro.reference_prices_current', 'petro.price_source_changes']) as t(name),
        unnest(array['select', 'insert', 'update', 'delete']) as p(name)
   where has_table_privilege(r.name, t.name, p.name)),
  0,
  'the Supabase API roles hold nothing on the view or the addresses recorded'
);
select ok((select relrowsecurity from pg_class where oid = 'petro.price_source_changes'::regclass)
          and has_table_privilege('petro_api', 'petro.price_source_changes', 'select')
          and not has_table_privilege('petro_api', 'petro.price_source_changes', 'insert'),
          'the addresses recorded: row level security on, petro_api reads and writes nothing');
select ok((select 'security_invoker=true' = any(reloptions) from pg_class
           where oid = 'petro.reference_prices_current'::regclass),
          'the view still reads as its reader');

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
select is(pg_temp.as_petro($$select count(*)::text from petro.price_source_changes where month >= '2999-01-01'$$),
          '1', 'a member reads the addresses recorded');
select throws_ok(
  $$select pg_temp.as_petro('with d as (delete from petro.price_source_changes returning 1) select count(*)::text from d')$$,
  '42501', null, 'a member deletes none'
);

select pg_temp.be('', '', '', '');
select is(pg_temp.as_petro('select count(*)::text from petro.price_source_changes'), '0',
          'without a member nothing is read');
select pg_temp.be('', '', '', 'wells');
select is(pg_temp.as_petro('select count(*)::text from petro.price_source_changes'), '0',
          'a job reads none');

select * from finish();
rollback;
