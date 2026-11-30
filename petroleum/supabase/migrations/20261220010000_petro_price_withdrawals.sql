set local lock_timeout = '20min';
select pg_advisory_xact_lock(732303230323);
-- F-355: a price version filed under the wrong month is withdrawn by a new record, never edited or
-- deleted (AGENTS.md rule 8; the owner, 2026-11-30). An earlier load filed the monthly sheet listed
-- for one month, which is in fact the next year's same month, under the month of the listing; since
-- F-343 the reader sets such a file aside, but the versions it wrote stay on show as kept.
--
-- petro.price_withdrawals records each version withdrawn. The current view takes each series'
-- month at its latest version, as before, and shows nothing for it when that version is withdrawn:
-- no older version comes back, so a price shown is always its month's latest version with that
-- version's own source and read date. A later load that reads the month adds a newer version, which
-- shows. Rows are only added: the F-332 triggers refuse any change, deletion or emptying.
--
-- petro.withdraw_misfiled_prices withdraws, by rule and not by listing records, the current
-- versions of one month that came from one named file of the province's open data site, and only
-- when they are exactly the series expected and each equals, in price and unit, its series'
-- current version of the month the file is really for. With none (a database no such load
-- reached), it withdraws nothing; anything else refuses, and the migration with it. Only the
-- database owner can call it (a migration); no API role can.
-- Tests: tests/database/petro_price_withdrawals.test.sql.

create table petro.price_withdrawals (
  series text not null,
  month date not null,
  load_id bigint not null,
  reason text not null check (char_length(reason) between 1 and 500),
  recorded_at timestamptz not null default now(),
  primary key (series, month, load_id),
  foreign key (series, month, load_id) references petro.reference_prices (series, month, load_id)
);

alter table petro.price_withdrawals enable row level security;
create policy price_withdrawals_read on petro.price_withdrawals
  for select to petro_api using ((select petro.st37_may_read()));
revoke all on petro.price_withdrawals
  from public, anon, authenticated, service_role, petro_api;
grant select on petro.price_withdrawals to petro_api;

create trigger price_withdrawals_kept before update or delete on petro.price_withdrawals
  for each row execute function petro.price_history_kept();
create trigger price_withdrawals_not_truncated before truncate on petro.price_withdrawals
  for each statement execute function petro.price_history_kept();

-- The same columns as F-332-4's view, in the same order; a month whose latest version is withdrawn
-- is left out.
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
left join petro.price_loads read on read.id = k.last_read_load_id
where not exists (
  select 1 from petro.price_withdrawals w
  where w.series = p.series and w.month = p.month and w.load_id = p.load_id
);

revoke all on petro.reference_prices_current
  from public, anon, authenticated, service_role, petro_api;
grant select on petro.reference_prices_current to petro_api;

create function petro.withdraw_misfiled_prices(
  p_month date,
  p_really date,
  p_file text,
  p_series text[],
  p_reason text
)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  found_series text[];
  differing integer;
  added integer;
begin
  if p_month is null or p_really is null or p_month = p_really or p_file is null
     or p_file !~ '^[a-z0-9-]+\.pdf$' or coalesce(cardinality(p_series), 0) = 0 then
    raise exception 'petro.withdraw_misfiled_prices: invalid arguments; nothing was withdrawn.';
  end if;

  -- The month's versions on show that came from the file, each by its version's own address.
  create temp table misfiled on commit drop as
  select r.series, r.month, r.load_id, r.price, r.unit
  from petro.reference_prices_current v
  join petro.reference_prices r using (series, month, load_id)
  where v.month = p_month
    and r.source_url like 'https://open.alberta.ca/%'
    and regexp_replace(r.source_url, '^.*/', '') = p_file;

  select coalesce(array_agg(series order by series), '{}') into found_series from misfiled;
  if cardinality(found_series) = 0 then
    drop table misfiled;
    return 0;
  end if;
  if found_series is distinct from (select array_agg(s order by s) from unnest(p_series) s) then
    raise exception 'petro.withdraw_misfiled_prices: the file''s series on show are not the ones expected; nothing was withdrawn.';
  end if;

  select count(*) into differing
  from misfiled m
  left join petro.reference_prices_current o on o.series = m.series and o.month = p_really
  where o.series is null or (o.price, o.unit) is distinct from (m.price, m.unit);
  if differing > 0 then
    raise exception 'petro.withdraw_misfiled_prices: % of the file''s prices differ from the month it is for; nothing was withdrawn.', differing;
  end if;

  insert into petro.price_withdrawals (series, month, load_id, reason)
  select series, month, load_id, p_reason from misfiled;
  get diagnostics added = row_count;
  drop table misfiled;
  return added;
end
$$;

revoke all on function petro.withdraw_misfiled_prices(date, date, text, text[], text)
  from public, anon, authenticated, service_role, petro_api;

-- The six liquids prices of 1996-11 filed from the sheet listed for that month, which is 1997-11's
-- (price run 3's reconciliation, 2026-11-30).
select petro.withdraw_misfiled_prices(
  date '1996-11-01',
  date '1997-11-01',
  'energy-monthly-reference-price-calculations-1996-11.pdf',
  array['butanes_floor', 'butanes_reference', 'pentanes_plus_par', 'pentanes_plus_reference',
        'propane_floor', 'propane_reference'],
  'F-355: filed under 1996-11 from the sheet listed for that month, which is 1997-11''s; the same prices as 1997-11''s.'
);

-- Marks the change; the view's columns are unchanged, so the Worker needs none.
create or replace function petro.schema_version()
returns integer
language sql
immutable
set search_path = ''
as $$
  select 31
$$;
