// Tests of the ST37 loader's two write paths (F-323-2-D1-02): node --test 'scripts/*.test.js'
// Made-up input only.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { codesSql, sqlFor } from './load-st37.js';
import { beginLoad } from './review-migration-lock.js';

const APPLIED = 'b'.repeat(32);
const area = { west: -115, south: 53, east: -114, north: 54 };
const list = {
  fields: new Map([[1, 'A made-up field']]),
  pools: [{ fieldCode: 1, poolCode: 2, name: 'A made-up pool' }],
};
const paths = {
  'the wells': () => sqlFor([], area, 'https://example.test/st37', '2026-01-01', 0),
  'the fields and pools': () => codesSql(list, 'https://example.test/st103', '2026-01-01'),
};

describe('the ST37 loader writes under the load lock', () => {
  for (const [name, build] of Object.entries(paths)) {
    test(`${name}: the transaction, the lock and the comparison come before the first write`, () => {
      process.env.PETRO_MIGRATIONS_APPLIED = APPLIED;
      const lines = build().split('\n');
      assert.deepEqual(lines.slice(0, 6), ['\\set ON_ERROR_STOP on', ...beginLoad()]);
      const firstWrite = lines.findIndex((line) =>
        /^(delete|insert|copy|create|truncate|update)\b/.test(line),
      );
      assert.ok(firstWrite > 5, String(firstWrite));
      assert.equal(lines.filter((line) => /^begin [a-z ]+;$/.test(line)).length, 1);
      assert.equal(lines.filter((line) => line === 'commit;').length, 1);
    });
    test(`${name}: without the fingerprint no SQL is produced`, () => {
      delete process.env.PETRO_MIGRATIONS_APPLIED;
      assert.throws(build, /nothing was written/);
      process.env.PETRO_MIGRATIONS_APPLIED = 'not a fingerprint';
      assert.throws(build, /nothing was written/);
    });
  }
});

// F-365-1: the field and pool list refuses a line it cannot read; made-up names and codes.
describe('codes: the field and pool list (F-365-1)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'load-st37-'));
  after(() => {
    rmSync(dir, { recursive: true, force: true });
  });
  const SCRIPT = fileURLToPath(new URL('./load-st37.js', import.meta.url));
  const HEADER =
    'Field Name\tProduction Pool Name\tField Code\tProduction Pool Code\tGeological Pool Code\tGeological Pool Name\tConfidential';
  const good = 'EXAMPLE NORTH\tEXAMPLE A\t990001\t728001\t728001\tEXAMPLE A\t';
  const codes = (content) => {
    const file = join(dir, 'FieldPoolList.txt');
    writeFileSync(file, content);
    return spawnSync(
      process.execPath,
      [
        '--experimental-strip-types',
        SCRIPT,
        'codes',
        file,
        'https://static.aer.ca/x',
        '2026-01-01',
      ],
      { encoding: 'utf8', env: { ...process.env, PETRO_MIGRATIONS_APPLIED: APPLIED } },
    );
  };

  test('a whole list loads, with a UTF-8 byte order mark too (D1-03)', () => {
    const plain = codes(`${HEADER}\r\n${good}\r\n`);
    assert.equal(plain.status, 0, plain.stderr);
    assert.match(plain.stdout, /^990001,"EXAMPLE NORTH"$/m);
    assert.match(plain.stderr, /ST103: 1 fields, 1 pools, 0 lines not read/);
    const marked = codes(
      Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(`${HEADER}\n${good}\n`)]),
    );
    assert.equal(marked.status, 0, marked.stderr);
    assert.equal(marked.stdout, plain.stdout);
  });

  test('an accented name is read as written: Latin-1, or UTF-8 after its mark (R1-01)', () => {
    const accented = 'ÉXAMPLE NORTH\tEXAMPLE A\t990001\t728001\t728001\tEXAMPLE A\t';
    const latin1 = codes(Buffer.from(`${HEADER}\n${accented}\n`, 'latin1'));
    assert.equal(latin1.status, 0, latin1.stderr);
    assert.match(latin1.stdout, /^990001,"ÉXAMPLE NORTH"$/m);
    const utf8 = codes(
      Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(`${HEADER}\n${accented}\n`)]),
    );
    assert.equal(utf8.status, 0, utf8.stderr);
    assert.equal(utf8.stdout, latin1.stdout);
    // Marked UTF-8 that is not UTF-8: nothing loaded.
    const broken = codes(
      Buffer.concat([
        Buffer.from([0xef, 0xbb, 0xbf]),
        Buffer.from(`${HEADER}\n${accented}\n`, 'latin1'),
      ]),
    );
    assert.equal(broken.status, 1);
    assert.equal(broken.stdout, '');
  });

  test('a line not read loads nothing, named by line number only', () => {
    const shifted = 'EXAMPLE SOUTH\tEXAMPLE\t123\t456\t789\t728001\tEXAMPLE A\t';
    const out = codes(`${HEADER}\n${good}\n${shifted}\n`);
    assert.equal(out.status, 1);
    assert.equal(out.stdout, '');
    assert.match(
      out.stderr,
      /1 line\(s\) of the field and pool list cannot be read: line 3 \(cells\); nothing was loaded\./,
    );
    assert.doesNotMatch(out.stderr, /EXAMPLE SOUTH|123|456/);
    // Twenty named, the rest counted.
    const many = Array.from({ length: 25 }, () => '\t\t\t\t\t\t').join('\n');
    const counted = codes(`${HEADER}\n${many}\n`);
    assert.equal(counted.status, 1);
    assert.match(
      counted.stderr,
      /25 line\(s\) .*line 21 \(field\), and 5 more; nothing was loaded\./,
    );
    assert.doesNotMatch(counted.stderr, /line 22 /);
  });
});

// F-365-2: a well record that cannot be read refuses the load before any SQL, named by layer,
// position and reason only; made-up wells.
describe('the wells: a record not read loads nothing (F-365-2)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'load-st37-wells-'));
  after(() => {
    rmSync(dir, { recursive: true, force: true });
  });
  const SCRIPT = fileURLToPath(new URL('./load-st37.js', import.meta.url));
  const UWI = '00/06-12-053-13W4/0';
  const collection = (features) => JSON.stringify({ type: 'FeatureCollection', features });
  const bottomHole = (uwi, licence) => ({
    type: 'Feature',
    properties: {
      Well_UWI: uwi,
      Well_Licence_Number: licence,
      Well_Name: 'MADEUP SECRETNAME 6-12',
      BH_Longitude: -114.5,
      BH_Latitude: 53.5,
    },
    geometry: { type: 'Point', coordinates: [-114.5, 53.5] },
  });
  const layers = (bottom, extra = {}) => {
    const files = {
      'surface.geojson': collection([]),
      'bottom.geojson': collection(bottom),
      'strings.geojson': collection([]),
      'paths.geojson': collection([]),
      ...extra,
    };
    for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content);
  };
  const wells = () =>
    spawnSync(
      process.execPath,
      [
        '--experimental-strip-types',
        SCRIPT,
        dir,
        '-115',
        '53',
        '-114',
        '54',
        'https://static.aer.ca/x',
        '2026-01-01',
        '0',
      ],
      { encoding: 'utf8', env: { ...process.env, PETRO_MIGRATIONS_APPLIED: APPLIED } },
    );

  test('a bottom hole without a licence: exit 1, no SQL, named by position only', () => {
    layers([
      bottomHole(UWI, '0900001'),
      bottomHole('00/07-12-053-13W4/0', ''),
      bottomHole(UWI, '0900001'),
    ]);
    const out = wells();
    assert.equal(out.status, 1);
    assert.equal(out.stdout, '');
    assert.match(
      out.stderr,
      /2 ST37 record\(s\) cannot be read \(bottom licence: 1, bottom repeated: 1\): bottom record 2 \(licence\); bottom record 3 \(repeated\);.* Nothing was loaded\./,
    );
    assert.doesNotMatch(out.stderr, /SECRETNAME|06-12-053|07-12-053/);
  });

  test('a layer that is not a list of features refuses the load', () => {
    for (const content of [
      '{"type":"FeatureCollection","features":null}',
      '{"type":"FeatureCollection"}',
      'not json',
    ]) {
      layers([bottomHole(UWI, '0900001')], { 'paths.geojson': content });
      const out = wells();
      assert.equal(out.status, 1, content);
      assert.equal(out.stdout, '');
      assert.match(out.stderr, /paths\.geojson is not a list of features; nothing was loaded\./);
    }
  });

  test('a record that is not a feature refuses the load, named by file and position (R1-03)', () => {
    for (const bad of ['null', '7', '[]']) {
      layers([bottomHole(UWI, '0900001')], {
        'strings.geojson': `{"type":"FeatureCollection","features":[{"properties":{}},${bad}]}`,
      });
      const out = wells();
      assert.equal(out.status, 1, bad);
      assert.equal(out.stdout, '');
      assert.match(out.stderr, /strings\.geojson: record 2 is not a feature; nothing was loaded\./);
    }
  });

  // F-526: the AER's file of 2026-12-03 writes the strings' UWI without punctuation, their mode
  // in words and their fluid as a code.
  const bareString = (uwi, mode = 'PUMPING      ', fluid = '1') => ({
    type: 'Feature',
    properties: { Prod_String_UWI: uwi, Status_Mode: mode, Status_Fluid: fluid },
    geometry: null,
  });

  test('a bare production string loads, its status on the punctuated UWI (F-526)', () => {
    layers([bottomHole(UWI, '0900001')], {
      'strings.geojson': collection([bareString('0534131206000')]),
    });
    const out = wells();
    assert.equal(out.status, 0, out.stderr);
    assert.match(out.stdout, /^"00\/06-12-053-13W4\/0","0900001",.*"producing","Crude oil","11"/m);
    assert.doesNotMatch(out.stdout, /0534131206000/);
  });

  test('a malformed bare production string: exit 1, no SQL, named by position only (F-526)', () => {
    layers([bottomHole(UWI, '0900001')], {
      'strings.geojson': collection([bareString('0534131206000'), bareString('0534131217000')]),
    });
    const out = wells();
    assert.equal(out.status, 1);
    assert.equal(out.stdout, '');
    assert.match(
      out.stderr,
      /1 ST37 record\(s\) cannot be read \(string uwi: 1\): string record 2 \(uwi\);/,
    );
    assert.doesNotMatch(out.stderr, /05341312|12-053/);
  });

  test('a mode or a fluid the AER does not list: exit 1, no SQL, never its value (F-526)', () => {
    layers([bottomHole(UWI, '0900001')], {
      'strings.geojson': collection([
        bareString('0534131206000', 'SECRETMODE'),
        bareString('0534131206000', 'PUMPING', '77'),
      ]),
    });
    const out = wells();
    assert.equal(out.status, 1);
    assert.equal(out.stdout, '');
    assert.match(
      out.stderr,
      /\(string mode: 1, string fluid: 1\): string record 1 \(mode\); string record 2 \(fluid\);/,
    );
    assert.doesNotMatch(out.stderr, /SECRETMODE|77/);
  });

  test('pick: a string in the pools without a readable licence refuses the load', () => {
    const string = (licence, pool) => ({
      type: 'Feature',
      properties: { Well_Licence_Number: licence, Pool_Code: pool },
      geometry: null,
    });
    const poolFile = join(dir, 'pool.geojson');
    writeFileSync(
      poolFile,
      collection([string('0900001', 728001), string('09-01', 728002), string('', 100001)]),
    );
    const csv = join(dir, 'licences.csv');
    writeFileSync(
      csv,
      'LicenceType,LicenceNumber,LicenceIssueDate,LicenceStatus,DrillingOperationType,ProjectedFormation,ProjectedTotalDepth\n',
    );
    const out = spawnSync(
      process.execPath,
      ['--experimental-strip-types', SCRIPT, 'pick', 'duvernay', poolFile, csv, dir],
      { encoding: 'utf8' },
    );
    assert.equal(out.status, 1);
    assert.match(
      out.stderr,
      /1 production string\(s\) in the .* pools have no licence that can be read: record 2 of the pool file; nothing was loaded\./,
    );
    assert.doesNotMatch(out.stderr, /09-01/);
  });
});
