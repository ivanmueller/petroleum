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
  /**
   * The number of the load that last read it, as decimal text (F-351-R1-01): the latest load's
   * when it read it. Absent from rows made before F-351.
   */
  read_by?: string;
}

/**
 * A file a load did not read (F-351, 20261221010000_petro_price_load_unread.sql): its load, its
 * kind, the months it is listed for (YYYY-MM, both included) and why. Only files that cover months.
 */
export interface UnreadDbRow {
  /** The load's number as decimal text, so no digit is lost. */
  load_id: string;
  url: string;
  kind: 'sheet' | 'letter';
  first_month: string;
  last_month: string;
  reason: string;
}

/** A series' month whose latest version is withdrawn (F-355), with that version's own address. */
export interface WithdrawnDbRow {
  series: string;
  month: string;
  source_url: string;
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
  /**
   * Members: the latest load, every price by series and month, every file a load did not read that
   * covers months (F-351), and the months whose latest version is withdrawn (F-355).
   */
  prices(ctx: PetroleumContext): Promise<{
    load: PriceLoad | null;
    rows: PriceDbRow[];
    unread: UnreadDbRow[];
    withdrawn: WithdrawnDbRow[];
  }>;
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
          from petro.price_loads l
          -- The table's number, not the text it is given out as (F-568): 10 is later than 9.
          order by l.id desc limit 1`;
        const rows = await tx<(Omit<PriceDbRow, 'kept_from'> & { kept_from: Date | null })[]>`
          select c.series, to_char(c.month, 'YYYY-MM') as month, c.price::text as price, c.unit,
                 c.source_url, c.kept_from,
                 coalesce(k.last_read_load_id, l.id)::text as read_by
          from petro.reference_prices_current c
          cross join (select max(id) as id from petro.price_loads) l
          left join petro.price_load_kept k
            on k.load_id = l.id and k.series = c.series and k.month = c.month
          order by c.series, c.month`;
        // Every load's, newest first: a later listing that leaves a file out does not take its
        // status away (F-351-D1-04).
        const unread = await tx<UnreadDbRow[]>`
          select load_id::text as load_id, url, kind, to_char(first_month, 'YYYY-MM') as first_month,
                 to_char(last_month, 'YYYY-MM') as last_month, reason
          from petro.price_load_unread u
          where u.first_month is not null
          -- As above (F-568).
          order by u.load_id desc, u.url, u.first_month`;
        const withdrawn = await tx<WithdrawnDbRow[]>`
          select r.series, to_char(r.month, 'YYYY-MM') as month, r.source_url
          from (
            select distinct on (series, month) series, month, load_id, source_url
            from petro.reference_prices
            order by series, month, load_id desc
          ) r
          join petro.price_withdrawals w using (series, month, load_id)
          order by r.series, r.month`;
        return {
          unread,
          withdrawn,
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
