#!/usr/bin/env node
// Loads Alberta's royalty prices into the oil and gas database (F-285). Run by
// .github/workflows/load-prices.yml, "Load prices".
//
//   node --experimental-strip-types scripts/load-prices.js fetch <dir>
//     fetches the province's gas price archive, its yearly lists of monthly reference price
//     calculations (1994 to this year) and its oil par price letters (2012 on), reads each PDF with
//     `pdftotext -raw` (poppler-utils), and writes <dir>/prices.json. A file that cannot be fetched
//     or read is listed as unread, with its kind, its months and why (F-351; a scan is told by
//     `pdfimages -list`), and its month keeps its last price (F-332); a file read as nonsense (a
//     price in the wrong unit) stops the load; a file that is another month's (the listing is
//     wrong) is left out, recorded with the month it says. Every file listed is read; two for one
//     month must agree, or the load stops (F-343).
//
//   node --experimental-strip-types scripts/load-prices.js sql <prices.json> <grain-bytes> > load.sql
//     writes the SQL that adds, in one transaction, each price new or changed since the last load
//     as a new version, records each file it did not read (F-351), and the months on show this
//     run did not read, which keep their last price (F-332); refused if more than 50 prices on show would be revised at once, or if
//     grain's and the oil and gas databases together would pass 450 MB.
//
//   node --experimental-strip-types scripts/load-prices.js report [<load id>] > report.sql
//     writes one read-only query (F-351-2): the files the latest load did not read that the
//     programmer must hear of, one line each with its reason and months: every file not fetched,
//     and every file whose address the load before it did not leave unread. Run by the workflow
//     after the load is written; a line printed fails the run, so GitHub mails the owner. With a
//     load's number, that load's (a run whose report could not complete, read again at /start).
//
// Only the province's own addresses are asked for, and redirects are not followed.

import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { TextDecoder } from 'node:util';

import {
  PriceSheetError,
  UNREAD_REASONS,
  byUnread,
  gasReferenceTable,
  parLetterLinks,
  parLetterPrices,
  priceSeries,
  readOutcome,
  reconcilePrices,
  samePrice,
  sheetListing,
  sheetPrices,
} from '../packages/domain/src/prices.ts';
import { beginLoad } from './review-migration-lock.js';

const BUDGET_BYTES = 450 * 1024 * 1024;
/** More prices on show revised by one run than this refuses it: a misread file must not rewrite history (F-332). */
const MAX_REVISED = 50;
const GAS_PAGE = 'https://www.alberta.ca/alberta-natural-gas-reference-price';
const OIL_PAGE = 'https://www.alberta.ca/oil-par-prices';
const DATASET = (year) =>
  `https://open.alberta.ca/api/3/action/package_show?id=monthly-reference-price-calculations-${String(year)}`;
const ALLOWED = /^https:\/\/(www\.alberta\.ca|open\.alberta\.ca|inform\.energy\.gov\.ab\.ca)\//;

function fail(message, code = 1) {
  console.error(message);
  process.exit(code);
}

/**
 * One answer from the province: its status and body. Only the province's own addresses, no
 * redirect followed; a failed connection or a server error is tried three times.
 */
async function fetchAnswer(url) {
  if (!ALLOWED.test(url)) throw new Error(`not one of the province's addresses: ${url}`);
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, {
        redirect: 'manual',
        headers: { 'user-agent': 'petroleum price loader' },
        signal: globalThis.AbortSignal.timeout(60_000),
      });
      const body = new Uint8Array(await response.arrayBuffer());
      if (response.status >= 500 && attempt < 3) throw new Error(`HTTP ${String(response.status)}`);
      return { status: response.status, body };
    } catch (error) {
      if (attempt >= 3) throw error;
      await sleep(2000 * attempt);
    }
  }
}

async function fetchBytes(url) {
  const { status, body } = await fetchAnswer(url);
  if (status !== 200) throw new Error(`HTTP ${String(status)}`);
  return body;
}

const text = async (url) => new TextDecoder().decode(await fetchBytes(url));

/** The text of a PDF as `pdftotext -raw` gives it. */
function pdfText(path) {
  return execFileSync('pdftotext', ['-raw', path, '-'], {
    encoding: 'utf8',
    maxBuffer: 1 << 26,
    // pdftotext's warnings about the files' structure are not the load's business.
    stdio: ['ignore', 'pipe', 'ignore'],
  });
}

/** Runs `work` over `items`, at most `width` at a time, in order of the results. */
async function eachLimited(items, width, work) {
  const results = new Array(items.length);
  let next = 0;
  const lanes = Array.from({ length: width }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await work(items[i], i);
    }
  });
  await Promise.all(lanes);
  return results;
}

/** Whether a PDF holds pictures, as `pdfimages -list` (poppler-utils) lists them (F-351). */
function hasImages(path) {
  const list = execFileSync('pdfimages', ['-list', path], {
    encoding: 'utf8',
    maxBuffer: 1 << 24,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  // Two lines of heading, then one line a picture.
  return list
    .split('\n')
    .slice(2)
    .some((line) => line.trim() !== '');
}

/**
 * Downloads a file and reads it (readOutcome): its prices, or null with why (F-351), or the month
 * it names when that is another month. A file the reader refuses stops the run.
 */
async function readFile(path, url, read) {
  try {
    writeFileSync(path, await fetchBytes(url));
  } catch {
    console.error(`Left out, not fetched: ${url}.`);
    return { rows: null, reason: 'not-fetched' };
  }
  let outcome;
  try {
    outcome = readOutcome(
      () => pdfText(path),
      read,
      () => hasImages(path),
    );
  } catch (error) {
    if (error instanceof PriceSheetError) fail(`${error.message} (${url}): nothing was loaded.`, 3);
    console.error(`Left out, not read: ${url}.`);
    return { rows: null, reason: 'no-prices' };
  }
  if (outcome.rows === null) {
    // Set aside only when the file names another month itself; one that names none is unread,
    // and so still compared with any other file listed for its month (F-343-R1-01).
    console.error(
      `Left out, ${outcome.otherMonth ? `for ${outcome.otherMonth}` : String(outcome.reason)}: ${url}.`,
    );
  }
  return outcome;
}

async function fetchAll(dir) {
  mkdirSync(dir, { recursive: true });
  const unread = [];

  // Gas: one table, every month since 1994.
  // A cell the reader cannot take refuses the archive, naming its month only (F-332-5-R1-02).
  let gasTable;
  try {
    gasTable = gasReferenceTable(await text(GAS_PAGE));
  } catch (error) {
    if (error instanceof PriceSheetError) fail(`${error.message}: nothing was loaded.`, 3);
    throw error;
  }
  if (gasTable.length < 12 * 30)
    fail(
      `The gas price archive gave only ${String(gasTable.length)} months: nothing was loaded.`,
      2,
    );
  const gas = gasTable.map((row) => ({ ...row, source: GAS_PAGE }));

  // Liquids and sulphur: the monthly sheets, listed year by year on the open data site. Every
  // sheet listed is read, two for one month included (F-343).
  const thisYear = new Date().getUTCFullYear();
  const sheets = [];
  for (let year = 1994; year <= thisYear; year++) {
    const url = DATASET(year);
    let listing;
    try {
      const { status, body } = await fetchAnswer(url);
      listing = sheetListing(status, new TextDecoder().decode(body), year, url, (u) =>
        ALLOWED.test(u),
      );
    } catch {
      listing = { kind: 'unread' };
    }
    if (listing.kind === 'not-published') continue; // 1995 is not published.
    if (listing.kind === 'unread') {
      // Every month of the year, to this month for this year (F-351).
      const last = year === thisYear ? new Date().toISOString().slice(0, 7) : `${String(year)}-12`;
      unread.push({ url, kind: 'sheet', first: `${String(year)}-01`, last, reason: 'not-fetched' });
      continue;
    }
    sheets.push(...listing.sheets);
    // A file that names no month of its year, or a mark for files elsewhere: no month of its own.
    for (const u of listing.unread) {
      unread.push({ url: u, kind: 'sheet', first: null, last: null, reason: 'unlisted' });
    }
  }
  sheets.sort((a, b) => a.month.localeCompare(b.month) || a.url.localeCompare(b.url));

  const sheetFiles = await eachLimited(sheets, 4, async ({ month, url }, i) => ({
    kind: 'sheet',
    month,
    url,
    ...(await readFile(join(dir, `sheet-${String(i)}.pdf`), url, (raw) => sheetPrices(raw, month))),
  }));

  // Oil: the par price letters, each linked for its month. Counted by month, not by link
  // (F-343-D1-04).
  const letters = parLetterLinks(await text(OIL_PAGE));
  const letterMonths = new Set(letters.map((l) => l.month)).size;
  if (letterMonths < 12 * 10)
    fail(
      `The oil par price page linked letters for only ${String(letterMonths)} months: nothing was loaded.`,
      2,
    );
  const letterFiles = await eachLimited(letters, 4, async ({ month, url }, i) => ({
    kind: 'letter',
    month,
    url,
    ...(await readFile(join(dir, `letter-${String(i)}.pdf`), url, (raw) =>
      parLetterPrices(raw, month),
    )),
  }));

  let reconciled;
  try {
    reconciled = reconcilePrices([...sheetFiles, ...letterFiles], gas);
  } catch (error) {
    if (error instanceof PriceSheetError) fail(`${error.message}: nothing was loaded.`, 3);
    throw error;
  }
  const { rows } = reconciled;
  unread.push(...reconciled.unread);
  const series = new Set(rows.map((r) => r.series));
  console.error(
    `${String(rows.length)} prices in ${String(series.size)} series: gas ${String(gas.length)} months, ${String(sheets.length)} monthly sheets, ${String(letters.length)} oil letters; ${String(unread.length)} files unread.`,
  );
  writeFileSync(join(dir, 'prices.json'), JSON.stringify({ rows, unread: unread.sort(byUnread) }));
}

/** A value for COPY's CSV format: quoted, always on one line. */
const csv = (value) =>
  `"${String(value)
    .replace(/[\r\n]+/g, ' ')
    .replaceAll('"', '""')}"`;
const sqlText = (value) => `'${String(value).replaceAll("'", "''")}'`;

function sql(file, grainBytes) {
  const bytes = /^\d{1,15}$/.test(grainBytes ?? '') ? Number(grainBytes) : Number.NaN;
  if (!file || !Number.isFinite(bytes)) {
    fail('usage: load-prices.js sql <prices.json> <grain-bytes>');
  }
  const { rows, unread } = JSON.parse(readFileSync(file, 'utf8'));
  const lines = [];
  const seen = new Map();
  for (const row of rows) {
    const series = priceSeries(row.series);
    const key = `${row.series}|${row.month}`;
    if (
      !series ||
      !/^\d{4}-\d{2}$/.test(row.month) ||
      !/^-?\d{1,6}(\.\d{1,4})?$/.test(row.price) ||
      !ALLOWED.test(row.source)
    ) {
      fail(`An unexpected price row (${key}): nothing was loaded.`);
    }
    // The fetch step gives one price per series and month (F-343). A repeat at the same amount is
    // one; at another, the load stops: neither can be chosen.
    const before = seen.get(key);
    if (before !== undefined) {
      if (samePrice(before, row.price)) continue;
      fail(`Two prices for one series and month (${key}): nothing was loaded.`);
    }
    seen.set(key, row.price);
    lines.push(
      [row.series, `${row.month}-01`, row.price, series.unit, row.source].map(csv).join(','),
    );
  }
  if (lines.length === 0) fail('No prices: nothing was loaded.', 2);
  const months = rows.map((r) => r.month).sort();
  // Each file not read, its kind, its months and why (F-351): an address not the province's is
  // left out, as before; every other entry in the fetch step's shape, at most 1000, or nothing is
  // loaded.
  const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;
  if (!Array.isArray(unread)) fail('An unexpected list of unread files: nothing was loaded.');
  const ours = unread.filter((u) => typeof u?.url !== 'string' || ALLOWED.test(u.url));
  if (ours.length > 1000) fail('An unexpected list of unread files: nothing was loaded.');
  const unreadLines = ours.map((u) => {
    const months = u?.first === null && u?.last === null;
    if (
      typeof u?.url !== 'string' ||
      u.url.length > 2000 ||
      !['sheet', 'letter'].includes(u.kind) ||
      !UNREAD_REASONS.includes(u.reason) ||
      (months
        ? u.reason !== 'unlisted'
        : u.reason === 'unlisted' ||
          !MONTH.test(u.first) ||
          !MONTH.test(u.last) ||
          u.first < '1994-01' ||
          u.first > u.last)
    ) {
      fail('An unexpected unread file: nothing was loaded.');
    }
    return [u.url, u.kind, months ? '' : `${u.first}-01`, months ? '' : `${u.last}-01`, u.reason]
      .map((v) => (v === '' ? '' : csv(v)))
      .join(',');
  });
  const list = ours.map((u) => u.url);
  // Every price is kept (F-332; 20261218010000_petro_price_versions.sql): the run adds a version of
  // a series' month only when its price or unit is new or differs from the current version, and
  // records each month on show it did not read, with the latest load that did. Nothing is emptied
  // or replaced, so a file that failed leaves its months' last prices on show. The two tables are
  // locked against another price load (a reader is never blocked), and the load's own row is then
  // the newest. A month read at the price on show from another address (a file republished) is
  // recorded with that address, not as a version, and does not count toward the guard on
  // revisions (F-332-4; 20261219010000_petro_price_sources.sql). The summary is printed before the commit, so a run that reports a failure after it
  // has not committed; a run repeated after a lost acknowledgment of its commit adds a load and no
  // version.
  const thisLoad = '(select max(id) from petro.price_loads)';
  const out = [
    '\\set ON_ERROR_STOP on',
    ...beginLoad(),
    // The files not read are written from schema 32 (F-351-R1-04): an older database refuses the
    // load at once, nothing written, until Deploy has applied the migration.
    "do $$ begin if petro.schema_version() < 32 then raise exception using errcode = 'PR032', message = 'The oil and gas database is older than schema 32: run Deploy first; nothing was loaded.'; end if; end $$;",
    'lock table petro.price_loads, petro.reference_prices, petro.price_load_kept, petro.price_source_changes, petro.price_load_unread in exclusive mode;',
    'create temp table incoming (series text not null, month date not null, price numeric(12, 4) not null, unit text not null, source_url text not null, primary key (series, month)) on commit drop;',
    'copy incoming (series, month, price, unit, source_url) from stdin with (format csv);',
    ...lines,
    '\\.',
    'create temp table previous_load on commit drop as select max(id) as id from petro.price_loads;',
    'create temp table on_show on commit drop as select series, month, price, unit, source_url from petro.reference_prices_current;',
    'create temp table changed on commit drop as select i.series, i.month, i.price, i.unit, i.source_url, s.series is not null as revised from incoming i left join on_show s using (series, month) where s.series is null or (s.price, s.unit) is distinct from (i.price, i.unit);',
    'create temp table moved on commit drop as select i.series, i.month, i.source_url from incoming i join on_show s using (series, month) where (s.price, s.unit) is not distinct from (i.price, i.unit) and s.source_url is distinct from i.source_url;',
    // Counts only, printed before the guard so a refused run says how many (F-332-2-D1-02); the
    // guard raises a code of its own, PR050, apart from the other checks' P0001.
    'select count(*) filter (where revised) as revised, count(*) filter (where not revised) as new_prices from changed;',
    `do $$ begin if (select count(*) from changed where revised) > ${String(MAX_REVISED)} then raise exception using errcode = 'PR050', message = 'More than ${String(MAX_REVISED)} prices on show would be revised at once; nothing was loaded.'; end if; end $$;`,
    `insert into petro.price_loads (prices, first_month, last_month, unread, versions_added, revised, kept, sources_changed) values (${String(lines.length)}, '${months[0]}-01', '${months.at(-1)}-01', array[${list.map(sqlText).join(', ')}]::text[], (select count(*) from changed), (select count(*) from changed where revised), (select count(*) from on_show s where not exists (select 1 from incoming i where i.series = s.series and i.month = s.month)), (select count(*) from moved));`,
    // The files this load did not read, each with its kind, months and why (F-351).
    'create temp table unread_files (url text not null, kind text not null, first_month date, last_month date, reason text not null) on commit drop;',
    'copy unread_files (url, kind, first_month, last_month, reason) from stdin with (format csv);',
    ...unreadLines,
    '\\.',
    `insert into petro.price_load_unread (load_id, url, kind, first_month, last_month, reason) select ${thisLoad}, url, kind, first_month, last_month, reason from unread_files;`,
    `insert into petro.reference_prices (series, month, price, unit, source_url, load_id) select series, month, price, unit, source_url, ${thisLoad} from changed;`,
    `insert into petro.price_source_changes (load_id, series, month, source_url) select ${thisLoad}, series, month, source_url from moved;`,
    `insert into petro.price_load_kept (load_id, series, month, last_read_load_id) select ${thisLoad}, s.series, s.month, coalesce(k.last_read_load_id, p.id) from on_show s cross join previous_load p left join petro.price_load_kept k on k.load_id = p.id and k.series = s.series and k.month = s.month where not exists (select 1 from incoming i where i.series = s.series and i.month = s.month);`,
    'do $$',
    'begin',
    `  if pg_database_size(current_database()) + ${String(bytes)} > ${String(BUDGET_BYTES)} then`,
    "    raise exception 'Size guard: grain''s and the oil and gas databases together would pass 450 MB; nothing was loaded.';",
    '  end if;',
    'end',
    '$$;',
    'select id, prices, versions_added, revised, kept, sources_changed, cardinality(unread) as unread from petro.price_loads where id = (select max(id) from petro.price_loads);',
    'select series, count(*) as months, min(month) as first, max(month) as last, count(kept_from) as kept from petro.reference_prices_current group by series order by series;',
    'commit;',
  ];
  writeSync(1, `${out.join('\n')}\n`);
}

/**
 * The files the latest load did not read that the programmer must hear of (F-351-2; the owner,
 * 2026-11-30): each one not fetched, whatever came before, and each whose address the load before
 * it did not leave unread (compared with that load's address list, which every load has). One
 * read-only query, no temporary table (F-351-2-D1-01); addresses, reasons and months only, never a
 * price. No previous load: every file not read is new.
 */
function report(loadId) {
  // The latest load, or one named (F-351-2-R1-01): a run whose report could not complete is
  // reported again for its own load at the next /start, whatever loads came after.
  if (loadId !== undefined && !/^[1-9]\d{0,17}$/.test(loadId))
    fail('usage: load-prices.js report [<load id>]');
  const thisLoad =
    loadId === undefined
      ? 'select max(id) as id from petro.price_loads'
      : `select id from petro.price_loads where id = ${loadId}`;
  const out = [
    '\\set ON_ERROR_STOP on',
    // Read only for the whole session: no transaction of its own, so it needs no load lock.
    'set session characteristics as transaction read only;',
    // A load named that does not exist refuses the report, so a mistyped number never reads as a
    // clean one (F-351-2-R2-01).
    ...(loadId === undefined
      ? []
      : [
          `do $$ begin if not exists (select 1 from petro.price_loads where id = ${loadId}) then raise exception using errcode = 'PR052', message = 'No price load has that number; nothing was reported.'; end if; end $$;`,
        ]),
    `with this_load as (${thisLoad}), before_load as (select max(id) as id from petro.price_loads where id < (select id from this_load)) select case when u.reason = 'not-fetched' then 'Not fetched' else 'Not read for the first time' end || ' (' || u.reason || coalesce(', ' || to_char(u.first_month, 'YYYY-MM') || case when u.last_month > u.first_month then ' to ' || to_char(u.last_month, 'YYYY-MM') else '' end, '') || '): ' || u.url from petro.price_load_unread u where u.load_id = (select id from this_load) and (u.reason = 'not-fetched' or not exists (select 1 from petro.price_loads b cross join unnest(b.unread) as known(url) where b.id = (select id from before_load) and known.url = u.url)) order by u.url, u.first_month;`,
  ];
  writeSync(1, `${out.join('\n')}\n`);
}

const [command, ...rest] = process.argv.slice(2);
if (command === 'fetch' && rest[0]) await fetchAll(rest[0]);
else if (command === 'sql') sql(rest[0], rest[1]);
else if (command === 'report') report(rest[0]);
else
  fail('usage: load-prices.js fetch <dir> | sql <prices.json> <grain-bytes> | report [<load id>]');
