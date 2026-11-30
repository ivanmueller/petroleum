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
    // The workflow's psql prints the error's code only (VERBOSITY=sqlstate): the raise.
    assert.match(result.stderr, /P0001/);
    assert.deepEqual([loads(), versions()], before, 'nothing was written');
    // Fifty revised pass.
    assert.equal(load([...at('3.00').slice(0, 1), ...at('3.01').slice(1)]).status, 0);
  });

  test('nothing in the price history can be changed or deleted', () => {
    for (const statement of [
      `update petro.reference_prices set price = 0 where ${mine}`,
      `delete from petro.reference_prices where ${mine}`,
      'truncate petro.reference_prices',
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
