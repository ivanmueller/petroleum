set local lock_timeout = '20min';
select pg_advisory_xact_lock(732303230323);
-- The ground around the parcels on offer (F-557-5; the owner, 2026-12-31): the province's mapped
-- roads, the First Nations reserves of all of Alberta, and what a satellite picture shows, with the
-- picture: the cleared sites (well pads and the like) and the roads no map has. Read from the picture by
-- scripts/ground-picture.js: a finding, never a survey, and shown with the picture's day.
--
-- Written by the manual "Load roads and well pads" workflow, which replaces the whole copy in one
-- transaction under the shared size guard; the Worker only reads (petro_api has select and nothing
-- else). Empty until that workflow has run once.

create table petro.ground_loads (
  id bigint generated always as identity primary key,
  loaded_at timestamptz not null default now(),
  -- How many parcels on offer it was loaded around.
  parcels integer not null check (parcels > 0),
  -- The day of the regulator's list of wells the sites were compared with; null when undated.
  wells_date date
);

-- The land read: squares of the map at zoom 13, with the picture of each.
create table petro.ground_squares (
  x integer not null check (x between 0 and 8191),
  y integer not null check (y between 0 and 8191),
  -- The picture's day; null when no clear picture was found, so that nothing was read here.
  seen date,
  -- The share of the square that could be read: not farmland, cloud or shadow.
  read_share numeric(3, 2) not null check (read_share between 0 and 1),
  picture bytea check (octet_length(picture) between 100 and 200000),
  primary key (x, y),
  check ((seen is null) = (picture is null)),
  check (seen is not null or read_share = 0)
);
-- A JPEG is compressed already.
alter table petro.ground_squares alter column picture set storage external;

create table petro.ground_roads (
  id bigint generated always as identity primary key,
  -- On the province's map, or seen on the picture and on no map.
  source text not null check (source in ('map', 'picture')),
  kind text check (kind in ('paved', 'gravel', 'trail')),
  -- The day the province last drew it (null when it gives none), or the picture's day.
  seen date,
  bounds box not null,
  -- As petro.pipelines keeps a line: hundred-thousandths of a degree, and where a part starts.
  path integer[] not null
    check (array_ndims(path) = 1 and cardinality(path) >= 4 and cardinality(path) % 2 = 0),
  breaks integer[] not null default '{}'
    check (cardinality(breaks) = 0 or array_ndims(breaks) = 1),
  -- What a picture shows is a road, not its kind.
  check ((source = 'map') = (kind is not null)),
  check (source = 'map' or seen is not null)
);
create index ground_roads_by_place on petro.ground_roads using gist (bounds);

create table petro.ground_sites (
  id bigint generated always as identity primary key,
  seen date not null,
  at point not null,
  bounds box not null,
  hectares numeric(4, 1) not null check (hectares > 0),
  -- The regulator's wells listed on it; 0 when none is.
  wells integer not null check (wells >= 0)
);
create index ground_sites_by_place on petro.ground_sites using gist (bounds);

create table petro.reserves (
  id bigint generated always as identity primary key,
  -- The reserve's number; one reserve can be several pieces of land.
  code text not null check (code ~ '^[0-9A-Z]{1,12}$'),
  name text not null check (char_length(name) between 1 and 120),
  -- The First Nation it is set aside for, as the province writes it.
  nation text not null check (char_length(nation) between 1 and 200),
  bounds box not null,
  path integer[] not null
    check (array_ndims(path) = 1 and cardinality(path) >= 6 and cardinality(path) % 2 = 0),
  rings integer[] not null default '{}'
    check (cardinality(rings) = 0 or array_ndims(rings) = 1)
);
create index reserves_by_place on petro.reserves using gist (bounds);

alter table petro.ground_loads enable row level security;
alter table petro.ground_squares enable row level security;
alter table petro.ground_roads enable row level security;
alter table petro.ground_sites enable row level security;
alter table petro.reserves enable row level security;

-- Members the Worker named read, as they read the wells (petro.st37_may_read).
create policy ground_loads_read on petro.ground_loads
  for select to petro_api using ((select petro.st37_may_read()));
create policy ground_squares_read on petro.ground_squares
  for select to petro_api using ((select petro.st37_may_read()));
create policy ground_roads_read on petro.ground_roads
  for select to petro_api using ((select petro.st37_may_read()));
create policy ground_sites_read on petro.ground_sites
  for select to petro_api using ((select petro.st37_may_read()));
create policy reserves_read on petro.reserves
  for select to petro_api using ((select petro.st37_may_read()));

revoke all on petro.ground_loads, petro.ground_squares, petro.ground_roads, petro.ground_sites,
  petro.reserves from public, anon, authenticated, service_role, petro_api;
grant select on petro.ground_loads, petro.ground_squares, petro.ground_roads, petro.ground_sites,
  petro.reserves to petro_api;

-- The Worker's ground routes need this version (GROUND_SCHEMA_VERSION).
create or replace function petro.schema_version()
returns integer
language sql
immutable
set search_path = ''
as $$
  select 38
$$;
