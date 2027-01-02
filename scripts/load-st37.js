#!/usr/bin/env node
// Writes the SQL that loads the AER's ST37 wells into the oil and gas database: the Duvernay whole
// (F-252) and every well producing near a parcel whose sale is to come, whatever its zone (F-569-4),
// with the AER's names of fields and pools (ST103, F-256). Run by .github/workflows/load-st37.yml,
// "Load ST37 wells", in three steps:
//
//   node --experimental-strip-types scripts/load-st37.js pick <formation> \
//     <pool-strings.geojson> <well-licence.csv> <dir>
//   node --experimental-strip-types scripts/load-st37.js near <parcels.csv> <surface.csv> \
//     <strings.csv> <dir>
//   node --experimental-strip-types scripts/load-st37.js load <dir> <FieldPoolList.txt> \
//     <st37-url> <st37-date|-> <st103-url> <st103-date|-> > load.sql
//
// `pick` reads the formation's production strings (cut from ST37 by pool code) and Petrinex's public
// Well Licence file, and writes <dir>/play.csv (every licence of the formation) and
// <dir>/licences.json (what each licence planned). `near` reads the middle of each parcel
// ("longitude,latitude" a line), the place of every surface hole of the province and the mode of every
// production string, and writes <dir>/near.json (the circles, and the licences producing in one) and
// <dir>/licences.csv (both lists together, which ogr2ogr cuts the layers by). `load` reads the four
// layers so cut (surface, bottom, strings and paths.geojson, EPSG:4326; the paths with their
// elevations, -dim XYZ, for the 3D view, F-261) and gives each well of the play with no drilled path
// yet its planned bottom hole, the legal subdivision in its UWI, placed from the province's township
// grid (F-243 part 4b).
//
// The SQL is one transaction for the wells, the circles and the names (F-375): the database then holds
// exactly this run's, all from one ST37 file, or stays as it was. Only rows that differ are written:
// rewriting them all left the tables at twice their size (measured, F-569-4). It is refused if the
// database would pass 430 MB, 20 less than the other loaders' limit, to leave them room. The AER's and
// Petrinex's data is never written to the repository: the files live only on the runner.

import { readFileSync, writeFileSync } from 'node:fs';
import { TextDecoder } from 'node:util';
import { basename, join } from 'node:path';
import { URLSearchParams, pathToFileURL } from 'node:url';

import {
  buildSt37Wells,
  isProducer,
  kilometresApart,
  ST37_FORMATIONS,
  st37CsvFields,
  st37FieldPools,
  st37FormationLicences,
  st37LsdCentres,
  st37LsdKey,
  st37Mode,
  st37NeedsPlan,
  st37PlanBottoms,
  st37Uwi,
  st37UwiLsd,
} from '../packages/domain/src/st37.ts';
import { beginLoad } from './review-migration-lock.js';

const BUDGET_BYTES = 430 * 1024 * 1024;
/**
 * The radius of a circle. The page asks for 10 km around a parcel's middle; the 50 metres more keep that
 * inside the circle whatever the rounding of either point.
 */
export const CIRCLE_KM = 10.05;
/** More parcels than any run of sales has had; past it the list handed over is not that. */
const MAX_PARCELS = 3000;
/** The province's surface holes were 541,952 on 2026-12-03: a much shorter list is not whole. */
const MIN_SURFACE_HOLES = 500_000;
/** And its production strings 661,376. */
const MIN_STRINGS = 600_000;
/** The modes of a string making something now: flowing, pumping, gas lift. */
const PRODUCING_MODES = new Set(['10', '11', '12']);
const ALBERTA = { west: -120.1, south: 48.9, east: -109.9, north: 60.1 };
/** The province's township grid, legal subdivisions (as the Worker's daily lists use it). */
const ATS_LSD_QUERY =
  'https://geospatial.alberta.ca/titan/rest/services/base/alberta_township_system/MapServer/20/query';
const LSD_BATCH = 40;

export function usage() {
  return [
    'usage: load-st37.js pick <formation> <pool-strings.geojson> <well-licence.csv> <dir>',
    '       load-st37.js near <parcels.csv> <surface.csv> <strings.csv> <dir>',
    '       load-st37.js load <dir> <FieldPoolList.txt> <st37-url> <st37-date|-> <st103-url> <st103-date|->',
  ].join('\n');
}

/** A value for COPY's CSV format: empty for null, quoted otherwise. */
export function csv(value) {
  if (value === null || value === undefined) return '';
  return `"${String(value).replaceAll('"', '""')}"`;
}

/** SQL text literal. */
function literal(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

/** The box around the wells' surface holes, a little wider, for "Go to the wells loaded". */
export function boxOf(wells) {
  let { east: west, north: south, west: east, south: north } = ALBERTA;
  for (const w of wells) {
    west = Math.min(west, w.surface[0]);
    east = Math.max(east, w.surface[0]);
    south = Math.min(south, w.surface[1]);
    north = Math.max(north, w.surface[1]);
  }
  const round = (n) => Math.round(n * 100) / 100;
  return {
    west: Math.max(ALBERTA.west, round(west - 0.05)),
    south: Math.max(ALBERTA.south, round(south - 0.05)),
    east: Math.min(ALBERTA.east, round(east + 0.05)),
    north: Math.min(ALBERTA.north, round(north + 0.05)),
  };
}

/** The wells' columns the load writes, each with its value. */
const WELL_COLUMNS = {
  uwi: (w) => w.uwi,
  licence_number: (w) => w.licenceNumber,
  well_name: (w) => w.wellName,
  licensee: (w) => w.licensee,
  licence_status: (w) => w.licenceStatus,
  status_class: (w) => w.statusClass,
  status_fluid: (w) => w.statusFluid,
  status_mode: (w) => w.statusMode,
  status_type: (w) => w.statusType,
  pool_code: (w) => w.poolCode,
  field_code: (w) => w.fieldCode,
  spud_date: (w) => w.spudDate,
  final_drill_date: (w) => w.finalDrillDate,
  total_depth_m: (w) => w.totalDepthM,
  true_vertical_depth_m: (w) => w.trueVerticalDepthM,
  surface_longitude: (w) => w.surface[0],
  surface_latitude: (w) => w.surface[1],
  bottom_longitude: (w) => w.bottom[0],
  bottom_latitude: (w) => w.bottom[1],
  path: (w) => (w.path === null ? null : JSON.stringify(w.path)),
  licence_date: (w) => w.licenceDate,
  planned_operation: (w) => w.plannedOperation,
  planned_formation: (w) => w.plannedFormation,
  planned_depth_m: (w) => w.plannedDepthM,
  planned_bottom_longitude: (w) => w.plannedBottom?.[0] ?? null,
  planned_bottom_latitude: (w) => w.plannedBottom?.[1] ?? null,
  formation: (w) => w.formation,
  path_3d: (w) => (w.path3d === null ? null : JSON.stringify(w.path3d)),
  path_surveyed: (w) => w.pathSurveyed,
  kb_elevation_m: (w) => w.kbElevationM,
  ground_elevation_m: (w) => w.groundElevationM,
  near_parcel: (w) => w.nearParcel,
};

/** An array of text for COPY, or null for none. */
const textArray = (values) =>
  values && `{${values.map((v) => `"${v.replaceAll(/["\\]/g, '\\$&')}"`).join(',')}}`;

/**
 * Makes a table hold exactly what its temporary twin holds: the rows gone are deleted, those that
 * differ updated, the new ones inserted. A row that is the same is not written again.
 */
function replaceChanged(table, incoming, keys, columns) {
  const same = keys.map((k) => `i.${k} = t.${k}`).join(' and ');
  const rest = columns.filter((c) => !keys.includes(c));
  const row = (of) => `(${rest.map((c) => `${of}.${c}`).join(', ')})`;
  return {
    remove: `delete from ${table} t where not exists (select 1 from ${incoming} i where ${same});`,
    write: [
      `update ${table} t set ${rest.map((c) => `${c} = i.${c}`).join(', ')} from ${incoming} i where ${same} and ${row('t')} is distinct from ${row('i')};`,
      `insert into ${table} (${columns.join(', ')}) select ${columns.join(', ')} from ${incoming} i where not exists (select 1 from ${table} t where ${same});`,
    ],
  };
}

/**
 * The SQL of one run. `wells` are the play's and those near a parcel, each with its `formation` (the
 * play's key, or null) and `nearParcel`; `circles` the middles of the parcels, none only for a
 * database no sale was ever loaded into; `list` ST103's fields and pools.
 */
export function sqlFor({ wells, circles, list, formation, st37, st103 }) {
  const play = wells.filter((w) => w.formation === formation);
  const near = wells.filter((w) => w.nearParcel);
  const box = boxOf(play);
  const columns = Object.keys(WELL_COLUMNS);
  const members = new Map();
  const keyOf = (p) => `${String(p.fieldCode)}:${String(p.poolCode)}`;
  for (const m of list.members) members.set(keyOf(m), [...(members.get(keyOf(m)) ?? []), m.name]);
  const day = (date) => (date ? `${literal(date)}::date` : 'null');
  const wellsSql = replaceChanged('petro.st37_wells', 'st37_incoming', ['uwi'], columns);
  const fieldsSql = replaceChanged(
    'petro.fields',
    'fields_incoming',
    ['field_code'],
    ['field_code', 'name'],
  );
  const poolColumns = ['field_code', 'pool_code', 'name', 'members'];
  const poolsSql = replaceChanged(
    'petro.pools',
    'pools_incoming',
    ['field_code', 'pool_code'],
    poolColumns,
  );
  const whole = circles.length > 0;
  return [
    '\\set ON_ERROR_STOP on',
    ...beginLoad(),
    "select set_config('statement_timeout', '10min', true);",
    // A list of parcels read as empty would drop every well near one: only a database no sale was ever
    // loaded into may be loaded without circles (F-569-4-D1-01: the land sales' loader needs the
    // play's box first).
    ...(whole
      ? []
      : [
          "do $$ begin if exists (select 1 from petro.land_sale_loads) or exists (select 1 from petro.st37_circles) then raise exception 'No parcel whose sale is to come, in a database that has sales; nothing was loaded.'; end if; end $$;",
        ]),
    `do $$ begin if exists (select 1 from petro.st37_wells where formation <> ${literal(formation)}) then raise exception 'Wells of another play are loaded; nothing was loaded.'; end if; end $$;`,
    'create temporary table st37_incoming (like petro.st37_wells) on commit drop;',
    `copy st37_incoming (${columns.join(', ')}) from stdin with (format csv);`,
    ...wells.map((w) =>
      Object.values(WELL_COLUMNS)
        .map((value) => csv(value(w)))
        .join(','),
    ),
    '\\.',
    'create temporary table fields_incoming (like petro.fields) on commit drop;',
    'copy fields_incoming (field_code, name) from stdin with (format csv);',
    ...[...list.fields.entries()]
      .sort(([a], [b]) => a - b)
      .map(([code, name]) => `${String(code)},${csv(name)}`),
    '\\.',
    'create temporary table pools_incoming (like petro.pools) on commit drop;',
    `copy pools_incoming (${poolColumns.join(', ')}) from stdin with (format csv);`,
    ...list.pools.map(
      (p) =>
        `${String(p.fieldCode)},${String(p.poolCode)},${csv(p.name)},${csv(textArray(members.get(keyOf(p))))}`,
    ),
    '\\.',
    'create unique index on st37_incoming (uwi);',
    'create unique index on fields_incoming (field_code);',
    'create unique index on pools_incoming (field_code, pool_code);',
    'analyze st37_incoming;',
    'analyze pools_incoming;',
    // A field goes after its pools, and comes before them.
    poolsSql.remove,
    fieldsSql.remove,
    ...fieldsSql.write,
    ...poolsSql.write,
    wellsSql.remove,
    ...wellsSql.write,
    'delete from petro.st37_circles;',
    'with load as (',
    '  insert into petro.st37_loads (source_url, source_date, west, south, east, north, wells, formation, circles, near_wells)',
    `  values (${literal(st37.url)}, ${day(st37.date)}, ${String(box.west)}, ${String(box.south)}, ${String(box.east)}, ${String(box.north)}, ${String(play.length)}, ${literal(formation)}, ${whole ? String(circles.length) : 'null'}, ${whole ? String(near.length) : 'null'})`,
    '  returning id',
    ')',
    'insert into petro.st37_circles (load_id, longitude, latitude, km)',
    `select load.id, c.longitude, c.latitude, ${String(CIRCLE_KM)}`,
    `from load, jsonb_to_recordset(${literal(JSON.stringify(circles.map(([longitude, latitude]) => ({ longitude, latitude }))))}::jsonb) as c (longitude numeric, latitude numeric);`,
    'insert into petro.field_pool_loads (source_url, source_date, fields, pools)',
    `values (${literal(st103.url)}, ${day(st103.date)}, ${String(list.fields.size)}, ${String(list.pools.length)});`,
    // Measured inside the transaction, with the new rows written: over the guard, nothing stays. The
    // temporary copies go with the commit, so they do not count (F-569-4-R1-04).
    'do $$',
    'begin',
    `  if pg_database_size(current_database()) - pg_total_relation_size('pg_temp.st37_incoming') - pg_total_relation_size('pg_temp.fields_incoming') - pg_total_relation_size('pg_temp.pools_incoming') > ${String(BUDGET_BYTES)} then`,
    "    raise exception 'Size guard: the oil and gas database would pass 430 MB; nothing was loaded.';",
    '  end if;',
    'end',
    '$$;',
    'commit;',
    "select count(*) as wells, count(*) filter (where formation is not null) as in_play, count(*) filter (where near_parcel) as near_parcels, (select count(*) from petro.st37_circles) as circles, count(path) as with_paths, count(path_3d) as with_depths, count(planned_bottom_longitude) as planned_lines, pg_size_pretty(pg_total_relation_size('petro.st37_wells')) as size, pg_size_pretty(pg_database_size(current_database())) as whole_database from petro.st37_wells;",
    'select (select count(*) from petro.fields) as fields, (select count(*) from petro.pools) as pools, (select count(members) from petro.pools) as commingled_with_pools;',
    '',
  ].join('\n');
}

/** How many refused lines a message names (F-365-1). */
const NAMED = 20;

/**
 * ST103's file as text: Latin-1, the AER's encoding; a file that starts with a UTF-8 byte order
 * mark is UTF-8, read strictly after the mark (F-365-1-D1-03, R1-01): a byte that is not UTF-8
 * throws, so nothing is loaded and no name is changed.
 */
export function readFieldPoolFile(file) {
  const bytes = readFileSync(file);
  const bom = bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  if (!bom) return bytes.toString('latin1');
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(3));
}

/** ST103's fields and pools; a line that cannot be read, or none at all, ends the run. */
function readFieldPools(file) {
  const list = st37FieldPools(readFieldPoolFile(file));
  const reasons = ['cells', 'field', 'pool', 'member', 'long', 'differs'];
  const counts = reasons.map(
    (r) => `${String(list.refused.filter((x) => x.reason === r).length)} ${r}`,
  );
  console.error(
    `ST103: ${String(list.fields.size)} fields, ${String(list.pools.length)} pools, ${String(list.refused.length)} lines not read (${counts.join(', ')}).`,
  );
  if (list.refused.length > 0) {
    // Named by line number and reason only, never their contents (F-365-1).
    const named = list.refused.slice(0, NAMED).map((r) => `line ${String(r.line)} (${r.reason})`);
    const more =
      list.refused.length > NAMED ? `, and ${String(list.refused.length - NAMED)} more` : '';
    console.error(
      `${String(list.refused.length)} line(s) of the field and pool list cannot be read: ${named.join('; ')}${more}; nothing was loaded.`,
    );
    process.exit(1);
  }
  if (list.fields.size === 0) {
    console.error('No fields read: nothing to load.');
    process.exit(1);
  }
  return list;
}

/**
 * A layer's records from the GeoJSON ogr2ogr wrote. A file that is not a feature collection with
 * a list of features cannot be read and refuses the load (F-365-2-D1-03); an empty list is read.
 */
export function readFeatures(file) {
  let json;
  try {
    json = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    json = null;
  }
  if (json?.type !== 'FeatureCollection' || !Array.isArray(json.features)) {
    console.error(`${basename(file)} is not a list of features; nothing was loaded.`);
    process.exit(1);
  }
  // A record that is not an object cannot be read either; named by its position (R1-03).
  const bad = json.features.findIndex(
    (f) => f === null || typeof f !== 'object' || Array.isArray(f),
  );
  if (bad >= 0) {
    console.error(
      `${basename(file)}: record ${String(bad + 1)} is not a feature; nothing was loaded.`,
    );
    process.exit(1);
  }
  return json.features;
}

/** One licence a line, under a header: ogr2ogr joins the ST37 layers to it. */
const licencesCsv = (licences) => ['licence', ...[...licences].sort(), ''].join('\n');

/** The licences of a list `licencesCsv` wrote. */
const licencesIn = (file) =>
  new Set(readFileSync(file, 'utf8').split('\n').slice(1).filter(Boolean));

/**
 * The formation's licences: those of its production strings, and those Petrinex's file says
 * aim at it. Returns the list ogr2ogr cuts by and what each licence planned.
 */
export function pick(formation, poolStrings, licenceCsv) {
  const planned = st37FormationLicences(licenceCsv, formation);
  const licences = new Set(planned.keys());
  let inPools = 0;
  // F-365-2-D1-01: a string in the formation's pools whose licence cannot be read would drop its
  // well without a word; it refuses the load, named by its position in the file.
  const refused = [];
  for (const [i, f] of poolStrings.entries()) {
    const pool = f.properties?.Pool_Code;
    const raw = f.properties?.Well_Licence_Number;
    const licence = typeof raw === 'string' ? raw.trim() : '';
    if (typeof pool !== 'number' || pool < formation.poolFrom || pool > formation.poolTo) continue;
    if (!/^[0-9A-Z]{1,9}$/.test(licence)) {
      refused.push(i + 1);
      continue;
    }
    inPools += 1;
    licences.add(licence);
  }
  return {
    refused,
    csv: licencesCsv(licences),
    licences: Object.fromEntries(planned),
    count: licences.size,
    inPools,
    aimed: planned.size,
  };
}

/** The centres of the legal subdivisions the planned lines need, from the township grid. */
async function lsdCentres(wells) {
  const wanted = new Map();
  for (const w of wells) {
    if (!st37NeedsPlan(w)) continue;
    const lsd = st37UwiLsd(w.uwi);
    if (lsd) wanted.set(st37LsdKey(lsd), lsd);
  }
  const all = [...wanted.values()];
  const centres = new Map();
  for (let i = 0; i < all.length; i += LSD_BATCH) {
    const where = all
      .slice(i, i + LSD_BATCH)
      .map(
        (s) =>
          `(M=${String(s.meridian)} AND RGE=${String(s.range)} AND TWP=${String(s.township)} AND SEC=${String(s.section)} AND LS=${String(s.lsd)})`,
      )
      .join(' OR ');
    const body = new URLSearchParams({
      where,
      outFields: 'M,RGE,TWP,SEC,LS',
      returnGeometry: 'true',
      outSR: '4326',
      f: 'geojson',
    });
    const res = await fetch(ATS_LSD_QUERY, {
      method: 'POST',
      body,
      signal: globalThis.AbortSignal.timeout(60_000),
    });
    if (!res.ok) throw new Error(`township grid answered ${String(res.status)}`);
    for (const [key, centre] of st37LsdCentres(await res.json())) centres.set(key, centre);
  }
  return { centres, asked: all.length };
}

function mainPick(argv) {
  const [key, poolFile, licenceFile, dir] = argv;
  const formation = ST37_FORMATIONS[key ?? ''];
  if (!formation || !poolFile || !licenceFile || !dir) {
    console.error(usage());
    process.exit(2);
  }
  const picked = pick(formation, readFeatures(poolFile), readFileSync(licenceFile, 'utf8'));
  if (picked.refused.length > 0) {
    const named = picked.refused.slice(0, NAMED).map((n) => `record ${String(n)}`);
    const more =
      picked.refused.length > NAMED ? `, and ${String(picked.refused.length - NAMED)} more` : '';
    console.error(
      `${String(picked.refused.length)} production string(s) in the ${formation.name}'s pools have no licence that can be read: ${named.join('; ')}${more} of the pool file; nothing was loaded.`,
    );
    process.exit(1);
  }
  console.error(
    `${formation.name}: ${String(picked.count)} licences (${String(picked.inPools)} production strings in its pools, ${String(picked.aimed)} licences aimed at it).`,
  );
  if (picked.count === 0) {
    console.error('No licences found: nothing to load.');
    process.exit(1);
  }
  writeFileSync(join(dir, 'play.csv'), picked.csv);
  writeFileSync(join(dir, 'licences.json'), JSON.stringify(picked.licences));
}

/**
 * The middles of the parcels, "longitude,latitude" a line, each once. A line that is not a place in
 * Alberta, or more lines than sales ever had, is not that list.
 */
export function circlesOf(text) {
  const points = new Map();
  const lines = text.split('\n').filter((line) => line.trim() !== '');
  if (lines.length > MAX_PARCELS) throw new Error('More parcels than any run of sales has had.');
  for (const [i, line] of lines.entries()) {
    const at = /^(-\d{3}(?:\.\d{1,6})?),(\d{2}(?:\.\d{1,6})?)$/.exec(line.trim());
    const [x, y] = at ? [Number(at[1]), Number(at[2])] : [NaN, NaN];
    if (!(x >= ALBERTA.west && x <= ALBERTA.east && y >= ALBERTA.south && y <= ALBERTA.north)) {
      throw new Error(`Parcel ${String(i + 1)} is not a place in Alberta.`);
    }
    points.set(`${String(x)},${String(y)}`, [x, y]);
  }
  return [...points.values()];
}

/** The rows of a CSV ogr2ogr wrote, each as the values of the columns named. */
function* rowsOf(text, columns) {
  const lines = text.split('\n');
  const header = st37CsvFields((lines.shift() ?? '').replace(/\r$/, ''));
  const at = columns.map((c) => header.indexOf(c));
  const missing = columns.find((_, i) => at[i] === -1);
  if (missing) throw new Error(`The AER's list has no "${missing}" column.`);
  for (const line of lines) {
    if (line.trim() === '') continue;
    const cells = st37CsvFields(line.replace(/\r$/, ''));
    yield at.map((i) => (cells[i] ?? '').trim());
  }
}

/**
 * The licences with a string making something now and their surface hole in a circle. Every such
 * licence of the province has one surface hole, read, or nothing is loaded: one left out here would be
 * missing from a circle said to be whole (F-569-4-D1-02).
 */
export function nearLicences(
  circles,
  surfaceCsv,
  stringsCsv,
  least = [MIN_SURFACE_HOLES, MIN_STRINGS],
) {
  const holes = new Map();
  let count = 0;
  const number = (text) => (text === '' ? NaN : Number(text));
  // The place as buildSt37Wells reads it: the AER's own longitude and latitude.
  for (const [licence, lon, lat] of rowsOf(surfaceCsv, [
    'Well_Licence_Number',
    'SH_Actual_Longitude',
    'SH_Actual_Latitude',
  ])) {
    count += 1;
    const [x, y] = [number(lon), number(lat)];
    const read = x >= -180 && x < 0 && y > 0 && y <= 90;
    const before = holes.get(licence);
    // Two places for one licence: neither is taken.
    if (!read || before === null || (before && (before[0] !== x || before[1] !== y))) {
      holes.set(licence, null);
    } else holes.set(licence, [x, y]);
  }
  if (count < least[0]) {
    throw new Error(`The AER's list holds only ${String(count)} surface holes.`);
  }
  const producing = new Set();
  let unread = 0;
  let strings = 0;
  for (const [licence, mode] of rowsOf(stringsCsv, ['Well_Licence_Number', 'Status_Mode'])) {
    strings += 1;
    const known = st37Mode(mode);
    if (known === null || (PRODUCING_MODES.has(known) && !/^[0-9A-Z]{1,9}$/.test(licence))) {
      unread += 1;
    } else if (PRODUCING_MODES.has(known)) producing.add(licence);
  }
  // A list cut short would say that nothing produces there (F-569-4-R1-02).
  if (strings < least[1]) {
    throw new Error(`The AER's list holds only ${String(strings)} production strings.`);
  }
  if (unread > 0) {
    throw new Error(`${String(unread)} production string(s) have no mode or licence to be read.`);
  }
  const lost = [...producing].filter((licence) => !holes.get(licence)).length;
  if (lost > 0) {
    throw new Error(`${String(lost)} producing licence(s) have no one surface hole to be read.`);
  }
  // A little over the radius in degrees, so that only the circles close by are measured.
  const up = CIRCLE_KM / 110;
  const near = [...producing].filter((licence) => {
    const at = holes.get(licence);
    const across = up / Math.cos(((at[1] + up) * Math.PI) / 180);
    return circles.some(
      (c) =>
        Math.abs(c[1] - at[1]) <= up &&
        Math.abs(c[0] - at[0]) <= across &&
        kilometresApart(c, at) <= CIRCLE_KM,
    );
  });
  return { licences: near.sort(), holes: count, producing: producing.size };
}

function mainNear(argv) {
  const [parcelsFile, surfaceFile, stringsFile, dir] = argv;
  if (!parcelsFile || !surfaceFile || !stringsFile || !dir) {
    console.error(usage());
    process.exit(2);
  }
  const circles = circlesOf(readFileSync(parcelsFile, 'utf8'));
  const near = nearLicences(
    circles,
    readFileSync(surfaceFile, 'utf8'),
    readFileSync(stringsFile, 'utf8'),
  );
  console.error(
    `Near ${String(circles.length)} places with a parcel on sale: ${String(near.licences.length)} licences with a well producing, of ${String(near.producing)} in Alberta (${String(near.holes)} surface holes).`,
  );
  writeFileSync(join(dir, 'near.json'), JSON.stringify({ circles, licences: near.licences }));
  const both = new Set([...licencesIn(join(dir, 'play.csv')), ...near.licences]);
  writeFileSync(join(dir, 'licences.csv'), licencesCsv(both));
}

/**
 * How many of the layers' strings making something now have no well built for them under their licence,
 * and how many of the licences near a parcel have no such string: the circles would be said to be whole
 * without them (F-569-4-R1-03). Every well is built before any is left out, service wells and ended
 * licences too, so there is none to except.
 */
export function lostProducers(strings, wells, near) {
  const built = new Set(wells.map((w) => `${w.uwi} ${w.licenceNumber}`));
  const waiting = new Set(near);
  let unmatched = 0;
  for (const { properties: p } of strings) {
    if (!PRODUCING_MODES.has(st37Mode(p?.Status_Mode))) continue;
    const licence = String(p.Well_Licence_Number ?? '').trim();
    waiting.delete(licence);
    if (!built.has(`${String(st37Uwi(p.Well_UWI ?? p.Prod_String_UWI))} ${licence}`))
      unmatched += 1;
  }
  return { unmatched, missing: waiting.size };
}

/** The wells the run keeps, each marked: of the play by its licence, near by its surface hole. */
export function keptWells(wells, formation, play, near) {
  return wells.flatMap((w) => {
    const inPlay = play.has(w.licenceNumber);
    const nearParcel = near.has(w.licenceNumber) && isProducer(w);
    if (!inPlay && !nearParcel) return [];
    return [{ ...w, formation: inPlay ? formation : null, nearParcel }];
  });
}

async function mainLoad(argv) {
  const [dir, listFile, ...sources] = argv;
  const [st37, st103] = [0, 2].map((i) => ({
    url: sources[i] ?? '',
    date: sources[i + 1] === '-' ? null : (sources[i + 1] ?? ''),
  }));
  if (
    !dir ||
    !listFile ||
    [st37, st103].some(
      (s) =>
        !/^https:\/\/[a-z.]*aer\.ca\//.test(s.url) ||
        (s.date !== null && !/^\d{4}-\d{2}-\d{2}$/.test(s.date)),
    )
  ) {
    console.error(usage());
    process.exit(2);
  }
  // Both files are read whole before any SQL is written (F-375).
  const list = readFieldPools(listFile);
  const json = (name) => JSON.parse(readFileSync(join(dir, name), 'utf8'));
  const near = json('near.json');
  const formation = ST37_FORMATIONS.duvernay;
  const read = (name) => readFeatures(join(dir, name));
  const strings = read('strings.geojson');
  const { wells: built, refused } = buildSt37Wells(
    {
      surface: read('surface.geojson'),
      bottom: read('bottom.geojson'),
      strings,
      paths: read('paths.geojson'),
    },
    ALBERTA,
    new Map(Object.entries(json('licences.json'))),
  );
  if (refused.length > 0) {
    // F-365-2: a record that cannot be read refuses the load, named by its layer, its position
    // in the file cut from the AER's geodatabase, and why; never by what it holds.
    const counts = new Map();
    for (const r of refused) {
      const key = `${r.layer} ${r.reason}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const byReason = [...counts].map(([key, n]) => `${key}: ${String(n)}`).join(', ');
    const named = refused
      .slice(0, NAMED)
      .map((r) => `${r.layer} record ${String(r.record)} (${r.reason})`);
    const more = refused.length > NAMED ? `, and ${String(refused.length - NAMED)} more` : '';
    console.error(
      `${String(refused.length)} ST37 record(s) cannot be read (${byReason}): ${named.join('; ')}${more}; positions are in the files cut from the AER's geodatabase. Nothing was loaded.`,
    );
    process.exit(1);
  }
  const lost = lostProducers(strings, built, near.licences);
  if (lost.unmatched > 0 || lost.missing > 0) {
    console.error(
      `${String(lost.unmatched)} producing string(s) have no well in the AER's list, and ${String(lost.missing)} licence(s) near a parcel have no producing string in the layers cut. Nothing was loaded.`,
    );
    process.exit(1);
  }
  const wells = keptWells(
    built,
    formation.key,
    licencesIn(join(dir, 'play.csv')),
    new Set(near.licences),
  );
  const play = wells.filter((w) => w.formation !== null);
  const count = (of) => String(wells.filter(of).length);
  console.error(
    `ST37: ${String(play.length)} wells in the ${formation.name}, ${count((w) => w.nearParcel)} producing near a parcel on sale, ${count((w) => w.nearParcel && w.formation !== null)} of them both (${count((w) => w.path !== null)} with drilled paths, ${count((w) => w.path3d !== null)} with depths along the path); every record read.`,
  );
  if (play.length === 0) {
    console.error(`No wells in the ${formation.name}: nothing to load.`);
    process.exit(1);
  }
  const { centres, asked } = await lsdCentres(play);
  const planned = st37PlanBottoms(play, centres);
  console.error(
    `Planned lines: ${String(planned)} wells with no drilled path yet (${String(asked)} subdivisions asked of the township grid, ${String(centres.size)} found).`,
  );
  process.stdout.write(
    sqlFor({ wells, circles: near.circles, list, formation: formation.key, st37, st103 }),
  );
}

async function main(argv) {
  const [step, ...rest] = argv;
  if (step === 'pick') mainPick(rest);
  else if (step === 'near') mainNear(rest);
  else if (step === 'load') await mainLoad(rest);
  else {
    console.error(usage());
    process.exit(2);
  }
}

// Run as a script, not when a test imports it.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
