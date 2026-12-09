// The geology loader's SQL against a real database (F-379-7): a pick's depth and a sample's
// measurements come back exactly as the file gave them (the columns of F-379-8), and a load on a
// schema below the one it needs is refused with nothing written. Run by hand against the local
// throwaway database: node --test scripts/geology-loader.db-test.js, with GEOLOGY_TEST_DB_URL set
// to it (CI's list of steps is a workflow, changed only by a governance change). Not named
// *.test.js, so the tests without a database do not pick it up. Made-up wells and samples only;
// the sets are replaced whole, so it runs only on a database with no geology in it, and empties
// them after.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { after, before, describe, test } from 'node:test';

import { PICKS_SOURCE, SAMPLES_SOURCE, sqlForPicks, sqlForSamples } from './load-geology.js';
import { APPLIED_QUERY, APPLIED_VARIABLE } from './review-migration-lock.js';

const URL_ = process.env.GEOLOGY_TEST_DB_URL ?? '';
if (!/^postgres(ql)?:\/\/[^@/]+@(127\.0\.0\.1|localhost):\d+\/postgres$/.test(URL_))
  throw new Error('GEOLOGY_TEST_DB_URL must be the local database (127.0.0.1 or localhost).');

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
const empty = () =>
  sql(
    'truncate petro.formation_pick_wells, petro.formation_pick_names, petro.maturity_samples; delete from petro.geology_loads;',
  );

// Emptied after only when this suite found it empty: a database it refused keeps its geology and
// its loads (F-379-7-R1-01).
let mine = false;
before(() => {
  process.env[APPLIED_VARIABLE] = sql(APPLIED_QUERY);
  assert.equal(
    sql(
      'select (select count(*) from petro.formation_pick_wells) + (select count(*) from petro.maturity_samples) + (select count(*) from petro.geology_loads)',
    ),
    '0',
    'only on a database with no geology',
  );
  mine = true;
});
after(() => {
  if (mine) empty();
});

const picks = {
  names: [
    { id: 1, name: 'Ireton Formation top', surface: '67_D_Ir_top' },
    { id: 2, name: 'Duvernay Formation top', surface: '68_D_Dv_Mu_top' },
  ],
  wells: [
    {
      uwi: '00/11-23-030-27W4/0',
      licence: '0999999',
      lon: -116.5,
      lat: 54.2,
      kb: '812.45',
      names: [1, 2],
      tvd: ['3010.5', '1234.56'],
      sources: [1, 2],
    },
  ],
  skipped: 2,
  counts: { noWell: 2 },
};
const sample = {
  id: 9999001,
  run: 1,
  uwi: '00/11-23-030-27W4/0',
  site: 'well',
  siteName: null,
  lon: '-116.5',
  lat: '54.2',
  topM: '3048.00',
  baseM: null,
  topElevationM: null,
  unit: 'Duvernay',
  lithology: null,
  sampleType: 'core',
  collected: '2007-09-01',
  lab: null,
  s1: '0.1234567',
  s2: '12.345678',
  s3: null,
  tmax: '441.2345',
  toc: '4.25',
  hi: '345.678901234567891',
  oi: '12.345678901234567',
  pi: '0.12345678901234567',
  roCalc: '-0.12345678901234567',
};

describe('the geology loader against a database', () => {
  test('picks: every decimal of a depth and a KB comes back as given', () => {
    const r = psql([], sqlForPicks(picks, PICKS_SOURCE, '2026-10-31', 0));
    assert.equal(r.status, 0, r.stderr);
    assert.equal(
      sql('select tvd_m::text || kb_elevation_m::text from petro.formation_pick_wells'),
      '{3010.5,1234.56}812.45',
    );
    assert.equal(
      sql("select skipped from petro.geology_loads where kind = 'picks'"),
      '2',
      'the records left out are kept in the load’s record (F-379-7-R2-02)',
    );
  });

  test('samples: every decimal of a measurement comes back as given', () => {
    const r = psql([], sqlForSamples({ samples: [sample], unknown: {} }, SAMPLES_SOURCE, null, 0));
    assert.equal(r.status, 0, r.stderr);
    assert.equal(
      sql(
        "select concat_ws(' ', s1, s2, tmax_c, toc_pct, hydrogen_index, oxygen_index, production_index, ro_calc_pct) from petro.maturity_samples",
      ),
      '0.1234567 12.345678 441.2345 4.25 345.678901234567891 12.345678901234567 0.12345678901234567 -0.12345678901234567',
    );
  });

  test('a schema below the one the load needs refuses it, and the last load stays', () => {
    // The same SQL asking for a version no database has: the check's own words, nothing written.
    const text = sqlForPicks(
      { ...picks, wells: [{ ...picks.wells[0], tvd: ['1', '2'] }] },
      PICKS_SOURCE,
      null,
      0,
    ).replace('petro.schema_version() < 36', 'petro.schema_version() < 9999');
    const r = psql(['-v', 'VERBOSITY=default'], text);
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /not at schema version/);
    assert.equal(sql('select tvd_m::text from petro.formation_pick_wells'), '{3010.5,1234.56}');
  });
});
