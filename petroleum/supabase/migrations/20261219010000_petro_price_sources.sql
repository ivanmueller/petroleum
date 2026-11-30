set local lock_timeout = '20min';
select pg_advisory_xact_lock(732303230323);
-- F-332-4: a price's source is the file that last gave it (the owner, 2026-11-30; F-332-R1-01).
-- Since F-332 a load adds a version of a series' month only when its price or unit changes, and
-- the version keeps the address of the load that wrote it. So when the province republishes a
-- file at a new address with the same price, the address on show stayed the old one, and a month
-- later kept was shown with the old address beside the date of the load that read the new one.
--
-- From here each load also records the months it read at the same price and unit as the one on
-- show, from another address (petro.price_source_changes). That is not a revision: no version is
-- added and it does not count toward the guard on revisions (scripts/load-prices.js). The current
-- view gives each month the address of the latest change recorded after its version, else the
-- version's own, so a revision starts again from its own address. Rows are only added: the
-- F-332 triggers refuse any change, deletion or emptying.
-- Tests: tests/database/petro_price_sources.test.sql.

create table petro.price_source_changes (
  load_id bigint not null references petro.price_loads (id),
  series text not null check (series ~ '^[a-z][a-z_]{2,39}$'),
  month date not null check (extract(day from month) = 1 and month >= date '1994-01-01'),
  source_url text not null check (
    source_url ~ '^https://(www\.alberta\.ca|open\.alberta\.ca|inform\.energy\.gov\.ab\.ca)/'
  ),
  primary key (load_id, series, month)
);

alter table petro.price_source_changes enable row level security;
create policy price_source_changes_read on petro.price_source_changes
  for select to petro_api using ((select petro.st37_may_read()));
revoke all on petro.price_source_changes
  from public, anon, authenticated, service_role, petro_api;
grant select on petro.price_source_changes to petro_api;

create trigger price_source_changes_kept before update or delete on petro.price_source_changes
  for each row execute function petro.price_history_kept();
create trigger price_source_changes_not_truncated before truncate on petro.price_source_changes
  for each statement execute function petro.price_history_kept();

-- How many months a load read at the price on show from another address (null before F-332-4).
alter table petro.price_loads
  add column sources_changed integer check (sources_changed >= 0);

-- The same columns as F-332's view, in the same order; only source_url's rule is new.
create or replace view petro.reference_prices_current
with (security_invoker = true)
as
select p.series, p.month, p.price, p.unit,
       coalesce(moved.source_url, p.source_url) as source_url,
       p.load_id, read.loaded_at as kept_from
from (
  select distinct on (series, month) *
  from petro.reference_prices
  order by series, month, load_id desc
) p
left join lateral (
  select c.source_url
  from petro.price_source_changes c
  where c.series = p.series and c.month = p.month and c.load_id > p.load_id
  order by c.load_id desc
  limit 1
) moved on true
left join petro.price_load_kept k
  on k.load_id = (select max(id) from petro.price_loads)
  and k.series = p.series and k.month = p.month
left join petro.price_loads read on read.id = k.last_read_load_id;

revoke all on petro.reference_prices_current
  from public, anon, authenticated, service_role, petro_api;
grant select on petro.reference_prices_current to petro_api;

-- The Worker's prices route sends the load's number from this version (PRICES_SCHEMA_VERSION).
create or replace function petro.schema_version()
returns integer
language sql
immutable
set search_path = ''
as $$
  select 30
$$;
