-- F-314: objects the migration role (postgres) creates in the public schema from now on are not
-- granted to Supabase's API roles (anon, authenticated, service_role) or to PUBLIC: not by an ACL
-- entry, not with a grant option, not effectively through a membership. Supabase grants them by
-- default; 20261215010000_public_default_privileges.sql removes that default.
-- Runs in one transaction that is rolled back. All fixtures are synthetic.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(16);

-- Made-up objects, created as the role that runs the migrations.
create function public.f314_function() returns int language sql as $$ select 1 $$;
create table public.f314_table (id int);
create sequence public.f314_sequence;

select is(
  (select pg_get_userbyid(proowner) from pg_proc where oid = 'public.f314_function()'::regprocedure),
  'postgres', 'the test function is created by postgres');
select is(
  (select pg_get_userbyid(relowner) from pg_class where oid = 'public.f314_table'::regclass),
  'postgres', 'the test table is created by postgres');
select is(
  (select pg_get_userbyid(relowner) from pg_class where oid = 'public.f314_sequence'::regclass),
  'postgres', 'the test sequence is created by postgres');

-- No ACL entry, of any privilege or grant option, for PUBLIC (grantee 0) or the API roles. A
-- missing ACL means the built-in default, which for a function includes PUBLIC.
create temporary view f314_api_grantees as
  select 0::oid as grantee
  union all
  select oid from pg_roles where rolname in ('anon', 'authenticated', 'service_role');

select is(
  (select count(*)::int
   from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
   where p.oid = 'public.f314_function()'::regprocedure
     and a.grantee in (select grantee from f314_api_grantees)),
  0, 'the new function grants nothing to PUBLIC, anon, authenticated or service_role');
select is(
  (select count(*)::int
   from pg_class c, aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
   where c.oid = 'public.f314_table'::regclass
     and a.grantee in (select grantee from f314_api_grantees)),
  0, 'the new table grants nothing to PUBLIC, anon, authenticated or service_role');
select is(
  (select count(*)::int
   from pg_class c, aclexplode(coalesce(c.relacl, acldefault('s', c.relowner))) a
   where c.oid = 'public.f314_sequence'::regclass
     and a.grantee in (select grantee from f314_api_grantees)),
  0, 'the new sequence grants nothing to PUBLIC, anon, authenticated or service_role');

-- Effective privileges, however held (directly, through PUBLIC or a membership). A list of
-- privileges is true when any one of them is held.
select ok(not has_function_privilege('anon', 'public.f314_function()', 'execute'),
  'anon cannot run the new function');
select ok(not has_function_privilege('authenticated', 'public.f314_function()', 'execute'),
  'authenticated cannot run the new function');
select ok(not has_function_privilege('service_role', 'public.f314_function()', 'execute'),
  'service_role cannot run the new function');
select ok(not has_table_privilege('anon', 'public.f314_table',
  'select, insert, update, delete, truncate, references, trigger'),
  'anon holds no privilege on the new table');
select ok(not has_table_privilege('authenticated', 'public.f314_table',
  'select, insert, update, delete, truncate, references, trigger'),
  'authenticated holds no privilege on the new table');
select ok(not has_table_privilege('service_role', 'public.f314_table',
  'select, insert, update, delete, truncate, references, trigger'),
  'service_role holds no privilege on the new table');
select ok(not has_sequence_privilege('anon', 'public.f314_sequence', 'usage, select, update'),
  'anon holds no privilege on the new sequence');
select ok(not has_sequence_privilege('authenticated', 'public.f314_sequence', 'usage, select, update'),
  'authenticated holds no privilege on the new sequence');
select ok(not has_sequence_privilege('service_role', 'public.f314_sequence', 'usage, select, update'),
  'service_role holds no privilege on the new sequence');

-- The cause itself: no default of postgres in public grants anything to the API roles.
select is(
  (select count(*)::int
   from pg_default_acl d, aclexplode(d.defaclacl) a
   where d.defaclrole = 'postgres'::regrole
     and d.defaclnamespace = 'public'::regnamespace
     and a.grantee in (select grantee from f314_api_grantees)),
  0, 'no default of postgres in public grants anything to PUBLIC or the API roles');

select * from finish();
rollback;
