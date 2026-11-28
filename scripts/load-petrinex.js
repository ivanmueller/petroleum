#!/usr/bin/env node
// Writes the SQL that loads each well's monthly production into the oil and gas database, from
// Petrinex's public Conventional Volumetric Data files (F-252 step 3); run by
// .github/workflows/load-petrinex.yml, "Load Petrinex production".
//
// 1. For each monthly file, the rows of the wells asked for (one UWI a line in <uwis.txt>). A line
//    of one of those wells that cannot be read stops the run: nothing is loaded (F-331):
//
//   node --experimental-strip-types scripts/load-petrinex.js month <Vol_YYYY-MM-AB.CSV> \
//     <YYYY-MM> <uwis.txt> >> rows.csv
//
// 2. Then the SQL, one transaction, which only adds (F-331; AGENTS.md rule 8; the owner,
//    2026-11-27: keep every version):
//
//   node --experimental-strip-types scripts/load-petrinex.js sql <rows.csv> <uwis.txt> \
//     <formation|-> <first YYYY-MM> <last YYYY-MM> <files> <grain-bytes> > load.sql
//
// For the wells asked for and the months read, a well's month gets a new version when its figures
// are new or differ from its current version, and one saying it left the file when the file no
// longer has it. Months not read, and wells not asked for, are not touched. The load records the
// wells it looked for. Nothing is updated or deleted (the database refuses both). A run is refused
// whole when it would take more than a few well-months out of the file at once, or find none of
// the wells in a month that had them.
//
// <grain-bytes> is the size of grain's database: the load is refused, and nothing changes, if
// both databases together would pass 450 MB (the free plan's limit is shared, docs/DECISIONS.md,
// 2026-11-19). Petrinex's data is used on the owner's decision (docs/DECISIONS.md, 2026-11-20):
// it is never written to the repository; the files live only on the runner.

import { Buffer } from 'node:buffer';
import { closeSync, openSync, readFileSync, readSync } from 'node:fs';
import { StringDecoder } from 'node:string_decoder';

import { petrinexDecimal, petrinexMonth } from '../packages/domain/src/petrinex.ts';
import { beginLoad } from './review-migration-lock.js';

const BUDGET_BYTES = 450 * 1024 * 1024;
export const SOURCE_URL = 'https://www.petrinex.gov.ab.ca/publicdata/API/Files/AB/Vol/';
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const UWI = /^[0-9A-Z]{2}\/[0-9]{2}-[0-9]{2}-[0-9]{3}-[0-9]{2}W[4-6]\/[0-9A-Z]$/;
/** One row of rows.csv: UWI, month, four volumes (each may be empty), hours (may be empty). */
const ROW = /^[0-9A-Z/-]{19},\d{4}-\d{2}-01(,(\d+\.\d{3})?){4},\d{0,3}$/;
/** The most well-months a run may take out of the file: 20, or 1 in 100 of those in it before. */
export const MOST_WITHDRAWN = 20;

export function usage() {
  return [
    'usage: load-petrinex.js month <vol.csv> <YYYY-MM> <uwis.txt>',
    '       load-petrinex.js sql <rows.csv> <uwis.txt> <formation|-> <first YYYY-MM> <last YYYY-MM> <files> <grain-bytes>',
  ].join('\n');
}

/** The lines of a large file, read a piece at a time (a monthly file is about 120 MB). */
export function* linesOf(file) {
  const fd = openSync(file, 'r');
  try {
    const buffer = Buffer.alloc(1 << 20);
    const decoder = new StringDecoder('latin1');
    let rest = '';
    for (;;) {
      const read = readSync(fd, buffer, 0, buffer.length, null);
      if (read === 0) break;
      const parts = (rest + decoder.write(buffer.subarray(0, read))).split('\n');
      rest = parts.pop() ?? '';
      yield* parts;
    }
    if (rest !== '') yield rest;
  } finally {
    closeSync(fd);
  }
}

/** The month's rows for COPY, sorted by UWI: no quoting is needed for what they hold. */
export function rowsFor(wells, month) {
  const text = (n) => (n === null ? '' : petrinexDecimal(n));
  return [...wells.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([uwi, w]) =>
      [
        uwi,
        `${month}-01`,
        text(w.oil),
        text(w.gas),
        text(w.water),
        text(w.condensate),
        w.hours === null ? '' : String(w.hours),
      ].join(','),
    );
}

export function sqlFor({ rows, uwis }, formation, first, last, files, grainBytes) {
  const wells = new Set(rows.map((r) => r.slice(0, 19))).size;
  const window = `month between '${first}-01' and '${last}-01'`;
  return [
    '\\set ON_ERROR_STOP on',
    ...beginLoad(),
    "select set_config('statement_timeout', '10min', true);",
    // What the files say, and the wells asked for.
    'create temp table incoming (uwi text, month date, oil_m3 numeric(13, 3), gas_e3m3 numeric(13, 3), water_m3 numeric(13, 3), condensate_m3 numeric(13, 3), hours smallint, primary key (uwi, month)) on commit drop;',
    'copy incoming (uwi, month, oil_m3, gas_e3m3, water_m3, condensate_m3, hours) from stdin with (format csv);',
    ...rows,
    '\\.',
    'create temp table looked_for (uwi text primary key) on commit drop;',
    'copy looked_for (uwi) from stdin with (format csv);',
    ...uwis,
    '\\.',
    "do $$ begin if exists (select 1 from incoming i where not exists (select 1 from looked_for l where l.uwi = i.uwi)) then raise exception 'A row is for a well not asked for; nothing was loaded.'; end if; end $$;",
    // Each asked-for well's month, read this time, at its latest version.
    'create temp table latest on commit drop as',
    '  select distinct on (uwi, month) uwi, month, oil_m3, gas_e3m3, water_m3, condensate_m3, hours, state',
    '  from petro.well_production',
    `  where uwi in (select uwi from looked_for) and ${window}`,
    '  order by uwi, month, load_id desc;',
    // New, back in the file, or with any figure different: a new version.
    'create temp table changed on commit drop as',
    '  select i.* from incoming i left join latest l using (uwi, month)',
    "  where l.uwi is null or l.state <> 'read'",
    '     or (i.oil_m3, i.gas_e3m3, i.water_m3, i.condensate_m3, i.hours)',
    '        is distinct from (l.oil_m3, l.gas_e3m3, l.water_m3, l.condensate_m3, l.hours);',
    // Read before, now not in the file: a version saying it left the file.
    'create temp table gone on commit drop as',
    '  select l.uwi, l.month from latest l',
    "  where l.state = 'read'",
    '    and not exists (select 1 from incoming i where i.uwi = l.uwi and i.month = l.month);',
    'do $$',
    'begin',
    `  if (select count(*) from gone) > greatest(${String(MOST_WITHDRAWN)}, (select count(*) from latest where state = 'read') / 100) then`,
    "    raise exception 'Too many well-months would leave the file at once; nothing was loaded.';",
    '  end if;',
    // A month whose file has none of the wells it had before is a file that is not whole.
    "  if exists (select 1 from latest l where l.state = 'read' and not exists (select 1 from incoming i where i.month = l.month)) then",
    "    raise exception 'A month read before now has none of these wells; nothing was loaded.';",
    '  end if;',
    'end',
    '$$;',
    'with load as (',
    '  insert into petro.production_loads (source_url, formation, first_month, last_month, files, wells, well_months, versions_added, withdrawn)',
    `  values ('${SOURCE_URL}', ${formation ? `'${formation}'` : 'null'}, '${first}-01', '${last}-01', ${String(files)}, ${String(wells)}, ${String(rows.length)}, (select count(*) from changed), (select count(*) from gone))`,
    '  returning id',
    '), looked as (',
    '  insert into petro.production_load_wells (load_id, uwi)',
    '  select load.id, l.uwi from looked_for l, load',
    '  returning 1',
    '), added as (',
    '  insert into petro.well_production (uwi, month, oil_m3, gas_e3m3, water_m3, condensate_m3, hours, load_id, state)',
    "  select c.uwi, c.month, c.oil_m3, c.gas_e3m3, c.water_m3, c.condensate_m3, c.hours, load.id, 'read' from changed c, load",
    '  returning 1',
    '), withdrawn as (',
    '  insert into petro.well_production (uwi, month, load_id, state)',
    "  select g.uwi, g.month, load.id, 'left_file' from gone g, load",
    '  returning 1',
    ')',
    'select (select count(*) from looked) as wells_looked_for, (select count(*) from added) as versions_added, (select count(*) from withdrawn) as withdrawn;',
    // Measured inside the transaction, with the new rows written: over the guard, nothing stays.
    'do $$',
    'begin',
    `  if pg_database_size(current_database()) + ${String(grainBytes)} > ${String(BUDGET_BYTES)} then`,
    "    raise exception 'Size guard: grain''s and the oil and gas databases together would pass 450 MB; nothing was loaded.';",
    '  end if;',
    'end',
    '$$;',
    'commit;',
    "select count(*) as well_months, count(distinct uwi) as wells, min(month) as first_month, max(month) as last_month, pg_size_pretty(pg_total_relation_size('petro.well_production')) as size from petro.well_production_current;",
    '',
  ].join('\n');
}

function fail(message) {
  console.error(message);
  process.exit(2);
}

/** The wells to look for, one UWI a line; any other line refuses the run (F-331). */
export function readUwis(file) {
  const lines = readFileSync(file, 'utf8')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l !== '');
  if (lines.some((l) => !UWI.test(l)))
    fail('A line of the wells list is not a UWI; nothing was loaded.');
  return lines;
}

function mainMonth([file, month, uwisFile]) {
  if (!file || !uwisFile || !MONTH.test(month ?? '')) fail(usage());
  const uwis = new Set(readUwis(uwisFile));
  if (uwis.size === 0) fail('No wells to look for: load the wells first.');
  const { wells, skipped, held } = petrinexMonth(linesOf(file), month, uwis);
  // Never echoed: a line could hold the source's data. Nothing is loaded (F-331).
  if (held.size > 0)
    fail(
      `${month}: ${String(skipped)} lines of ${String(held.size)} wells asked for could not be read; nothing was loaded.`,
    );
  console.error(`${month}: ${String(wells.size)} of ${String(uwis.size)} wells produced.`);
  const rows = rowsFor(wells, month);
  if (rows.length > 0) process.stdout.write(`${rows.join('\n')}\n`);
}

const linesOf_ = (file) =>
  readFileSync(file, 'utf8')
    .split('\n')
    .filter((l) => l !== '');

function mainSql([rowsFile, uwisFile, formationArg, first, last, filesArg, grainArg]) {
  const formation = formationArg === '-' ? null : formationArg;
  const files = Number(filesArg);
  const bytes = Number(grainArg);
  if (
    !rowsFile ||
    !uwisFile ||
    !MONTH.test(first ?? '') ||
    !MONTH.test(last ?? '') ||
    first > last ||
    (formation !== null && !/^[a-z][a-z_]{1,39}$/.test(formation ?? '')) ||
    !Number.isSafeInteger(files) ||
    files < 1 ||
    !Number.isSafeInteger(bytes) ||
    bytes < 0
  ) {
    fail(usage());
  }
  const rows = linesOf_(rowsFile);
  const uwis = readUwis(uwisFile);
  // Never echoed: a line could hold the source's data.
  if (rows.some((r) => !ROW.test(r)))
    fail('A row is not in the form the month step writes; nothing was loaded.');
  const inWindow = (line) => {
    const month = line.slice(20, 27);
    return month >= first && month <= last;
  };
  if (!rows.every(inWindow))
    fail('A row is for a month outside the months read; nothing was loaded.');
  const keys = rows.map((l) => l.slice(0, 30));
  if (new Set(keys).size !== keys.length)
    fail('A well-month is written twice; nothing was loaded.');
  if (rows.length === 0) fail('No production found for these wells: nothing was loaded.');
  process.stdout.write(sqlFor({ rows, uwis }, formation, first, last, files, bytes));
}

function main(argv) {
  if (argv[0] === 'month') mainMonth(argv.slice(1));
  else if (argv[0] === 'sql') mainSql(argv.slice(1));
  else fail(usage());
}

// Run as a script, not when a test imports it.
if (
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replaceAll('\\', '/').split('/').pop() ?? '\0')
) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
