set local lock_timeout = '20min';
select pg_advisory_xact_lock(732303230323);

-- F-432: a map layer added from another website is no longer asked for its terms (the owner,
-- 2026-12-03, after F-424: "All data and terms are approved to use for us"). A new layer has no
-- terms link and no terms note; a value given is still checked as before.
--
-- Nothing already recorded is edited: a layer added before keeps the terms it was added with,
-- and its history stays as it was (AGENTS.md rule 8). The Worker no longer writes or answers
-- either column.
alter table petro.map_layers
  alter column terms_url drop not null,
  alter column terms_note drop not null;

-- The Worker adds a layer without terms only on this version (MAP_LAYERS_SCHEMA_VERSION).
create or replace function petro.schema_version()
returns integer
language sql
immutable
set search_path = ''
as $$
  select 35
$$;
