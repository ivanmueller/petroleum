// The price loader's SQL against a real database (F-332): a load only adds versions, and a month
// it did not read keeps its last price, marked with the load that last read it. Run by CI's
// `database` job only: node --test scripts/prices-loader.db-test.js, with PRICES_TEST_DB_URL set
// to the throwaway local database. Not named *.test.js, so the tests without a database do not
// pick it up and skip it unseen. Made-up prices only.
//
// The loads commit, as the workflow's do, and nothing can delete them afterwards (the database
// refuses it, F-332): each run uses months of its own, a year picked afresh far past any the
// province publishes, so runs never meet.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { APPLIED_QUERY, APPLIED_VARIABLE } from './review-migration-lock.js';

const URL_ = process.env.PRICES_TEST_DB_URL ?? '';
// Only ever this machine's throwaway database: the loads commit and cannot be taken back.
if (!/^postgres(ql)?:\/\/[^@/]+@(127\.0\.0\.1|localhost):\d+\/postgres$/.test(URL_))
  throw new Error('PRICES_TEST_DB_URL must be the local database (127.0.0.1 or localhost).');

const LOADER = fileURLToPath(new URL('./load-prices.js', import.meta.url));
const psql = (args, input) =>
  spawnSync('psql', [URL_, '-X', '-q', '-tA', '-v', 'ON_ERROR_STOP=1', ...args], {
    encoding: 'utf8',
    input,
  });
const sql = (text) => {
  const result = psql(['-c', text]);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
};

// Years of this run alone, far past any the province publishes; six, for the revision guard.
const YEAR = 3000 + randomInt(5000);
const Y = String(YEAR);
const GAS = 'https://www.alberta.ca/alberta-natural-gas-reference-price';
const SHEET = 'https://open.alberta.ca/dataset/example/resource/example/download/rp300001.pdf';
const LETTER = 'https://inform.energy.gov.ab.ca/Documents/Published/IL-3000-01.pdf';

let dir;
let env;
before(() => {
  dir = mkdtempSync(join(tmpdir(), 'prices-db-test-'));
  env = { ...process.env, [APPLIED_VARIABLE]: sql(APPLIED_QUERY) };
});
after(() => rmSync(dir, { recursive: true, force: true }));

const gas = (month, price, source = GAS) => ({
  series: 'gas_reference',
  month: `${Y}-${month}`,
  price,
  source,
});
const oil = (month, price) => ({
  series: 'oil_light_par',
  month: `${Y}-${month}`,
  price,
  source: LETTER,
});

/** One load as the workflow runs it: the sql step, then psql on what it wrote. */
function load(rows, unread = []) {
  writeFileSync(join(dir, 'prices.json'), JSON.stringify({ rows, unread }));
  const step = spawnSync(
    process.execPath,
    ['--experimental-strip-types', LOADER, 'sql', join(dir, 'prices.json'), '0'],
    { encoding: 'utf8', env },
  );
  if (step.status !== 0) return { status: step.status, stderr: step.stderr };
  const ran = psql(['-v', 'VERBOSITY=sqlstate'], step.stdout);
  return { status: ran.status, stderr: ran.stderr, stdout: ran.stdout };
}

const mine = `extract(year from month) between ${Y} and ${String(YEAR + 5)}`;
/**
 * This run's prices on show, "gas_reference 3001-01=1.1100", with " kept from <load>" when the
 * latest load kept it; " MISMATCH" if the view's date is not that load's.
 */
const current = () =>
  sql(
    `select coalesce(string_agg(c.series || ' ' || to_char(c.month, 'YYYY-MM') || '=' || c.price::text || coalesce(' kept from ' || k.last_read_load_id::text, '') || case when c.kept_from is distinct from l.loaded_at then ' MISMATCH' else '' end, '; ' order by c.series, c.month), '') from petro.reference_prices_current c left join petro.price_load_kept k on k.load_id = (select max(id) from petro.price_loads) and k.series = c.series and k.month = c.month left join petro.price_loads l on l.id = k.last_read_load_id where ${mine.replace('month', 'c.month')}`,
  );
const versions = () => sql(`select count(*) from petro.reference_prices where ${mine}`);
const loads = () => sql('select count(*) from petro.price_loads');
const latest = () => sql('select max(id) from petro.price_loads');
/** The latest load's own counts: versions added, revised. */
const added = () =>
  sql("select versions_added || ' ' || revised from petro.price_loads order by id desc limit 1");

describe('a price load adds versions and never removes one', () => {
  let first;
  test('the first load keeps what the files say', () => {
    const result = load([gas('01', '1.11'), gas('02', '2.22'), oil('01', '100.00')]);
    assert.equal(result.status, 0, result.stderr);
    first = latest();
    assert.equal(
      current(),
      `gas_reference ${Y}-01=1.1100; gas_reference ${Y}-02=2.2200; oil_light_par ${Y}-01=100.0000`,
    );
    assert.equal(versions(), '3');
    assert.equal(added(), '3 0');
  });

  test('the same prices again, written another way, add no version', () => {
    const result = load([gas('01', '1.110'), gas('02', '2.2200', SHEET), oil('01', '100')]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(versions(), '3');
    assert.equal(added(), '0 0');
  });

  let read;
  let keeper;
  test('a month not read keeps its last price, marked; a revision is a new version', () => {
    read = latest();
    // February's file failed: it is not in the run. January is revised.
    const result = load([gas('01', '1.15'), oil('01', '100.00')]);
    assert.equal(result.status, 0, result.stderr);
    keeper = latest();
    assert.equal(
      current(),
      `gas_reference ${Y}-01=1.1500; gas_reference ${Y}-02=2.2200 kept from ${read}; oil_light_par ${Y}-01=100.0000`,
    );
    assert.equal(versions(), '4', 'the revised January is added beside the first');
    assert.equal(added(), '1 1');
    assert.equal(
      sql(
        `select string_agg(price::text, ' ' order by load_id) from petro.reference_prices where series = 'gas_reference' and month = '${Y}-01-01'`,
      ),
      '1.1100 1.1500',
      'the first price is kept',
    );
    assert.notEqual(first, read);
  });

  test('kept again, it still names the load that last read it', () => {
    const result = load([gas('01', '1.15'), oil('01', '100.00')]);
    assert.equal(result.status, 0, result.stderr);
    assert.match(current(), new RegExp(`gas_reference ${Y}-02=2\\.2200 kept from ${read};`));
    assert.equal(
      sql(`select kept from petro.price_loads where id = ${latest()}`),
      sql(`select count(*) from petro.price_load_kept where load_id = ${latest()}`),
      'the load counts the months it kept',
    );
  });

  test('read again at its price, it is no longer marked and adds no version', () => {
    const result = load([gas('01', '1.15'), gas('02', '2.22'), oil('01', '100.00')]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(
      current(),
      `gas_reference ${Y}-01=1.1500; gas_reference ${Y}-02=2.2200; oil_light_par ${Y}-01=100.0000`,
    );
    assert.equal(versions(), '4');
  });

  test('more than 50 prices revised at once refuses the run whole', () => {
    const months = Array.from({ length: 51 }, (_, i) => {
      const year = YEAR + 1 + Math.floor(i / 12);
      return `${String(year)}-${String((i % 12) + 1).padStart(2, '0')}`;
    });
    const at = (price) =>
      months.map((month) => ({ series: 'gas_reference', month, price, source: GAS }));
    assert.equal(load(at('3.00')).status, 0, 'the 51 months, new');
    const before = [loads(), versions()];
    const result = load(at('3.01'));
    assert.notEqual(result.status, 0);
    // The workflow's psql prints the error's code only (VERBOSITY=sqlstate): the guard's own,
    // after the counts (F-332-5): 51 revised.
    assert.match(result.stderr, /PR050/);
    assert.doesNotMatch(result.stderr, /P0001/);
    assert.match(result.stdout, /^51\|0$/m);
    assert.deepEqual([loads(), versions()], before, 'nothing was written');
    // Fifty revised pass.
    assert.equal(load([...at('3.00').slice(0, 1), ...at('3.01').slice(1)]).status, 0);
  });

  test('nothing in the price history can be changed or deleted', () => {
    for (const statement of [
      `update petro.reference_prices set price = 0 where ${mine}`,
      `delete from petro.reference_prices where ${mine}`,
      'truncate petro.reference_prices cascade',
      `delete from petro.price_loads where id = ${first}`,
      'truncate petro.price_loads cascade',
      `delete from petro.price_load_kept where load_id = ${keeper}`,
    ]) {
      const result = psql(['-c', statement]);
      assert.notEqual(result.status, 0, statement);
      assert.match(result.stderr, /Price history is never changed or deleted/, statement);
    }
  });
});

// F-332-4: a price's source is the file that last gave it. A file republished at a new address,
// same price: the address is recorded, never a version or a revision.
describe('a republished file changes the address on show, not the price', () => {
  const MOVED = 'https://open.alberta.ca/dataset/example/resource/moved/download/rp300001.pdf';
  const ethane = (price, source) => ({
    series: 'ethane_par',
    month: `${Y}-06`,
    price,
    source,
  });
  /** June's ethane price on show: "price address" and, when kept, " kept". */
  const shown = () =>
    sql(
      `select price::text || ' ' || source_url || case when kept_from is null then '' else ' kept' end from petro.reference_prices_current where series = 'ethane_par' and month = '${Y}-06-01'`,
    );
  const ethaneVersions = () =>
    sql(
      `select count(*) from petro.reference_prices where series = 'ethane_par' and month = '${Y}-06-01'`,
    );
  /** The latest load's counts: versions added, revised, addresses changed. */
  const counts = () =>
    sql(
      "select versions_added || ' ' || revised || ' ' || sources_changed from petro.price_loads order by id desc limit 1",
    );

  test('the same price at a new address: the new address, one change, no version', () => {
    assert.equal(load([ethane('0.50', SHEET)]).status, 0);
    assert.equal(shown(), `0.5000 ${SHEET}`);
    const result = load([ethane('0.5', MOVED)]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(shown(), `0.5000 ${MOVED}`);
    assert.equal(ethaneVersions(), '1');
    assert.equal(counts(), '0 0 1', 'not a revision');
    assert.equal(
      sql(
        `select source_url from petro.price_source_changes where load_id = ${latest()} and series = 'ethane_par'`,
      ),
      MOVED,
    );
  });

  test('read again at that address, nothing more is recorded', () => {
    assert.equal(load([ethane('0.50', MOVED)]).status, 0);
    assert.equal(counts(), '0 0 0');
  });

  test('kept by a later load, it keeps the new address', () => {
    assert.equal(load([gas('01', '1.15')]).status, 0);
    assert.equal(shown(), `0.5000 ${MOVED} kept`);
  });

  test('revised, the version gives its own address', () => {
    const result = load([ethane('0.60', SHEET)]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(shown(), `0.6000 ${SHEET}`);
    assert.equal(counts(), '1 1 0');
  });

  test('the addresses recorded can be neither changed nor deleted', () => {
    for (const statement of [
      "update petro.price_source_changes set source_url = 'https://www.alberta.ca/x'",
      'delete from petro.price_source_changes',
      'truncate petro.price_source_changes',
    ]) {
      const result = psql(['-c', statement]);
      assert.notEqual(result.status, 0, statement);
      assert.match(result.stderr, /Price history is never changed or deleted/, statement);
    }
  });
});

// F-355: a version withdrawn (filed under the wrong month) is not on show, so a later load neither
// keeps it nor counts it as revised; a load that reads the month again adds a version, counted new.
describe('a withdrawn price is not kept, and a reading of its month is a new price', () => {
  const propane = (price) => ({
    series: 'propane_reference',
    month: `${Y}-09`,
    price,
    source: SHEET,
  });
  const shown = () =>
    sql(
      `select coalesce(string_agg(price::text, ' '), 'none') from petro.reference_prices_current where series = 'propane_reference' and month = '${Y}-09-01'`,
    );

  test('withdrawn, then a load that does not read the month keeps nothing of it', () => {
    assert.equal(load([propane('1.25')]).status, 0);
    const version = latest();
    sql(
      `insert into petro.price_withdrawals (series, month, load_id, reason) values ('propane_reference', '${Y}-09-01', ${version}, 'F-355 test')`,
    );
    assert.equal(shown(), 'none');
    const result = load([gas('01', '1.15')]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(
      sql(
        `select count(*) from petro.price_load_kept where load_id = ${latest()} and series = 'propane_reference' and month = '${Y}-09-01'`,
      ),
      '0',
    );
  });

  test('read again, at the same price, it is a new version, not a revision', () => {
    const result = load([propane('1.25')]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(shown(), '1.2500');
    assert.equal(added(), '1 0');
  });
});

/** The report as the workflow runs it (F-351-2): its lines, or its failure. */
function report(loadId) {
  const args = ['--experimental-strip-types', LOADER, 'report', ...(loadId ? [loadId] : [])];
  const step = spawnSync(process.execPath, args, {
    encoding: 'utf8',
    env,
  });
  assert.equal(step.status, 0, step.stderr);
  const ran = spawnSync(
    'psql',
    [URL_, '-v', 'VERBOSITY=sqlstate', '-X', '-q', '-tA', '-v', 'ON_ERROR_STOP=1'],
    { encoding: 'utf8', input: step.stdout },
  );
  return { status: ran.status, lines: ran.stdout.trim(), stderr: ran.stderr };
}

// F-351: each file a load did not read is recorded with its kind, months and why, one row an
// entry: one address listed for two months is two rows (F-351-D1-02).
describe('a load records each file it did not read', () => {
  const entry = (month, reason = 'not-fetched') => ({
    url: LETTER,
    kind: 'letter',
    first: `${Y}-${month}`,
    last: `${Y}-${month}`,
    reason,
  });

  test('one address for two months, and a scan, each its own row of this load', () => {
    const scan = { ...entry('05', 'scanned'), url: SHEET, kind: 'sheet' };
    const result = load([gas('01', '1.15')], [entry('03'), entry('04'), scan]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(
      sql(
        `select string_agg(kind || ' ' || to_char(first_month, 'YYYY-MM') || ' ' || reason, '; ' order by first_month) from petro.price_load_unread where load_id = ${latest()}`,
      ),
      `letter ${Y}-03 not-fetched; letter ${Y}-04 not-fetched; sheet ${Y}-05 scanned`,
    );
    assert.equal(
      sql(`select cardinality(unread) from petro.price_loads where id = ${latest()}`),
      '3',
    );
  });

  test('a later load records its own, and the earlier rows stay', () => {
    const before = latest();
    assert.equal(load([gas('01', '1.15')], [entry('04')]).status, 0);
    assert.equal(
      sql(`select count(*) from petro.price_load_unread where load_id = ${latest()}`),
      '1',
    );
    assert.equal(
      sql(`select count(*) from petro.price_load_unread where load_id = ${before}`),
      '3',
    );
    const refused = psql(['-c', `delete from petro.price_load_unread where load_id = ${before}`]);
    assert.notEqual(refused.status, 0);
  });
});

// F-351-2: after a load, the files the programmer must hear of: every one not fetched, and every
// one whose address the load before did not leave unread. A load with only known ones prints
// nothing. The report writes nothing.
describe('the report of the files not read', () => {
  const SCAN = `https://open.alberta.ca/dataset/x/resource/y/download/scan-${Y}-06.pdf`;
  const scan = { url: SCAN, kind: 'sheet', first: `${Y}-06`, last: `${Y}-06`, reason: 'scanned' };
  const lost = {
    url: LETTER,
    kind: 'letter',
    first: `${Y}-07`,
    last: `${Y}-07`,
    reason: 'not-fetched',
  };

  test('a file unread for the first time is named', () => {
    assert.equal(load([gas('01', '1.15')], [scan]).status, 0);
    const result = report();
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.lines, `Not read for the first time (scanned, ${Y}-06): ${SCAN}`);
  });

  test('the same file unread again, alone, is not', () => {
    assert.equal(load([gas('01', '1.15')], [scan]).status, 0);
    const before = sql('select count(*) from petro.price_load_unread');
    const result = report();
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.lines, '');
    assert.equal(sql('select count(*) from petro.price_load_unread'), before);
  });

  test('a file not fetched is named every time', () => {
    for (let i = 0; i < 2; i++) {
      assert.equal(load([gas('01', '1.15')], [scan, lost]).status, 0);
      assert.equal(report().lines, `Not fetched (not-fetched, ${Y}-07): ${LETTER}`);
    }
  });

  test('a load that read everything prints nothing', () => {
    assert.equal(load([gas('01', '1.15')]).status, 0);
    assert.equal(report().lines, '');
  });

  test('a load whose report did not complete is reported again by its number (F-351-2-R1-01)', () => {
    const NEW = `https://open.alberta.ca/dataset/x/resource/y/download/new-${Y}-08.pdf`;
    const fresh = { ...scan, url: NEW, first: `${Y}-08`, last: `${Y}-08` };
    assert.equal(load([gas('01', '1.15')], [fresh]).status, 0);
    const missed = latest();
    // The next run, with the same file unread: its own report is silent.
    assert.equal(load([gas('01', '1.15')], [fresh]).status, 0);
    assert.equal(report().lines, '');
    // The missed load's own report still names it.
    assert.equal(report(missed).lines, `Not read for the first time (scanned, ${Y}-08): ${NEW}`);
    // A load that read everything, named, prints nothing; a number no load has is refused, never
    // a clean report (F-351-2-R2-01).
    assert.equal(load([gas('01', '1.15')]).status, 0);
    const clean = report(latest());
    assert.equal(clean.status, 0, clean.stderr);
    assert.equal(clean.lines, '');
    const unknown = report(String(BigInt(latest()) + 1000n));
    assert.notEqual(unknown.status, 0);
    assert.match(unknown.stderr, /PR052/);
  });
});
