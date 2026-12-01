// The frac loader's SQL against a real database (F-333-2): a shorter file never replaces a fuller
// one (more than 1% fewer wells than the last load is refused, under the lock, before anything is
// written), and the load's number is printed before its commit. Run by CI's `database` job only:
// node --test scripts/frac-loader.db-test.js, with FRAC_TEST_DB_URL set to the throwaway local
// database. Not named *.test.js, so the tests without a database do not pick it up and skip it
// unseen. Made-up wells only, under a licence no real well has; they are removed after.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { APPLIED_QUERY, APPLIED_VARIABLE } from './review-migration-lock.js';

const URL_ = process.env.FRAC_TEST_DB_URL ?? '';
// Only ever this machine's throwaway database: a load replaces the whole frac table.
if (!/^postgres(ql)?:\/\/[^@/]+@(127\.0\.0\.1|localhost):\d+\/postgres$/.test(URL_))
  throw new Error('FRAC_TEST_DB_URL must be the local database (127.0.0.1 or localhost).');

const LOADER = fileURLToPath(new URL('./load-frac.js', import.meta.url));
const LICENCE = 'ZZFRAC9';
const psql = (args, input) =>
  spawnSync(
    'psql',
    [URL_, '-X', '-q', '-tA', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=sqlstate', ...args],
    { encoding: 'utf8', input },
  );
const sql = (text) => {
  const result = psql(['-c', text]);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
};

let dir;
let env;
before(() => {
  dir = mkdtempSync(join(tmpdir(), 'frac-db-test-'));
  env = { ...process.env, [APPLIED_VARIABLE]: sql(APPLIED_QUERY) };
  // The table is replaced whole: only on a database with no other frac rows (CI's is fresh).
  assert.equal(
    sql(`select count(*) from petro.frac_wells where licence_number <> '${LICENCE}'`),
    '0',
  );
});
after(() => {
  sql(`delete from petro.frac_wells where licence_number = '${LICENCE}'`);
  rmSync(dir, { recursive: true, force: true });
});

const well = (i) => ({
  uwi: `00/${String((i % 36) + 1).padStart(2, '0')}-01-${String(Math.floor(i / 36) + 1).padStart(3, '0')}-01W4/0`,
  licenceNumber: LICENCE,
  firstFracDate: '2030-01-02',
  lastFracDate: '2030-01-20',
  fracs: 1,
  stages: 10,
  waterM3: '100',
  waterUnknownReports: 0,
  proppantT: '50',
  upgradeHintT: '0',
  refracProppantT: '0',
  proppantUnknownComponents: 0,
  refracUnknownComponents: 0,
  maxTvdM: null,
  suspect: false,
});

/** Generates a load of `count` wells and runs it as the workflow does. */
function load(count) {
  const json = join(dir, `frac-${String(count)}.json`);
  writeFileSync(
    json,
    JSON.stringify({ wells: Array.from({ length: count }, (_, i) => well(i)), sourceDate: null }),
  );
  const made = spawnSync(
    process.execPath,
    ['--experimental-strip-types', LOADER, 'sql', json, '0'],
    { encoding: 'utf8', env },
  );
  assert.equal(made.status, 0, made.stderr);
  return psql(['-f', '-'], made.stdout);
}
const ours = () => sql(`select count(*) from petro.frac_wells where licence_number = '${LICENCE}'`);
const lastLoad = () => sql('select wells from petro.frac_loads order by id desc limit 1');

describe('a frac load and the load before it (F-333-2)', () => {
  test('a first load, then a full one, are written; each prints its counts and its number', () => {
    const first = load(200);
    assert.equal(first.status, 0, first.stderr);
    assert.match(first.stdout, /^Wells in this file: 200; in the last load: (none|\d+)$/m);
    assert.match(
      first.stdout,
      /^Load (\d+) awaiting commit; if this run fails, check whether petro\.frac_loads has load \1 before any retry\.$/m,
    );
    assert.equal(ours(), '200');
    assert.equal(lastLoad(), '200');
  });

  test('more than 1% fewer wells is refused, and the last load stays', () => {
    const short = load(197);
    assert.notEqual(short.status, 0);
    assert.match(short.stdout, /^Wells in this file: 197; in the last load: 200$/m);
    assert.match(short.stderr, /PF001/);
    assert.doesNotMatch(short.stderr, /00\/\d\d-/, 'no well is named');
    assert.equal(ours(), '200');
    assert.equal(lastLoad(), '200');
  });

  test('1% fewer or less is written', () => {
    const within = load(198);
    assert.equal(within.status, 0, within.stderr);
    assert.equal(ours(), '198');
    assert.equal(lastLoad(), '198');
  });
});
