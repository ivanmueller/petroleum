set local lock_timeout = '20min';
select pg_advisory_xact_lock(732303230323);

-- F-333: a missing frac water volume stays unknown (AGENTS.md rule 6; the owner, 2026-11-30). Until
-- now the reader counted a report with no readable Total_Water_Volume as 0 m3, so a well's water
-- could show as 0, or as the subtotal of the reports that gave one, when it was not known.
--
-- From now on the "Load frac data" workflow writes, for each well event, the count of its reports
-- that gave no volume, and its water only when that count is 0. The rows already loaded are not
-- edited here: they are replaced whole by the next load. Until then their count is null, which the
-- Worker and the screen read as "not known which reports gave a volume".
--
-- No new table, no new grant: the column joins a table whose row level security, policies and
-- grants (petro_api reads, nothing more) are unchanged.

alter table petro.frac_wells alter column water_m3 drop not null;

-- Reports (of fracs) that gave no readable water volume. Null: loaded before F-333.
alter table petro.frac_wells add column water_unknown_reports smallint;

alter table petro.frac_wells add constraint frac_wells_water_unknown check (
  water_unknown_reports is null
  or (
    water_unknown_reports between 0 and fracs
    and (water_m3 is null) = (water_unknown_reports > 0)
  )
);

-- A loaded row before F-333 always has its water; only a count says why one is missing.
alter table petro.frac_wells add constraint frac_wells_water_known_or_counted check (
  water_m3 is not null or water_unknown_reports is not null
);

-- The Worker's frac route needs this version (FRAC_SCHEMA_VERSION).
create or replace function petro.schema_version()
returns integer
language sql
immutable
set search_path = ''
as $$
  select 33
$$;
