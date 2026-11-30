import type postgres from 'postgres';

import type { PetroleumContext } from './petroleum-db';

/**
 * Alberta's royalty prices (F-285; 20261206010000_petro_prices.sql): each series' month at its
 * latest version, and the latest load (F-332, 20261218010000_petro_price_versions.sql; its number, F-332-4). Members
 * only read.
 */

export interface PriceDbRow {
  series: string;
  /** YYYY-MM. */
  month: string;
  /** As stored, a decimal string. */
  price: string;
  unit: string;
  source_url: string;
  /** When the load that last read it ran, when the latest load did not read it (kept); else null. */
  kept_from: string | null;
}

/** The latest load. */
export interface PriceLoad {
  /**
   * The load's own number (F-332-4), so two views can tell which load each read: a bigint, sent
   * as its decimal text so no digit is lost (F-332-4-R1-02).
   */
  id: string;
  loadedAt: string;
  prices: number;
  firstMonth: string | null;
  lastMonth: string | null;
  /** How many of the province's files could not be read; their months keep their last price. */
  unread: number;
}

export interface PricesDatabase {
  /** Members: the latest load and every price, by series and month. */
  prices(ctx: PetroleumContext): Promise<{ load: PriceLoad | null; rows: PriceDbRow[] }>;
}

/**
 * One snapshot, read only: the load and the prices are of the same committed state, never a load
 * that committed between the two statements (F-332-D1-05).
 */
const SNAPSHOT = 'isolation level repeatable read read only';

export function priceQueries(sql: postgres.Sql): PricesDatabase {
  return {
    prices(ctx) {
      return sql.begin(SNAPSHOT, async (tx) => {
        await tx`select set_config('statement_timeout', '15s', true),
                        set_config('petro.user_id', ${ctx.userId}, true),
                        set_config('petro.organization_id', ${ctx.organizationId}, true),
                        set_config('petro.member_role', ${ctx.role}, true),
                        set_config('petro.request_id', ${ctx.requestId}, true)`;
        const [load] = await tx<
          {
            id: string;
            loaded_at: Date;
            prices: number;
            first_month: string | null;
            last_month: string | null;
            unread: number;
          }[]
        >`
          select id::text as id, loaded_at, prices, to_char(first_month, 'YYYY-MM') as first_month,
                 to_char(last_month, 'YYYY-MM') as last_month, cardinality(unread) as unread
          from petro.price_loads order by id desc limit 1`;
        const rows = await tx<(Omit<PriceDbRow, 'kept_from'> & { kept_from: Date | null })[]>`
          select series, to_char(month, 'YYYY-MM') as month, price::text as price, unit,
                 source_url, kept_from
          from petro.reference_prices_current
          order by series, month`;
        return {
          load: load
            ? {
                id: load.id,
                loadedAt: load.loaded_at.toISOString(),
                prices: load.prices,
                firstMonth: load.first_month,
                lastMonth: load.last_month,
                unread: load.unread,
              }
            : null,
          rows: rows.map((row) => ({
            ...row,
            kept_from: row.kept_from ? row.kept_from.toISOString() : null,
          })),
        };
      });
    },
  };
}
