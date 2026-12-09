set local lock_timeout = '20min';
select pg_advisory_xact_lock(732303230323);

-- F-379-8: the geology tables keep every decimal the Alberta Geological Survey publishes (the
-- owner, 2026-12-09: "Widen them first (a migration)"). Read with the loader on the public files
-- of 2026-10-31 and Digital Dataset 2013-0003, the columns below would round what the Survey
-- gives: a third of the picks' depths are given to the centimetre (the column kept 0.1 m), and
-- the hydrogen and oxygen indices, the production index, the calculated reflectance, Tmax, S1 and
-- S2 are given with more decimals than their columns kept. A number with no precision or scale
-- keeps any decimal exactly; each column's range checks stay as they are. S3 and TOC fit today
-- and are widened with the rest, so that no measurement of the set rounds a later file's value.
-- Widening is exact for any value already stored. The loader writes each value as its exact text
-- (F-379-7), and runs only after this migration is in place.

alter table petro.formation_pick_wells alter column tvd_m type numeric[];

alter table petro.maturity_samples
  alter column s1 type numeric,
  alter column s2 type numeric,
  alter column s3 type numeric,
  alter column tmax_c type numeric,
  alter column toc_pct type numeric,
  alter column hydrogen_index type numeric,
  alter column oxygen_index type numeric,
  alter column production_index type numeric,
  alter column ro_calc_pct type numeric;

-- The geology loader writes only on this version (F-379-7: its SQL checks it under the load's
-- lock, so a load never runs against the columns that rounded).
create or replace function petro.schema_version()
returns integer
language sql
immutable
set search_path = ''
as $$
  select 36
$$;
