set local lock_timeout = '20min';
select pg_advisory_xact_lock(732303230323);
-- F-331: Petrinex production keeps every month loaded and every version of it (AGENTS.md rule 8;
-- the owner, 2026-11-27: "keep every version"). Until now each load deleted the whole table and
-- wrote back only the window it read (the current production year and the four before it), so a
-- run after the year turned lost a year, and a month Petrinex revised lost its earlier figures.
--
-- From here a load only adds rows (scripts/load-petrinex.js), each a version of a well's month in
-- one of three states: 'read' (the file's figures, new or different from the current version),
-- 'left_file' (the file no longer has a line for it) or 'unreadable' (the file has a line for the
-- well that month that cannot be read, so the month is not known). Only 'read' carries figures.
-- Screens read petro.well_production_current (each well's month at its latest version, when that
-- version is 'read') and petro.well_production_unreadable (the months whose latest version is
-- 'unreadable', shown as not known, never as an older figure). Each load also records the wells
-- it looked for (petro.production_load_wells), so a well's history is known only over the windows
-- of the loads that looked for it. Nothing in these tables can be changed or deleted: the
-- triggers below refuse it for every role. Only a migration that says so, approved by the owner,
-- can take them off.
--
-- The rows already here were all written by the latest load (each load replaced the table whole;
-- the only change since, 20261213010000_petro_waterflood_removed.sql, deleted other wells' rows),
-- so they become versions of that load, and their wells the wells it looked for. A well that load
-- looked for and found no production for is not known to have been looked for: its history is
-- counted from the first load after this one. Tests: tests/database/petro_production_versions.test.sql.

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
  add column state text not null default 'read' check (state in ('read', 'left_file', 'unreadable'));

update petro.well_production
set load_id = (select max(id) from petro.production_loads);

alter table petro.well_production
  alter column load_id set not null,
  drop constraint well_production_pkey,
  add primary key (uwi, month, load_id),
  -- Only a version read from the file carries figures.
  add constraint well_production_unread_empty check (
    state = 'read'
    or (oil_m3 is null and gas_e3m3 is null and water_m3 is null and condensate_m3 is null
        and hours is null)
  );

-- What each load added (null for the loads before F-331): versions with new or changed figures,
-- versions saying a line left the file, and well-months whose line could not be read.
alter table petro.production_loads
  add column versions_added integer check (versions_added >= 0),
  add column withdrawn integer check (withdrawn >= 0),
  add column held integer check (held >= 0);

-- The wells each load looked for. Members read it, as the production.
create table petro.production_load_wells (
  load_id bigint not null references petro.production_loads (id),
  uwi text not null check (uwi ~ '^[0-9A-Z]{2}/[0-9]{2}-[0-9]{2}-[0-9]{3}-[0-9]{2}W[4-6]/[0-9A-Z]$'),
  primary key (load_id, uwi)
);
-- A well's loads, for its history.
create index production_load_wells_by_well on petro.production_load_wells (uwi, load_id);

insert into petro.production_load_wells (load_id, uwi)
select distinct load_id, uwi from petro.well_production;

alter table petro.production_load_wells enable row level security;
create policy production_load_wells_read on petro.production_load_wells
  for select to petro_api using ((select petro.st37_may_read()));
revoke all on petro.production_load_wells
  from public, anon, authenticated, service_role, petro_api;
grant select on petro.production_load_wells to petro_api;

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
create trigger production_load_wells_kept before update or delete on petro.production_load_wells
  for each row execute function petro.production_history_kept();
create trigger production_load_wells_not_truncated before truncate on petro.production_load_wells
  for each statement execute function petro.production_history_kept();

-- Each well's month at its latest version. security_invoker: the table's row level security
-- (members only) applies to whoever reads the views.
create view petro.well_production_latest
with (security_invoker = true)
as
select distinct on (uwi, month)
  uwi, month, oil_m3, gas_e3m3, water_m3, condensate_m3, hours, load_id, state
from petro.well_production
order by uwi, month, load_id desc;

-- The months known: the latest version, read from the file.
create view petro.well_production_current
with (security_invoker = true)
as
select uwi, month, oil_m3, gas_e3m3, water_m3, condensate_m3, hours, load_id
from petro.well_production_latest
where state = 'read';

-- The months not known: the latest version could not be read.
create view petro.well_production_unreadable
with (security_invoker = true)
as
select uwi, month, load_id
from petro.well_production_latest
where state = 'unreadable';

revoke all on petro.well_production_latest, petro.well_production_current,
  petro.well_production_unreadable
  from public, anon, authenticated, service_role, petro_api;
grant select on petro.well_production_latest, petro.well_production_current,
  petro.well_production_unreadable to petro_api;

-- The Worker's production routes read the view from this version (PRODUCTION_SCHEMA_VERSION).
create or replace function petro.schema_version()
returns integer
language sql
immutable
set search_path = ''
as $$
  select 27
$$;
