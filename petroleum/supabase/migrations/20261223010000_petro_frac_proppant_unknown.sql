set local lock_timeout = '20min';
select pg_advisory_xact_lock(732303230323);

-- F-360: a proppant left out makes the well's proppant unknown, like water (F-333; the owner,
-- 2026-12-01). Until now the reader left out a proppant line in a unit other than metric tonnes,
-- or whose amount could not be read, and the well's total was shown, and used by the royalty's C*,
-- as complete.
--
-- From now on the "Load frac data" workflow writes, for each well event, how many proppant
-- components of its first completion and of its later fracs were left out, and each total only
-- when none of it was. The rows already loaded are not edited here: they are replaced whole by the
-- next load. Until then their counts are null, which the Worker and the screen read as "not known
-- whether proppant was left out", so their totals are not used.
--
-- No new table, no new grant: the columns join a table whose row level security, policies and
-- grants (petro_api reads, nothing more) are unchanged.

alter table petro.frac_wells alter column proppant_t drop not null;
alter table petro.frac_wells alter column upgrade_hint_t drop not null;
alter table petro.frac_wells alter column refrac_proppant_t drop not null;

-- Components left out, of the first completion and of later fracs. Null: loaded before F-360.
alter table petro.frac_wells add column proppant_unknown_components smallint;
alter table petro.frac_wells add column refrac_unknown_components smallint;

alter table petro.frac_wells add constraint frac_wells_proppant_unknown check (
  (proppant_unknown_components is null) = (refrac_unknown_components is null)
  and (
    proppant_unknown_components is null
    or (
      proppant_unknown_components >= 0
      and refrac_unknown_components >= 0
      and (proppant_t is null) = (proppant_unknown_components > 0)
      and (refrac_proppant_t is null) = (refrac_unknown_components > 0)
    )
  )
);

-- The coated or ceramic hint is part of the first completion's total: known exactly with it.
alter table petro.frac_wells add constraint frac_wells_upgrade_hint_known check (
  (upgrade_hint_t is null) = (proppant_t is null)
);

-- A row loaded before F-360 always has its totals; only a count says why one is missing.
alter table petro.frac_wells add constraint frac_wells_proppant_known_or_counted check (
  (proppant_t is not null and refrac_proppant_t is not null)
  or proppant_unknown_components is not null
);

-- The Worker's frac route needs this version (FRAC_SCHEMA_VERSION).
create or replace function petro.schema_version()
returns integer
language sql
immutable
set search_path = ''
as $$
  select 34
$$;
