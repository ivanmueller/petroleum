// Tests of the ST37 loader's two write paths (F-323-2-D1-02): node --test 'scripts/*.test.js'
// Made-up input only.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  CIRCLE_KM,
  circlesOf,
  keptWells,
  lostProducers,
  nearLicences,
  sqlFor,
} from './load-st37.js';
import { beginLoad } from './review-migration-lock.js';

const APPLIED = 'b'.repeat(32);
const list = {
  fields: new Map([[1, 'A made-up field']]),
  pools: [{ fieldCode: 1, poolCode: 2, name: 'A made-up pool' }],
  members: [],
};
const source = { url: 'https://example.test/x', date: '2026-01-01' };
const build = () =>
  sqlFor({
    ...{ wells: [], circles: [[-114.5, 53.5]], list, formation: 'duvernay' },
    ...{ st37: source, st103: source },
  });

describe('the ST37 loader writes under the load lock', () => {
  test('one transaction, the lock and the comparison before the first write (F-375)', () => {
    process.env.PETRO_MIGRATIONS_APPLIED = APPLIED;
    const lines = build().split('\n');
    assert.deepEqual(lines.slice(0, 6), ['\\set ON_ERROR_STOP on', ...beginLoad()]);
    const firstWrite = lines.findIndex((line) =>
      /^(delete|insert|copy|create|truncate|update|with)\b/.test(line),
    );
    assert.ok(firstWrite > 5, String(firstWrite));
    assert.equal(lines.filter((line) => /^begin [a-z ]+;$/.test(line)).length, 1);
    assert.equal(lines.filter((line) => line === 'commit;').length, 1);
    const end = lines.indexOf('commit;');
    assert.ok(lines.slice(end + 1).every((line) => line === '' || line.startsWith('select ')));
  });
  test('without the fingerprint no SQL is produced', () => {
    delete process.env.PETRO_MIGRATIONS_APPLIED;
    assert.throws(build, /nothing was written/);
    process.env.PETRO_MIGRATIONS_APPLIED = 'not a fingerprint';
    assert.throws(build, /nothing was written/);
  });
});

// F-569-4: which wells lie near a parcel on sale. Made-up places and licences.
describe('near: the licences producing near a parcel', () => {
  const surface = (...rows) =>
    ['Well_Licence_Number,SH_Actual_Longitude,SH_Actual_Latitude', ...rows, ''].join('\n');
  const strings = (...rows) => ['Well_Licence_Number,Status_Mode', ...rows, ''].join('\n');
  const at = [-114.5, 53.5];
  // Due north by so many kilometres, on the sphere the distance is measured on.
  const north = (km) => (53.5 + (km / 6371) * (180 / Math.PI)).toFixed(6);
  const near = (holes, modes, circles = [at]) =>
    nearLicences(circles, surface(...holes), strings(...modes), [1, 1]).licences;

  test('a parcel listed twice is one circle; a line that is not a place in Alberta is refused', () => {
    assert.deepEqual(circlesOf('-114.50000,53.50000\n-114.5,53.5\n-115,54\n'), [at, [-115, 54]]);
    assert.deepEqual(circlesOf(''), []);
    for (const bad of ['-114.5', '-114.5,53.5,1', ',', '53.5,-114.5', '-100,53.5', 'x,y']) {
      assert.throws(() => circlesOf(`-114.5,53.5\n${bad}\n`), /Parcel 2 is not a place/, bad);
    }
    assert.throws(() => circlesOf('-114.5,53.5\n'.repeat(3001)), /More parcels/);
  });

  test('inside the circle and producing, the page’s 10 km with room for rounding', () => {
    assert.ok(CIRCLE_KM > 10 && CIRCLE_KM < 10.1);
    const holes = [
      `0900001,-114.5,${north(10)}`,
      `0900002,-114.5,${north(CIRCLE_KM + 0.01)}`,
      '0900003,-114.5,53.5',
      '0900004,-114.35,53.5',
      '0900005,-114.34,53.5',
    ];
    const modes = [
      '0900001,FLOWING      ',
      '0900002,10',
      '0900003,SUSPENDED',
      '0900003,Not Applicable',
      '0900004,GAS LIFT',
      '0900004,11',
      '0900005,11',
    ];
    assert.deepEqual(near(holes, modes), ['0900001', '0900004']);
    assert.deepEqual(near(holes, modes, []), []);
    assert.deepEqual(near(holes, modes, [at, [-114.5, 53.51]]), ['0900001', '0900002', '0900004']);
  });

  test('a producing licence anywhere without one surface hole loads nothing (D1-02)', () => {
    const good = '0900001,-114.5,53.5';
    const lost = /1 producing licence\(s\) have no one surface hole/;
    for (const holes of [
      [good],
      [good, '0900002,,'],
      [good, '0900002,-110,50', '0900002,-110,51'],
      [good, '0900002,-110,50', '0900002,x,50'],
    ]) {
      assert.throws(() => near(holes, ['0900001,10', '0900002,11']), lost, holes.join(' '));
      // One that makes nothing is not missed.
      assert.deepEqual(near(holes, ['0900001,10', '0900002,01']), ['0900001']);
    }
    // The same place twice is one surface hole.
    assert.deepEqual(near([good, good], ['0900001,10']), ['0900001']);
  });

  test('a string whose mode or licence cannot be read, a short list or a missing column: refused', () => {
    const holes = ['0900001,-114.5,53.5'];
    for (const bad of ['0900001,SECRETMODE', '0900001,', ',10', '09-01,10']) {
      assert.throws(
        () => near(holes, ['0900001,10', bad]),
        (e) =>
          /1 production string\(s\) have no mode or licence/.test(e.message) &&
          !/SECRET|09-01/.test(e.message),
      );
    }
    assert.throws(() => nearLicences([at], surface(...holes), strings()), /only 1 surface holes/);
    assert.throws(
      () => nearLicences([at], 'Licence\n1\n', strings(), [1, 1]),
      /no "Well_Licence_Number"/,
    );
  });

  test('a list of strings cut short, empty above all, is not an answer (R1-02)', () => {
    const holes = surface('0900001,-114.5,53.5');
    assert.throws(() => nearLicences([at], holes, strings(), [1, 1]), /only 0 production strings/);
    assert.throws(
      () => nearLicences([at], holes, strings('0900001,10'), [1, 2]),
      /only 1 production strings/,
    );
  });

  test('a producing string with no well under its licence is counted as lost (R1-03)', () => {
    const string = (uwi, licence, mode = 'PUMPING', own = uwi) => ({
      properties: {
        ...{ Well_UWI: uwi, Prod_String_UWI: own, Well_Licence_Number: licence, Status_Mode: mode },
      },
    });
    const [A, B] = ['00/06-12-053-13W4/0', '00/07-12-053-13W4/0'];
    const wells = [{ uwi: A, licenceNumber: '0900001' }];
    const lost = (rows, near = ['0900001']) => lostProducers(rows, wells, near);
    const none = { unmatched: 0, missing: 0 };
    assert.deepEqual(lost([string(A, '0900001')]), none);
    // Joined as the wells are: by the string's own UWI when the file gives no other.
    assert.deepEqual(lost([string(null, '0900001 ', '11', '0534131206000')]), none);
    assert.deepEqual(lost([string(A, '0900001'), string(B, '0900001')]).unmatched, 1);
    assert.deepEqual(lost([string(A, '0900001'), string(A, '0900002')]).unmatched, 1);
    assert.deepEqual(lost([string(A, '0900001'), string(B, '0900001', 'SUSPENDED')]), none);
    assert.deepEqual(lost([string(A, '0900001', 'SUSPENDED')]), { unmatched: 0, missing: 1 });
  });

  test('a well is kept for the play, for a parcel, for both, or not at all', () => {
    const well = (licenceNumber, statusClass = 'producing', statusType = null) => ({
      ...{ licenceNumber, statusClass, statusType },
    });
    const kept = keptWells(
      [
        well('1'),
        well('2'),
        well('3'),
        well('1', 'suspended'),
        well('2', 'suspended'),
        well('2', 'producing', 'Injection'),
        well('4'),
      ],
      'duvernay',
      new Set(['1', '3']),
      new Set(['1', '2']),
    );
    assert.deepEqual(
      kept.map((w) => [w.licenceNumber, w.statusClass, w.formation, w.nearParcel]),
      [
        ['1', 'producing', 'duvernay', true],
        ['2', 'producing', null, true],
        ['3', 'producing', 'duvernay', false],
        ['1', 'suspended', 'duvernay', false],
      ],
    );
  });
});

const loadArgs = (script, dir, file) => [
  ...['--experimental-strip-types', script, 'load', dir, file],
  ...['https://static.aer.ca/x', '2026-01-01', 'https://static.aer.ca/y', '-'],
];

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
  const UWI = '00/06-12-053-13W4/0';
  const collection = (features) => JSON.stringify({ type: 'FeatureCollection', features });
  for (const name of ['surface', 'strings', 'paths']) {
    writeFileSync(join(dir, `${name}.geojson`), collection([]));
  }
  writeFileSync(
    join(dir, 'bottom.geojson'),
    collection([
      {
        type: 'Feature',
        properties: {
          ...{ Well_UWI: UWI, Well_Licence_Number: '0900001' },
          ...{ BH_Longitude: -114.5, BH_Latitude: 53.5, Licence_Status: 'Abandoned' },
        },
        geometry: null,
      },
    ]),
  );
  writeFileSync(join(dir, 'play.csv'), 'licence\n0900001\n');
  writeFileSync(join(dir, 'licences.json'), '{}');
  writeFileSync(join(dir, 'near.json'), '{"circles":[[-114.5,53.5]],"licences":[]}');
  const codes = (content) => {
    const file = join(dir, 'FieldPoolList.txt');
    writeFileSync(file, content);
    return spawnSync(process.execPath, loadArgs(SCRIPT, dir, file), {
      encoding: 'utf8',
      env: { ...process.env, PETRO_MIGRATIONS_APPLIED: APPLIED },
    });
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
  writeFileSync(
    join(dir, 'FieldPoolList.txt'),
    [
      'Field Name\tProduction Pool Name\tField Code\tProduction Pool Code\tGeological Pool Code\tGeological Pool Name',
      'EXAMPLE NORTH\tEXAMPLE A\t990001\t728001\t728001\tEXAMPLE A',
      '',
    ].join('\n'),
  );
  writeFileSync(join(dir, 'licences.json'), '{}');
  const wells = (play = '0900001', near = '[]') => {
    writeFileSync(join(dir, 'play.csv'), `licence\n${play}\n`);
    writeFileSync(join(dir, 'near.json'), `{"circles":[[-114.5,53.5]],"licences":${near}}`);
    return spawnSync(process.execPath, loadArgs(SCRIPT, dir, join(dir, 'FieldPoolList.txt')), {
      encoding: 'utf8',
      env: { ...process.env, PETRO_MIGRATIONS_APPLIED: APPLIED },
    });
  };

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
    properties: {
      ...{ Prod_String_UWI: uwi, Well_Licence_Number: '0900001' },
      ...{ Status_Mode: mode, Status_Fluid: fluid },
    },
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

  test('a well of neither list is not loaded, and no well of the play loads nothing', () => {
    layers([bottomHole(UWI, '0900001')]);
    const out = wells('0900009');
    assert.equal(out.status, 1);
    assert.equal(out.stdout, '');
    assert.match(out.stderr, /No wells in the Duvernay: nothing to load\./);
  });

  test('a producer with no bottom hole beside a whole well of the play loads nothing (R1-03)', () => {
    layers([bottomHole(UWI, '0900001')], {
      'strings.geojson': collection([
        {
          type: 'Feature',
          properties: {
            ...{ Prod_String_UWI: '0534131207000', Well_Licence_Number: '0900002' },
            ...{ Status_Mode: 'PUMPING', Status_Fluid: '1' },
          },
          geometry: null,
        },
      ]),
    });
    const out = wells('0900001', '["0900002"]');
    assert.equal(out.status, 1);
    assert.equal(out.stdout, '');
    assert.match(out.stderr, /1 producing string\(s\) have no well in the AER's list/);
    assert.doesNotMatch(out.stderr, /0534131207|0900002/);
  });

  test('a step not known, or a source that is not the AER’s: exit 2, no SQL', () => {
    for (const args of [
      [],
      ['codes', 'x'],
      ['load', dir, 'x', 'https://example.test/x', '-', 'https://static.aer.ca/y', '-'],
      ['load', dir, 'x', 'https://static.aer.ca/x', 'today', 'https://static.aer.ca/y', '-'],
      ['load', dir, 'x', 'https://static.aer.ca/x', '-'],
    ]) {
      const out = spawnSync(process.execPath, ['--experimental-strip-types', SCRIPT, ...args], {
        encoding: 'utf8',
      });
      assert.equal(out.status, 2, args.join(' '));
      assert.equal(out.stdout, '');
      assert.match(out.stderr, /usage: load-st37\.js pick/);
    }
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

// F-569-4: the loads that start from the wells held still start from those they did;
// production alone also takes some of the others, which near-production.js chooses (F-569-6).
test('no other loader takes a well loaded only for lying near a parcel, but those production chooses', () => {
  const folder = fileURLToPath(new URL('../.github/workflows', import.meta.url));
  const reads = readdirSync(folder)
    .map((name) => [name, readFileSync(join(folder, name), 'utf8')])
    .filter(([, text]) => text.includes('from petro.st37_wells'));
  assert.deepEqual(
    reads.map(([name]) => name),
    ['load-formation-layers.yml', 'load-geology.yml', 'load-petrinex.yml'],
  );
  for (const [name, text] of reads) {
    assert.equal(text.split('from petro.st37_wells').length, 2, name);
    assert.match(text, /"\$version" -lt 39 \]/, name);
    if (name === 'load-petrinex.yml') {
      assert.match(text, /'formation', w\.formation, 'near', w\.near_parcel,/);
      assert.match(text, /near-production\.js" wells\.json uwis\.txt\)/);
      continue;
    }
    assert.match(
      text,
      /from petro\.st37_wells where formation is not null or not near_parcel( order by uwi)?"/,
      name,
    );
  }
});
