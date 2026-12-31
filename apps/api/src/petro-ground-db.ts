import type { Bbox } from '@grain/domain';
import type postgres from 'postgres';

import type { PetroleumContext } from './petroleum-db';

/**
 * The ground around the parcels on offer (F-557-5; 20261231010000_petro_ground.sql): the province's
 * roads, the First Nations reserves, and what a satellite picture shows, with the picture. Loaded by
 * hand by the "Load roads and well pads" workflow; members only read.
 */
export interface GroundRows {
  load: { loadedAt: string; parcels: number; wellsDate: string | null } | null;
  squares: { x: number; y: number; seen: string | null; read_share: number }[];
  roads: {
    source: string;
    kind: string | null;
    seen: string | null;
    path: number[];
    breaks: number[];
  }[];
  sites: { seen: string; lon: number; lat: number; hectares: number; wells: number }[];
  reserves: { code: string; name: string; nation: string; path: number[]; rings: number[] }[];
}
/** The squares a box touches, both ends included. */
export interface SquareSpan {
  west: number;
  north: number;
  east: number;
  south: number;
}

export interface GroundDatabase {
  /**
   * Members: the latest load, and what of it touches `box`, at most `limit` roads; the reserves that
   * touch the wider `reach`.
   */
  ground(
    ctx: PetroleumContext,
    box: Bbox,
    span: SquareSpan,
    reach: Bbox,
    limit: number,
  ): Promise<GroundRows>;
  /** Members: the pictures of the squares, each a JPEG in base64. */
  groundPictures(
    ctx: PetroleumContext,
    span: SquareSpan,
  ): Promise<{ x: number; y: number; seen: string; jpeg: string }[]>;
}

async function readAs(tx: postgres.TransactionSql, ctx: PetroleumContext) {
  await tx`select set_config('statement_timeout', '15s', true),
                  set_config('petro.user_id', ${ctx.userId}, true),
                  set_config('petro.organization_id', ${ctx.organizationId}, true),
                  set_config('petro.member_role', ${ctx.role}, true),
                  set_config('petro.request_id', ${ctx.requestId}, true)`;
}

export function groundQueries(sql: postgres.Sql): GroundDatabase {
  return {
    ground(ctx, box, span, reach, limit) {
      // One moment for every table: a load put in place between two of them is not mixed in.
      return sql.begin('isolation level repeatable read', async (tx) => {
        await readAs(tx, ctx);
        const [load] = await tx<
          { loaded_at: Date; parcels: number; wells_date: string | null }[]
        >`select loaded_at, parcels, wells_date::text as wells_date
          from petro.ground_loads order by id desc limit 1`;
        const squares = await tx<GroundRows['squares']>`
          select x, y, seen::text as seen, read_share::float8 as read_share
          from petro.ground_squares
          where x between ${span.west} and ${span.east} and y between ${span.north} and ${span.south}
          order by y, x`;
        // Arrays as JSON: the connection reads no array types (connectionOptions), JSON it does.
        const roads = await tx<GroundRows['roads']>`
          select source, kind, seen::text as seen, to_jsonb(path) as path, to_jsonb(breaks) as breaks
          from petro.ground_roads
          where bounds && box(point(${box.west}, ${box.south}), point(${box.east}, ${box.north}))
          order by source desc, id
          limit ${limit}`;
        const sites = await tx<GroundRows['sites']>`
          select seen::text as seen, at[0] as lon, at[1] as lat, hectares::float8 as hectares, wells
          from petro.ground_sites
          where bounds && box(point(${box.west}, ${box.south}), point(${box.east}, ${box.north}))
          order by id`;
        const reserves = await tx<GroundRows['reserves']>`
          select code, name, nation, to_jsonb(path) as path, to_jsonb(rings) as rings
          from petro.reserves
          where bounds && box(point(${reach.west}, ${reach.south}), point(${reach.east}, ${reach.north}))
          order by id`;
        return {
          load: load
            ? {
                loadedAt: load.loaded_at.toISOString(),
                parcels: load.parcels,
                wellsDate: load.wells_date,
              }
            : null,
          squares,
          roads,
          sites,
          reserves,
        };
      });
    },
    groundPictures(ctx, span) {
      return sql.begin(async (tx) => {
        await readAs(tx, ctx);
        return tx<{ x: number; y: number; seen: string; jpeg: string }[]>`
          select x, y, seen::text as seen, translate(encode(picture, 'base64'), E'\n', '') as jpeg
          from petro.ground_squares
          where picture is not null and x between ${span.west} and ${span.east}
            and y between ${span.north} and ${span.south}
          order by y, x`;
      });
    },
  };
}
