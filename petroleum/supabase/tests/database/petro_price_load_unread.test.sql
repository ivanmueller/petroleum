-- F-351 (20261221010000_petro_price_load_unread.sql): each price load records each file it did not
-- read, its kind, the months it is listed for and why. Only the province's addresses, the known
-- kinds and reasons, whole months in order, a month range unless the file covers none; one address
-- can be listed twice in a load. Nothing recorded can be changed or deleted; members read it,
-- petro_api writes nothing, a job and the signed out read nothing.
-- One transaction, rolled back. Made-up addresses only, in years no load reaches.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(25);

select ok((select petro.schema_version()) >= 32, 'the schema is at version 32 or later');
select col_is_pk('petro', 'price_load_unread', array['id'], 'each entry is its own row');

insert into petro.price_loads (prices, first_month, last_month, versions_added, revised, kept, sources_changed)
values (0, null, null, 0, 0, 0, 0);
create temp table the_load on commit drop as select max(id) as id from petro.price_loads;
create function pg_temp.url(file text) returns text language sql as $fn$
  select 'https://open.alberta.ca/dataset/x/resource/y/download/' || file
$fn$;
create function pg_temp.add(url text, kind text, first_month date, last_month date, reason text)
returns void language sql as $fn$
  insert into petro.price_load_unread (load_id, url, kind, first_month, last_month, reason)
  values ((select id from the_load), url, kind, first_month, last_month, reason)
$fn$;

select lives_ok($$select pg_temp.add(pg_temp.url('synthetic-2998-07.pdf'), 'sheet', '2998-07-01', '2998-07-01', 'scanned')$$,
                'a scanned sheet is recorded with its month');
select lives_ok($$select pg_temp.add('https://www.alberta.ca/synthetic-letter.pdf', 'letter', '2998-07-01', '2998-07-01', 'not-fetched')$$,
                'a letter not fetched');
select lives_ok($$select pg_temp.add('https://www.alberta.ca/synthetic-letter.pdf', 'letter', '2998-08-01', '2998-08-01', 'not-fetched')$$,
                'the same address for another month, in the same load (F-351-D1-02)');
select lives_ok($$select pg_temp.add('https://open.alberta.ca/api/3/action/package_show?id=synthetic-2998', 'sheet', '2998-01-01', '2998-12-01', 'not-fetched')$$,
                'a year''s listing not read covers its months');
select lives_ok($$select pg_temp.add(pg_temp.url('synthetic.pdf'), 'sheet', null, null, 'unlisted')$$,
                'a file that names no month covers none');

select throws_ok($$select pg_temp.add('https://example.com/x.pdf', 'sheet', '2998-07-01', '2998-07-01', 'scanned')$$,
                 '23514', null, 'only the province''s addresses');
select throws_ok($$select pg_temp.add(pg_temp.url(repeat('x', 2000)), 'sheet', '2998-07-01', '2998-07-01', 'scanned')$$,
                 '23514', null, 'an address of bounded length');
select throws_ok($$select pg_temp.add(pg_temp.url('x.pdf'), 'gas', '2998-07-01', '2998-07-01', 'scanned')$$,
                 '23514', null, 'only sheets and letters');
select throws_ok($$select pg_temp.add(pg_temp.url('x.pdf'), 'sheet', '2998-07-01', '2998-07-01', 'lost')$$,
                 '23514', null, 'only the known reasons');
select throws_ok($$select pg_temp.add(pg_temp.url('x.pdf'), 'sheet', '2998-08-01', '2998-07-01', 'scanned')$$,
                 '23514', null, 'months in order');
select throws_ok($$select pg_temp.add(pg_temp.url('x.pdf'), 'sheet', '2998-07-02', '2998-07-02', 'scanned')$$,
                 '23514', null, 'whole months');
select throws_ok($$select pg_temp.add(pg_temp.url('x.pdf'), 'sheet', '2998-07-01', null, 'scanned')$$,
                 '23514', null, 'both ends of the months, or neither');
select throws_ok($$select pg_temp.add(pg_temp.url('x.pdf'), 'sheet', null, null, 'scanned')$$,
                 '23514', null, 'only an unlisted file covers no month');
select throws_ok($$select pg_temp.add(pg_temp.url('x.pdf'), 'sheet', '2998-07-01', '2998-07-01', 'unlisted')$$,
                 '23514', null, 'an unlisted file covers no month');

select throws_ok($$update petro.price_load_unread set reason = 'no-prices'$$, 'P0001', null, 'no entry is changed');
select throws_ok($$delete from petro.price_load_unread$$, 'P0001', null, 'nor deleted');
select throws_ok($$truncate petro.price_load_unread$$, 'P0001', null, 'nor emptied');

-- Who reads what.
select is(
  (select count(*)::int
   from unnest(array['public', 'anon', 'authenticated', 'service_role']) as r(name),
        unnest(array['select', 'insert', 'update', 'delete']) as p(name)
   where has_table_privilege(r.name, 'petro.price_load_unread', p.name)),
  0, 'the Supabase API roles hold nothing on the unread files'
);
select ok((select relrowsecurity from pg_class where oid = 'petro.price_load_unread'::regclass)
          and has_table_privilege('petro_api', 'petro.price_load_unread', 'select')
          and not has_table_privilege('petro_api', 'petro.price_load_unread', 'insert')
          and not has_table_privilege('petro_api', 'petro.price_load_unread', 'update')
          and not has_table_privilege('petro_api', 'petro.price_load_unread', 'delete'),
          'row level security on; petro_api reads and writes nothing');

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
select is(pg_temp.as_petro($$select count(*)::text from petro.price_load_unread where load_id = (select max(id) from petro.price_loads)$$),
          '5', 'a member reads the unread files');
select throws_ok(
  $$select pg_temp.as_petro('with d as (insert into petro.price_load_unread (load_id, url, kind, reason) values (1, ''https://www.alberta.ca/x'', ''sheet'', ''unlisted'') returning 1) select count(*)::text from d')$$,
  '42501', null, 'a member writes no entry'
);

select pg_temp.be('', '', '', '');
select is(pg_temp.as_petro('select count(*)::text from petro.price_load_unread'), '0',
          'without a member nothing is read');
select pg_temp.be('', '', '', 'wells');
select is(pg_temp.as_petro('select count(*)::text from petro.price_load_unread'), '0',
          'a job reads no unread file');

select * from finish();
rollback;
