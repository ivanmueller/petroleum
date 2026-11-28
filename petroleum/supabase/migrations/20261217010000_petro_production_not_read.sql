set local lock_timeout = '20min';
select pg_advisory_xact_lock(732303230323);
-- F-338: a line of Petrinex's file that cannot be read stops only its own well and month. Since
-- F-331 (20261216010000_petro_production_versions.sql) such a line stopped the whole load. From
-- here the load records that well's month as a version of its own, 'not_read' (no figures: the
-- check well_production_unread_empty already allows figures only on a 'read' version), and loads
-- the rest (scripts/load-petrinex.js). A later file that reads the line gives a 'read' version; a
-- later file without it gives a 'left_file' version. A month whose latest version is 'not_read' is
-- not known: petro.well_production_current leaves it out, and petro.well_production_not_read lists
-- it, so a reader that adds months up can leave it out too (the owner, 2026-11-28: a month not
-- known shows nothing). Each load records how many well-months it could not read. No row changes.
-- Tests: tests/database/petro_production_not_read.test.sql.

-- The state's check, by its definition: PostgreSQL named F-331's inline check; it is looked up, so
-- nothing but that one check is dropped.
do $$
declare
  found text[];
begin
  select array_agg(conname::text) into found
  from pg_constraint
  where conrelid = 'petro.well_production'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) like '%state%'
    and pg_get_constraintdef(oid) not like '%oil_m3%';
  if coalesce(array_length(found, 1), 0) <> 1 then
    raise exception 'Expected one check on petro.well_production.state, found %; nothing was changed.',
      coalesce(array_length(found, 1), 0);
  end if;
  execute format('alter table petro.well_production drop constraint %I', found[1]);
end
$$;

alter table petro.well_production
  add constraint well_production_state check (state in ('read', 'left_file', 'not_read'));

-- How many well-months each load could not read (null for the loads before F-338).
alter table petro.production_loads
  add column not_read integer check (not_read >= 0);

-- Each well's month whose latest version is 'not_read'. security_invoker: the table's row level
-- security (members only) applies to whoever reads the view.
create view petro.well_production_not_read
with (security_invoker = true)
as
select uwi, month, load_id
from (
  select distinct on (uwi, month) uwi, month, load_id, state
  from petro.well_production
  order by uwi, month, load_id desc
) latest
where state = 'not_read';

revoke all on petro.well_production_not_read
  from public, anon, authenticated, service_role, petro_api;
grant select on petro.well_production_not_read to petro_api;

-- The Worker's production routes and the Petrinex workflow need this version
-- (PRODUCTION_SCHEMA_VERSION).
create or replace function petro.schema_version()
returns integer
language sql
immutable
set search_path = ''
as $$
  select 28
$$;
