-- F-314: Supabase grants, by default, every function, table and sequence the postgres role
-- creates in the public schema to its API roles (anon, authenticated, service_role), so a later
-- migration that put something in public would be reachable through Supabase's Data API with the
-- publishable key. This removes those defaults for objects postgres creates in public from now on.
-- It changes no existing object and grants nothing. Application objects live in the app and petro
-- schemas, each with explicit grants; anything ever meant for public is granted explicitly.
-- (20261118230000_petro_schema_and_api_role.sql already removed the built-in default of execute
-- for PUBLIC on every new function.) Tests: tests/database/public_default_privileges.test.sql.
alter default privileges for role postgres in schema public
  revoke all on functions from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated, service_role;
