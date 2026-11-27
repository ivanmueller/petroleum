-- F-329-2: petro.migrations_applied(), the fingerprint of the applied migrations for the Worker's
-- AER job: what it answers, who may call it, and that petro_api still cannot read the history.
-- Runs in one transaction that is rolled back. All fixtures are synthetic.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(15);

select is(
  (select pg_get_userbyid(proowner) from pg_proc
   where oid = 'petro.migrations_applied()'::regprocedure),
  'postgres', 'owned by the role that runs the migrations');
select ok(
  (select prosecdef from pg_proc where oid = 'petro.migrations_applied()'::regprocedure),
  'security definer');
select is(
  (select proconfig from pg_proc where oid = 'petro.migrations_applied()'::regprocedure),
  array['search_path=""'], 'with an empty search path and no other setting');
select is(
  (select provolatile::text from pg_proc where oid = 'petro.migrations_applied()'::regprocedure),
  's', 'stable: it sees what was committed before the statement that calls it');

-- What it answers: the loaders' query, word for word (scripts/review-migration-lock.js).
select matches(petro.migrations_applied(), '^[0-9a-f]{32}$', 'one fingerprint, 32 hexadecimal characters');
select is(
  petro.migrations_applied(),
  (select md5(coalesce(string_agg(version, ',' order by version), '')) from supabase_migrations.schema_migrations),
  'the same as the loaders'' query, read as postgres');

create temporary table f329_before as select petro.migrations_applied() as applied;
insert into supabase_migrations.schema_migrations (version) values ('99990101000000');
select isnt(
  petro.migrations_applied(), (select applied from f329_before),
  'another migration in the history changes it');

-- Who may call it: petro_api and no API role of Supabase, by an ACL entry or effectively.
select ok(has_function_privilege('petro_api', 'petro.migrations_applied()', 'execute'),
  'petro_api may call it');
select ok(not has_function_privilege('anon', 'petro.migrations_applied()', 'execute'),
  'anon may not');
select ok(not has_function_privilege('authenticated', 'petro.migrations_applied()', 'execute'),
  'authenticated may not');
select ok(not has_function_privilege('service_role', 'petro.migrations_applied()', 'execute'),
  'service_role may not');
select is(
  (select count(*)::int
   from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
   where p.oid = 'petro.migrations_applied()'::regprocedure
     and a.grantee not in (p.proowner, (select oid from pg_roles where rolname = 'petro_api'))),
  0, 'no ACL entry for PUBLIC or any role but its owner and petro_api');

-- petro_api still cannot read the history itself (that it reads the fingerprint, signed in as
-- itself, is tried by the API's database tests: apps/api/src/aer-lists.db.test.ts).
select ok(not has_function_privilege('public', 'petro.migrations_applied()', 'execute'),
  'PUBLIC may not call it');
select ok(not has_schema_privilege('petro_api', 'supabase_migrations', 'usage'),
  'petro_api cannot use the schema of the migration history');
select ok(
  not has_table_privilege('petro_api', 'supabase_migrations.schema_migrations', 'select'),
  'petro_api cannot read the migration history');

select * from finish();
rollback;
