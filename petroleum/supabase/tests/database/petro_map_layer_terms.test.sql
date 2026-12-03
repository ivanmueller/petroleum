-- F-432 (20261224010000_petro_map_layer_terms_optional.sql): a map layer is added without terms;
-- who may add one is unchanged, and terms given are still checked. Runs in one transaction that
-- is rolled back. All fixtures are synthetic.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(9);

select ok((select petro.schema_version()) >= 35, 'the schema is at version 35 or later');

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

create function pg_temp.be(usr text, org text, member_role text) returns void
language sql as $fn$
  select set_config('petro.user_id', usr, true),
         set_config('petro.organization_id', org, true),
         set_config('petro.member_role', member_role, true),
         set_config('petro.request_id', 'test-request', true);
$fn$;

-- insert ... returning id, as text, with no terms.
create function pg_temp.adding(org text, usr text, layer_name text) returns text
language sql as $fn$
  select format(
    'insert into petro.map_layers (organization_id, name, kind, source_url, source_name,
       colour, created_by, updated_by)
     values (%L, %L, ''arcgis_features'',
       ''https://services.example.com/rest/services/Land/MapServer/8'', ''Synthetic publisher'',
       ''#2f6baa'', %L, %L)
     returning id::text',
    org, layer_name, usr, usr)
$fn$;

\set user_a '00000000-0000-4000-8000-0000000000a1'
\set user_b '00000000-0000-4000-8000-0000000000a2'
\set org_a '00000000-0000-4000-8000-0000000000b1'
\set org_b '00000000-0000-4000-8000-0000000000b2'

-- An admin adds a layer without terms; it has none.
select pg_temp.be(:'user_a', :'org_a', 'org_admin');
create temp table added (id text);
grant select on added to petro_api;
insert into added select pg_temp.as_petro(pg_temp.adding(:'org_a', :'user_a', 'No terms'));
select is(
  (select coalesce(terms_url, 'none') || ', ' || coalesce(terms_note, 'none')
   from petro.map_layers where id = (select id::uuid from added)),
  'none, none', 'an admin adds a layer without terms, and it has none'
);

-- The denials stand without terms.
select throws_ok(
  format('select pg_temp.as_petro(%L)', pg_temp.adding(:'org_b', :'user_a', 'Elsewhere')),
  '42501', null, 'an admin adds no layer to another organization'
);
select pg_temp.be(:'user_b', :'org_a', 'viewer');
select throws_ok(
  format('select pg_temp.as_petro(%L)', pg_temp.adding(:'org_a', :'user_b', 'By a viewer')),
  '42501', null, 'a viewer adds no layer'
);
select pg_temp.be('', :'org_a', 'org_admin');
select throws_ok(
  format('select pg_temp.as_petro(%L)', pg_temp.adding(:'org_a', :'user_a', 'Signed out')),
  '42501', null, 'no one signed out adds a layer'
);
reset role;

-- Terms given are checked as before (as the table's owner, so only the constraints answer).
create function pg_temp.with_terms(terms_url text, terms_note text) returns text
language sql as $fn$
  select format(
    'insert into petro.map_layers (organization_id, name, kind, source_url, source_name,
       terms_url, terms_note, colour, created_by, updated_by)
     values (''00000000-0000-4000-8000-0000000000b2'', ''Checked'', ''arcgis_features'',
       ''https://services.example.com/rest/services/Land/MapServer/8'', ''Synthetic publisher'',
       %L, %L, ''#2f6baa'',
       ''00000000-0000-4000-8000-0000000000a1'', ''00000000-0000-4000-8000-0000000000a1'')',
    terms_url, terms_note)
$fn$;
select lives_ok(pg_temp.with_terms('https://example.com/terms', 'Open licence.'),
  'a layer may still be added with its terms');
select throws_ok(pg_temp.with_terms('not a web address', 'Open licence.'), '23514', null,
  'a terms link given is still a web address');
select throws_ok(pg_temp.with_terms(null, ' padded '), '23514', null,
  'a terms note given is still trimmed');
select throws_ok(pg_temp.with_terms(null, ''), '23514', null,
  'a terms note given is not blank');

select * from finish();
rollback;
