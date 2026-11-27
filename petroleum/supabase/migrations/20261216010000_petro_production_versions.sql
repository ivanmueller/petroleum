set local lock_timeout = '20min';
select pg_advisory_xact_lock(732303230323);
-- F-331: Petrinex production keeps every month loaded and every version of it (AGENTS.md rule 8;
-- the owner, 2026-11-27: "keep every version"). Until now each load deleted the whole table and
-- wrote back only the window it read (the current production year and the four before it), so a
-- run after the year turned lost a year, and a month Petrinex revised lost its earlier figures.
--
-- From here a load only adds rows (scripts/load-petrinex.js): a version of a well's month when
-- the file's figures for it are new or differ from the current version, or a version that says
-- the file no longer has a line for it (in_file false, no figures). Screens read
-- petro.well_production_current: each well's month at its latest version, when that version is in
-- the file. Nothing in either table can be changed or deleted: the triggers below refuse it for
-- every role. Only a migration that says so, approved by the owner, can take them off.
--
-- The rows already here were all written by the latest load (each load replaced the table whole;
-- the only change since, 20261213010000_petro_waterflood_removed.sql, deleted other wells' rows),
-- so they become versions of that load. Tests: tests/database/petro_production_versions.test.sql.

do $$
begin
  if exists (select 1 from petro.well_production)
     and not exists (select 1 from petro.production_loads) then
    raise exception 'petro.well_production has rows but no load wrote them; nothing was changed.';
  end if;
end
$$;

alter table petro.well_production
  add column load_id bigint references petro.production_loads (id),
  add column in_file boolean not null default true;

update petro.well_production
set load_id = (select max(id) from petro.production_loads);

alter table petro.well_production
  alter column load_id set not null,
  drop constraint well_production_pkey,
  add primary key (uwi, month, load_id),
  -- A version that says the line left the file carries no figures.
  add constraint well_production_out_of_file_empty check (
    in_file
    or (oil_m3 is null and gas_e3m3 is null and water_m3 is null and condensate_m3 is null
        and hours is null)
  );

-- What each load added, and what it held back (null for the loads before F-331): versions with
-- new or changed figures, versions saying a line left the file, and well-months the load could not
-- read and so left at their current version.
alter table petro.production_loads
  add column versions_added integer check (versions_added >= 0),
  add column withdrawn integer check (withdrawn >= 0),
  add column held integer check (held >= 0);

create function petro.production_history_kept()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Production history is never changed or deleted (AGENTS.md rule 8): % on % refused.',
    tg_op, tg_table_name;
end
$$;

revoke all on function petro.production_history_kept() from public, anon, authenticated, service_role;

create trigger well_production_kept before update or delete on petro.well_production
  for each row execute function petro.production_history_kept();
create trigger well_production_not_truncated before truncate on petro.well_production
  for each statement execute function petro.production_history_kept();
create trigger production_loads_kept before update or delete on petro.production_loads
  for each row execute function petro.production_history_kept();
create trigger production_loads_not_truncated before truncate on petro.production_loads
  for each statement execute function petro.production_history_kept();

-- Each well's month at its latest version, when that version is in the file. security_invoker:
-- the table's row level security (members only) applies to whoever reads the view.
create view petro.well_production_current
with (security_invoker = true)
as
select uwi, month, oil_m3, gas_e3m3, water_m3, condensate_m3, hours, load_id
from (
  select distinct on (uwi, month) *
  from petro.well_production
  order by uwi, month, load_id desc
) latest
where in_file;

revoke all on petro.well_production_current
  from public, anon, authenticated, service_role, petro_api;
grant select on petro.well_production_current to petro_api;

-- The Worker's production routes read the view from this version (PRODUCTION_SCHEMA_VERSION).
create or replace function petro.schema_version()
returns integer
language sql
immutable
set search_path = ''
as $$
  select 27
$$;
