// Tests of scripts/load-ground.js (F-557-5): the roads, cleared sites, satellite pictures and First
// Nations reserves around the parcels on offer. Made-up places only; nothing is fetched.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  ask,
  blockBox,
  chooseDay,
  clearness,
  daysOf,
  everyShape,
  clipped,
  haze,
  isClear,
  parcelBoxes,
  planOf,
  reservePiece,
  rowsOf,
  wellPlaces,
} from './load-ground.js';
import { mappedRoad } from '../packages/domain/src/ground.ts';

// What a loader workflow hands every write (F-323-2): the applied migrations' fingerprint.
process.env.PETRO_MIGRATIONS_APPLIED = 'a'.repeat(32);
const SCRIPT = fileURLToPath(new URL('./load-ground.js', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'load-ground-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const run = (...args) =>
  spawnSync(process.execPath, ['--experimental-strip-types', SCRIPT, ...args], {
    encoding: 'utf8',
  });
const quiet = () => Promise.resolve();

describe('the plan', () => {
  test('takes boxes in Alberta and refuses any other line', () => {
    assert.deepEqual(parcelBoxes('-117.4,54.3,-117.3,54.4\n\n'), [[-117.4, 54.3, -117.3, 54.4]]);
    for (const bad of ['-117.4,54.3,-117.3', '-97,54.3,-96,54.4', 'a,b,c,d', '-117,54,-118,55'])
      assert.equal(parcelBoxes(bad), null, bad);
  });
  test('holds every square within the distance, each once, and the blocks they are in', () => {
    const plan = planOf([
      [-117.4, 54.3, -117.38, 54.32],
      [-117.4, 54.3, -117.38, 54.32],
    ]);
    assert.equal(new Set(plan.squares).size, plan.squares.length);
    // About 11 km each way, in squares of about 2.9 km.
    assert.ok(plan.squares.length >= 16 && plan.squares.length <= 36, String(plan.squares.length));
    for (const s of plan.squares) {
      const [x, y] = s.split('/').map(Number);
      assert.ok(plan.blocks.includes(`${String(x >> 3)}/${String(y >> 3)}`));
    }
    const [[west, south, , north]] = plan.near;
    assert.ok(Math.abs((54.3 - south) * 111.2 - 5) < 0.01 && Math.abs(north - 54.32) < 0.05);
    assert.ok(west < -117.47);
  });
  test('an empty list plans nothing and says so', () => {
    const list = join(dir, 'none.csv');
    writeFileSync(list, '\n');
    const result = run('plan', list, dir);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /No list of parcels/);
  });
});

describe("the province's service", () => {
  const shape = (id) => ({ properties: { OBJECTID: id } });
  const service = (ids, answers) => (_url, body, valid) => {
    const answer =
      body.get('returnIdsOnly') === 'true'
        ? { objectIds: ids }
        : { features: answers(body.get('objectIds').split(',').map(Number)) };
    return valid(answer) ? Promise.resolve(answer) : Promise.reject(new Error('not valid'));
  };
  test('every shape listed is fetched by its number, once', async () => {
    const ids = Array.from({ length: 950 }, (_, i) => i + 1);
    const got = await everyShape(
      'u',
      blockBox([178, 327]),
      'F',
      service(ids, (l) => l.map(shape)),
      quiet,
    );
    assert.deepEqual(
      got.map((f) => f.properties.OBJECTID),
      ids,
    );
    assert.deepEqual(
      await everyShape(
        'u',
        null,
        'F',
        service(null, () => []),
        quiet,
      ),
      [],
    );
  });
  test('one missing, repeated or not asked for is refused', async () => {
    const wrong = [
      (l) => l.slice(1).map(shape),
      (l) => [l[0], l[0], ...l.slice(2)].map(shape),
      (l) => [99, ...l.slice(1)].map(shape),
    ];
    for (const answers of wrong)
      await assert.rejects(everyShape('u', null, 'F', service([1, 2, 3], answers), quiet));
  });
  test('an error in place of a list is refused, never read as nothing there', async () => {
    const send = (_u, _b, valid) =>
      valid({ error: { code: 500 } }) ? Promise.resolve({}) : Promise.reject(new Error('refused'));
    await assert.rejects(everyShape('u', null, 'F', send, quiet), /refused/);
  });
  test('a service that fails is asked again, and at the fourth time is an error', async (t) => {
    let asked = 0;
    t.mock.method(globalThis, 'fetch', () => {
      asked += 1;
      return Promise.resolve(new globalThis.Response('no', { status: 503 }));
    });
    await assert.rejects(
      ask('https://example.test', 'x', () => true, {}, quiet),
      /503/,
    );
    assert.equal(asked, 4);
  });
});

describe('roads and reserves', () => {
  const line = {
    type: 'LineString',
    coordinates: [
      [-117, 54],
      [-117.1, 54.1],
    ],
  };
  const road = (FEATURE_TYPE, geometry = line, GEO_DATE = '2020-05-06T00:00:00Z') =>
    mappedRoad({ properties: { FEATURE_TYPE, GEO_DATE }, geometry });
  test('a road has its kind, the day it was drawn and its line', () => {
    assert.deepEqual(road(5), { kind: 'gravel', drawn: '2020-05-06', parts: [line.coordinates] });
    assert.equal(road(8).kind, 'paved');
    assert.equal(road(12).kind, 'trail');
    assert.equal(road(5, line, null).drawn, null);
    assert.equal(road(1), 'left out', 'a ferry is no road');
  });
  test('a kind not known, no line or an odd day cannot be read', () => {
    assert.equal(road(13), null);
    assert.equal(road(5, null), null);
    assert.equal(road(5, { type: 'LineString', coordinates: [[-117, 54]] }), null);
    assert.equal(road(5, line, 'May'), null);
  });
  const ring = [
    [-117, 54],
    [-116.9, 54],
    [-116.9, 54.1],
    [-117, 54],
  ];
  const piece = (over = {}, geometry = { type: 'Polygon', coordinates: [ring] }) =>
    reservePiece({
      properties: {
        IRES_CODE: '00001',
        IRES_NAME: 'Example  Reserve ',
        NTN_NAME: 'Example Nation',
        ...over,
      },
      geometry,
    });
  test('a reserve has its number, name, nation and land, or cannot be read', () => {
    assert.deepEqual(piece(), {
      ...{ code: '00001', name: 'Example Reserve', nation: 'Example Nation' },
      ...{ shape: [[ring]], bounds: [-117, 54, -116.9, 54.1] },
    });
    for (const over of [{ IRES_CODE: null }, { IRES_NAME: '' }, { NTN_NAME: undefined }])
      assert.equal(piece(over), null);
    assert.equal(piece({}, null), null);
  });
});

describe('a road cut at an edge', () => {
  const box = [10, 10, 20, 20];
  test('one that crosses with neither end inside is kept, cut at both edges', () => {
    assert.deepEqual(
      clipped(
        [
          [0, 15],
          [30, 15],
        ],
        box,
      ),
      [
        [
          [10, 15],
          [20, 15],
        ],
      ],
    );
    assert.deepEqual(
      clipped(
        [
          [6, 0],
          [36, 30],
        ],
        box,
      ),
      [
        [
          [16, 10],
          [20, 14],
        ],
      ],
    );
  });
  test('one that leaves and comes back is two; its own points inside are kept', () => {
    const line = [
      [12, 12],
      [14, 12],
      [14, 30],
      [18, 30],
      [18, 12],
    ];
    assert.deepEqual(clipped(line, box), [
      [
        [12, 12],
        [14, 12],
        [14, 20],
      ],
      [
        [18, 20],
        [18, 12],
      ],
    ]);
    assert.deepEqual(
      clipped(
        [
          [12, 12],
          [14, 12],
        ],
        box,
      ),
      [
        [
          [12, 12],
          [14, 12],
        ],
      ],
    );
  });
  test('one outside, or that only touches a corner, is nothing', () => {
    assert.deepEqual(
      clipped(
        [
          [0, 5],
          [30, 5],
        ],
        box,
      ),
      [],
    );
    assert.deepEqual(
      clipped(
        [
          [0, 20],
          [20, 40],
        ],
        box,
      ),
      [],
    );
    assert.deepEqual(
      clipped(
        [
          [5, 15],
          [15, 25],
        ],
        box,
      ),
      [],
    );
  });
});

describe('the pictures', () => {
  const BASE =
    'https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/11/U/XX/2026/8/';
  const item = (day, name, over = {}, href = `${BASE}${name}/B04.tif`) => ({
    properties: {
      ...{ datetime: `${day}T18:50:00Z`, platform: 'sentinel-2a' },
      ...{ 'earthsearch:boa_offset_applied': true, ...over },
    },
    assets: { red: { href } },
  });
  test('are listed by day, the latest first, one pass together', () => {
    const days = daysOf([
      item('2026-07-01', 'A'),
      item('2026-08-01', 'B'),
      item('2026-08-01', 'C'),
      item('2026-08-05', 'D', { 'earthsearch:boa_offset_applied': false }),
      item('2026-08-06', 'E', {}, 'https://example.test/B04.tif'),
      item('2026-08-07', 'F', {}, `${BASE}../../x y/B04.tif`),
    ]);
    assert.deepEqual(days, [
      { day: '2026-08-01', scenes: [`${BASE}B/`, `${BASE}C/`] },
      { day: '2026-07-01', scenes: [`${BASE}A/`] },
    ]);
  });
  test('cloud and smoke make one unclear', () => {
    const land = new Uint16Array(100).fill(4);
    const dark = new Uint16Array(100).fill(150);
    assert.equal(isClear(clearness(land, dark)), true);
    assert.equal(
      isClear(
        clearness(
          land,
          dark.map(() => 700),
        ),
      ),
      false,
      'smoke over dark forest',
    );
    assert.equal(
      isClear(
        clearness(
          land.map((v, i) => (i < 5 ? 9 : v)),
          dark,
        ),
      ),
      false,
    );
    assert.equal(isClear(clearness(new Uint16Array(100), dark)), false, 'no picture at all');
  });
  test('the haze over a picture is its darkest ground, cloud and its shadow left out', () => {
    const ground = Uint16Array.from({ length: 400 }, (_, i) => 300 + i);
    const scl = new Uint16Array(400).fill(4);
    assert.equal(haze(ground, scl), 304);
    ground[9] = 1;
    scl[9] = 3;
    assert.equal(haze(ground, scl), 303);
    assert.equal(haze(new Uint16Array(4), scl), 0);
  });
  test('the latest clear day is taken, else the clearest that can be used, else none', async () => {
    const days = ['c', 'b', 'a'].map((day) => ({ day, scenes: [] }));
    const pick = (seen) => chooseDay(days, ({ day }) => Promise.resolve(seen[day]));
    const clear = { hidden: 0, blue: 0.01 };
    const some = { hidden: 0.1, blue: 0.01 };
    const lost = { hidden: 0.9, blue: 0.01 };
    assert.equal((await pick({ c: some, b: clear, a: clear })).day, 'b');
    assert.equal((await pick({ c: { ...some, hidden: 0.2 }, b: some, a: lost })).day, 'b');
    assert.equal(await pick({ c: lost, b: lost, a: lost }), null);
  });
});

test('the wells: one place for each licence, and an odd line refuses the list', () => {
  assert.deepEqual(
    wellPlaces('X,Y,Well_Licence_Number\n-117,54,"0001"\n-117,54,"0001"\n-116,55,0002\n'),
    [
      [-117, 54],
      [-116, 55],
    ],
  );
  assert.equal(wellPlaces('X,Y,L\n-117,54,\n'), null);
  assert.equal(wellPlaces('X,Y,L\n'), null);
});

describe('the load', () => {
  const near = [[-117.5, 54.2, -117.3, 54.4]];
  const inside = [
    [-117.4, 54.3],
    [-117.39, 54.31],
  ];
  const parts = {
    near,
    reserves: [
      {
        ...{ code: '00001', name: 'Example "A"', nation: 'Example Nation' },
        shape: [
          [
            [
              [-117, 54],
              [-116.9, 54],
              [-116.9, 54.1],
              [-117, 54],
            ],
          ],
        ],
        bounds: [-117, 54, -116.9, 54.1],
      },
    ],
    roads: [
      { kind: 'gravel', drawn: null, parts: [inside] },
      {
        kind: 'paved',
        drawn: '2020-01-01',
        parts: [
          [
            [-110, 50],
            [-110.1, 50.1],
          ],
        ],
      },
    ],
    blocks: [
      {
        day: '2026-08-01',
        squares: [{ s: '1423/2616', read: 0.5, jpeg: 'a.jpg' }],
        sites: [
          { at: [-117.4, 54.3], hectares: 1.44, wells: 0, box: [-117.41, 54.29, -117.39, 54.31] },
        ],
        roads: [inside],
      },
      { day: null, squares: [{ s: '1424/2616', read: 0, jpeg: null }], sites: [], roads: [] },
    ],
  };
  test('writes each table: a missing day or picture is empty, never a zero or a guess', () => {
    const rows = rowsOf({ ...parts, jpegOf: () => Buffer.from([255, 216]) });
    assert.deepEqual(rows.ground_squares, [
      '"1423","2616","2026-08-01","0.5","\\xffd8"',
      '"1424","2616",,"0",',
    ]);
    assert.equal(rows.ground_roads.length, 2, 'the road far away is left out');
    assert.match(rows.ground_roads[0], /^"map","gravel",,"\(/);
    assert.match(rows.ground_roads[1], /^"picture",,"2026-08-01","\(/);
    assert.match(rows.ground_sites[0], /^"2026-08-01","\(-117\.40000,54\.30000\)",.*"1\.4","0"$/);
    assert.match(rows.reserves[0], /^"00001","Example ""A""","Example Nation",/);
  });

  const written = (blocks) => {
    const at = mkdtempSync(join(dir, 'sql-'));
    mkdirSync(join(at, 'blocks'));
    const squares = blocks.flatMap((b) => b.squares.map((q) => q.s));
    const keys = blocks.map((_, i) => `17${String(i)}/327`);
    const put = (name, value) => writeFileSync(join(at, name), JSON.stringify(value));
    put('plan.json', { near, squares, blocks: keys });
    put('reserves.json', parts.reserves);
    put('roads.json', parts.roads);
    writeFileSync(join(at, 'a.jpg'), Buffer.alloc(200, 1));
    blocks.forEach((b, i) =>
      put(`blocks/17${String(i)}-327.json`, {
        ...b,
        squares: b.squares.map((q) => ({ ...q, jpeg: q.jpeg && join(at, q.jpeg) })),
      }),
    );
    return at;
  };
  test('is one transaction under the lock and the size guard', () => {
    const { status, stdout, stderr } = run('sql', written(parts.blocks.slice(0, 1)), '2026-12-30');
    assert.equal(status, 0, stderr);
    const order = [
      ...[
        'ON_ERROR_STOP',
        'pg_advisory_xact_lock',
        'truncate petro.reserves',
        'copy petro.reserves',
      ],
      ...['copy petro.ground_squares', "values (1, '2026-12-30')", 'Size guard', 'commit;'],
    ].map((words) => stdout.indexOf(words));
    assert.ok(
      order.every((at, i) => at > (order[i - 1] ?? -1)),
      order.join(),
    );
    assert.equal(stdout.match(/^commit;$/gm).length, 1);
  });
  test('is refused when most of the land has no picture', () => {
    const { status, stdout, stderr } = run('sql', written(parts.blocks), '-');
    assert.equal(status, 1);
    assert.match(stderr, /Only 1 of 2 squares/);
    assert.equal(stdout, '');
  });
});
