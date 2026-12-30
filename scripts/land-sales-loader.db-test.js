// The land sales loader's SQL against a real database (F-334, F-334-2): a load that would lose a
// sale on show (PL002) or a result on show (PL001) refuses itself and the last load stays; a load
// prints its counts and its number before its commit. Run by CI's `database` job only:
// node --test scripts/land-sales-loader.db-test.js, with LAND_SALES_TEST_DB_URL set to the
// throwaway local database. Not named *.test.js, so the tests without a database do not pick it
// up and skip it unseen. Made-up sales in 2099 only; they are removed after.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { APPLIED_QUERY, APPLIED_VARIABLE } from './review-migration-lock.js';

const URL_ = process.env.LAND_SALES_TEST_DB_URL ?? '';
// Only ever this machine's throwaway database: a load replaces the whole parcel table.
if (!/^postgres(ql)?:\/\/[^@/]+@(127\.0\.0\.1|localhost):\d+\/postgres$/.test(URL_))
  throw new Error('LAND_SALES_TEST_DB_URL must be the local database (127.0.0.1 or localhost).');

const LOADER = fileURLToPath(new URL('./load-land-sales.js', import.meta.url));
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

const land = (key) =>
  `<Land><LandKey>${key}</LandKey><Portion></Portion><MetesBoundsIndicator></MetesBoundsIndicator><MetesBounds></MetesBounds></Land>`;
const contract = (no) =>
  `<Contract><ContractNo>${no}</ContractNo><Hectares>256</Hectares><RestrictionCodeApplies>TST000101</RestrictionCodeApplies><Tract><LandDescription>${land('51806024')}</LandDescription>` +
  '<ZoneDescription><Line><Substance>PETROLEUM AND NATURAL GAS</Substance><Qualifier>IN THE</Qualifier><ZoneName>EXAMPLE FM</ZoneName></Line></ZoneDescription></Tract></Contract>';
const addenda = (numbers) =>
  `<RestrictionDetail><RestrictionCode>TST000101</RestrictionCode>${numbers
    .map(
      (no) =>
        `<AppliesTo><ContractNo>${no}</ContractNo><RestrictionLandDescription><RestrictionLand><LandKey>51806024SW</LandKey></RestrictionLand></RestrictionLandDescription></AppliesTo>`,
    )
    .join(
      '',
    )}<RestrictionDescription>ALL LAND(S) IS/ARE WITHIN AN EXAMPLE PARK</RestrictionDescription><SurfaceAccess>SURFACE ACCESS IS NOT PERMITTED</SurfaceAccess></RestrictionDetail>`;
const notice = (date, numbers) =>
  `<?xml version="1.0"?><PublicOfferingNotice><MineralType>PETROLEUM AND NATURAL GAS</MineralType><SaleDate>${date}</SaleDate>` +
  `<Schedule><ContractType>LEASE</ContractType><Region><Name>PLAINS</Name>${numbers.map(contract).join('')}</Region></Schedule><AddendaAndContacts>${addenda(numbers)}</AddendaAndContacts></PublicOfferingNotice>`;
const result = ([no, status]) =>
  `<Parcel><ParcelNumber>${no.slice(1)}</ParcelNumber><ContractFlag>${no[0]}</ContractFlag><Status>${status}</Status><Clients /></Parcel>`;
const results = (date, parcels) =>
  `<ROOT><MineralType>PETROLEUM AND NATURAL GAS<SaleDate>${date.replaceAll('-', '/')}${parcels.map(result).join('')}</SaleDate></MineralType></ROOT>`;

let dir;
let env;
let sections;
before(() => {
  dir = mkdtempSync(join(tmpdir(), 'land-sales-db-test-'));
  env = { ...process.env, [APPLIED_VARIABLE]: sql(APPLIED_QUERY) };
  sections = join(dir, 'sections.ndjson');
  writeFileSync(
    sections,
    `${JSON.stringify([
      '5-18-60-24',
      [
        [-116, 54],
        [-115.975, 54],
        [-115.975, 54.0145],
        [-116, 54.0145],
      ],
    ])}\n`,
  );
  // The table is replaced whole: only on a database with no other parcels (CI's is fresh).
  assert.equal(
    sql("select count(*) from petro.land_sale_parcels where sale_date < '2099-01-01'"),
    '0',
  );
});
after(() => {
  sql("delete from petro.land_sale_parcels where sale_date >= '2099-01-01'");
  sql("delete from petro.land_sale_conditions where sale_date >= '2099-01-01'");
  sql("delete from petro.land_sale_loads where first_sale >= '2099-01-01'");
  rmSync(dir, { recursive: true, force: true });
});

/**
 * A set of sale files as fetch leaves it: `sales` maps a sale date to its notice's contracts and,
 * once held, its results. Made into SQL and run as the workflow does.
 */
let made = 0;
function load(sales) {
  made += 1;
  const files = join(dir, `files-${String(made)}`);
  mkdirSync(files);
  const listed = [];
  for (const [date, { contracts, sold }] of Object.entries(sales)) {
    const day = date.replaceAll('-', '');
    writeFileSync(join(files, `${day}PON.xml`), notice(date, contracts));
    listed.push(`${day}PON`);
    if (sold) {
      writeFileSync(join(files, `${day}PSR.xml`), results(date, sold));
      listed.push(`${day}PSR`);
    }
  }
  writeFileSync(join(files, 'listed.json'), JSON.stringify(listed));
  const out = spawnSync(
    process.execPath,
    ['--experimental-strip-types', LOADER, 'sql', files, sections, '-117', '53', '-115', '55', '0'],
    { encoding: 'utf8', env },
  );
  assert.equal(out.status, 0, out.stderr);
  return psql(['-f', '-'], out.stdout);
}
const shown = () =>
  sql(
    "select string_agg(sale_date || ' ' || contract_no || ' ' || coalesce(status, '-'), '; ' order by sale_date, contract_no) from petro.land_sale_parcels",
  );
const loads = () =>
  sql("select count(*) from petro.land_sale_loads where first_sale >= '2099-01-01'");

const HELD = {
  contracts: ['A0001', 'A0002'],
  sold: [
    ['A0001', 'ACCEPTED'],
    ['A0002', 'NO OFFERS'],
  ],
};
const COMING = { contracts: ['A0001'] };
const BOTH = '2099-01-07 A0001 ACCEPTED; 2099-01-07 A0002 NO OFFERS; 2099-02-04 A0001 -';

describe('a land sales load and what is on show (F-334, F-334-2)', () => {
  test('a first load is written, with its counts and its number', () => {
    const first = load({ '2099-01-07': HELD, '2099-02-04': COMING });
    assert.equal(first.status, 0, first.stderr);
    assert.match(
      first.stdout,
      /^Sales on show before this load: 0; lost by it: 0\. Parcels on show before it: 0; lost by it: 0\. Results on show before it: 0; lost by it: 0\.$/m,
    );
    assert.match(
      first.stdout,
      /^Load (\d+) awaiting commit; if this run fails, check whether petro\.land_sale_loads has load \1 before any retry\.$/m,
    );
    assert.equal(shown(), BOTH);
    assert.equal(loads(), '1');
    // What the restriction means, once a sale, and the quarter it closes (F-555).
    assert.equal(
      sql(
        "select string_agg(sale_date || ' ' || code || ' ' || says, '; ' order by sale_date) from petro.land_sale_conditions",
      ),
      '2099-01-07 TST000101 ALL LAND(S) IS/ARE WITHIN AN EXAMPLE PARK; 2099-02-04 TST000101 ALL LAND(S) IS/ARE WITHIN AN EXAMPLE PARK',
    );
    assert.equal(
      sql(
        'select distinct conditions::text || closed_path::text || closed_whole from petro.land_sale_parcels',
      ),
      '[{"code": "TST000101", "land": ["51806024SW"], "part": []}]{-11600000,5400000,-11598750,5400000,-11598750,5400725,-11600000,5400725}true',
    );
  });

  test('a later first year, or a sale with no results lost, is refused (PL002); the last load stays', () => {
    // From a later year: the sale of January gone, with its results.
    const later = load({ '2099-02-04': COMING });
    assert.notEqual(later.status, 0);
    assert.match(later.stderr, /PL002/);
    // A sale not yet held, its notice gone from the list.
    const coming = load({ '2099-01-07': HELD });
    assert.notEqual(coming.status, 0);
    assert.match(coming.stderr, /PL002/);
    assert.match(coming.stdout, /^Sales on show before this load: 2; lost by it: 1\./m);
    assert.doesNotMatch(coming.stderr, /A000\d/, 'no contract is named');
    assert.equal(shown(), BOTH);
    assert.equal(loads(), '1');
  });

  test('a parcel lost, its sale and notice otherwise unchanged, is refused (PL004)', () => {
    // A sale not yet held, one of its parcels gone (a section of the grid not read, or its
    // contract gone from the notice): no result is lost, and the sale is still there.
    const parcel = load({ '2099-01-07': HELD, '2099-02-04': { contracts: ['A0002'] } });
    assert.notEqual(parcel.status, 0);
    assert.match(parcel.stderr, /PL004/);
    assert.match(
      parcel.stdout,
      /Parcels on show before it: 3; lost by it: 1\. Results on show before it: 2; lost by it: 0\.$/m,
    );
    assert.doesNotMatch(parcel.stderr, /A000\d/, 'no contract is named');
    assert.equal(shown(), BOTH);
    assert.equal(loads(), '1');
  });

  test('a results file lost, or a result no longer joining its contract, is refused (PL001)', () => {
    const lost = load({ '2099-01-07': { contracts: HELD.contracts }, '2099-02-04': COMING });
    assert.notEqual(lost.status, 0);
    assert.match(lost.stderr, /PL001/);
    assert.match(lost.stdout, /Results on show before it: 2; lost by it: 2\.$/m);
    const unjoined = load({
      '2099-01-07': {
        contracts: HELD.contracts,
        sold: [
          ['B0001', 'ACCEPTED'],
          ['A0002', 'NO OFFERS'],
        ],
      },
      '2099-02-04': COMING,
    });
    assert.notEqual(unjoined.status, 0);
    assert.match(unjoined.stderr, /PL001/);
    assert.doesNotMatch(unjoined.stderr, /[AB]000\d/, 'no contract is named');
    assert.equal(shown(), BOTH);
    assert.equal(loads(), '1');
  });

  test('a result changed, and a sale added, are written', () => {
    const changed = load({
      '2099-01-07': {
        contracts: HELD.contracts,
        sold: [
          ['A0001', 'CANCELLED'],
          ['A0002', 'NO OFFERS'],
        ],
      },
      '2099-02-04': COMING,
      '2099-03-04': COMING,
    });
    assert.equal(changed.status, 0, changed.stderr);
    assert.equal(
      shown(),
      '2099-01-07 A0001 CANCELLED; 2099-01-07 A0002 NO OFFERS; 2099-02-04 A0001 -; 2099-03-04 A0001 -',
    );
    assert.equal(loads(), '2');
  });
});
