import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { askedNear, NEAR_KM, startsFrom, WELLS_ASKED, wellsToLookFor } from './near-production.js';

// The page's own rules, as they stand, against the choice made here.
const domainFile = (name) => new URL(`../packages/domain/src/${name}.ts`, import.meta.url).href;
const DOMAIN = `data:text/javascript,${encodeURIComponent(
  ['nearWells', 'wellMonths', 'rightsDepths', 'st37']
    .map((name) => `export * from '${domainFile(name)}';`)
    .join(''),
)}`;
registerHooks({
  resolve: (specifier, context, next) =>
    specifier === '@grain/domain' ? { url: DOMAIN, shortCircuit: true } : next(specifier, context),
});
const page = await import('../apps/console/src/parcel/chosen.ts');
const { kilometresApart, placeOfWell, RIGHTS_SCALE, zonesOfWellPool, zoneOfWellPool } =
  await import(DOMAIN);

const MIDDLE = [-115, 54];
const circle = { lon: MIDDLE[0], lat: MIDDLE[1], km: 10.05 };
/** A made-up well `km` north of the middle. */
const well = (n, extra = {}) => ({
  uwi: `00/${String(n % 100).padStart(2, '0')}-01-${String(Math.floor(n / 100)).padStart(3, '0')}-01W4/0`,
  ...{ lon: MIDDLE[0], lat: MIDDLE[1] + 0.001 * n, formation: null, near: true },
  ...{ class: 'producing', type: null, fluid: 'Crude oil', spud: '2024-05-01' },
  ...{ poolCode: 1, poolName: 'VIKING A' },
  ...extra,
});
const many = (count, extra, from = 1) =>
  Array.from({ length: count }, (_, i) => well(from + i, extra));
const look = (wells, extra = {}) =>
  wellsToLookFor({ wells, circles: [circle], from: '2022-01', ...extra }, 2027);
const ids = (wells) => wells.map((w) => w.uwi).sort();

/** A small seeded generator (mulberry32). */
function seeded(a) {
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('asks as far and as many as the page does', () => {
  assert.equal(WELLS_ASKED, page.WELLS_ASKED);
  const nearby = readFileSync(
    fileURLToPath(new URL('../apps/console/src/home/nearby.ts', import.meta.url)),
    'utf8',
  );
  assert.match(nearby, new RegExp(`^export const NEAR_KM = ${String(NEAR_KM)};$`, 'm'));
});

test('every well a page can ask for is chosen, whatever zones lie under the parcel', () => {
  const random = seeded(569);
  const pick = (list) => list[Math.floor(random() * list.length)];
  const POOLS = ['MONTNEY A', 'MONTNEY B', 'VIKING A', 'BELLY RIVER C', 'BASAL BELLY RIVER A'];
  POOLS.push('CARDIUM A', 'UPPER MANNVILLE A', 'GLAUCONITIC B', 'COMMINGLED POOL 001', 'ZQX', null);
  let asked = 0;
  for (let round = 0; round < 150; round += 1) {
    // Few pools at a time, so that more than 24 wells share a zone.
    const pools = [pick(POOLS), pick(POOLS), pick(POOLS)];
    const wells = Array.from({ length: 220 }, (_, n) =>
      well(n, {
        lon: MIDDLE[0] + (random() - 0.5) * 0.34,
        lat: MIDDLE[1] + (random() - 0.5) * 0.2,
        poolName: pick(pools),
        poolCode: random() < 0.1 ? 728001 : 1,
        fluid: pick(['Crude oil', 'Gas', 'Water']),
        spud: pick([null, '2019-03-01', '2022-03-01', '2022-07-01', '2023-07-01', '2025-01-01']),
      }),
    );
    const from = pick(['2022-01', '2023-01', null]);
    const chosen = new Set(look(wells, { from }).uwis);
    // The page's middle, up to 50 m from the circle's.
    const turn = random() * 2 * Math.PI;
    const at = [
      MIDDLE[0] + (0.0495 * Math.cos(turn)) / (111.2 * Math.cos((54 * Math.PI) / 180)),
      MIDDLE[1] + (0.0495 * Math.sin(turn)) / 111.2,
    ];
    const near = wells
      .map((w) => ({
        ...{ uwi: w.uwi, poolCode: w.poolCode, poolName: w.poolName, pools: null },
        spudDate: w.spud,
        type: w.fluid === 'Crude oil' ? 'oil' : w.fluid === 'Gas' ? 'gas' : null,
        km: kilometresApart(at, [w.lon, w.lat]),
      }))
      .filter((w) => w.km <= NEAR_KM)
      .sort((a, b) => a.km - b.km);
    const present = new Set([...RIGHTS_SCALE].filter(() => random() < 0.35));
    // With no load before, this run's own first month is any of these (F-569-6-D1-01).
    for (const productionFrom of from === '2022-01'
      ? [from]
      : ['2022-01', '2022-06', '2022-11', '2023-01']) {
      const loaded = { near: [], productionFrom };
      const inZone = new Map();
      for (const w of near) {
        const place = placeOfWell(w, present);
        if (place.kind === 'zone') inZone.set(place.zone, [...(inZone.get(place.zone) ?? []), w]);
      }
      const offered = new Set([...present].filter(() => random() < 0.5));
      // The Wells part's lists: one zone's, or those of every zone there together.
      const lists = [
        ...inZone.values(),
        near.filter((w) => placeOfWell(w, present).kind === 'zone'),
        // And those of no zone settled there, in a table of their own (F-576).
        near.filter((w) => placeOfWell(w, present).kind === 'unsettled'),
      ];
      for (const w of [
        ...page.askedFor(near, loaded, offered),
        ...lists.flatMap((list) => page.sideBySide(list, loaded)),
        ...lists.flatMap((list) => page.listedRead(list, loaded)),
      ]) {
        asked += 1;
        assert.ok(chosen.has(w.uwi), `round ${String(round)}`);
      }
    }
  }
  assert.ok(asked > 5000, String(asked));
});

test('takes the closest 24 of a zone, and its closest 24 with a start, and no more', () => {
  const young = many(40);
  assert.deepEqual(look(young).uwis, ids(young.slice(0, 24)));
  // Old ones nearer take the places of any start, never those of the ones with a start.
  const old = many(30, { spud: '2015-01-01' });
  const later = many(40, {}, 31);
  assert.deepEqual(
    look([...old, ...later]).uwis,
    ids([...old.slice(0, 24), ...later.slice(0, 24)]),
  );
  // Another zone's old wells have places of their own, whatever lies nearer (F-575).
  const other = many(30, { spud: '2015-01-01', poolName: 'CARDIUM A' }, 45);
  assert.deepEqual(
    look([...young, ...other]).uwis,
    ids([...young.slice(0, 24), ...other.slice(0, 24)]),
  );
  // No start that is known: among those of any start alone.
  assert.equal(look(many(30, { spud: null })).uwis.length, 24);
  // A zone that depends on the place has its own, with a start or none.
  const montney = { poolName: 'MONTNEY A' };
  assert.deepEqual(look([...many(3, montney), well(9)]).uwis.length, 4);
  assert.equal(look([well(9), ...many(3, { ...montney, spud: null })]).uwis.length, 4);
});

test('takes the closest 24 whose pool is placed in no zone, or not given (F-576)', () => {
  const none = many(15, { poolName: null, spud: null });
  const broad = many(15, { poolName: 'ZQX', spud: null }, 16);
  const settled = many(30, {}, 31);
  assert.deepEqual(
    look([...none, ...broad, ...settled]).uwis,
    ids([...none, ...broad.slice(0, 9), ...settled.slice(0, 24)]),
  );
});

test('leaves out what no page asks for', () => {
  const one = well(1);
  for (const extra of [
    { poolName: 'COMMINGLED POOL 001' },
    { poolName: 'COMMINGLED POOL 001', poolCode: 728001 },
    { fluid: 'Water' },
    { fluid: null },
    { class: 'suspended' },
    { lat: 54.0905 },
  ])
    assert.deepEqual(look([one, well(2, extra)]).uwis, [one.uwi], JSON.stringify(extra));
});

test('each play’s wells are looked for as before, and take their places near a parcel', () => {
  const far = { formation: 'duvernay', near: false, lat: 50, class: 'suspended', fluid: null };
  const wells = [well(90, far), ...many(24, { formation: 'duvernay' }), ...many(5, {}, 30)];
  assert.deepEqual(look(wells), {
    ...{ uwis: ids(wells.slice(0, 25)), formation: 'duvernay', near: 0, left: 5 },
  });
  // Loaded by area, with no formation: as before too.
  assert.deepEqual(look([well(1, { near: false, lat: 50 })]), {
    ...{ uwis: [well(1).uwi], formation: '-', near: 0, left: 0 },
  });
  assert.equal(look([...wells, well(40, { poolName: 'CARDIUM A' })]).formation, '-');
  const alone = wellsToLookFor({ wells: [well(1, far)], circles: [], from: null }, 2027);
  assert.equal(alone.formation, 'duvernay');
});

test('a well in two circles is taken once', () => {
  const two = [circle, { ...circle, lat: circle.lat + 0.01 }];
  assert.deepEqual(look(many(3), { circles: two }).uwis, ids(many(3)));
});

test('compares from the first month loaded, or from any this run may start at', () => {
  assert.deepEqual(startsFrom('2022-01', 2027), ['2022-01']);
  assert.deepEqual(startsFrom('2022-01', 2029), ['2022-01']);
  const any = startsFrom(null, 2027);
  assert.deepEqual([any.length, any[0], any[5], any[12]], [13, '2022-01', '2022-06', '2023-01']);
  assert.deepEqual(startsFrom('2022-03', 2027), ['2022-01', '2022-02', '2022-03']);
  // R1-01: the year's files begin in June; a well of June has 24 closer of January and 24 after it.
  const june = well(25, { spud: '2022-06-01' });
  const around = [...many(24, { spud: '2022-01-05' }), june, ...many(24, {}, 30)];
  assert.ok(askedNear(around, [circle], any).has(june.uwi));
  // Each counted: the 24 of each.
  const wells = [...many(24, { spud: '2022-05-01' }), ...many(24, {}, 30)];
  assert.equal(askedNear(wells, [circle], startsFrom(null, 2027)).size, 48);
  assert.equal(askedNear(wells, [circle], ['2022-01']).size, 24);
});

test('refuses what it cannot read, and a list without its parcels', () => {
  const bad = /not in the form expected/;
  for (const extra of [
    ...[{ uwi: 'x' }, { lon: null }, { lat: '54' }, { formation: 'Not A Name' }, { near: null }],
    ...[{ spud: '2024' }, { poolCode: 'x' }, { class: null }, { fluid: 3 }],
  ])
    assert.throws(() => look([well(1, extra)]), bad, JSON.stringify(extra));
  for (const extra of [
    { circles: [{ ...circle, km: 9 }] },
    { circles: null },
    { from: '2022' },
    { from: undefined },
  ])
    assert.throws(() => look([well(1)], extra), bad, JSON.stringify(extra));
  assert.throws(() => look([]), /No wells in the oil and gas database/);
  assert.throws(() => look([well(1), well(1)]), /twice/);
  assert.throws(() => look([well(1)], { circles: [] }), /no parcel/);
});

test('a group is settled alike whatever zones are present', () => {
  const montney = { poolCode: null, poolName: 'MONTNEY A' };
  const zones = zonesOfWellPool(montney);
  assert.ok(zones.length > 1);
  assert.equal(zoneOfWellPool(montney, new Set([zones[0]])), zones[0]);
  assert.equal(zoneOfWellPool(montney, RIGHTS_SCALE), null);
  assert.deepEqual(zonesOfWellPool({ poolCode: null, poolName: 'COMMINGLED POOL 001' }), []);
});

test('run as the workflow runs it: the wells in a file, the label alone printed', () => {
  const dir = mkdtempSync(join(tmpdir(), 'near-production-'));
  const run = (text) => {
    writeFileSync(join(dir, 'wells.json'), text);
    return spawnSync(
      process.execPath,
      [
        '--experimental-strip-types',
        fileURLToPath(new URL('./near-production.js', import.meta.url)),
        ...['wells.json', 'uwis.txt'],
      ],
      { cwd: dir, encoding: 'utf8' },
    );
  };
  try {
    const wells = [well(1), well(2, { formation: 'duvernay' }), well(3, { fluid: null })];
    const ok = run(JSON.stringify({ wells, circles: [circle], from: '2022-01' }));
    assert.equal(ok.status, 0, ok.stderr);
    assert.equal(ok.stdout, '-\n');
    assert.equal(
      readFileSync(join(dir, 'uwis.txt'), 'utf8'),
      `${ids(wells.slice(0, 2)).join('\n')}\n`,
    );
    assert.match(ok.stderr, /2 wells to look for \(formation: -\), 1 of them only for a parcel/);
    assert.doesNotMatch(ok.stderr, /W4/);
    // Never a word of the document.
    const cut = run('{"wells": [{"uwi": "00/SECRET');
    assert.equal(cut.status, 1);
    assert.match(cut.stderr, /::error::The list of wells could not be read/);
    assert.doesNotMatch(cut.stderr, /SECRET/);
    assert.equal(run('null').status, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
