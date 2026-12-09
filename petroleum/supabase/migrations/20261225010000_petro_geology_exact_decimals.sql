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

-- A number with no precision also takes Infinity, which a declared precision refused, and NaN,
-- which it took: the seven measurements without a range of their own are held to finite numbers
-- (tvd_m, Tmax and TOC keep theirs). NaN sorts above Infinity, so the same check refuses it. The
-- check is validated against rows already stored: the loader never wrote NaN (it writes decimal
-- text only) and geology has never been loaded here, but should a row hold one, this migration
-- fails whole and changes nothing, for that row to be put right from the Survey's file first.
alter table petro.maturity_samples
  add constraint maturity_samples_finite check (
    (s1 is null or (s1 > '-Infinity' and s1 < 'Infinity'))
    and (s2 is null or (s2 > '-Infinity' and s2 < 'Infinity'))
    and (s3 is null or (s3 > '-Infinity' and s3 < 'Infinity'))
    and (hydrogen_index is null or (hydrogen_index > '-Infinity' and hydrogen_index < 'Infinity'))
    and (oxygen_index is null or (oxygen_index > '-Infinity' and oxygen_index < 'Infinity'))
    and (production_index is null or (production_index > '-Infinity' and production_index < 'Infinity'))
    and (ro_calc_pct is null or (ro_calc_pct > '-Infinity' and ro_calc_pct < 'Infinity'))
  );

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
