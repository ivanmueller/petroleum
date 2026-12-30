set local lock_timeout = '20min';
select pg_advisory_xact_lock(732303230323);
-- What each restriction of a Crown land sale's notice means, and which of the land it covers
-- (F-555; the owner, 2026-12-30: "Load the restriction meanings before page 6"). Until now
-- only the codes were kept (20261128010000_petro_land_sale_details.sql). From the same public
-- files as the parcels: the notice's addenda, which give each code its words, one line on the
-- surface ("SURFACE ACCESS IS NOT PERMITTED"), and the land it covers, contract by contract.
-- The people the addenda name as contacts are never loaded.
--
-- Written by the manual "Load land sales" workflow, as the rest of the copy; the Worker only
-- reads (petro_api has select and nothing else). Empty until that workflow has run once more:
-- `conditions` is then null for a parcel that has restrictions, which reads "not loaded yet".

-- The words, once for each sale: a code's words change over the years.
create table petro.land_sale_conditions (
  sale_date date not null,
  code text not null check (code ~ '^[A-Z0-9]{2,12}$'),
  says text not null check (char_length(says) between 1 and 8000),
  -- The line on the surface as published; null when the notice gives none.
  access text check (char_length(access) between 1 and 200),
  primary key (sale_date, code)
);
alter table petro.land_sale_conditions enable row level security;
create policy land_sale_conditions_read on petro.land_sale_conditions
  for select to petro_api using ((select petro.st37_may_read()));
revoke all on petro.land_sale_conditions
  from public, anon, authenticated, service_role, petro_api;
grant select on petro.land_sale_conditions to petro_api;

alter table petro.land_sale_parcels
  -- One entry a code, in the notice's order: {"code": "SHA010301", "all": true} when it covers
  -- the parcel's land whole, else {"code", "land": [...], "part": [...]}, the land keys it covers
  -- whole and those it covers only a portion of; the code alone when the notice explains nothing.
  add column conditions jsonb
    check (
      jsonb_typeof(conditions) = 'array'
      and jsonb_array_length(conditions) between 1 and 60
      and not jsonb_path_exists(conditions, '$[*] ? (@.type() != "object")')
      and char_length(conditions::text) <= 200000
    ),
  -- The land with no surface access, as whole numbers like the parcel's own shape. Only land
  -- the notice closes whole: a portion has no outline in it.
  add column closed_path integer[]
    check (array_ndims(closed_path) = 1 and cardinality(closed_path) >= 6
           and cardinality(closed_path) % 2 = 0),
  add column closed_rings integer[]
    check (cardinality(closed_rings) = 0 or array_ndims(closed_rings) = 1),
  -- Whether that shape is all of it, exactly. Null when no land of it is closed.
  add column closed_whole boolean,
  add constraint land_sale_parcels_closed_shape
    check ((closed_path is null) = (closed_rings is null)
           and (closed_path is null or closed_whole is not null));

-- The Worker's conditions route needs this version (LAND_SALE_CONDITIONS_SCHEMA_VERSION).
create or replace function petro.schema_version()
returns integer
language sql
immutable
set search_path = ''
as $$
  select 37
$$;
