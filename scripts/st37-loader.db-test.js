// The ST37 loader's SQL against a real database (F-569-4): the wells, the circles and the names of
// fields and pools change together or not at all, and a row that is the same is not written again. Run
// by CI's `database` job only: node --test scripts/st37-loader.db-test.js, with ST37_TEST_DB_URL set to
// the throwaway local database. Not named *.test.js, so the tests without a database do not pick it up.
// Made-up wells.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { after, before, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { sqlFor } from './load-st37.js';
import { APPLIED_QUERY, APPLIED_VARIABLE } from './review-migration-lock.js';

const URL_ = process.env.ST37_TEST_DB_URL ?? '';
// Only ever this machine's throwaway database: a load replaces the whole tables.
if (!/^postgres(ql)?:\/\/[^@/]+@(127\.0\.0\.1|localhost):\d+\/postgres$/.test(URL_))
  throw new Error('ST37_TEST_DB_URL must be the local database (127.0.0.1 or localhost).');

const psql = (args, input) =>
  spawnSync(
    'psql',
    [URL_, '-X', '-q', '-tA', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=terse', ...args],
    { encoding: 'utf8', input },
  );
const sql = (text) => {
  const result = psql(['-c', text]);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
};
const TABLES = ['st37_circles', 'st37_wells', 'st37_loads', 'pools', 'fields', 'field_pool_loads'];
const empty = () => sql(`truncate ${TABLES.map((t) => `petro.${t}`).join(', ')} restart identity`);

// Set once every table is seen empty: nothing held here before is ever emptied (F-569-4-R1-01).
let mine = false;
const clear = () => {
  if (mine) empty();
};
before(() => {
  process.env[APPLIED_VARIABLE] = sql(APPLIED_QUERY);
  const rows = sql(`select ${TABLES.map((t) => `(select count(*) from petro.${t})`).join(' + ')}`);
  assert.equal(rows, '0', 'only on a database with no wells, fields or pools');
  mine = true;
});
beforeEach(clear);
after(clear);

const [A, B, C] = ['00/01-01-125-01W6/0', '00/02-01-125-01W6/0', '00/03-01-125-01W6/0'];
const well = (uwi, more = {}) => ({
  ...{ uwi, licenceNumber: '0999001', wellName: 'EXAMPLE, "ONE"', licensee: 'Example Energy Ltd.' },
  ...{ licenceStatus: 'Issued', statusClass: 'producing', statusFluid: 'Gas', statusMode: '10' },
  ...{ statusType: null, poolCode: 2, fieldCode: 1, spudDate: '2020-01-02', finalDrillDate: null },
  ...{ totalDepthM: 2000, trueVerticalDepthM: 1500.25, surface: [-119.9, 59.95] },
  ...{
    bottom: [-119.91, 59.95],
    path: null,
    path3d: [
      [-119.9, 59.95, 700.5],
      [-119.91, 59.95, -800],
    ],
  },
  ...{ pathSurveyed: true, kbElevationM: 700.5, groundElevationM: null, licenceDate: null },
  ...{ plannedOperation: null, plannedFormation: null, plannedDepthM: null, plannedBottom: null },
  ...{ formation: 'duvernay', nearParcel: false },
  ...more,
});
const near = { formation: null, nearParcel: true };
const list = (
  pools = [
    [2, 'EXAMPLE A'],
    [3, 'COMMINGLED POOL 001', ['EXAMPLE A', 'EX "B" \\ C']],
  ],
) => ({
  fields: new Map([[1, 'EXAMPLE']]),
  pools: pools.map(([poolCode, name]) => ({ fieldCode: 1, poolCode, name })),
  members: pools.flatMap(([poolCode, , names = []]) =>
    names.map((name) => ({ fieldCode: 1, poolCode, name })),
  ),
});
const source = { url: 'https://static.aer.ca/x', date: '2026-12-03' };
const load = (wells, more = {}, edit = (text) => text) =>
  psql(
    ['-f', '-'],
    edit(
      sqlFor({
        ...{ wells, circles: [[-119.9, 59.95]], list: list(), formation: 'duvernay' },
        ...{ st37: source, st103: source },
        ...more,
      }),
    ),
  );
const loaded = (...args) => {
  const result = load(...args);
  assert.equal(result.status, 0, result.stderr);
};
const held = () =>
  sql(
    "select string_agg(concat_ws(' ', uwi, status_class, coalesce(formation, '-'), near_parcel), '; ' order by uwi) from petro.st37_wells",
  );
// An empty table counts as '-': a null would empty the whole text (F-569-4-R2-01).
const everything = () =>
  sql(
    `select ${TABLES.map((t) => `(select coalesce(md5(string_agg(t::text, '' order by t::text)), '-') from petro.${t} t)`).join(` || ' ' || `)}`,
  );

test('a run writes the play, the wells near a parcel, the circles and the names', () => {
  loaded([well(A), well(B, near), well(C, { nearParcel: true })]);
  assert.equal(held(), `${A} producing duvernay f; ${B} producing - t; ${C} producing duvernay t`);
  assert.equal(
    sql('select formation, wells, circles, near_wells from petro.st37_loads'),
    'duvernay|2|1|2',
  );
  assert.equal(
    sql('select load_id, longitude, latitude, km from petro.st37_circles'),
    '1|-119.900000|59.950000|10.05',
  );
  assert.equal(
    sql('select array_to_json(members) from petro.pools order by pool_code'),
    '\n["EXAMPLE A","EX \\"B\\" \\\\ C"]'.trim(),
  );
  assert.equal(sql('select count(*) from petro.field_pool_loads'), '1');
});

test('a second run writes only what differs, and the load', () => {
  const wells = [well(A), well(B, near)];
  const versions = () =>
    sql(
      "select (select string_agg(xmin::text, ' ' order by uwi) from petro.st37_wells) || '|' || (select string_agg(xmin::text, ' ' order by pool_code) from petro.pools) || '|' || (select string_agg(xmin::text, ' ') from petro.fields)",
    );
  loaded(wells);
  const first = versions();
  loaded(wells);
  assert.equal(versions(), first);
  assert.equal(sql('select min(load_id) from petro.st37_circles'), '2');
  loaded([wells[0], well(B, { ...near, path3d: null })]);
  const third = versions();
  assert.notEqual(third, first);
  assert.equal(third.split(' ')[0], first.split(' ')[0]);
});

test('a well that leaves the play keeps its new facts near a parcel; one in neither goes', () => {
  loaded([well(A, { nearParcel: true }), well(B, near), well(C)]);
  loaded([well(A, { ...near, statusFluid: 'Crude oil' }), well(C, { statusClass: 'suspended' })]);
  assert.equal(held(), `${A} producing - t; ${C} suspended duvernay f`);
  assert.equal(sql(`select status_fluid from petro.st37_wells where uwi = '${A}'`), 'Crude oil');
});

test('names renamed, gone and added, and the pools brought together changed', () => {
  loaded([well(A)]);
  loaded([well(A)], {
    list: list([
      [3, 'COMMINGLED POOL 001', ['EXAMPLE D']],
      [4, 'EXAMPLE E'],
    ]),
  });
  assert.equal(
    sql(
      "select string_agg(concat_ws(' ', pool_code, name, members::text), '; ' order by pool_code) from petro.pools",
    ),
    '3 COMMINGLED POOL 001 {"EXAMPLE D"}; 4 EXAMPLE E',
  );
  loaded([well(A)], {
    list: { fields: new Map([[7, 'EXAMPLE SEVEN']]), pools: [], members: [] },
  });
  assert.equal(sql('select count(*) from petro.pools'), '0');
  assert.equal(sql('select field_code from petro.fields'), '7');
});

test('a run refused anywhere leaves the last load as it was', () => {
  loaded([well(A), well(B, near)]);
  const before = everything();
  const refused = (result, why) => {
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, why);
    assert.equal(everything(), before);
  };
  refused(load([well(C), well(C)]), /duplicate key|could not create unique index/);
  refused(
    load([well(C)], { list: list([[3, 'COMMINGLED POOL 001', ['X', 'X']]]) }),
    /pools_members/,
  );
  refused(
    load([well(C)], {}, (text) => text.replace(String(430 * 1024 * 1024), '1')),
    /Size guard/,
  );
  // The circles of the last load would go for want of a list of parcels.
  refused(load([well(C)], { circles: [] }), /No parcel whose sale is to come/);
});

test('with no circles: only a database no sale was ever loaded into (D1-01)', () => {
  loaded([well(A)], { circles: [] });
  assert.equal(
    sql(
      "select concat_ws(' ', wells, coalesce(circles::text, 'null'), coalesce(near_wells::text, 'null')) from petro.st37_loads",
    ),
    '1 null null',
  );
  sql(
    "insert into petro.land_sale_loads (source_url, first_sale, last_sale, west, south, east, north, sales, parcels) values ('https://content2.energy.alberta.ca/x', '2020-01-01', '2020-01-01', -115, 53, -114, 54, 1, 0)",
  );
  try {
    const result = load([well(A)], { circles: [] });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /No parcel whose sale is to come/);
  } finally {
    sql(
      "delete from petro.land_sale_loads where source_url = 'https://content2.energy.alberta.ca/x'",
    );
  }
});

test('wells of another play refuse the run', () => {
  loaded([well(A)]);
  sql(`update petro.st37_wells set formation = 'example_play' where uwi = '${A}'`);
  const result = load([well(B)]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Wells of another play/);
});

test('the size guard leaves out the temporary copies, which go with the commit (R1-04)', () => {
  const at = () => [-119 - Math.random(), 59 + Math.random(), 1000 * Math.random()];
  const wells = Array.from({ length: 200 }, (_, i) =>
    well(`00/01-01-${String(i + 1).padStart(3, '0')}-01W6/0`, {
      path3d: Array.from({ length: 600 }, at),
    }),
  );
  loaded(wells);
  const size = Number(sql('select pg_database_size(current_database())'));
  const copy = Number(sql("select pg_total_relation_size('petro.st37_wells')"));
  const spare = 1024 * 1024;
  assert.ok(copy > 3 * spare, String(copy));
  const budget = (bytes) => (text) => text.replace(String(430 * 1024 * 1024), String(bytes));
  // The same wells again: nothing is written, and the copies alone would pass the limit.
  const again = load(wells, {}, budget(size + spare));
  assert.equal(again.status, 0, again.stderr);
  assert.match(load(wells, {}, budget(size - spare)).stderr, /Size guard/);
});

test('a database that holds anything is refused and keeps it (R1-01)', (t) => {
  // The run inside this one would otherwise run itself.
  if (process.env.ST37_TEST_INSIDE) return t.skip('inside');
  for (const held of [
    "insert into petro.fields (field_code, name) values (1, 'EXAMPLE')",
    "insert into petro.st37_loads (source_url, west, south, east, north, wells, formation) values ('https://static.aer.ca/x', -115, 53, -114, 54, 0, 'duvernay')",
  ]) {
    empty();
    sql(held);
    const before = everything();
    const env = { ...process.env, ST37_TEST_INSIDE: '1' };
    delete env.NODE_TEST_CONTEXT;
    const run = spawnSync(process.execPath, ['--test', fileURLToPath(import.meta.url)], {
      encoding: 'utf8',
      env,
    });
    assert.notEqual(run.status, 0);
    assert.match(run.stdout, /only on a database with no wells, fields or pools/);
    assert.equal(everything(), before);
  }
});
