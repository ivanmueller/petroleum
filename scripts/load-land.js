#!/usr/bin/env node
// Loads land held today into the oil and gas database (F-241): Crown petroleum and natural gas
// and oil sands agreements, active offset notices and land whose petroleum and natural gas is
// not the Crown's, from the Government of Alberta's public map services, for one area. Run by
// .github/workflows/load-land.yml, "Load land".
//
//   node --experimental-strip-types scripts/load-land.js fetch <layer> <west> <south> <east> \
//     <north> <out.ndjson>
//
// asks the layer's service for every shape touching the area, a page of 1,000 at a time and one
// request at a time (they are the province's production servers), and writes one row a line.
//
//   node --experimental-strip-types scripts/load-land.js sql <dir> <west> <south> <east> \
//     <north> <grain-bytes> > load.sql
//
// reads <dir>/<layer>.ndjson for the four layers and writes the SQL that replaces the whole copy
// in one transaction, so the map never shows half a load. <grain-bytes> is the size of grain's
// database: the load is refused, and nothing changes, if both databases together would pass
// 450 MB (the free plan's limit is shared, docs/DECISIONS.md, 2026-11-19).
//
// Offset notices come from a server of the province's that can be down while the others answer
// (2026-11-22: it listed its layer groups with none of their layers). When their file is missing,
// the stored offset notices are kept as they are, with their own load's date and box, and the
// other layers are loaded; every other layer's file is required.
//
// The province's data is never written to the repository: the files live only on the runner.

import { existsSync, readFileSync, writeFileSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { URLSearchParams, pathToFileURL } from 'node:url';

import {
  LAND_LAYER_KEYS,
  LAND_LAYERS,
  landRows,
  packLandShape,
} from '../packages/domain/src/land.ts';
import { beginLoad } from './review-migration-lock.js';

const BUDGET_BYTES = 450 * 1024 * 1024;
const ALBERTA = { west: -120.1, south: 48.9, east: -109.9, north: 60.1 };
const PAGE = 1000;
/** No layer of one area is expected to hold more; a service that never ends is stopped here. */
const MAX_PAGES = 400;
/** Refused shapes named in the log; the rest are counted. */
const NAMED = 20;

function usage() {
  return [
    'usage: load-land.js fetch <layer> <west> <south> <east> <north> <out.ndjson>',
    '       load-land.js sql <dir> <west> <south> <east> <north> <grain-bytes>',
    `layers: ${LAND_LAYER_KEYS.join(', ')}`,
  ].join('\n');
}

function fail(message, code = 1) {
  console.error(message);
  process.exit(code);
}

/** The area, in Alberta, west of east and south of north; null otherwise. */
function areaOf(west, south, east, north) {
  const edge = /^-?\d{1,3}(\.\d{1,6})?$/;
  if (![west, south, east, north].every((v) => typeof v === 'string' && edge.test(v))) return null;
  const area = {
    west: Number(west),
    south: Number(south),
    east: Number(east),
    north: Number(north),
  };
  const inside =
    area.west >= ALBERTA.west &&
    area.east <= ALBERTA.east &&
    area.south >= ALBERTA.south &&
    area.north <= ALBERTA.north;
  return inside && area.west < area.east && area.south < area.north ? area : null;
}

/**
 * What a service sent that answered, yet is neither an error nor what was asked: refused as
 * the publisher's answer, never taken for a service that is down (F-365-3-R1-02).
 */
export const MALFORMED = Symbol('malformed');

/**
 * Asks a layer's service, retrying; the answer when `valid` takes it. A service that cannot be
 * reached, answers with an HTTP error, or reports its own error (an ArcGIS service does so
 * inside an answer of 200) did not answer: an error after four tries, which for offset notices
 * keeps the stored copy (the workflow). An answer of 200 that is none of these and not valid
 * is MALFORMED, unless a later try gives a valid one: once seen, a later failure does not hide
 * it (F-365-3-R2-01).
 */
export async function ask(layer, body, valid, wait = sleep) {
  let last;
  let malformed = false;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (attempt > 0) await wait(5000 * attempt);
    try {
      const res = await fetch(`${layer.url}/query`, {
        method: 'POST',
        body,
        signal: globalThis.AbortSignal.timeout(120_000),
      });
      if (!res.ok) throw new Error(`the service answered ${String(res.status)}`);
      let answer;
      try {
        answer = await res.json();
      } catch {
        // An answer of 200 that is not JSON was sent, not missed (F-365-3-R2 observation).
        answer = undefined;
      }
      if (answer !== null && typeof answer === 'object' && 'error' in answer) {
        throw new Error('the service reported an error');
      }
      if (valid(answer)) return answer;
      malformed = true;
      last = new Error('the service sent an answer that is not what was asked');
    } catch (error) {
      last = error;
    }
  }
  if (malformed) return MALFORMED;
  throw last;
}

const envelope = (area) =>
  `${String(area.west)},${String(area.south)},${String(area.east)},${String(area.north)}`;

/** How many shapes the layer holds in the area, as its service counts them (F-365-3-D1-01). */
async function count(layer, area) {
  const answer = await ask(
    layer,
    new URLSearchParams({
      where: '1=1',
      geometry: envelope(area),
      geometryType: 'esriGeometryEnvelope',
      inSR: '4326',
      spatialRel: 'esriSpatialRelIntersects',
      returnCountOnly: 'true',
      f: 'json',
    }),
    (a) => Number.isSafeInteger(a?.count) && a.count >= 0,
  );
  return answer === MALFORMED ? MALFORMED : answer.count;
}

async function page(layer, area, offset) {
  const body = new URLSearchParams({
    where: '1=1',
    geometry: envelope(area),
    geometryType: 'esriGeometryEnvelope',
    inSR: '4326',
    spatialRel: 'esriSpatialRelIntersects',
    outFields: '*',
    returnGeometry: 'true',
    outSR: '4326',
    geometryPrecision: '5',
    orderByFields: layer.idField,
    resultOffset: String(offset),
    resultRecordCount: String(PAGE),
    f: 'geojson',
  });
  const answer = await ask(layer, body, (a) => Array.isArray(a?.features));
  return answer === MALFORMED ? MALFORMED : answer.features;
}

/**
 * Every shape of a layer in the area, read page by page from where the last page ended until a
 * page comes back empty, and each one that cannot be read (F-365-3). The service's count is
 * asked before and after: the read is `short` unless both counts and the shapes read agree, so
 * neither a page cut short nor a shape added while reading passes (F-365-3-D1-01, R1-01).
 * `service` is { count, page }; either may give MALFORMED.
 */
export async function readLayer(key, service, pause = () => sleep(300)) {
  const rows = [];
  const refused = [];
  const result = (fields) => ({ rows, refused, malformed: false, short: false, ...fields });
  const expected = await service.count();
  if (expected === MALFORMED) return result({ malformed: true, expected: null, read: 0 });
  let read = 0;
  for (let n = 0; ; n += 1) {
    if (n > MAX_PAGES) return result({ short: true, expected, read });
    let features;
    try {
      features = await service.page(read);
    } catch (error) {
      // A service that stops answering after a shape was refused: the refusal stands (R2-02).
      if (refused.length > 0) return result({ expected, read });
      throw error;
    }
    if (features === MALFORMED) return result({ malformed: true, expected, read });
    if (features.length === 0) break;
    const page = landRows(key, features, read + 1);
    rows.push(...page.rows);
    refused.push(...page.refused);
    read += features.length;
    await pause();
  }
  // A refusal already made is final; the count is asked again only of an answer that could
  // load (F-365-3-R2-02).
  if (refused.length > 0) return result({ expected, read });
  // A read already short of the first count is refused as it stands, whatever the closing
  // count does (the Codex bot on #88).
  if (read !== expected) return result({ short: true, expected, read });
  const again = await service.count();
  if (again === MALFORMED) return result({ malformed: true, expected, read });
  return result({ short: read !== expected || again !== expected, expected, again, read });
}

/**
 * Why a layer's answer is refused, in words that name positions and reasons only, never what a
 * shape holds; null when it was read whole.
 */
export function refusalOf(key, result) {
  const parts = [];
  if (result.malformed) {
    parts.push('the service sent an answer that is neither an error nor what was asked');
  }
  if (result.short) {
    const again =
      result.again !== undefined && result.again !== result.expected
        ? ` (then ${String(result.again)})`
        : '';
    parts.push(
      `the service counted ${String(result.expected)} shapes${again} and sent ${String(result.read)}`,
    );
  }
  if (result.refused.length > 0) {
    const reasons = [...new Set(result.refused.map((r) => r.reason))]
      .map(
        (reason) =>
          `${reason}: ${String(result.refused.filter((r) => r.reason === reason).length)}`,
      )
      .join(', ');
    const named = result.refused
      .slice(0, NAMED)
      .map((r) => `record ${String(r.record)} (${r.reason})`);
    const more =
      result.refused.length > NAMED ? `, and ${String(result.refused.length - NAMED)} more` : '';
    parts.push(
      `${String(result.refused.length)} shape(s) cannot be read (${reasons}): ${named.join('; ')}${more}`,
    );
  }
  return parts.length > 0 ? `${key}: ${parts.join('; ')}. Nothing was written.` : null;
}

async function mainFetch(argv) {
  const [key, west, south, east, north, out] = argv;
  const layer = LAND_LAYERS[key ?? ''];
  const area = areaOf(west, south, east, north);
  if (!layer || !area || !out) fail(usage(), 2);
  const result = await readLayer(layer.key, {
    count: () => count(layer, area),
    page: (offset) => page(layer, area, offset),
  });
  if (!writeLayer(key, result, out)) process.exit(1);
}

/**
 * Writes what fetch read: the rows, one a line, and true; or, when the answer is refused, a mark
 * beside the file the workflow expects and false. The workflow does not remove the mark, and
 * the sql step refuses the whole load when one is there: for offset notices too, whose failed
 * fetch the workflow otherwise takes for a service that did not answer (F-365-3-D1-02). The
 * mark holds counts and positions only, never a shape.
 */
export function writeLayer(key, result, out) {
  const refusal = refusalOf(key, result);
  if (refusal !== null) {
    writeFileSync(`${out}.refused`, `${refusal}\n`);
    console.error(refusal);
    return false;
  }
  const lines = result.rows.map((row) => JSON.stringify(row));
  writeFileSync(out, lines.length > 0 ? `${lines.join('\n')}\n` : '');
  console.error(`${key}: ${String(lines.length)} shapes, every one read.`);
  return true;
}

/** A value for COPY's CSV format: empty for null, quoted otherwise, always on one line. */
function csv(value) {
  if (value === null || value === undefined) return '';
  return `"${String(value)
    .replace(/[\r\n]+/g, ' ')
    .replaceAll('"', '""')}"`;
}

const isText = (v) => v === null || typeof v === 'string';
const isAmount = (v) => v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0);
const isDate = (v) => v === null || (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v));

/**
 * The box and the shape as COPY takes them, the shape as whole numbers (F-310); null when the
 * row's place is not what fetch writes.
 */
function placed(row) {
  const b = row.bounds;
  if (!Array.isArray(b) || b.length !== 4 || !b.every((n) => Number.isFinite(n))) return null;
  const [west, south, east, north] = b;
  if (
    west < ALBERTA.west ||
    east > ALBERTA.east ||
    south < ALBERTA.south ||
    north > ALBERTA.north
  ) {
    return null;
  }
  if (!Array.isArray(row.shape) || row.shape.length === 0) return null;
  const numbers = (v) => (Array.isArray(v) ? v.every(numbers) : Number.isFinite(v));
  if (!numbers(row.shape)) return null;
  const packed = packLandShape(row.shape);
  if (!packed) return null;
  return [
    `(${String(east)},${String(north)}),(${String(west)},${String(south)})`,
    `{${packed.path.join(',')}}`,
    `{${packed.rings.join(',')}}`,
  ];
}

const TABLES = {
  agreements: {
    table: 'petro.land_agreements',
    columns:
      'rights, agreement_type, agreement_number, tract, mineral_type, agreement_group, status, vintage, holder, parties, zone, original_area_ha, area_ha, term_date, continuation_date, expiry_text, bounds, path, rings',
    values(r) {
      const ok =
        (r.rights === 'png' || r.rights === 'oil_sands') &&
        /^[0-9A-Z]{1,3}$/.test(r.agreementType ?? '') &&
        /^[0-9A-Z]{1,10}$/.test(r.agreementNumber ?? '') &&
        [
          r.tract,
          r.mineralType,
          r.agreementGroup,
          r.status,
          r.vintage,
          r.holder,
          r.parties,
          r.zone,
          r.expiryText,
        ].every(isText) &&
        isAmount(r.originalAreaHa) &&
        isAmount(r.areaHa) &&
        isDate(r.termDate) &&
        isDate(r.continuationDate);
      if (!ok) return null;
      return [
        r.rights,
        r.agreementType,
        r.agreementNumber,
        r.tract,
        r.mineralType,
        r.agreementGroup,
        r.status,
        r.vintage,
        r.holder,
        r.parties,
        r.zone,
        r.originalAreaHa,
        r.areaHa,
        r.termDate,
        r.continuationDate,
        r.expiryText,
      ];
    },
  },
  offsets: {
    table: 'petro.land_offsets',
    columns: 'offset_type, offset_number, tract, holder, expiry_date, zone, bounds, path, rings',
    values(r) {
      const ok =
        /^[0-9A-Z]{1,20}$/.test(r.offsetNumber ?? '') &&
        [r.offsetType, r.tract, r.holder, r.zone].every(isText) &&
        isDate(r.expiryDate);
      if (!ok) return null;
      return [r.offsetType, r.offsetNumber, r.tract, r.holder, r.expiryDate, r.zone];
    },
  },
  freehold: {
    table: 'petro.land_freehold',
    columns:
      'land_key, substances, national_park, reserve_number, reserve_name, bounds, path, rings',
    values(r) {
      const ok =
        (r.landKey === null || Number.isSafeInteger(r.landKey)) &&
        [r.substances, r.nationalPark, r.reserveNumber, r.reserveName].every(isText);
      if (!ok) return null;
      return [r.landKey, r.substances, r.nationalPark, r.reserveNumber, r.reserveName];
    },
  },
};
const TABLE_OF = {
  png_agreements: 'agreements',
  oil_sands_agreements: 'agreements',
  offset_notices: 'offsets',
  freehold: 'freehold',
};
/** Layers whose stored copy is kept when the run has no file for them (see the top). */
const OPTIONAL = new Set(['offset_notices']);

function mainSql(argv) {
  const [dir, west, south, east, north, grainBytes] = argv;
  const area = areaOf(west, south, east, north);
  const bytes = /^\d{1,15}$/.test(grainBytes ?? '') ? Number(grainBytes) : Number.NaN;
  if (!dir || !area || !Number.isSafeInteger(bytes)) fail(usage(), 2);

  const lines = { agreements: [], offsets: [], freehold: [] };
  const counts = {};
  const kept = new Set();
  // A layer whose answer fetch refused loads nothing, whatever else was read (F-365-3).
  for (const key of LAND_LAYER_KEYS) {
    if (existsSync(join(dir, `${key}.ndjson.refused`))) {
      fail(`${key}: its fetch refused the province's answer; nothing was loaded.`, 2);
    }
  }
  for (const key of LAND_LAYER_KEYS) {
    const kind = TABLE_OF[key];
    const file = join(dir, `${key}.ndjson`);
    if (!existsSync(file)) {
      if (!OPTIONAL.has(key)) fail(`${key}: no file was read; nothing was loaded.`, 2);
      kept.add(key);
      console.error(`${key}: not read this time; the stored copy is kept as it is.`);
      continue;
    }
    const text = readFileSync(file, 'utf8');
    counts[key] = 0;
    for (const line of text.split('\n')) {
      if (line === '') continue;
      let row;
      try {
        row = JSON.parse(line);
      } catch {
        row = null;
      }
      const values = row && typeof row === 'object' ? TABLES[kind].values(row) : null;
      const place = values ? placed(row) : null;
      if (!place) fail(`${key}: a row is not in the form fetch writes; nothing was loaded.`, 2);
      lines[kind].push([...values, ...place].map(csv).join(','));
      counts[key] += 1;
    }
  }
  if (counts.png_agreements === 0) {
    fail('No petroleum and natural gas agreements in the area: nothing was loaded.', 2);
  }

  const out = [];
  const flush = () => {
    writeSync(1, `${out.join('\n')}\n`);
    out.length = 0;
  };
  out.push(
    '\\set ON_ERROR_STOP on',
    ...beginLoad(),
    "select set_config('statement_timeout', '15min', true);",
  );
  for (const kind of ['agreements', 'offsets', 'freehold']) {
    const layers = LAND_LAYER_KEYS.filter((key) => TABLE_OF[key] === kind);
    if (layers.every((key) => kept.has(key))) continue;
    const { table, columns } = TABLES[kind];
    // Emptied at once (and put back if the load fails): a delete would leave the old rows as
    // dead weight that the size guard counts. The old copy's files stay on disk until the
    // commit and are counted by pg_database_size until then: its size, taken first, is left
    // out of the guard below (F-310), or a load that makes a table smaller could be refused.
    out.push(
      `select set_config('petro.load_freed', (coalesce(nullif(current_setting('petro.load_freed', true), ''), '0')::bigint + pg_total_relation_size('${table}'))::text, true);`,
      `truncate ${table};`,
      `copy ${table} (${columns}) from stdin with (format csv);`,
    );
    flush();
    for (let i = 0; i < lines[kind].length; i += 2000) {
      out.push(...lines[kind].slice(i, i + 2000));
      flush();
    }
    out.push('\\.');
  }
  const box = `${String(area.west)}, ${String(area.south)}, ${String(area.east)}, ${String(area.north)}`;
  for (const key of LAND_LAYER_KEYS) {
    if (kept.has(key)) continue;
    out.push(
      `insert into petro.land_loads (layer, source_url, west, south, east, north, shapes) values ('${key}', '${LAND_LAYERS[key].url}', ${box}, ${String(counts[key])});`,
    );
  }
  out.push(
    // Measured inside the transaction, with the new rows written and the old copy's files, freed
    // at the commit, left out: over the guard, nothing stays.
    'do $$',
    'begin',
    `  if pg_database_size(current_database()) - coalesce(nullif(current_setting('petro.load_freed', true), ''), '0')::bigint + ${String(bytes)} > ${String(BUDGET_BYTES)} then`,
    "    raise exception 'Size guard: grain''s and the oil and gas databases together would pass 450 MB; nothing was loaded.';",
    '  end if;',
    'end',
    '$$;',
    'commit;',
    "select (select count(*) from petro.land_agreements) as agreement_tracts, (select count(*) from petro.land_offsets) as offset_tracts, (select count(*) from petro.land_freehold) as freehold_shapes, pg_size_pretty(pg_total_relation_size('petro.land_agreements') + pg_total_relation_size('petro.land_offsets') + pg_total_relation_size('petro.land_freehold')) as size, pg_size_pretty(pg_database_size(current_database())) as oil_and_gas_database;",
  );
  flush();
}

async function main(argv) {
  if (argv[0] === 'fetch') await mainFetch(argv.slice(1));
  else if (argv[0] === 'sql') mainSql(argv.slice(1));
  else fail(usage(), 2);
}

// Run as a script, not when a test imports it.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
