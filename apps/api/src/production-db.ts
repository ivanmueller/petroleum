import type postgres from 'postgres';

import {
  isProducer,
  monthPlus,
  playByMonth,
  wellTypeOf,
  zoneOfWellPool,
  FORMATION_PLAY_ZONES,
  RIGHTS_SCALE,
  type PlayWell,
  type St37Formation,
} from '@grain/domain';

import type { PetroleumContext } from './petroleum-db';
import { held } from './st37-db';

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

/** One well's production, as `wellProduction` gives it. */
export interface WellProduction {
  load: ProductionLoad | null;
  months: WellProductionMonth[];
  notRead: NotReadMonths;
}

/** A play's middle well by month on production (F-558-8): of wells making oil, and of those making gas. */
export interface PlayMonths {
  load: { loadedAt: string; revision: string } | null;
  oil: ReturnType<typeof playByMonth>;
  gas: ReturnType<typeof playByMonth>;
}

/** The most well-months the play's middle is worked out from; more is refused, never cut short. */
export const PLAY_MONTHS_MAX = 250_000;

export interface ProductionDatabase {
  /** Members: what `wellProduction` gives of each well asked for, in the order asked (F-558-8). */
  wellsProduction(
    ctx: PetroleumContext,
    uwis: readonly string[],
  ): Promise<{ revision: string | null; wells: ({ uwi: string } & WellProduction)[] }>;
  /** Members: a play's middle well by month on production; `too-many` over the limit, in
   * months of a well, its older versions not counted (PLAY_MONTHS_MAX unless a test says). */
  playMonths(
    ctx: PetroleumContext,
    play: St37Formation,
    limit?: number,
  ): Promise<PlayMonths | 'too-many'>;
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
    if (w.first <= monthPlus(run.last, 1)) {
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

/** Every load, the oldest first. */
const allLoads = (tx: postgres.TransactionSql) => tx<LoadRow[]>`
    select id::text as id, loaded_at, formation,
           to_char(first_month, 'YYYY-MM') as first_month,
           to_char(last_month, 'YYYY-MM') as last_month
    from petro.production_loads l
    -- The table's number, not the text it is given out as (F-338-R1-01): 10 comes after 9.
    order by l.id`;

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
  const all = await allLoads(tx);
  // Each well's loads, as one text (the connection reads no array type): "4,7,9"; '' for a well
  // no load looked for.
  const groups = await tx<{ loads: string }[]>`
    select distinct coalesce((
      select string_agg(p.load_id::text, ',' order by p.load_id)
      from petro.production_load_wells p where p.uwi = w.uwi
    ), '') as loads
    from (${wells}) w`;
  return historyFrom(
    all,
    groups.map((g) => g.loads),
  );
}

/** The history known for wells whose loads are given as historyOf reads them, each text once. */
function historyFrom(all: readonly LoadRow[], groups: readonly string[]): ProductionLoad | null {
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
  if (groups.length === 0 || groups.includes('')) return unknown;
  const loads = new Map(all.map((l) => [l.id, l]));
  let first: string | null = null;
  let last: string | null = null;
  let latest: LoadRow | null = null;
  for (const seen of groups) {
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

/**
 * Each month's latest version of the well `a.uwi`, as the two views read it, for many wells looked up
 * one by one: joined to a list, the views would sort every well's months first.
 */
const latestMonths = (tx: postgres.TransactionSql) => tx`
  select distinct on (v.month) v.* from petro.well_production v
  where v.uwi = a.uwi order by v.month, v.load_id desc`;

/** A well's months in one text, `[["2026-08", oil, gas, condensate], …]`, and those not read. */
interface PlayMonthsRow {
  uwi: string;
  loads: string;
  months: string;
  not_read: string;
}
type PlayMonth = [string, number | null, number | null, number | null];

export function productionQueries(sql: postgres.Sql): ProductionDatabase {
  return {
    wellsProduction(ctx, uwis) {
      return sql.begin(SNAPSHOT, async (tx) => {
        await asMember(tx, ctx);
        const all = await allLoads(tx);
        const asked = tx`jsonb_array_elements_text(${tx.json([...uwis])}::jsonb) as a(uwi)`;
        const seen = await tx<{ uwi: string; loads: string }[]>`
          select a.uwi, coalesce((
            select string_agg(p.load_id::text, ',' order by p.load_id)
            from petro.production_load_wells p where p.uwi = a.uwi
          ), '') as loads
          from ${asked}`;
        const rows = await tx<(MonthRow & { uwi: string; hours: number | null; state: string })[]>`
          select a.uwi, to_char(m.month, 'YYYY-MM') as month, m.oil_m3 as oil, m.gas_e3m3 as gas,
                 m.water_m3 as water, m.condensate_m3 as condensate, m.hours, m.state
          from ${asked} cross join lateral (${latestMonths(tx)}) m
          order by a.uwi, m.month`;
        const found = new Map<string, { uwi: string } & WellProduction>(
          uwis.map((uwi) => [uwi, { uwi, load: null, months: [], notRead: [] }]),
        );
        for (const { uwi, loads } of seen) {
          const well = found.get(uwi);
          if (well) well.load = historyFrom(all, [loads]);
        }
        for (const r of rows) {
          const well = found.get(r.uwi);
          if (r.state === 'read') well?.months.push({ ...volumes(r), hours: r.hours });
          else if (r.state === 'not_read') well?.notRead.push(r.month);
        }
        return { revision: all.at(-1)?.id ?? null, wells: [...found.values()] };
      });
    },
    playMonths(ctx, play, limit = PLAY_MONTHS_MAX) {
      return sql.begin(SNAPSHOT, async (tx) => {
        await asMember(tx, ctx);
        const all = await allLoads(tx);
        const newest = all.at(-1);
        const zone = FORMATION_PLAY_ZONES[play.key];
        // Every well that could be the play's, whatever its spud date: one left out of the middle is
        // counted, never dropped (F-558-8-D1-01). The rules for which count are the domain's.
        const listed = await tx<
          {
            uwi: string;
            status_class: string;
            status_type: string | null;
            status_fluid: string | null;
            spud_date: string | null;
            pool_code: number | null;
            pool_name: string | null;
          }[]
        >`
          select w.uwi, w.status_class, w.status_type, w.status_fluid,
                 w.spud_date::text as spud_date, w.pool_code, p.name as pool_name
          from petro.st37_wells w
          left join petro.pools p on p.field_code = w.field_code and p.pool_code = w.pool_code
          where w.status_class = 'producing' and ${held(tx)}
            and (w.formation = ${play.key} or w.pool_code between ${play.poolFrom} and ${play.poolTo}
                 or starts_with(upper(p.name), ${play.name.toUpperCase()}))`;
        const eligible = listed.flatMap((w) => {
          const type = wellTypeOf(w.status_fluid);
          const counts =
            type !== null &&
            isProducer({ statusClass: w.status_class, statusType: w.status_type }) &&
            zone !== undefined &&
            // Of every zone there is: a pool name that spans several settles none of them.
            zoneOfWellPool({ poolCode: w.pool_code, poolName: w.pool_name }, RIGHTS_SCALE) === zone;
          return counts ? [{ uwi: w.uwi, type, spudDate: w.spud_date }] : [];
        });
        // No well spudded before the first month any load read can have a known start.
        const from = all.reduce<string | null>(
          (a, l) => (a !== null && a <= l.first_month ? a : l.first_month),
          null,
        );
        const asked = eligible.filter(
          ({ spudDate }) => from !== null && spudDate !== null && spudDate >= `${from}-01`,
        );
        const wanted = tx`jsonb_array_elements_text(${tx.json(asked.map((w) => w.uwi))}::jsonb) as a(uwi)`;
        const [size] = await tx<{ total: number }[]>`
          select count(distinct (m.uwi, m.month))::int as total
          from ${wanted} join petro.well_production m on m.uwi = a.uwi`;
        if ((size?.total ?? 0) > limit) return 'too-many';
        const rows = await tx<PlayMonthsRow[]>`
          select a.uwi,
            coalesce((select string_agg(p.load_id::text, ',' order by p.load_id)
                      from petro.production_load_wells p where p.uwi = a.uwi), '') as loads,
            coalesce(json_agg(json_build_array(to_char(m.month, 'YYYY-MM'), m.oil_m3, m.gas_e3m3,
                                               m.condensate_m3) order by m.month)
                     filter (where m.state = 'read'), '[]')::text as months,
            coalesce(json_agg(to_char(m.month, 'YYYY-MM') order by m.month)
                     filter (where m.state = 'not_read'), '[]')::text as not_read
          from ${wanted}
          left join lateral (${latestMonths(tx)}) m on true
          group by a.uwi`;
        const answers = new Map<string, PlayWell['answer']>();
        // Most wells were looked for by the same loads: each set of them is settled once.
        const firsts = new Map<string, string | null>();
        for (const r of rows) {
          if (!firsts.has(r.loads))
            firsts.set(r.loads, historyFrom(all, [r.loads])?.firstMonth ?? null);
          answers.set(r.uwi, {
            source: { firstMonth: firsts.get(r.loads) ?? null },
            months: (JSON.parse(r.months) as PlayMonth[]).map(([month, oil, gas, condensate]) => ({
              ...{ month, oil, gas, condensate },
            })),
            notRead: JSON.parse(r.not_read) as string[],
          });
        }
        const wells = eligible.map(({ uwi, type, spudDate }) => ({
          ...{ type, spudDate, answer: answers.get(uwi) ?? null },
        }));
        return {
          load: newest ? { loadedAt: newest.loaded_at.toISOString(), revision: newest.id } : null,
          oil: playByMonth(wells, 'oil'),
          gas: playByMonth(wells, 'gas'),
        };
      });
    },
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
