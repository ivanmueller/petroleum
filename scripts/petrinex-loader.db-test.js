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
/** The SQL step's output, or its refusal. */
function made({ rows, notRead = [], uwis = [W1, W2, W3], first, last, other = 0 }) {
  const files = { rows, notRead, uwis };
  for (const [name, lines] of Object.entries(files))
    writeFileSync(join(dir, name), lines.length ? `${lines.join('\n')}\n` : '');
  return spawnSync(
    process.execPath,
    [
      '--experimental-strip-types',
      LOADER,
      'sql',
      join(dir, 'rows'),
      join(dir, 'notRead'),
      join(dir, 'uwis'),
      'duvernay',
      first,
      last,
      '1',
      String(other),
    ],
    { encoding: 'utf8', env },
  );
}
/** One load as the workflow runs it: the sql step, then psql on what it wrote. */
function load(files) {
  const step = made(files);
  if (step.status !== 0) return { status: step.status, stderr: step.stderr };
  return run(step.stdout);
}
const run = (text) => {
  const ran = psql(['-v', 'VERBOSITY=sqlstate'], text);
  return { status: ran.status, stderr: ran.stderr };
};
const current = () =>
  sql(
    `select coalesce(string_agg(split_part(uwi, '/', 2) || ' ' || to_char(month, 'YYYY-MM') || '=' || coalesce(oil_m3::text, '-'), '; ' order by uwi, month), '') from petro.well_production_current where uwi like '${tag}/%'`,
  );
const versions = () => sql(`select count(*) from petro.well_production where uwi like '${tag}/%'`);
/** A made-up well's months by their latest version's state (F-338), e.g. "2021-01=read". */
const states = (uwi) =>
  sql(
    `select coalesce(string_agg(to_char(month, 'YYYY-MM') || '=' || state, ' ' order by month), '') from (select distinct on (month) month, state from petro.well_production where uwi = '${uwi}' order by month, load_id desc) v`,
  );
const notReadNow = () =>
  sql(
    `select coalesce(string_agg(split_part(uwi, '/', 2) || ' ' || to_char(month, 'YYYY-MM'), '; ' order by uwi, month), '') from petro.well_production_not_read where uwi like '${tag}/%'`,
  );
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
        `select versions_added || ' ' || withdrawn from petro.production_loads order by id desc limit 1`,
      ),
      '3 0',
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

  test('a month gone from the file is taken out, never shown as 0', () => {
    const result = load({
      // W3's February has left the file; W1's is unchanged; W2 appears in February.
      rows: [
        row(W1, '2021-02', '95.000'),
        row(W2, '2021-02', '1.000'),
        row(W1, '2021-03', '80.000'),
      ],
      first: '2021-02',
      last: '2021-03',
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(
      current(),
      '01-01-001-01W4 2021-01=100.000; 01-01-001-01W4 2021-02=95.000; 01-01-001-01W4 2021-03=80.000; 02-01-001-01W4 2021-01=50.000; 02-01-001-01W4 2021-02=1.000',
    );
    assert.equal(versions(), '8', 'W3 gone, W2 new');
    assert.equal(
      sql(
        'select count(*) from petro.production_load_wells where load_id = (select max(id) from petro.production_loads)',
      ),
      '3',
      'the load records the wells it looked for',
    );
  });

  test('a month back in the file gets a new version', () => {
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
    assert.match(current(), /03-01-001-01W4 2021-02=10\.000/);
    assert.equal(versions(), '9');
  });

  test('refused whole, nothing written: too many withdrawals, a stray well, a month twice, a month emptied', () => {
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
        rows: [row(`${tag}/99-01-001-01W4/0`, '2021-03', '1.000')],
        first: '2021-03',
        last: '2021-03',
      },
      {
        rows: [row(W1, '2021-03', '1.000'), row(W1, '2021-03', '2.000')],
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
    assert.equal(versions(), String(9 + 22));
  });
});

// F-338: a well whose line cannot be read is recorded as not read for that month; the rest loads.
// Wells of their own (N1 to N3), so the counts above are not touched.
describe('a well-month that cannot be read is recorded as not read, and the rest loads', () => {
  const N1 = `${tag}/71-01-001-01W4/0`;
  const N2 = `${tag}/72-01-001-01W4/0`;
  const N3 = `${tag}/73-01-001-01W4/0`;
  const uwis = [N1, N2, N3];
  const lastNotRead = () =>
    sql('select not_read from petro.production_loads order by id desc limit 1');

  test('a well read before turns not read, never keeping its older figure; the others load', () => {
    assert.equal(
      load({
        rows: [row(N1, '2019-01', '10.000'), row(N2, '2019-01', '20.000')],
        uwis,
        first: '2019-01',
        last: '2019-01',
      }).status,
      0,
    );
    const result = load({
      rows: [row(N2, '2019-01', '21.000'), row(N3, '2019-01', '30.000')],
      notRead: [`${N1},2019-01-01`],
      uwis,
      first: '2019-01',
      last: '2019-01',
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(states(N1), '2019-01=not_read');
    assert.equal(notReadNow(), '71-01-001-01W4 2019-01');
    assert.doesNotMatch(current(), /71-01-001-01W4 2019-01/, 'its older figure is not current');
    assert.match(current(), /72-01-001-01W4 2019-01=21\.000; 73-01-001-01W4 2019-01=30\.000/);
    assert.equal(lastNotRead(), '1', 'the load counts the well-month it could not read');
  });

  test('not read again: no new version, and the load still counts it', () => {
    const before = versions();
    const result = load({
      rows: [row(N2, '2019-01', '21.000'), row(N3, '2019-01', '30.000')],
      notRead: [`${N1},2019-01-01`],
      uwis,
      first: '2019-01',
      last: '2019-01',
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(versions(), before);
    assert.equal(lastNotRead(), '1');
  });

  test('read again: a version with its figures', () => {
    const result = load({
      rows: [
        row(N1, '2019-01', '11.000'),
        row(N2, '2019-01', '21.000'),
        row(N3, '2019-01', '30.000'),
      ],
      uwis,
      first: '2019-01',
      last: '2019-01',
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(states(N1), '2019-01=read');
    assert.equal(notReadNow(), '');
    assert.match(current(), /71-01-001-01W4 2019-01=11\.000/);
    assert.equal(lastNotRead(), '0');
  });

  test('a month not read that a later file no longer has is closed as gone from the file', () => {
    assert.equal(
      load({
        rows: [row(N2, '2019-02', '1.000'), row(N3, '2019-02', '1.000')],
        notRead: [`${N1},2019-02-01`],
        uwis,
        first: '2019-02',
        last: '2019-02',
      }).status,
      0,
    );
    assert.equal(states(N1), '2019-01=read 2019-02=not_read');
    const result = load({
      rows: [row(N2, '2019-02', '1.000'), row(N3, '2019-02', '1.000')],
      uwis,
      first: '2019-02',
      last: '2019-02',
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(states(N1), '2019-01=read 2019-02=left_file');
    assert.equal(notReadNow(), '');
  });

  // F-338-D1-02: a month whose only well asked for was not read can still be closed.
  test('a lone month not read, gone from a later file while other months load, is closed', () => {
    assert.equal(
      load({
        rows: [row(N2, '2019-04', '1.000')],
        notRead: [`${N1},2019-03-01`],
        uwis,
        first: '2019-03',
        last: '2019-04',
      }).status,
      0,
    );
    assert.equal(notReadNow(), '71-01-001-01W4 2019-03');
    const result = load({
      rows: [row(N2, '2019-04', '1.000')],
      uwis,
      first: '2019-03',
      last: '2019-04',
    });
    assert.equal(result.status, 0, result.stderr);
    assert.match(states(N1), /2019-03=left_file/);
    assert.equal(notReadNow(), '');
  });

  // F-338-R1-03: a run that finds nothing at all only closes months not read before.
  test('a run with nothing in it closes a month not read before, and is refused otherwise', () => {
    assert.equal(
      load({ rows: [], notRead: [`${N2},2018-01-01`], uwis, first: '2018-01', last: '2018-01' })
        .status,
      0,
    );
    assert.equal(notReadNow(), '72-01-001-01W4 2018-01');
    const result = load({ rows: [], uwis, first: '2018-01', last: '2018-01' });
    assert.equal(result.status, 0, result.stderr);
    assert.match(states(N2), /2018-01=left_file/);
    assert.equal(notReadNow(), '');
    // Nothing found and nothing to close: refused, nothing written.
    const before = [versions(), loads()];
    const refused = load({ rows: [], uwis, first: '2018-01', last: '2018-01' });
    assert.notEqual(refused.status, 0);
    assert.match(refused.stderr, /P0001/, 'refused by the load itself');
    assert.deepEqual([versions(), loads()], before);
  });

  test('only months not read, no rows: they are recorded', () => {
    const result = load({
      rows: [],
      notRead: [`${N3},2019-05-01`],
      uwis,
      first: '2019-05',
      last: '2019-05',
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(notReadNow(), '73-01-001-01W4 2019-05');
  });

  test("refused whole, nothing written: past 20 not read, and the SQL's own checks", () => {
    const many = Array.from(
      { length: 21 },
      (_, i) => `${tag}/${String(i + 40).padStart(2, '0')}-02-001-01W4/0`,
    );
    const before = [versions(), loads()];
    const over = load({
      rows: [row(N2, '2019-06', '1.000')],
      notRead: many.map((w) => `${w},2019-06-01`),
      uwis: [...uwis, ...many],
      first: '2019-06',
      last: '2019-06',
    });
    assert.notEqual(over.status, 0);
    assert.doesNotMatch(over.stderr, /W4/, 'no UWI is printed');
    // The SQL's own checks, behind the sql step's: a month both read and not read, and one for a
    // well not asked for, written into the SQL by hand.
    const step = made({
      rows: [row(N2, '2019-06', '1.000')],
      notRead: [`${N1},2019-06-01`],
      uwis,
      first: '2019-06',
      last: '2019-06',
    });
    assert.equal(step.status, 0, step.stderr);
    for (const [from, to] of [
      [`${N1},2019-06-01`, `${N2},2019-06-01`],
      [`${N1},2019-06-01`, `${tag}/98-01-001-01W4/0,2019-06-01`],
    ]) {
      const changed = step.stdout.replace(`\n${from}\n\\.`, `\n${to}\n\\.`);
      assert.notEqual(changed, step.stdout);
      assert.notEqual(run(changed).status, 0, to);
    }
    assert.deepEqual([versions(), loads()], before);
  });
});

describe('the size guard counts what stays (F-576-2)', () => {
  const LIMIT = 450 * 1024 * 1024;
  const size = () => Number(sql('select pg_database_size(current_database())'));
  /** 40 wells by 60 months: the temporary tables grow with both, the wells looked for with one. */
  const many = (range) =>
    Array.from({ length: 40 * 60 }, (_, i) =>
      row(
        `${tag}/${String(Math.floor(i / 60) + 1).padStart(2, '0')}-01-${range}-01W5/0`,
        `${String(2014 + Math.floor((i % 60) / 12))}-${String((i % 12) + 1).padStart(2, '0')}`,
        '1.000',
      ),
    );
  const files = (rows, room) => ({
    rows,
    uwis: [...new Set(rows.map((r) => r.slice(0, 19)))],
    first: '2014-01',
    last: '2018-12',
    other: LIMIT - size() - room,
  });

  test('the load’s own temporary tables are left out; what it adds is not', () => {
    const known = many('100');
    assert.equal(load(files(known, 50_000_000)).status, 0);
    // The same file again adds its record and the wells looked for, and its temporary tables are
    // the larger part: there is room for the one and not for both.
    const again = files(known, 300_000);
    const step = made(again);
    assert.equal(step.status, 0, step.stderr);
    const counted = step.stdout.replace(/ - \(select sum\(pg_total_relation_size.+?\) t\)/, '');
    assert.notEqual(counted, step.stdout);
    const before = [versions(), loads()];
    const refused = run(counted);
    assert.notEqual(refused.status, 0, 'with the temporary tables counted there is no room');
    assert.match(refused.stderr, /PL003/);
    assert.deepEqual([versions(), loads()], before);
    const passed = run(step.stdout);
    assert.equal(passed.status, 0, passed.stderr);

    // No room for what would stay: refused whole.
    const held = [versions(), loads()];
    const over = load(files(many('101'), 0));
    assert.notEqual(over.status, 0);
    assert.match(over.stderr, /PL003/);
    assert.deepEqual([versions(), loads()], held);
  });
});
