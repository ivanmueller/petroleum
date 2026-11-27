import type postgres from 'postgres';

import type { PetroleumContext } from './petroleum-db';

/**
 * Monthly production by well (F-252 step 3; 20261124010000_petro_well_production.sql), from
 * Petrinex's public Conventional Volumetric Data. Loaded by hand by the "Load Petrinex
 * production" workflow; members only read. Volumes are in Petrinex's units: m3 for oil, water
 * and condensate, e3m3 for gas; null when the month's file has no line of that product.
 *
 * Every version is kept (F-331, 20261216010000_petro_production_versions.sql): the routes read
 * each well's month at its latest version (petro.well_production_current), and the months whose
 * latest version could not be read (petro.well_production_unreadable). A load reads only
 * Petrinex's last five years, and the months before stay. A well's history is known over the
 * windows of the loads that looked for it (petro.production_load_wells): from the first month of
 * the unbroken run of those windows that reaches the latest month (heldMonths). A play's is known
 * from the latest such first month of its wells, so its total never counts a month some of its
 * wells were not looked for. All the reads of a route run in one repeatable-read transaction, so
 * the months and the figures are of the same loads.
 */

export interface ProductionMonth {
  /** "2026-08". */
  month: string;
  oil: number | null;
  gas: number | null;
  water: number | null;
  condensate: number | null;
}

export interface WellProductionMonth extends ProductionMonth {
  hours: number | null;
}

export interface FormationProductionMonth extends ProductionMonth {
  /** How many wells have a row this month. */
  wells: number;
}

export interface ProductionLoad {
  loadedAt: string;
  formation: string | null;
  firstMonth: string;
  lastMonth: string;
  /** Months whose line in Petrinex's file could not be read: not known, never shown as 0. */
  unreadableMonths: string[];
}

export interface ProductionDatabase {
  /** Members: the latest load and one well's months, oldest first. */
  wellProduction(
    ctx: PetroleumContext,
    uwi: string,
  ): Promise<{ load: ProductionLoad | null; months: WellProductionMonth[] }>;
  /** Members: the latest load and the production of one play's wells added up, by month. */
  formationProduction(
    ctx: PetroleumContext,
    formation: string,
  ): Promise<{ load: ProductionLoad | null; months: FormationProductionMonth[] }>;
}

interface LoadRow {
  id: string;
  loaded_at: Date;
  formation: string | null;
  first_month: string;
  last_month: string;
}

const nextMonth = (month: string) => {
  const year = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  return m === 12 ? `${String(year + 1)}-01` : `${String(year)}-${String(m + 1).padStart(2, '0')}`;
};

/**
 * The months held, from the loads' windows ("YYYY-MM", oldest load first): the unbroken run of
 * windows, each starting no later than the month after the one before ends, that reaches the
 * latest month any load read. Null without a load. A month a gap leaves before that run is kept
 * in the database but not counted as held, so a chart never draws the gap as part of the history.
 */
export function heldMonths(
  windows: readonly { first: string; last: string }[],
): { first: string; last: string } | null {
  if (windows.length === 0) return null;
  const sorted = [...windows].sort((a, b) => (a.first < b.first ? -1 : a.first > b.first ? 1 : 0));
  let run = { ...(sorted[0] as { first: string; last: string }) };
  let best = run;
  for (const w of sorted.slice(1)) {
    if (w.first <= nextMonth(run.last)) {
      if (w.last > run.last) run.last = w.last;
    } else run = { ...w };
    if (run.last >= best.last) best = run;
  }
  return { first: best.first, last: best.last };
}

interface MonthRow {
  month: string;
  oil: string | null;
  gas: string | null;
  water: string | null;
  condensate: string | null;
}

const num = (value: string | null) => (value === null ? null : Number(value));

const volumes = (r: MonthRow): ProductionMonth => ({
  month: r.month,
  oil: num(r.oil),
  gas: num(r.gas),
  water: num(r.water),
  condensate: num(r.condensate),
});

async function asMember(tx: postgres.TransactionSql, ctx: PetroleumContext) {
  await tx`select set_config('statement_timeout', '10s', true),
                  set_config('petro.user_id', ${ctx.userId}, true),
                  set_config('petro.organization_id', ${ctx.organizationId}, true),
                  set_config('petro.member_role', ${ctx.role}, true),
                  set_config('petro.request_id', ${ctx.requestId}, true)`;
}

/**
 * The history known for some wells: each set of wells looked for by the same loads gives one
 * run of windows (heldMonths); the wells' history is known from the latest of their first months
 * to the latest month. The load named is the latest that looked for any of them. Null when no
 * load looked for them.
 */
async function historyOf(
  tx: postgres.TransactionSql,
  wells: postgres.PendingQuery<postgres.Row[]>,
): Promise<Omit<ProductionLoad, 'unreadableMonths'> | null> {
  // Each well's loads, as one text (the connection reads no array type): "4,7,9".
  const groups = await tx<{ loads: string }[]>`
    select distinct loads from (
      select string_agg(load_id::text, ',' order by load_id) as loads
      from petro.production_load_wells where uwi in (${wells})
      group by uwi
    ) by_well`;
  if (groups.length === 0) return null;
  const loads = new Map(
    (
      await tx<LoadRow[]>`
        select id::text as id, loaded_at, formation,
               to_char(first_month, 'YYYY-MM') as first_month,
               to_char(last_month, 'YYYY-MM') as last_month
        from petro.production_loads order by id`
    ).map((l) => [l.id, l]),
  );
  let first: string | null = null;
  let last: string | null = null;
  let latest: LoadRow | null = null;
  for (const { loads: seen } of groups) {
    const rows = seen.split(',').flatMap((id) => loads.get(id) ?? []);
    const held = heldMonths(rows.map((l) => ({ first: l.first_month, last: l.last_month })));
    if (!held) continue;
    if (first === null || held.first > first) first = held.first;
    if (last === null || held.last > last) last = held.last;
    for (const l of rows) if (!latest || Number(l.id) > Number(latest.id)) latest = l;
  }
  return latest && first && last
    ? {
        loadedAt: latest.loaded_at.toISOString(),
        formation: latest.formation,
        firstMonth: first,
        lastMonth: last,
      }
    : null;
}

const SNAPSHOT = 'isolation level repeatable read read only';

export function productionQueries(sql: postgres.Sql): ProductionDatabase {
  return {
    wellProduction(ctx, uwi) {
      return sql.begin(SNAPSHOT, async (tx) => {
        await asMember(tx, ctx);
        const history = await historyOf(tx, tx`select ${uwi}::text`);
        const unreadable = await tx<{ month: string }[]>`
          select to_char(month, 'YYYY-MM') as month
          from petro.well_production_unreadable where uwi = ${uwi} order by month`;
        const load = history && { ...history, unreadableMonths: unreadable.map((r) => r.month) };
        const rows = await tx<(MonthRow & { hours: number | null })[]>`
          select to_char(month, 'YYYY-MM') as month, oil_m3 as oil, gas_e3m3 as gas,
                 water_m3 as water, condensate_m3 as condensate, hours
          from petro.well_production_current where uwi = ${uwi} order by month`;
        return { load, months: rows.map((r) => ({ ...volumes(r), hours: r.hours })) };
      });
    },
    formationProduction(ctx, formation) {
      return sql.begin(SNAPSHOT, async (tx) => {
        await asMember(tx, ctx);
        const wells = tx`select uwi from petro.st37_wells where formation = ${formation}`;
        const history = await historyOf(tx, wells);
        const unreadable = await tx<{ month: string }[]>`
          select distinct to_char(month, 'YYYY-MM') as month
          from petro.well_production_unreadable
          where uwi in (select uwi from petro.st37_wells where formation = ${formation})
          order by month`;
        const load = history && { ...history, unreadableMonths: unreadable.map((r) => r.month) };
        const rows = await tx<(MonthRow & { wells: number })[]>`
          select to_char(month, 'YYYY-MM') as month, sum(oil_m3) as oil, sum(gas_e3m3) as gas,
                 sum(water_m3) as water, sum(condensate_m3) as condensate, count(*)::int as wells
          from petro.well_production_current
          where uwi in (select uwi from petro.st37_wells where formation = ${formation})
          group by month order by month`;
        return { load, months: rows.map((r) => ({ ...volumes(r), wells: r.wells })) };
      });
    },
  };
}
