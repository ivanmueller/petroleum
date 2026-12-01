#!/usr/bin/env node
// Loads the AER's frac data into the oil and gas database (F-288). Run by
// .github/workflows/load-frac.yml, "Load frac data".
//
//   node --experimental-strip-types scripts/load-frac.js fetch <dir>
//     fetches the AER's Hydraulic Fracturing Summary Chemical and Water Use Data (one
//     pipe-delimited file of every frac reported since 2013), reads it into one line per well
//     event (packages/domain/src/frac.ts) and writes <dir>/frac.json. The file itself stays in
//     <dir> on the runner.
//
//   node --experimental-strip-types scripts/load-frac.js read <file> <dir>
//     reads a copy of that file already on disk the same way, into <dir>/frac.json.
//
//   node --experimental-strip-types scripts/load-frac.js sql <frac.json> <grain-bytes> > load.sql
//     writes the SQL that replaces the whole copy in one transaction, refused if grain's and the
//     oil and gas databases together would pass 450 MB.
//
// Only the AER's own address is asked for, and redirects are not followed.

import { mkdirSync, readFileSync, writeFileSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import { fracWells, isRealDay } from '../packages/domain/src/frac.ts';
import { beginLoad } from './review-migration-lock.js';

export const SOURCE_URL =
  'https://static.aer.ca/prd/documents/by-topic/hydraulic-fracturing/SummaryChemical-WaterUse.csv';
const BUDGET_BYTES = 450 * 1024 * 1024;
// Fewer wells than this means the file is not the one expected: nothing is loaded.
const FEWEST_WELLS = 20_000;

const UWI = /^[0-9A-Z]{2}\/[0-9]{2}-[0-9]{2}-[0-9]{3}-[0-9]{2}W[4-6]\/[0-9A-Z]$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const AMOUNT = /^\d{1,11}(\.\d{1,3})?$/;

function fail(message, code = 1) {
  console.error(message);
  process.exit(code);
}

async function download() {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(SOURCE_URL, {
        redirect: 'manual',
        headers: { 'user-agent': 'petroleum frac loader' },
        signal: globalThis.AbortSignal.timeout(600_000),
      });
      if (!response.ok) throw new Error(`HTTP ${String(response.status)}`);
      const modified = response.headers.get('last-modified');
      const date = modified ? new Date(modified) : null;
      return {
        text: await response.text(),
        sourceDate: date && !Number.isNaN(date.getTime()) ? date.toISOString().slice(0, 10) : null,
      };
    } catch (error) {
      if (attempt >= 3) throw error;
      await sleep(5000 * attempt);
    }
  }
}

async function fetchAll(dir) {
  mkdirSync(dir, { recursive: true });
  let got;
  try {
    got = await download();
  } catch (error) {
    fail(`The AER's frac file could not be fetched (${String(error)}): nothing was loaded.`, 2);
  }
  writeFileSync(join(dir, 'SummaryChemical-WaterUse.csv'), got.text);
  readText(got.text, got.sourceDate, dir);
}

/**
 * Reads the file's text into <dir>/frac.json, or refuses it. A refusal sets the exit code and
 * returns, so the log (every unreadable line) drains before the process ends, even into a slow
 * pipe (F-333-4-R1-02); no frac.json is written then.
 */
function readText(text, sourceDate, dir) {
  mkdirSync(dir, { recursive: true });
  let read;
  try {
    // Each unreadable line is logged as found, by number and column only (F-333-4-D1-03).
    read = fracWells(text.split(/\r?\n/), (line, reasons) => {
      console.error(`Line ${String(line)} cannot be read: ${reasons.join(', ')}.`);
    });
  } catch (error) {
    console.error(`${error instanceof Error ? error.message : String(error)} Nothing was loaded.`);
    process.exitCode = 3;
    return;
  }
  if (read.wells.length < FEWEST_WELLS) {
    console.error(`Only ${String(read.wells.length)} wells in the frac file: nothing was loaded.`);
    process.exitCode = 3;
    return;
  }
  const suspect = read.wells.filter((w) => w.suspect).length;
  const waterUnknown = read.wells.filter((w) => w.waterM3 === null).length;
  const proppantUnknown = read.wells.filter(
    (w) => w.proppantT === null || w.refracProppantT === null,
  ).length;
  console.error(
    `${String(read.rows)} rows read, as many as the file says; ${String(read.wells.length)} wells fractured; ${String(read.otherUnits)} proppant lines not in tonnes, ${String(suspect)} wells marked as likely reporting errors, ${String(waterUnknown)} with their water unknown, ${String(proppantUnknown)} with their proppant unknown. File of ${sourceDate ?? 'an unknown date'}.`,
  );
  writeFileSync(join(dir, 'frac.json'), JSON.stringify({ wells: read.wells, sourceDate }));
}

/** A value for COPY's CSV format: quoted, always on one line; null as an empty field. */
const csv = (value) =>
  value === null
    ? ''
    : `"${String(value)
        .replace(/[\r\n]+/g, ' ')
        .replaceAll('"', '""')}"`;

/** A count of components left out: a whole number a smallint holds. */
const count = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 32767;

/** Refuses a well the reader would never write, before any SQL is made of it. */
export function checkedRow(w) {
  const ok =
    UWI.test(w.uwi) &&
    /^[0-9A-Z]{0,9}$/.test(w.licenceNumber) &&
    DAY.test(w.firstFracDate) &&
    DAY.test(w.lastFracDate) &&
    isRealDay(w.firstFracDate) &&
    isRealDay(w.lastFracDate) &&
    w.lastFracDate >= w.firstFracDate &&
    Number.isSafeInteger(w.fracs) &&
    w.fracs >= 1 &&
    w.fracs <= 32767 &&
    (w.stages === null || (Number.isSafeInteger(w.stages) && w.stages >= 0)) &&
    // A proppant total is unknown exactly when a component of it was left out (F-360); the
    // coated or ceramic hint is known exactly when the first completion's total is.
    count(w.proppantUnknownComponents) &&
    count(w.refracUnknownComponents) &&
    (w.proppantT === null
      ? w.proppantUnknownComponents > 0 && w.upgradeHintT === null
      : w.proppantUnknownComponents === 0 &&
        AMOUNT.test(w.proppantT) &&
        typeof w.upgradeHintT === 'string' &&
        AMOUNT.test(w.upgradeHintT)) &&
    (w.refracProppantT === null
      ? w.refracUnknownComponents > 0
      : w.refracUnknownComponents === 0 && AMOUNT.test(w.refracProppantT)) &&
    // The water is unknown exactly when a report gave none (F-333).
    Number.isSafeInteger(w.waterUnknownReports) &&
    w.waterUnknownReports >= 0 &&
    w.waterUnknownReports <= w.fracs &&
    (w.waterM3 === null
      ? w.waterUnknownReports > 0
      : w.waterUnknownReports === 0 && AMOUNT.test(w.waterM3)) &&
    (w.maxTvdM === null || /^\d{1,6}(\.\d{1,2})?$/.test(w.maxTvdM)) &&
    typeof w.suspect === 'boolean';
  if (!ok) return null;
  return [
    w.uwi,
    w.licenceNumber,
    w.firstFracDate,
    w.lastFracDate,
    w.fracs,
    w.stages,
    w.waterM3,
    w.waterUnknownReports,
    w.proppantT,
    w.upgradeHintT,
    w.refracProppantT,
    w.proppantUnknownComponents,
    w.refracUnknownComponents,
    w.maxTvdM,
    w.suspect,
  ]
    .map(csv)
    .join(',');
}

export function sqlFor({ wells, skipped, sourceDate }, grainBytes) {
  // Since F-333-4 a file with an unreadable line is refused whole, so a load skips none: an input
  // from the reader before it, with lines skipped, is refused (F-333-4-D1-02).
  if (skipped !== undefined && skipped !== 0) {
    fail(
      'The frac data was read with lines skipped (a reader before F-333-4); nothing was loaded.',
    );
  }
  const lines = [];
  for (const w of wells) {
    const row = checkedRow(w);
    // Never echoed: the line could hold the source's data.
    if (row === null) fail('A well is not in the form the reader writes; nothing was loaded.');
    lines.push(row);
  }
  if (lines.length === 0) fail('No wells: nothing was loaded.', 2);
  const date = sourceDate && DAY.test(sourceDate) ? `'${sourceDate}'` : 'null';
  return [
    '\\set ON_ERROR_STOP on',
    ...beginLoad(),
    // A shorter file never replaces a fuller one (F-333-2-R1-02; the owner, 2026-12-01): more than
    // 1% fewer wells than the last load is refused, before anything is written, under the lock.
    // The two counts are printed first (counts only), then the refusal's code.
    `select 'Wells in this file: ${String(lines.length)}; in the last load: ' || coalesce((select wells::text from petro.frac_loads order by id desc limit 1), 'none') as wells;`,
    'do $$',
    'begin',
    `  if ${String(lines.length)}::bigint * 100 < 99 * coalesce((select wells from petro.frac_loads order by id desc limit 1), 0)::bigint then`,
    "    raise exception 'More than 1 percent fewer wells than the last load; nothing was loaded.' using errcode = 'PF001';",
    '  end if;',
    'end',
    '$$;',
    'truncate petro.frac_wells;',
    'copy petro.frac_wells (uwi, licence_number, first_frac_date, last_frac_date, fracs, stages, water_m3, water_unknown_reports, proppant_t, upgrade_hint_t, refrac_proppant_t, proppant_unknown_components, refrac_unknown_components, max_tvd_m, suspect) from stdin with (format csv);',
    ...lines,
    '\\.',
    // The load's number before the commit, so a run that fails after it can be checked against
    // petro.frac_loads, read only, before any retry (F-333-2-D1-03).
    `insert into petro.frac_loads (source_url, source_date, wells, skipped) values ('${SOURCE_URL}', ${date}, ${String(lines.length)}, 0) returning 'Load ' || id || ' awaiting commit; if this run fails, check whether petro.frac_loads has load ' || id || ' before any retry.' as load;`,
    'do $$',
    'begin',
    `  if pg_database_size(current_database()) + ${String(grainBytes)} > ${String(BUDGET_BYTES)} then`,
    "    raise exception 'Size guard: grain''s and the oil and gas databases together would pass 450 MB; nothing was loaded.';",
    '  end if;',
    'end',
    '$$;',
    // The summary inside the transaction: an error in it undoes the load (F-333-2-D1-03).
    "select count(*) as wells, count(*) filter (where suspect) as suspect, min(first_frac_date) as first, max(last_frac_date) as last, pg_size_pretty(pg_total_relation_size('petro.frac_wells')) as size from petro.frac_wells;",
    'commit;',
    '',
  ].join('\n');
}

function sql(file, grainArg) {
  const bytes = /^\d{1,15}$/.test(grainArg ?? '') ? Number(grainArg) : Number.NaN;
  if (!file || !Number.isFinite(bytes)) fail('usage: load-frac.js sql <frac.json> <grain-bytes>');
  writeSync(1, sqlFor(JSON.parse(readFileSync(file, 'utf8')), bytes));
}

if (import.meta.url.endsWith(process.argv[1]?.replaceAll('\\', '/').split('/').pop() ?? '\0')) {
  const [command, ...rest] = process.argv.slice(2);
  if (command === 'fetch' && rest[0]) await fetchAll(rest[0]);
  else if (command === 'read' && rest[0] && rest[1]) {
    // A copy of the AER's file already on disk, read as fetch reads it: for checking a run
    // against the same file (its date unknown here), and for the tests.
    readText(readFileSync(rest[0], 'utf8'), null, rest[1]);
  } else if (command === 'sql') sql(rest[0], rest[1]);
  else fail('usage: load-frac.js fetch <dir> | read <file> <dir> | sql <frac.json> <grain-bytes>');
}
