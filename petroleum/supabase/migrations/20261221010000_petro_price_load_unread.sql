set local lock_timeout = '20min';
select pg_advisory_xact_lock(732303230323);

-- F-351: a month not read is shown as not read (the owner, 2026-11-30). Until now a load kept only
-- the addresses of the files it could not read (petro.price_loads.unread), so the Prices screen
-- called every month with no price "none published", whether the province published none, the
-- file was a scan, or its download failed.
--
-- From here each load also records each file it did not read: its kind (a monthly sheet, which
-- gives the liquids and sulphur prices, or an oil par price letter), the months it is listed for
-- (a sheet or letter its own month; a year's listing not read, every month of that year; a listed
-- file that names no month of its year, none) and why (packages/domain/src/prices.ts,
-- UNREAD_REASONS). One address can be listed for two months, so each entry is its own row
-- (F-351-D1-02). The Worker labels a month with no price from these rows (apps/api/src/petro-prices.ts).
-- The address list in petro.price_loads is still written, unchanged. Rows are only added: the
-- F-332 triggers refuse any change, deletion or emptying. Loads before this migration have no rows.
-- Tests: tests/database/petro_price_load_unread.test.sql.
create table petro.price_load_unread (
  id bigint generated always as identity primary key,
  load_id bigint not null references petro.price_loads (id),
  url text not null check (
    url ~ '^https://(www\.alberta\.ca|open\.alberta\.ca|inform\.energy\.gov\.ab\.ca)/'
    and char_length(url) <= 2000
  ),
  kind text not null check (kind in ('sheet', 'letter')),
  first_month date check (extract(day from first_month) = 1 and first_month >= date '1994-01-01'),
  last_month date check (extract(day from last_month) = 1),
  reason text not null check (
    reason in ('not-fetched', 'scanned', 'no-prices', 'no-month', 'other-month', 'unlisted')
  ),
  check ((first_month is null) = (last_month is null) and first_month <= last_month),
  check ((reason = 'unlisted') = (first_month is null))
);
create index price_load_unread_load on petro.price_load_unread (load_id);

alter table petro.price_load_unread enable row level security;
create policy price_load_unread_read on petro.price_load_unread
  for select to petro_api using ((select petro.st37_may_read()));
revoke all on petro.price_load_unread
  from public, anon, authenticated, service_role, petro_api;
grant select on petro.price_load_unread to petro_api;

create trigger price_load_unread_kept before update or delete on petro.price_load_unread
  for each row execute function petro.price_history_kept();
create trigger price_load_unread_not_truncated before truncate on petro.price_load_unread
  for each statement execute function petro.price_history_kept();

-- The Worker's prices route reads the unread files from this version (PRICES_SCHEMA_VERSION).
create or replace function petro.schema_version()
returns integer
language sql
immutable
set search_path = ''
as $$
  select 32
$$;
