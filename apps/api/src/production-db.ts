import type postgres from 'postgres';

import type { PetroleumContext } from './petroleum-db';

/**
 * Monthly production by well (F-252 step 3; 20261124010000_petro_well_production.sql), from
 * Petrinex's public Conventional Volumetric Data. Loaded by hand by the "Load Petrinex
 * production" workflow; members only read. Volumes are in Petrinex's units: m3 for oil, water
 * and condensate, e3m3 for gas; null when the month's file has no line of that product.
 *
 * Every version is kept (F-331, 20261216010000_petro_production_versions.sql): the routes read
 * each well's month at its latest version (petro.well_production_current). A load reads only
 * Petrinex's last five years, and the months before stay. A well's history is known over the
 * windows of the loads that looked for it (petro.production_load_wells): the unbroken run of those
 * windows that reaches the latest month (heldMonths). A play's is known only over the months every
 * one of its wells is known for, and not at all while one of them has never been looked for, so
 * its total never counts a month some of its wells were not looked for. All the reads of a route
 * run in one repeatable-read transaction, so the months and the figures are of the same loads.
 *
 * A month whose line Petrinex's file could not be read is not known (F-338,
 * 20261217010000_petro_production_not_read.sql): it is never in `months`, and is listed in
 * `notRead`. A play's month is not known when any of its wells' is, so no partial total is given
 * (the owner, 2026-11-28: a month not known shows nothing). Every answer names the latest load
 * (`revision`), so a reader can tell answers of two loads apart (F-338-D1-01).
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
  /**
   * The months whose history is known whole for the wells asked about; null while it is not
   * (no load since F-331 has looked for one of them), when the figures shown are those kept from
   * earlier loads and nothing confirms that no month is missing (F-331-R3-01, R4-01).
   */
  firstMonth: string | null;
  lastMonth: string | null;
  /** The newest Petrinex load's ID, the same in every answer read after that load (F-338-D1-01). */
  revision: string;
}

/** The months asked about whose line could not be read, "YYYY-MM", oldest first (F-338). */
export type NotReadMonths = string[];

/** The well-months not read now, for the map (F-338): the newest first, at most NOT_READ_SHOWN. */
export interface ProductionNotRead {
  /** The newest load, and how many well-months it could not read (null before F-338). */
  load: { loadedAt: string; revision: string; notRead: number | null } | null;
  total: number;
  items: { uwi: string; month: string }[];
}

/** The most well-months the map's list is given; `total` says how many there are. */
export const NOT_READ_SHOWN = 100;

export interface ProductionDatabase {
  /** Members: the latest load and one well's months, oldest first. */
  wellProduction(
    ctx: PetroleumContext,
    uwi: string,
  ): Promise<{
    load: ProductionLoad | null;
    months: WellProductionMonth[];
    notRead: NotReadMonths;
  }>;
  /**
   * Members: the latest load and the production of one play's wells added up, by month; a month
   * one of them could not be read for is left out and listed in `notRead`.
   */
  formationProduction(
    ctx: PetroleumContext,
    formation: string,
  ): Promise<{
    load: ProductionLoad | null;
    months: FormationProductionMonth[];
    notRead: NotReadMonths;
  }>;
  /** Members: the well-months not read now (F-338). */
  productionNotRead(ctx: PetroleumContext): Promise<ProductionNotRead>;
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
 * The history known for every one of some wells: each well's run of windows (heldMonths), and
 * the months all of them share, from the latest first month to the earliest last month. The load
 * named is the latest that looked for any of them. When the history is not known (no wells, one
 * of them never looked for, or no month shared), the months are null and the load named is the
 * latest load, whose figures are still shown. Null only before any load.
 */
async function historyOf(
  tx: postgres.TransactionSql,
  wells: postgres.PendingQuery<postgres.Row[]>,
): Promise<ProductionLoad | null> {
  const all = await tx<LoadRow[]>`
    select id::text as id, loaded_at, formation,
           to_char(first_month, 'YYYY-MM') as first_month,
           to_char(last_month, 'YYYY-MM') as last_month
    from petro.production_loads l
    -- The table's number, not the text it is given out as (F-338-R1-01): 10 comes after 9.
    order by l.id`;
  const newest = all.at(-1);
  if (!newest) return null;
  const revision = newest.id;
  const unknown = {
    loadedAt: newest.loaded_at.toISOString(),
    formation: newest.formation,
    firstMonth: null,
    lastMonth: null,
    revision,
  };
  // Each well's loads, as one text (the connection reads no array type): "4,7,9"; '' for a well
  // no load looked for.
  const groups = await tx<{ loads: string }[]>`
    select distinct coalesce((
      select string_agg(p.load_id::text, ',' order by p.load_id)
      from petro.production_load_wells p where p.uwi = w.uwi
    ), '') as loads
    from (${wells}) w`;
  if (groups.length === 0 || groups.some((g) => g.loads === '')) return unknown;
  const loads = new Map(all.map((l) => [l.id, l]));
  let first: string | null = null;
  let last: string | null = null;
  let latest: LoadRow | null = null;
  for (const { loads: seen } of groups) {
    const rows = seen.split(',').flatMap((id) => loads.get(id) ?? []);
    const held = heldMonths(rows.map((l) => ({ first: l.first_month, last: l.last_month })));
    if (!held) return unknown;
    if (first === null || held.first > first) first = held.first;
    if (last === null || held.last < last) last = held.last;
    for (const l of rows) if (!latest || Number(l.id) > Number(latest.id)) latest = l;
  }
  return latest && first && last && first <= last
    ? {
        loadedAt: latest.loaded_at.toISOString(),
        formation: latest.formation,
        firstMonth: first,
        lastMonth: last,
        revision,
      }
    : unknown;
}

const SNAPSHOT = 'isolation level repeatable read read only';

export function productionQueries(sql: postgres.Sql): ProductionDatabase {
  return {
    wellProduction(ctx, uwi) {
      return sql.begin(SNAPSHOT, async (tx) => {
        await asMember(tx, ctx);
        const load = await historyOf(tx, tx`select ${uwi}::text as uwi`);
        const rows = await tx<(MonthRow & { hours: number | null })[]>`
          select to_char(month, 'YYYY-MM') as month, oil_m3 as oil, gas_e3m3 as gas,
                 water_m3 as water, condensate_m3 as condensate, hours
          from petro.well_production_current where uwi = ${uwi} order by month`;
        const notRead = await tx<{ month: string }[]>`
          select to_char(month, 'YYYY-MM') as month
          from petro.well_production_not_read where uwi = ${uwi} order by month`;
        return {
          load,
          months: rows.map((r) => ({ ...volumes(r), hours: r.hours })),
          notRead: notRead.map((r) => r.month),
        };
      });
    },
    formationProduction(ctx, formation) {
      return sql.begin(SNAPSHOT, async (tx) => {
        await asMember(tx, ctx);
        const load = await historyOf(
          tx,
          tx`select uwi from petro.st37_wells where formation = ${formation}`,
        );
        // The months one of the play's wells could not be read for: no total is given for them.
        const notRead = await tx<{ month: string }[]>`
          select distinct to_char(month, 'YYYY-MM') as month
          from petro.well_production_not_read
          where uwi in (select uwi from petro.st37_wells where formation = ${formation})
          order by month`;
        const rows = await tx<(MonthRow & { wells: number })[]>`
          select to_char(month, 'YYYY-MM') as month, sum(oil_m3) as oil, sum(gas_e3m3) as gas,
                 sum(water_m3) as water, sum(condensate_m3) as condensate, count(*)::int as wells
          from petro.well_production_current
          where uwi in (select uwi from petro.st37_wells where formation = ${formation})
            and month not in (
              select n.month from petro.well_production_not_read n
              where n.uwi in (select uwi from petro.st37_wells where formation = ${formation}))
          group by month order by month`;
        // Only months inside the play's known history (F-331's round-3 observation): outside it
        // some of its wells were not looked for, so the total would be partial. While it is not
        // known (null), the figures kept are given, as F-331 shows them with a note.
        const from = load?.firstMonth ?? null;
        const to = load?.lastMonth ?? null;
        const inside = rows.filter(
          (r) => from === null || to === null || (r.month >= from && r.month <= to),
        );
        return {
          load,
          months: inside.map((r) => ({ ...volumes(r), wells: r.wells })),
          notRead: notRead.map((r) => r.month),
        };
      });
    },
    productionNotRead(ctx) {
      return sql.begin(SNAPSHOT, async (tx) => {
        await asMember(tx, ctx);
        const [newest] = await tx<{ id: string; loaded_at: Date; not_read: number | null }[]>`
          select id::text as id, loaded_at, not_read
          from petro.production_loads l
          -- The table's number, not the text it is given out as (F-338-R1-01).
          order by l.id desc limit 1`;
        const [count] = await tx<{ total: number }[]>`
          select count(*)::int as total from petro.well_production_not_read`;
        const items = await tx<{ uwi: string; month: string }[]>`
          select uwi, to_char(month, 'YYYY-MM') as month
          from petro.well_production_not_read
          order by month desc, uwi limit ${NOT_READ_SHOWN}`;
        return {
          load: newest
            ? {
                loadedAt: newest.loaded_at.toISOString(),
                revision: newest.id,
                notRead: newest.not_read,
              }
            : null,
          total: count?.total ?? 0,
          items: [...items],
        };
      });
    },
  };
}
