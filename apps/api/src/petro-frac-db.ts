import type postgres from 'postgres';

import type { PetroleumContext } from './petroleum-db';

/**
 * The AER's frac data (F-288; 20261207010000_petro_frac.sql): one line per well event fractured
 * in Alberta since 2013, kept by the "Load frac data" workflow. Members only read.
 */

export interface FracDbRow {
  uwi: string;
  first_frac_date: string;
  last_frac_date: string;
  fracs: number;
  stages: number | null;
  /** Decimal strings, as stored. Water: null when a report gave no volume (F-333). */
  water_m3: string | null;
  /** Reports that gave no water volume; null for a row loaded before F-333. */
  water_unknown_reports: number | null;
  /** Null when a component was left out (F-360). */
  proppant_t: string | null;
  upgrade_hint_t: string | null;
  refrac_proppant_t: string | null;
  /** Components left out; null for a row loaded before F-360. */
  proppant_unknown_components: number | null;
  refrac_unknown_components: number | null;
  max_tvd_m: string | null;
  suspect: boolean;
}

/** The latest load. */
export interface FracLoad {
  loadedAt: string;
  /** The AER file's own date. */
  sourceDate: string | null;
  wells: number;
}

export interface FracDatabase {
  /** Members: the latest load and the fractured well events of one licence. */
  fracOfLicence(
    ctx: PetroleumContext,
    licence: string,
  ): Promise<{ load: FracLoad | null; rows: FracDbRow[] }>;
}

/**
 * One snapshot, read only: the load and the rows are of the same committed state, never a load
 * that committed between the two statements (F-333-D1-02).
 */
const SNAPSHOT = 'isolation level repeatable read read only';

export function fracQueries(sql: postgres.Sql): FracDatabase {
  return {
    fracOfLicence(ctx, licence) {
      return sql.begin(SNAPSHOT, async (tx) => {
        // The load replaces the wells with TRUNCATE, which an older snapshot would see as an
        // empty table: so the wells' lock is taken before the snapshot (LOCK and SET take none),
        // waiting for a load in progress to commit (F-333-R1-01). A load never takes as long.
        await tx`set local lock_timeout = '10s'`;
        await tx`lock table petro.frac_wells in access share mode`;
        await tx`select set_config('statement_timeout', '15s', true),
                        set_config('petro.user_id', ${ctx.userId}, true),
                        set_config('petro.organization_id', ${ctx.organizationId}, true),
                        set_config('petro.member_role', ${ctx.role}, true),
                        set_config('petro.request_id', ${ctx.requestId}, true)`;
        const [load] = await tx<{ loaded_at: Date; source_date: string | null; wells: number }[]>`
          select loaded_at, to_char(source_date, 'YYYY-MM-DD') as source_date, wells
          from petro.frac_loads order by id desc limit 1`;
        const rows = await tx<FracDbRow[]>`
          select uwi, to_char(first_frac_date, 'YYYY-MM-DD') as first_frac_date,
                 to_char(last_frac_date, 'YYYY-MM-DD') as last_frac_date, fracs, stages,
                 water_m3::text as water_m3, water_unknown_reports, proppant_t::text as proppant_t,
                 upgrade_hint_t::text as upgrade_hint_t,
                 refrac_proppant_t::text as refrac_proppant_t, proppant_unknown_components,
                 refrac_unknown_components, max_tvd_m::text as max_tvd_m,
                 suspect
          from petro.frac_wells where licence_number = ${licence}
          order by uwi`;
        return {
          load: load
            ? {
                loadedAt: load.loaded_at.toISOString(),
                sourceDate: load.source_date,
                wells: load.wells,
              }
            : null,
          rows,
        };
      });
    },
  };
}
