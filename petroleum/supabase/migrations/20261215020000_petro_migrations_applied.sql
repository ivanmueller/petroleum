set local lock_timeout = '20min';
select pg_advisory_xact_lock(732303230323);
-- F-329-2: the fingerprint of the applied migrations, for the Worker's twice-daily AER job.
--
-- A load compares every applied migration, as one fingerprint, before it prepares anything and
-- again under the load lock in each transaction that writes (F-323; docs/AI_WORKFLOW.md §11.6;
-- scripts/review-migration-lock.js, APPLIED_QUERY). The loader workflows read the history as
-- postgres. The Worker's job signs in as petro_api, which cannot read the migration history and
-- is not given it: this function answers the one fingerprint and nothing else. The count, the
-- order and the names of the migrations cannot be read from it, only that the history changed.
--
-- Its query is APPLIED_QUERY word for word (scripts/review-migration-lock.test.js holds the two
-- together). Owned by the role that runs the migrations, which owns the history. plpgsql, so the
-- table is looked up when the function is called. No table, no policy; petro.schema_version() is
-- not changed. Tests: tests/database/petro_migrations_applied.test.sql.
create function petro.migrations_applied()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return (select md5(coalesce(string_agg(version, ',' order by version), '')) from supabase_migrations.schema_migrations);
end
$$;

revoke all on function petro.migrations_applied() from public, anon, authenticated, service_role;
grant execute on function petro.migrations_applied() to petro_api;
