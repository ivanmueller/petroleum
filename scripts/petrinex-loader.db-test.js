// The Petrinex loader's SQL against a real database (F-331): a load only adds versions. Run by
// CI's `database` job only: node --test scripts/petrinex-loader.db-test.js, with
// PETRINEX_TEST_DB_URL set to the throwaway local database. Not named *.test.js, so the tests
// without a database do not pick it up and skip it unseen. Made-up wells and figures only.
//
// The loads commit, as the workflow's do, and nothing can delete them afterwards (the database
// refuses it, F-331): each run uses wells of its own, named afresh, so runs never meet.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { APPLIED_QUERY, APPLIED_VARIABLE } from './review-migration-lock.js';

const URL_ = process.env.PETRINEX_TEST_DB_URL ?? '';
// Only ever this machine's throwaway database: the loads commit and cannot be taken back.
if (!/^postgres(ql)?:\/\/[^@/]+@(127\.0\.0\.1|localhost):\d+\/postgres$/.test(URL_))
  throw new Error('PETRINEX_TEST_DB_URL must be the local database (127.0.0.1 or localhost).');

const LOADER = fileURLToPath(new URL('./load-petrinex.js', import.meta.url));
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

// Wells of this run alone: a made-up first pair of characters, never one Petrinex uses (letters).
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const tag = `${LETTERS[randomInt(LETTERS.length)]}${LETTERS[randomInt(LETTERS.length)]}`;
const W1 = `${tag}/01-01-001-01W4/0`;
const W2 = `${tag}/02-01-001-01W4/0`;
const W3 = `${tag}/03-01-001-01W4/0`;

let dir;
let env;
before(() => {
  dir = mkdtempSync(join(tmpdir(), 'petrinex-db-test-'));
  env = { ...process.env, [APPLIED_VARIABLE]: sql(APPLIED_QUERY) };
});
after(() => rmSync(dir, { recursive: true, force: true }));

const row = (uwi, month, oil, hours = '700') => `${uwi},${month}-01,${oil},,,,${hours}`;
/** One load as the workflow runs it: the sql step, then psql on what it wrote. */
function load({ rows, held = [], uwis = [W1, W2, W3], first, last }) {
  const files = { rows: rows, held, uwis };
  for (const [name, lines] of Object.entries(files))
    writeFileSync(join(dir, name), lines.length ? `${lines.join('\n')}\n` : '');
  const made = spawnSync(
    process.execPath,
    [
      '--experimental-strip-types',
      LOADER,
      'sql',
      join(dir, 'rows'),
      join(dir, 'held'),
      join(dir, 'uwis'),
      'duvernay',
      first,
      last,
      '1',
      '0',
    ],
    { encoding: 'utf8', env },
  );
  if (made.status !== 0) return { status: made.status, stderr: made.stderr };
  const ran = psql(['-v', 'VERBOSITY=sqlstate'], made.stdout);
  return { status: ran.status, stderr: ran.stderr };
}
const current = () =>
  sql(
    `select coalesce(string_agg(split_part(uwi, '/', 2) || ' ' || to_char(month, 'YYYY-MM') || '=' || coalesce(oil_m3::text, '-'), '; ' order by uwi, month), '') from petro.well_production_current where uwi like '${tag}/%'`,
  );
const versions = () => sql(`select count(*) from petro.well_production where uwi like '${tag}/%'`);
const loads = () => sql('select count(*) from petro.production_loads');

describe('a Petrinex load adds versions and never removes one', () => {
  test('the first load keeps what the files say', () => {
    const result = load({
      rows: [
        row(W1, '2021-01', '100.000'),
        row(W1, '2021-02', '90.000'),
        row(W2, '2021-01', '50.000'),
      ],
      first: '2021-01',
      last: '2021-02',
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(
      current(),
      '01-01-001-01W4 2021-01=100.000; 01-01-001-01W4 2021-02=90.000; 02-01-001-01W4 2021-01=50.000',
    );
    assert.equal(versions(), '3');
  });

  test('the window moves on: the month left behind stays; a revision, a withdrawal and a new well are added', () => {
    const result = load({
      // 2021-01 is no longer read. W1's February is revised; W2 has nothing in February (it never
      // had). A new well appears. 2021-03 is new.
      rows: [
        row(W1, '2021-02', '95.000'),
        row(W1, '2021-03', '80.000'),
        row(W3, '2021-02', '10.000'),
      ],
      first: '2021-02',
      last: '2021-03',
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(
      current(),
      '01-01-001-01W4 2021-01=100.000; 01-01-001-01W4 2021-02=95.000; 01-01-001-01W4 2021-03=80.000; 02-01-001-01W4 2021-01=50.000; 03-01-001-01W4 2021-02=10.000',
    );
    assert.equal(versions(), '6', 'the revised February is added beside the first one');
    assert.equal(
      sql(
        `select versions_added || ' ' || withdrawn || ' ' || held from petro.production_loads order by id desc limit 1`,
      ),
      '3 0 0',
    );
  });

  test('the same files again add nothing', () => {
    const result = load({
      rows: [
        row(W1, '2021-02', '95.000'),
        row(W1, '2021-03', '80.000'),
        row(W3, '2021-02', '10.000'),
      ],
      first: '2021-02',
      last: '2021-03',
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(versions(), '6');
  });

  test('a month not read is not known, never its older figure; a month gone from the file is taken out, never shown as 0', () => {
    const result = load({
      // W1's February could not be read (held); W3's February has left the file.
      rows: [row(W2, '2021-02', '1.000'), row(W1, '2021-03', '80.000')],
      held: [`${W1},2021-02-01`],
      first: '2021-02',
      last: '2021-03',
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(
      current(),
      '01-01-001-01W4 2021-01=100.000; 01-01-001-01W4 2021-03=80.000; 02-01-001-01W4 2021-01=50.000; 02-01-001-01W4 2021-02=1.000',
    );
    assert.equal(
      sql(
        `select string_agg(split_part(uwi, '/', 2) || ' ' || to_char(month, 'YYYY-MM'), '; ') from petro.well_production_unreadable where uwi like '${tag}/%'`,
      ),
      '01-01-001-01W4 2021-02',
    );
    assert.equal(versions(), '9', 'W1 not read, W3 gone, W2 new');
    assert.equal(
      sql(
        'select count(*) from petro.production_load_wells where load_id = (select max(id) from petro.production_loads)',
      ),
      '3',
      'the load records the wells it looked for',
    );
  });

  test('a month read again after it could not be, or after it left the file, gets a new version', () => {
    const result = load({
      rows: [
        row(W1, '2021-02', '95.000'),
        row(W1, '2021-03', '80.000'),
        row(W2, '2021-02', '1.000'),
        row(W3, '2021-02', '10.000'),
      ],
      first: '2021-02',
      last: '2021-03',
    });
    assert.equal(result.status, 0, result.stderr);
    assert.match(current(), /01-01-001-01W4 2021-02=95\.000/);
    assert.match(current(), /03-01-001-01W4 2021-02=10\.000/);
    assert.equal(
      sql(`select count(*) from petro.well_production_unreadable where uwi like '${tag}/%'`),
      '0',
    );
    assert.equal(versions(), '11');
  });

  test('refused whole, nothing written: too many withdrawals, too many held, a stray well, a month twice', () => {
    // 22 wells in the file, then one of them: 21, more than 20, would leave at once.
    const many = Array.from(
      { length: 22 },
      (_, i) => `${tag}/${String(i + 10).padStart(2, '0')}-01-001-01W4/0`,
    );
    assert.equal(
      load({
        rows: many.map((w) => row(w, '2020-01', '1.000')),
        uwis: many,
        first: '2020-01',
        last: '2020-01',
      }).status,
      0,
    );
    const before = [versions(), loads()];
    const cases = [
      { rows: [row(many[0], '2020-01', '1.000')], uwis: many, first: '2020-01', last: '2020-01' },
      {
        rows: [row(W1, '2021-03', '80.000')],
        held: Array.from(
          { length: 21 },
          (_, i) => `${tag}/${String(i + 40).padStart(2, '0')}-01-001-01W4/0,2021-03-01`,
        ),
        uwis: [
          W1,
          ...Array.from(
            { length: 21 },
            (_, i) => `${tag}/${String(i + 40).padStart(2, '0')}-01-001-01W4/0`,
          ),
        ],
        first: '2021-03',
        last: '2021-03',
      },
      {
        rows: [row(`${tag}/99-01-001-01W4/0`, '2021-03', '1.000')],
        first: '2021-03',
        last: '2021-03',
      },
      {
        rows: [row(W1, '2021-03', '1.000'), row(W1, '2021-03', '2.000')],
        first: '2021-03',
        last: '2021-03',
      },
      {
        rows: [row(W1, '2021-03', '1.000')],
        held: [`${W1},2021-03-01`],
        first: '2021-03',
        last: '2021-03',
      },
      { rows: [row(W1, '2021-04', '1.000')], first: '2021-03', last: '2021-03' },
      // F-331-R1-02: February had these wells; a February with none of them is not a whole file.
      { rows: [row(W1, '2021-03', '80.000')], first: '2021-02', last: '2021-03' },
    ];
    for (const c of cases) {
      const result = load(c);
      assert.notEqual(result.status, 0, JSON.stringify(c));
      assert.doesNotMatch(result.stderr, /\d+\.\d{3}/, 'no figure is printed');
    }
    assert.deepEqual([versions(), loads()], before);
  });

  test('the database refuses to change or delete what a load wrote', () => {
    for (const statement of [
      `update petro.well_production set oil_m3 = 0 where uwi like '${tag}/%'`,
      `delete from petro.well_production where uwi like '${tag}/%'`,
      'delete from petro.production_loads',
    ]) {
      const result = psql(['-c', statement]);
      assert.notEqual(result.status, 0, statement);
    }
    assert.equal(versions(), String(11 + 22));
  });
});
