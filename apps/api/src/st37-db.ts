import type { St37StatusClass, ZoneWell } from '@grain/domain';
import type postgres from 'postgres';

import type { PetroleumContext } from './petroleum-db';

/**
 * Alberta's wells from the AER's ST37 list (F-243 part 4; 20261122010000_petro_st37_wells.sql),
 * several plays side by side, each well with its field and pool (F-256;
 * 20261125010000_petro_plays_fields_pools.sql). Loaded by hand by the "Load ST37 wells"
 * workflow; members only read.
 */

export interface St37Box {
  west: number;
  south: number;
  east: number;
  north: number;
}

export interface St37WellRow {
  uwi: string;
  licenceNumber: string;
  wellName: string | null;
  licensee: string | null;
  statusClass: St37StatusClass;
  statusFluid: string | null;
  statusType: string | null;
  spudDate: string | null;
  totalDepthM: number | null;
  trueVerticalDepthM: number | null;
  surface: [number, number];
  bottom: [number, number];
  path: [number, number][] | null;
  /** What the licence planned (Petrinex), when the load read it. */
  licenceDate: string | null;
  plannedOperation: string | null;
  plannedFormation: string | null;
  plannedDepthM: number | null;
  /** The planned bottom hole of a well with no drilled path yet, or null. */
  plannedBottom: [number, number] | null;
  /** The play the well was loaded for ("duvernay"), or null for a rectangle's well. */
  formation: string | null;
  /** The field and pool of the string its status comes from; names from the AER's ST103 list. */
  fieldCode: number | null;
  fieldName: string | null;
  poolCode: number | null;
  poolName: string | null;
}

/** A well of the answer for a parcel's surroundings (F-569-5). */
export interface St37NearWellRow extends St37WellRow {
  /** Loaded for lying near a parcel on sale; its date is then the circles' load's. */
  nearParcel: boolean;
  /** The pools its commingled pool brings together; null when not known, or for any other pool. */
  pools: string[] | null;
}

/** The circles loaded whole (`petro.st37_circles`) whose middle lies in the box, and their load. */
export interface St37Near {
  loadedAt: string;
  sourceDate: string | null;
  circles: { at: [number, number]; km: number }[];
}

/** The latest load of one play (or of a rectangle, `formation` null) that still has wells. */
export interface St37Load {
  /** The load's number: with the play's key, what its zones are kept under. */
  id: string;
  loadedAt: string;
  sourceDate: string | null;
  area: St37Box;
  /** The formation loaded whole ("duvernay"), or null when the load was a rectangle. */
  formation: string | null;
  /** How many wells the play holds, by status. */
  totals: Partial<Record<St37StatusClass, number>>;
}

/** A leg with its depth along the path (F-261; 20261129010000_petro_st37_depths.sql). */
export interface St37DeepLeg {
  uwi: string;
  licenceNumber: string;
  licensee: string | null;
  statusClass: St37StatusClass;
  /** Whether the AER surveyed the path (true) or worked it out (false); null when not said. */
  surveyed: boolean | null;
  /** Whether it is a leg of the well asked for. */
  own: boolean;
  surface: [number, number];
  kbElevationM: number | null;
  groundElevationM: number | null;
  /** [longitude, latitude, metres above sea level] from the surface down; null when not loaded. */
  points: [number, number, number][] | null;
}

export interface St37Database {
  /**
   * Members: every leg under the licence of the well asked for, the leg asked for first, then
   * up to `limit` other wells' legs that have a path with depth and start within `km`
   * kilometres of it, the nearest first (one more than `limit` tells the caller there are
   * more). Empty when the well is not in the copy. `loadedAt` is the latest load's time.
   */
  st37Well3d(
    ctx: PetroleumContext,
    uwi: string,
    km: number,
    limit: number,
  ): Promise<{ loadedAt: string | null; legs: St37DeepLeg[] }>;
  /**
   * Members: the latest load of each play, newest first, and up to `limit` wells whose surface
   * hole lies in the box (one more than `limit` tells the caller the box holds more).
   */
  st37Wells(
    ctx: PetroleumContext,
    box: St37Box,
    limit: number,
  ): Promise<{ loads: St37Load[]; wells: St37WellRow[] }>;
  /**
   * Members (F-569-5): the same, with the wells loaded only for lying near a parcel on sale, which no
   * other reader gives. `near` is null when no circle is loaded: nothing may then be called whole.
   */
  st37NearWells(
    ctx: PetroleumContext,
    box: St37Box,
    limit: number,
  ): Promise<{
    loads: St37Load[];
    wells: St37NearWellRow[];
    near: St37Near | null;
    /** The first month any production load reads, `YYYY-MM`: no well's start is known before it. */
    productionFrom: string | null;
  }>;
  /**
   * Members: every drilled well of a play (not the licensed or the ones being drilled), for
   * the zones where they cluster (F-255).
   */
  st37Drilled(ctx: PetroleumContext, formation: string): Promise<ZoneWell[]>;
  /**
   * Members (F-452): every leg loaded under one licence, wherever its surface hole lies, by UWI,
   * at most `limit + 1` (one more tells the caller it was cut).
   */
  st37Licence(ctx: PetroleumContext, licence: string, limit: number): Promise<St37WellRow[]>;
  /**
   * Members (F-254 part 3b): the AER's field named as typed (its exact name, any case; else the
   * one field whose name starts so), the pool of that name in it when one is asked for, and how
   * many loaded wells lie in them with the box around their surface and bottom holes.
   */
  st37FieldFind(ctx: PetroleumContext, field: string, pool: string | null): Promise<St37FieldFound>;
}

export interface St37FieldFound {
  field: { code: number; name: string } | null;
  /** The pool asked for in the field; null when none was asked for or none has that name. */
  pool: { code: number; name: string } | null;
  /** The loaded wells in the field (and the pool), and their box [west, south, east, north]. */
  wells: number;
  bounds: [number, number, number, number] | null;
}

/** Typed text for LIKE, its wildcards taken literally. */
const likeText = (text: string) => text.replace(/[\\%_]/g, (ch) => `\\${ch}`);

interface WellDbRow {
  uwi: string;
  licence_number: string;
  well_name: string | null;
  licensee: string | null;
  status_class: St37StatusClass;
  status_fluid: string | null;
  status_type: string | null;
  spud_date: string | null;
  total_depth_m: string | null;
  true_vertical_depth_m: string | null;
  surface_longitude: string;
  surface_latitude: string;
  bottom_longitude: string;
  bottom_latitude: string;
  path: [number, number][] | null;
  licence_date: string | null;
  planned_operation: string | null;
  planned_formation: string | null;
  planned_depth_m: string | null;
  planned_bottom_longitude: string | null;
  planned_bottom_latitude: string | null;
  formation: string | null;
  field_code: number | null;
  field_name: string | null;
  pool_code: number | null;
  pool_name: string | null;
}

interface NearWellDbRow extends WellDbRow {
  near_parcel: boolean;
  pools: string[] | null;
}

interface CirclesDbRow {
  loaded_at: Date;
  source_date: string | null;
  circles: [number, number, number][];
}

interface LoadDbRow {
  id: string;
  loaded_at: Date;
  source_date: string | null;
  formation: string | null;
  west: string;
  south: string;
  east: string;
  north: string;
}

interface DeepDbRow {
  uwi: string;
  licence_number: string;
  licensee: string | null;
  status_class: St37StatusClass;
  path_surveyed: boolean | null;
  own: boolean;
  surface_longitude: string;
  surface_latitude: string;
  kb_elevation_m: string | null;
  ground_elevation_m: string | null;
  path_3d: [number, number, number][] | null;
}

const num = (value: string | null) => (value === null ? null : Number(value));

async function asMember(tx: postgres.TransactionSql, ctx: PetroleumContext) {
  await tx`select set_config('statement_timeout', '10s', true),
                  set_config('petro.user_id', ${ctx.userId}, true),
                  set_config('petro.organization_id', ${ctx.organizationId}, true),
                  set_config('petro.member_role', ${ctx.role}, true),
                  set_config('petro.request_id', ${ctx.requestId}, true)`;
}

/** A well's row as the map and the well's panel read it. */
function wellRow(r: WellDbRow): St37WellRow {
  return {
    uwi: r.uwi,
    licenceNumber: r.licence_number,
    wellName: r.well_name,
    licensee: r.licensee,
    statusClass: r.status_class,
    statusFluid: r.status_fluid,
    statusType: r.status_type,
    spudDate: r.spud_date,
    totalDepthM: num(r.total_depth_m),
    trueVerticalDepthM: num(r.true_vertical_depth_m),
    surface: [Number(r.surface_longitude), Number(r.surface_latitude)],
    bottom: [Number(r.bottom_longitude), Number(r.bottom_latitude)],
    path: r.path,
    licenceDate: r.licence_date,
    plannedOperation: r.planned_operation,
    plannedFormation: r.planned_formation,
    plannedDepthM: num(r.planned_depth_m),
    plannedBottom:
      r.planned_bottom_longitude !== null && r.planned_bottom_latitude !== null
        ? [Number(r.planned_bottom_longitude), Number(r.planned_bottom_latitude)]
        : null,
    formation: r.formation,
    fieldCode: r.field_code,
    fieldName: r.field_name,
    poolCode: r.pool_code,
    poolName: r.pool_name,
  };
}

/**
 * One snapshot for the wells answer (F-507-1): a load committing between its statements cannot
 * pair one load's wells with another load's date.
 */
export const ST37_SNAPSHOT = 'isolation level repeatable read read only';

/**
 * The wells the screens are given: not those loaded only for lying near a parcel on sale, which only
 * `st37NearWells` gives, to the page that asks for them (F-569-5). Without it, one of them, of no play,
 * would also bring back the load of a rectangle long gone, with its date and its area (F-569-4). The
 * wells are `w` in the query.
 */
export const held = (tx: postgres.TransactionSql) =>
  tx`(w.formation is not null or not w.near_parcel)`;

/** Each play's latest load, newest first, with its wells by status; the wells counted are those `held`. */
async function latestLoads(tx: postgres.TransactionSql): Promise<St37Load[]> {
  // Each play's latest load; a play whose wells are gone is not listed.
  const loads = await tx<LoadDbRow[]>`
    select distinct on (formation) id::text as id, loaded_at,
           source_date::text as source_date, formation, west, south, east, north
    from petro.st37_loads l
    where exists (select 1 from petro.st37_wells w
                  where w.formation is not distinct from l.formation
                    and ${held(tx)})
    -- The load's number, not its text: load 10 is later than load 9 (F-507-1-R1-01).
    order by l.formation, l.id desc`;
  const totals = await tx<
    { formation: string | null; status_class: St37StatusClass; wells: number }[]
  >`
    select formation, status_class, count(*)::int as wells
    from petro.st37_wells w where ${held(tx)} group by formation, status_class`;
  return loads
    .map((load) => ({
      id: load.id,
      loadedAt: load.loaded_at.toISOString(),
      sourceDate: load.source_date,
      area: {
        west: Number(load.west),
        south: Number(load.south),
        east: Number(load.east),
        north: Number(load.north),
      },
      formation: load.formation,
      totals: Object.fromEntries(
        totals.filter((t) => t.formation === load.formation).map((t) => [t.status_class, t.wells]),
      ),
    }))
    .sort((a, b) => Number(b.id) - Number(a.id));
}

/** What an answer's wells are read from, `w` with its field and its pool `p`, and their columns. */
const wellColumns = (tx: postgres.TransactionSql) => tx`
  w.uwi, w.licence_number, w.well_name, w.licensee, w.status_class,
         w.status_fluid, w.status_type, w.spud_date::text as spud_date, w.total_depth_m,
         w.true_vertical_depth_m, w.surface_longitude, w.surface_latitude,
         w.bottom_longitude, w.bottom_latitude, w.path,
         w.licence_date::text as licence_date, w.planned_operation, w.planned_formation,
         w.planned_depth_m, w.planned_bottom_longitude, w.planned_bottom_latitude,
         w.formation, w.field_code, f.name as field_name, w.pool_code,
         p.name as pool_name`;
const wellsIn = (tx: postgres.TransactionSql, box: St37Box) => tx`
  from petro.st37_wells w
  left join petro.fields f on f.field_code = w.field_code
  left join petro.pools p on p.field_code = w.field_code and p.pool_code = w.pool_code
  where w.surface_longitude between ${box.west} and ${box.east}
    and w.surface_latitude between ${box.south} and ${box.north}`;

export function st37Queries(sql: postgres.Sql): St37Database {
  return {
    st37Wells(ctx, box, limit) {
      return sql.begin(ST37_SNAPSHOT, async (tx) => {
        await asMember(tx, ctx);
        const loads = await latestLoads(tx);
        const rows = await tx<WellDbRow[]>`
          select ${wellColumns(tx)} ${wellsIn(tx, box)} and ${held(tx)}
          order by w.uwi
          limit ${limit + 1}`;
        return { loads, wells: rows.map(wellRow) };
      });
    },
    st37NearWells(ctx, box, limit) {
      return sql.begin(ST37_SNAPSHOT, async (tx) => {
        await asMember(tx, ctx);
        const loads = await latestLoads(tx);
        // The names as JSON: the Worker's connection does not fetch the types of Postgres's lists.
        const rows = await tx<NearWellDbRow[]>`
          select ${wellColumns(tx)}, w.near_parcel, to_jsonb(p.members) as pools ${wellsIn(tx, box)}
          order by w.uwi
          limit ${limit + 1}`;
        // Every circle is of one load: each run replaces them all.
        const [near] = await tx<CirclesDbRow[]>`
          select l.loaded_at, l.source_date::text as source_date,
                 coalesce(jsonb_agg(jsonb_build_array(c.longitude, c.latitude, c.km)
                                    order by c.longitude, c.latitude)
                   filter (where c.longitude between ${box.west} and ${box.east}
                             and c.latitude between ${box.south} and ${box.north}), '[]') as circles
          from petro.st37_circles c join petro.st37_loads l on l.id = c.load_id
          group by l.id
          order by l.id desc
          limit 1`;
        const [production] = await tx<{ from: string | null }[]>`
          select to_char(min(first_month), 'YYYY-MM') as "from" from petro.production_loads`;
        return {
          loads,
          productionFrom: production?.from ?? null,
          wells: rows.map((r) => ({ ...wellRow(r), nearParcel: r.near_parcel, pools: r.pools })),
          near: near
            ? {
                loadedAt: near.loaded_at.toISOString(),
                sourceDate: near.source_date,
                circles: near.circles.map(([lon, lat, km]) => ({ at: [lon, lat], km })),
              }
            : null,
        };
      });
    },
    st37Well3d(ctx, uwi, km, limit) {
      return sql.begin(async (tx) => {
        await asMember(tx, ctx);
        const [load] = await tx<{ loaded_at: Date }[]>`
          select loaded_at from petro.st37_loads order by id desc limit 1`;
        // The well's own legs, whatever they hold, then the others nearby that have a path with
        // depth: found by the box around the well's surface hole (the index by place), the
        // nearest first.
        const rows = await tx<DeepDbRow[]>`
          with picked as (
            select licence_number, surface_longitude as lon, surface_latitude as lat,
                   (${km}::float8 / 110.574)::numeric as dlat,
                   (${km}::float8 / (111.320 * cos(radians(surface_latitude::float8))))::numeric
                     as dlon
            from petro.st37_wells w where uwi = ${uwi} and ${held(tx)}
          ), legs as (
            select w.uwi, w.licence_number, w.licensee, w.status_class, w.path_surveyed,
                   w.surface_longitude, w.surface_latitude, w.kb_elevation_m,
                   w.ground_elevation_m, w.path_3d, true as own, 0::float8 as away
            from petro.st37_wells w, picked p
            where w.licence_number = p.licence_number and ${held(tx)}
            union all
            (select w.uwi, w.licence_number, w.licensee, w.status_class, w.path_surveyed,
                    w.surface_longitude, w.surface_latitude, w.kb_elevation_m,
                    w.ground_elevation_m, w.path_3d, false as own,
                    ((w.surface_longitude - p.lon)::float8 * cos(radians(p.lat::float8))) ^ 2
                      + ((w.surface_latitude - p.lat)::float8) ^ 2 as away
             from petro.st37_wells w, picked p
             where w.licence_number <> p.licence_number
               and w.path_3d is not null
               and ${held(tx)}
               and w.surface_longitude between p.lon - p.dlon and p.lon + p.dlon
               and w.surface_latitude between p.lat - p.dlat and p.lat + p.dlat
             order by away, w.uwi
             limit ${limit + 1})
          )
          select uwi, licence_number, licensee, status_class, path_surveyed, own,
                 surface_longitude, surface_latitude, kb_elevation_m, ground_elevation_m, path_3d
          from legs
          order by own desc, (uwi = ${uwi}) desc, away, uwi`;
        return {
          loadedAt: load?.loaded_at.toISOString() ?? null,
          legs: rows.map((r) => ({
            uwi: r.uwi,
            licenceNumber: r.licence_number,
            licensee: r.licensee,
            statusClass: r.status_class,
            surveyed: r.path_surveyed,
            own: r.own,
            surface: [Number(r.surface_longitude), Number(r.surface_latitude)],
            kbElevationM: num(r.kb_elevation_m),
            groundElevationM: num(r.ground_elevation_m),
            points: r.path_3d,
          })),
        };
      });
    },
    st37FieldFind(ctx, field, pool) {
      return sql.begin(async (tx) => {
        await asMember(tx, ctx);
        let fields = await tx<{ field_code: number; name: string }[]>`
          select field_code, name from petro.fields where upper(name) = upper(${field}) limit 2`;
        if (fields.length === 0) {
          fields = await tx<{ field_code: number; name: string }[]>`
            select field_code, name from petro.fields
            where upper(name) like upper(${likeText(field)}) || '%' order by name limit 2`;
        }
        const one = fields.length === 1 ? fields[0] : undefined;
        if (!one) return { field: null, pool: null, wells: 0, bounds: null };
        let found: { pool_code: number; name: string } | undefined;
        if (pool !== null) {
          [found] = await tx<{ pool_code: number; name: string }[]>`
            select pool_code, name from petro.pools
            where field_code = ${one.field_code} and upper(name) = upper(${pool}) limit 1`;
          if (!found) {
            return {
              field: { code: one.field_code, name: one.name },
              pool: null,
              wells: 0,
              bounds: null,
            };
          }
        }
        const [box] = await tx<
          {
            wells: number;
            west: string | null;
            south: string | null;
            east: string | null;
            north: string | null;
          }[]
        >`
          select count(*)::int as wells,
                 least(min(surface_longitude), min(bottom_longitude))::text as west,
                 least(min(surface_latitude), min(bottom_latitude))::text as south,
                 greatest(max(surface_longitude), max(bottom_longitude))::text as east,
                 greatest(max(surface_latitude), max(bottom_latitude))::text as north
          from petro.st37_wells w
          where field_code = ${one.field_code} and ${held(tx)}
            and (${found?.pool_code ?? null}::int is null or pool_code = ${found?.pool_code ?? null})`;
        const wells = box?.wells ?? 0;
        return {
          field: { code: one.field_code, name: one.name },
          pool: found ? { code: found.pool_code, name: found.name } : null,
          wells,
          bounds:
            wells > 0 && box?.west && box.south && box.east && box.north
              ? [Number(box.west), Number(box.south), Number(box.east), Number(box.north)]
              : null,
        };
      });
    },
    st37Licence(ctx, licence, limit) {
      return sql.begin(async (tx) => {
        await asMember(tx, ctx);
        const rows = await tx<WellDbRow[]>`
          select w.uwi, w.licence_number, w.well_name, w.licensee, w.status_class,
                 w.status_fluid, w.status_type, w.spud_date::text as spud_date, w.total_depth_m,
                 w.true_vertical_depth_m, w.surface_longitude, w.surface_latitude,
                 w.bottom_longitude, w.bottom_latitude, w.path,
                 w.licence_date::text as licence_date, w.planned_operation, w.planned_formation,
                 w.planned_depth_m, w.planned_bottom_longitude, w.planned_bottom_latitude,
                 w.formation, w.field_code, f.name as field_name, w.pool_code,
                 p.name as pool_name
          from petro.st37_wells w
          left join petro.fields f on f.field_code = w.field_code
          left join petro.pools p on p.field_code = w.field_code and p.pool_code = w.pool_code
          where w.licence_number = ${licence} and ${held(tx)}
          order by w.uwi
          limit ${limit + 1}`;
        return rows.map(wellRow);
      });
    },
    st37Drilled(ctx, formation) {
      return sql.begin(async (tx) => {
        await asMember(tx, ctx);
        const rows = await tx<
          Pick<
            WellDbRow,
            'surface_longitude' | 'surface_latitude' | 'bottom_longitude' | 'bottom_latitude'
          >[]
        >`
          select surface_longitude, surface_latitude, bottom_longitude, bottom_latitude
          from petro.st37_wells
          where formation = ${formation} and status_class not in ('licensed', 'drilling')
          order by uwi`;
        return rows.map((d) => ({
          surface: [Number(d.surface_longitude), Number(d.surface_latitude)] as const,
          bottom: [Number(d.bottom_longitude), Number(d.bottom_latitude)] as const,
        }));
      });
    },
  };
}
