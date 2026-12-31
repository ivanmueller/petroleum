// The ground loader's SQL against a real database (F-557-5): a load replaces the whole copy and
// records itself; one that fails leaves the last load in place. Run by CI's `database` job only:
// node --test scripts/ground-loader.db-test.js, with GROUND_TEST_DB_URL set to the throwaway local
// database. Not named *.test.js, so the tests without a database do not pick it up. Made-up places.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { APPLIED_QUERY, APPLIED_VARIABLE } from './review-migration-lock.js';

const URL_ = process.env.GROUND_TEST_DB_URL ?? '';
// Only ever this machine's throwaway database: a load replaces the whole tables.
if (!/^postgres(ql)?:\/\/[^@/]+@(127\.0\.0\.1|localhost):\d+\/postgres$/.test(URL_))
  throw new Error('GROUND_TEST_DB_URL must be the local database (127.0.0.1 or localhost).');

const LOADER = fileURLToPath(new URL('./load-ground.js', import.meta.url));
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
const TABLES = ['ground_loads', 'ground_squares', 'ground_roads', 'ground_sites', 'reserves'];
const counts = () =>
  sql(
    `select concat_ws(' ', ${TABLES.map((t) => `(select count(*) from petro.${t})`).join(', ')})`,
  );
const empty = () => sql(`truncate ${TABLES.map((t) => `petro.${t}`).join(', ')} restart identity`);

let dir;
let env;
before(() => {
  dir = mkdtempSync(join(tmpdir(), 'ground-db-test-'));
  env = { ...process.env, [APPLIED_VARIABLE]: sql(APPLIED_QUERY) };
  assert.equal(counts(), '0 0 0 0 0', 'only on a database with no ground loaded');
});
after(() => {
  empty();
  rmSync(dir, { recursive: true, force: true });
});

const line = [
  [-117.4, 54.3],
  [-117.39, 54.31],
];
function load(sites) {
  mkdirSync(join(dir, 'blocks'), { recursive: true });
  const put = (name, value) => writeFileSync(join(dir, name), JSON.stringify(value));
  const jpeg = join(dir, 'a.jpg');
  writeFileSync(jpeg, Buffer.alloc(300, 7));
  put('plan.json', {
    ...{ near: [[-117.5, 54.2, -117.3, 54.4]], squares: ['1423/2616'], blocks: ['177/327'] },
  });
  put('roads.json', [{ kind: 'gravel', drawn: null, parts: [line, line] }]);
  put('reserves.json', [
    {
      ...{ code: '00001', name: 'Example, "A"', nation: 'Example Nation' },
      ...{ shape: [[[...line, [-117.39, 54.3], line[0]]]], bounds: [-117.4, 54.3, -117.39, 54.31] },
    },
  ]);
  put('blocks/177-327.json', {
    ...{ day: '2026-08-01', roads: [line], sites },
    squares: [{ s: '1423/2616', read: 0.98, jpeg }],
  });
  const made = spawnSync(
    process.execPath,
    ['--experimental-strip-types', LOADER, 'sql', dir, '2026-12-30'],
    { encoding: 'utf8', env },
  );
  assert.equal(made.status, 0, made.stderr);
  return psql(['-f', '-'], made.stdout);
}
const site = (wells) => ({
  ...{ at: line[0], hectares: 1.4, wells, box: [-117.41, 54.29, -117.39, 54.31] },
});

test('a load replaces the copy, the pictures byte for byte, and records itself', () => {
  for (const sites of [[site(0), site(2)], [site(1)]]) {
    const result = load(sites);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, new RegExp(`\\b${String(sites.length)}\\|`));
  }
  assert.equal(counts(), '2 1 2 1 1');
  assert.equal(
    sql("select md5(picture) = md5(decode(repeat('07', 300), 'hex')) from petro.ground_squares"),
    't',
  );
  assert.equal(
    sql(
      "select string_agg(concat_ws(':', source, kind, seen, cardinality(breaks)), ' ' order by id) from petro.ground_roads",
    ),
    'map:gravel:1 picture:2026-08-01:0',
  );
  assert.equal(sql('select name from petro.reserves'), 'Example, "A"');
});
test('one that fails leaves the last load as it was', () => {
  const before_ = counts();
  // More wells than a whole number holds: the database refuses the row.
  assert.notEqual(load([site(99999999999)]).status, 0);
  assert.equal(counts(), before_);
  assert.equal(sql('select wells from petro.ground_sites'), '1');
});
