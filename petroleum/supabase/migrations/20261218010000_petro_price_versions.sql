set local lock_timeout = '20min';
select pg_advisory_xact_lock(732303230323);
-- F-332: Alberta's royalty prices keep every price loaded and every version of it (AGENTS.md
-- rule 8; the owner, 2026-11-30: a month whose file cannot be fetched, or that is no longer
-- listed, keeps its last price; a revised price is a new version, the old kept). Until now each
-- load emptied petro.reference_prices and wrote back only what that run could read, so a file
-- that failed to download made a known price a gap.
--
-- From here a load only adds rows (scripts/load-prices.js): a version of a series' month when the
-- price is new or differs from the current version. Screens read petro.reference_prices_current:
-- each series' month at its latest version (the owner: the latest version only). Each load also
-- records the months on show it did not read (petro.price_load_kept), each with the latest load
-- that did, so a screen can say which prices were kept from an earlier load, and since when.
-- Nothing in these tables can be changed or deleted: the triggers below refuse it for every role.
-- Only a migration that says so, approved by the owner, can take them off.
--
-- The rows already here were all written by the latest load (each load replaced the table whole),
-- so they become versions of that load, and that load read every one of them.
-- Tests: tests/database/petro_price_versions.test.sql.

do $$
begin
  if exists (select 1 from petro.reference_prices)
     and not exists (select 1 from petro.price_loads) then
    raise exception 'petro.reference_prices has rows but no load wrote them; nothing was changed.';
  end if;
end
$$;

alter table petro.reference_prices
  add column load_id bigint references petro.price_loads (id);

update petro.reference_prices
set load_id = (select max(id) from petro.price_loads);

alter table petro.reference_prices
  alter column load_id set not null,
  drop constraint reference_prices_pkey,
  add primary key (series, month, load_id);

-- What each load did (null for the loads before F-332): the versions it added, how many of those
-- revised a month already on show, and how many months on show it did not read and kept.
alter table petro.price_loads
  add column versions_added integer check (versions_added >= 0),
  add column revised integer check (revised >= 0 and revised <= versions_added),
  add column kept integer check (kept >= 0);

-- The months on show a load did not read (their file not fetched or read, or no longer listed),
-- each with the latest load that read it. Members read it, as the prices.
create table petro.price_load_kept (
  load_id bigint not null references petro.price_loads (id),
  series text not null check (series ~ '^[a-z][a-z_]{2,39}$'),
  month date not null check (extract(day from month) = 1 and month >= date '1994-01-01'),
  last_read_load_id bigint not null references petro.price_loads (id),
  check (last_read_load_id < load_id),
  primary key (load_id, series, month)
);

alter table petro.price_load_kept enable row level security;
create policy price_load_kept_read on petro.price_load_kept
  for select to petro_api using ((select petro.st37_may_read()));
revoke all on petro.price_load_kept
  from public, anon, authenticated, service_role, petro_api;
grant select on petro.price_load_kept to petro_api;

create function petro.price_history_kept()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Price history is never changed or deleted (AGENTS.md rule 8): % on % refused.',
    tg_op, tg_table_name;
end
$$;

revoke all on function petro.price_history_kept() from public, anon, authenticated, service_role;

create trigger reference_prices_kept before update or delete on petro.reference_prices
  for each row execute function petro.price_history_kept();
create trigger reference_prices_not_truncated before truncate on petro.reference_prices
  for each statement execute function petro.price_history_kept();
create trigger price_loads_kept before update or delete on petro.price_loads
  for each row execute function petro.price_history_kept();
create trigger price_loads_not_truncated before truncate on petro.price_loads
  for each statement execute function petro.price_history_kept();
create trigger price_load_kept_kept before update or delete on petro.price_load_kept
  for each row execute function petro.price_history_kept();
create trigger price_load_kept_not_truncated before truncate on petro.price_load_kept
  for each statement execute function petro.price_history_kept();

-- Each series' month at its latest version, and, when the latest load did not read it, when the
-- load that last read it ran (null when the latest load read it). security_invoker: the tables'
-- row level security (members only) applies to whoever reads the view.
create view petro.reference_prices_current
with (security_invoker = true)
as
select p.series, p.month, p.price, p.unit, p.source_url, p.load_id, read.loaded_at as kept_from
from (
  select distinct on (series, month) *
  from petro.reference_prices
  order by series, month, load_id desc
) p
left join petro.price_load_kept k
  on k.load_id = (select max(id) from petro.price_loads)
  and k.series = p.series and k.month = p.month
left join petro.price_loads read on read.id = k.last_read_load_id;

revoke all on petro.reference_prices_current
  from public, anon, authenticated, service_role, petro_api;
grant select on petro.reference_prices_current to petro_api;

-- The Worker's prices route reads the view from this version (PRICES_SCHEMA_VERSION).
create or replace function petro.schema_version()
returns integer
language sql
immutable
set search_path = ''
as $$
  select 29
$$;
