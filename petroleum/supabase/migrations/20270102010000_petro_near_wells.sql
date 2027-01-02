set local lock_timeout = '20min';
select pg_advisory_xact_lock(732303230323);
-- The wells around the parcels on sale, whatever their zone, and the pools a commingled pool brings
-- together (F-569-3; the owner, 2027-01-02). Only the places to keep them: the "Load ST37 wells"
-- workflow fills them from F-569-4 on, and nothing reads them before F-569-5.

-- Whether a list of pools can be kept: one row of names, each once, none empty or over 60 characters.
create function petro.pool_members_ok(members text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select array_ndims(members) = 1
     and (select bool_and(m is not null and char_length(m) between 1 and 60)
                 and count(distinct m) = count(*)
          from unnest(members) m)
$$;
revoke all on function petro.pool_members_ok(text[])
  from public, anon, authenticated, service_role, petro_api;

alter table petro.pools
  -- The pools a commingled pool brings together, as the AER's list (ST103) names them. Null when they
  -- are not known: the list gives none, or was loaded before this was read; and for any other pool.
  -- Whether a pool is commingled is read from its name (isCommingledPool, packages/domain).
  add column members text[],
  -- "is true": a check that comes to null would pass.
  add constraint pools_members check (members is null or petro.pool_members_ok(members) is true);

alter table petro.st37_wells
  -- Loaded for lying in one of petro.st37_circles. Apart from the play (`formation`): a well may be in
  -- both, or in either alone.
  add column near_parcel boolean default false,
  -- By a check, not "not null": the loader's temporary table is made "like" this one, which would take a
  -- "not null" without the default, and its copy names no such column (F-569-3-D1-01).
  add constraint st37_wells_near_parcel check (near_parcel is not null);

alter table petro.st37_loads
  -- How many circles this load read whole, and how many wells it wrote for them; both null for a load
  -- without circles.
  add column circles integer check (circles >= 0),
  add column near_wells integer check (near_wells >= 0),
  add constraint st37_loads_circles check ((circles is null) = (near_wells is null));

-- The circles loaded, of the latest run that loaded any: each run replaces them all. One says that
-- every well producing in that load's file, with its surface hole within `km` of the point, is in
-- petro.st37_wells. It says nothing of wells that were not producing, nor of any one zone. A place
-- in no circle is not loaded, never without wells.
create table petro.st37_circles (
  load_id bigint not null references petro.st37_loads (id),
  longitude numeric(9, 6) not null check (longitude between -120.1 and -109.9),
  latitude numeric(8, 6) not null check (latitude between 48.9 and 60.1),
  km numeric(5, 2) not null check (km > 0 and km <= 50),
  primary key (longitude, latitude)
);

alter table petro.st37_circles enable row level security;
create policy st37_circles_read on petro.st37_circles
  for select to petro_api using ((select petro.st37_may_read()));
revoke all on petro.st37_circles from public, anon, authenticated, service_role, petro_api;
grant select on petro.st37_circles to petro_api;

-- The Worker's wells route will need this version (F-569-5).
create or replace function petro.schema_version()
returns integer
language sql
immutable
set search_path = ''
as $$
  select 39
$$;
