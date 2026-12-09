// Tests of scripts/load-geology.js (F-287 part 1; every line read exactly since F-379-7, with
// fast-check's properties, F-405): the Survey's picks read from its point files (dBase records
// beside Web Mercator points, framed, paired and proven by their 10TM places), the wells near the
// wells held kept, the Rock-Eval samples read with the laboratory's rows left out, and the SQL
// refused for anything the reader would never write. Made-up wells and samples only.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import fc from 'fast-check';

import {
  GeologyRefusal,
  PICKS_SOURCE,
  SAMPLES_SOURCE,
  SAMPLE_COLUMNS,
  checkShx,
  dbfRecords,
  decimalOf,
  feetToMetres,
  from10tm,
  fromWebMercator,
  heldWells,
  keptWells,
  layoutOf,
  newPickReader,
  ourLicence,
  ourUwi,
  surveyDecimal,
  picksOut,
  pointFiles,
  prjIsMercator,
  readPicks,
  sampleRows,
  shpPoints,
  sqlForPicks,
  sqlForSamples,
  to10tm,
  wellIdentifier,
} from './load-geology.js';

// What a loader workflow hands every write (F-323-2): the applied migrations' fingerprint.
process.env.PETRO_MIGRATIONS_APPLIED = 'a'.repeat(32);

const SCRIPT = fileURLToPath(new URL('./load-geology.js', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'load-geology-'));
after(() => {
  rmSync(dir, { recursive: true, force: true });
});

const run = (...args) =>
  spawnSync(process.execPath, ['--experimental-strip-types', SCRIPT, ...args], {
    encoding: 'utf8',
  });

const EARTH_M = 6378137;
const toMercator = (lon, lat) => [
  (lon * Math.PI * EARTH_M) / 180,
  EARTH_M * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)),
];

/** A dBase file of character fields, UTF-8; a record with `deleted` is marked deleted. */
function dbf(fields, records) {
  const headerLen = 32 + fields.length * 32 + 1;
  const recLen = 1 + fields.reduce((s, f) => s + f.len, 0);
  const buf = Buffer.alloc(headerLen + records.length * recLen + 1, 0x20);
  buf.fill(0, 0, headerLen);
  buf[0] = 3;
  buf.writeUInt32LE(records.length, 4);
  buf.writeUInt16LE(headerLen, 8);
  buf.writeUInt16LE(recLen, 10);
  fields.forEach((f, i) => {
    const o = 32 + i * 32;
    buf.write(f.name, o, 'latin1');
    buf[o + 11] = 'C'.charCodeAt(0);
    buf[o + 16] = f.len;
  });
  buf[headerLen - 1] = 0x0d;
  records.forEach((r, i) => {
    let o = headerLen + i * recLen;
    buf[o] = r.deleted ? 0x2a : 0x20;
    o += 1;
    for (const f of fields) {
      const bytes = Buffer.from(String(r[f.name] ?? ''), 'utf8').subarray(0, f.len);
      bytes.copy(buf, o);
      o += f.len;
    }
  });
  buf[buf.length - 1] = 0x1a;
  return buf;
}

/** A point shapefile (type 1, or 11 with z and m) of Web Mercator points, and its index. */
function shp(points, type = 1) {
  const body = type === 11 ? 36 : 20;
  const buf = Buffer.alloc(100 + points.length * (8 + body));
  const shx = Buffer.alloc(100 + points.length * 8);
  for (const b of [buf, shx]) {
    b.writeInt32BE(9994, 0);
    b.writeInt32BE(b.length / 2, 24);
    b.writeInt32LE(1000, 28);
    b.writeInt32LE(type, 32);
  }
  points.forEach(([lon, lat], i) => {
    const o = 100 + i * (8 + body);
    buf.writeInt32BE(i + 1, o);
    buf.writeInt32BE(body / 2, o + 4);
    buf.writeInt32LE(type, o + 8);
    const [x, y] = toMercator(lon, lat);
    buf.writeDoubleLE(x, o + 12);
    buf.writeDoubleLE(y, o + 20);
    shx.writeInt32BE(o / 2, 100 + i * 8);
    shx.writeInt32BE(body / 2, 104 + i * 8);
  });
  return { shp: buf, shx };
}

const MERCATOR_PRJ = 'PROJCS["WGS_1984_Web_Mercator_Auxiliary_Sphere",GEOGCS["GCS_WGS_1984"]]';
// Layout A, the newer of the Survey's two.
const FIELDS = [
  ['Data_Type', 20],
  ['DataSource', 60],
  ['E_10TM83', 19],
  ['EL_masl28', 19],
  ['Geo_Name', 60],
  ['In_Surface', 40],
  ['KBEl_masl', 19],
  ['MD_m', 19],
  ['N_10TM83', 19],
  ['Publisher', 20],
  ['TVD_m', 19],
  ['Well_Ident', 25],
  ['WellLicNo', 10],
  ['Zone_Base', 20],
  ['Zone_Top', 20],
  ['ZoneBaseNo', 5],
  ['ZoneTopNo', 5],
].map(([name, len]) => ({ name, len }));
const AT = layoutOf(FIELDS.map((f) => f.name.toLowerCase()));
const AGS = 'Alberta Energy Regulator - Alberta Geological Survey';
const AER = 'Alberta Energy Regulator - other';
const IRETON = ['Ireton Formation top', '67_D_Ir_top'];
const DUVERNAY = ['Duvernay Formation top', '68_D_Dv_Mu_top'];

/** A pick's record at a place (its 10TM place worked out from it), in layout A. */
const pick = (o) => {
  const [e, n] = to10tm(o.lon ?? -116.5, o.lat ?? 54.2);
  return {
    point: [o.lon ?? -116.5, o.lat ?? 54.2],
    Data_Type: o.type ?? 'borehole',
    DataSource: o.source ?? AGS,
    E_10TM83: o.e ?? e.toFixed(3),
    Geo_Name: (o.pick ?? IRETON)[0],
    In_Surface: (o.pick ?? IRETON)[1],
    KBEl_masl: o.kb ?? '812.4',
    N_10TM83: o.n ?? n.toFixed(3),
    TVD_m: o.tvd ?? '3010.5',
    Well_Ident: o.well ?? '100112303027W400',
    WellLicNo: o.licence ?? '999999',
  };
};

/** A record as the dBase reader gives it: field names in lower case. */
const row = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k.toLowerCase(), v]));

/** Writes a folder of point files: each zone a list of pick records. */
function zones(name, files, options = {}) {
  const folder = join(dir, name);
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder);
  for (const [zone, records] of Object.entries(files)) {
    const base = join(folder, `Point_Data_Zone_${zone}_v4_wgs84`);
    const shapes = shp(
      (options.points?.[zone] ?? records).map((r) => r.point),
      options.type ?? 1,
    );
    if (!options.missing?.includes(`${zone}.dbf`))
      writeFileSync(`${base}.dbf`, dbf(options.fields ?? FIELDS, options.dbf?.[zone] ?? records));
    writeFileSync(`${base}.shp`, shapes.shp);
    writeFileSync(`${base}.shx`, shapes.shx);
    writeFileSync(`${base}.prj`, MERCATOR_PRJ);
    writeFileSync(`${base}.cpg`, options.cpg ?? 'UTF-8');
  }
  return folder;
}

const refusedWith = async (promise, pattern) => {
  await assert.rejects(promise, (e) => e instanceof GeologyRefusal && pattern.test(e.message));
};

describe("reading the Survey's numbers and identifiers", () => {
  test('a number is read as exact decimal text, a dBase float too, never through a float', () => {
    assert.equal(decimalOf('1234.56'), '1234.56');
    assert.equal(decimalOf('1.23456000000e+03'), '1234.56');
    assert.equal(decimalOf('5.00000000000e+00'), '5');
    assert.equal(decimalOf('-9.99900000000e+03'), '-9999');
    assert.equal(decimalOf('1.00000000000e-02'), '0.01');
    assert.equal(decimalOf('0.000'), '0');
    assert.equal(decimalOf('-0'), '0');
    assert.equal(decimalOf('345.678901234567891'), '345.678901234567891');
    for (const bad of ['', ' 12', '1,5', '1e', 'NaN', 'Infinity', '12.', '.5', '1e999'])
      assert.equal(decimalOf(bad), null, bad);
  });

  test("a binary float's full expansion is read as its shortest decimal, counted; else exactly", () => {
    const counts = { floatExpansions: 0 };
    assert.equal(surveyDecimal('812.399999999999977', counts), '812.4');
    assert.equal(surveyDecimal('3105.23999999999978', counts), '3105.24');
    assert.equal(surveyDecimal('1234.56', counts), '1234.56');
    assert.equal(surveyDecimal('5.86412345600e+05', counts), '586412.3456');
    assert.equal(surveyDecimal('-9999', counts), '-9999');
    assert.equal(counts.floatExpansions, 2);
    // Digits that are not a float's own expansion are read exactly (F-379-7-R2-01).
    assert.equal(surveyDecimal('812.45000000000001', counts), '812.45000000000001');
    assert.equal(surveyDecimal('812.45000000000005', counts), '812.45');
    assert.equal(counts.floatExpansions, 3);
  });

  test("a UWI only in one of the Survey's forms, exactly as written", () => {
    assert.equal(ourUwi('100010503705W500'), '00/01-05-037-05W5/0');
    assert.equal(ourUwi('102112807211W602'), '02/11-28-072-11W6/2');
    assert.equal(ourUwi('102/11-32-017-11W4/00'), '02/11-32-017-11W4/0');
    for (const bad of ['-9999', '100010503705W512', '100010503705w500', ' 100010503705W500'])
      assert.equal(ourUwi(bad), null, bad);
  });

  test("a well's identifier is ours, left out for a stated reason, or unreadable", () => {
    assert.deepEqual(wellIdentifier('100010503705W500'), { uwi: '00/01-05-037-05W5/0' });
    assert.deepEqual(wellIdentifier('-9999'), { left: 'noWell' });
    assert.deepEqual(wellIdentifier(''), { left: 'noWell' });
    assert.deepEqual(wellIdentifier('SK-WI-100010503705W300'), { left: 'otherProvince' });
    assert.deepEqual(wellIdentifier('100010503705W200'), { left: 'otherProvince' });
    assert.deepEqual(wellIdentifier('100010503705W412'), { left: 'eventNotOurs' });
    assert.deepEqual(wellIdentifier('100010503705W10'), { left: 'notAlbertaIncomplete' });
    for (const bad of [
      'SK-WI-',
      'SK-WI-100010503705W500',
      '100010503705W70',
      '100010503705W40',
      'x',
    ])
      assert.equal(wellIdentifier(bad), null, bad);
  });

  test('a licence from text or a dBase float, else unknown', () => {
    assert.equal(ourLicence('225960'), '0225960');
    assert.equal(ourLicence('0152982'), '0152982');
    assert.equal(ourLicence('2.25960000000e+05'), '0225960');
    assert.equal(ourLicence('W0012'), 'W0012');
    for (const bad of ['', '-9999', '2.2596e+00', 'a-b']) assert.equal(ourLicence(bad), null, bad);
  });

  test('Web Mercator points come back as longitude and latitude', () => {
    const [lon, lat] = fromWebMercator(...toMercator(-116.68156, 53.80313));
    assert.ok(Math.abs(lon + 116.68156) < 1e-9 && Math.abs(lat - 53.80313) < 1e-9);
    assert.equal(prjIsMercator(MERCATOR_PRJ), true);
    assert.equal(prjIsMercator('GEOGCS["GCS_North_American_1983"]'), false);
    assert.throws(() => prjIsMercator('PROJCS["NAD83 / Alberta 10-TM (Forest)"]'));
  });

  test('10TM back to longitude and latitude returns the place it came from, within 2 cm', () => {
    for (const [lon, lat] of [
      [-115, 55],
      [-119.9, 59.9],
      [-110.1, 49.1],
    ]) {
      const [x, y] = from10tm(...to10tm(lon, lat));
      assert.ok(
        Math.hypot((x - lon) * 111320 * Math.cos((lat * Math.PI) / 180), (y - lat) * 110574) < 0.02,
        `${String(lon)} ${String(lat)}`,
      );
    }
  });

  test('feet are made metres on the digits, a half centimetre rounded up (F-379-7-R1-05)', () => {
    assert.equal(feetToMetres('18.75'), '5.72');
    assert.equal(feetToMetres('10000'), '3048.00');
    assert.equal(feetToMetres('1'), '0.30');
    assert.equal(feetToMetres('0.01'), '0.00');
    assert.equal(feetToMetres('0.0165'), '0.01');
  });

  test('Alberta 10TM: the central meridian lies on the false easting, scaled', () => {
    const [x, y] = to10tm(-115, 55);
    assert.ok(Math.abs(x - 500000) < 1e-6);
    // 55° N on the central meridian: the GRS80 meridian arc (6,097,230.3 m) times 0.9992.
    assert.ok(Math.abs(y - 6092352.5) < 1, String(y));
  });
});

describe('the framing of the point files', () => {
  const FEW = FIELDS.slice(10, 13);
  const records = [
    { TVD_m: '1', Well_Ident: 'a', WellLicNo: '1' },
    { TVD_m: '2', Well_Ident: 'b', WellLicNo: '2', deleted: true },
    { TVD_m: '3', Well_Ident: 'ç', WellLicNo: '3' },
  ];
  const read = async (buf, chunk = 7) => {
    const chunks = [];
    for (let i = 0; i < buf.length; i += chunk) chunks.push(buf.subarray(i, i + chunk));
    const got = [];
    const stats = {};
    for await (const [i, row] of dbfRecords(Readable.from(chunks), stats))
      got.push([i, row.well_ident]);
    return { got, stats };
  };

  test('records stream a few bytes at a time, UTF-8, deleted ones keeping their place', async () => {
    const { got, stats } = await read(dbf(FEW, records));
    assert.deepEqual(got, [
      [0, 'a'],
      [2, 'ç'],
    ]);
    assert.equal(stats.records, 3);
    assert.equal(stats.deleted, 1);
  });

  test('a dBase file whose framing is wrong is refused', async () => {
    const good = dbf(FEW, records);
    const cases = [
      [good.subarray(0, good.length - 5), /ends before record 3/],
      [
        Buffer.concat([good.subarray(0, good.length - 1), Buffer.from('xx')]),
        /more than its records/,
      ],
      [
        Buffer.concat([good.subarray(0, good.length - 1), Buffer.from('x')]),
        /more than its records/,
      ],
    ];
    const flag = Buffer.from(good);
    flag[32 + FEW.length * 32 + 1] = 0x41;
    cases.push([flag, /no deletion flag/]);
    const width = Buffer.from(good);
    width.writeUInt16LE(width.readUInt16LE(10) + 1, 10);
    cases.push([width, /record length/]);
    const text = Buffer.from(good);
    text[32 + FEW.length * 32 + 1 + 1 + 19] = 0xff;
    cases.push([text, /record 1 is not UTF-8/]);
    for (const [buf, pattern] of cases) await assert.rejects(read(buf), pattern);
  });

  test('a shapefile and its index are framed record by record', () => {
    const { shp: s, shx } = shp([
      [-116.5, 54.2],
      [-113, 52],
    ]);
    const got = shpPoints(s, true);
    assert.equal(got.points.length, 2);
    assert.ok(Math.abs(got.points[1][0] + 113) < 1e-9 && Math.abs(got.points[1][1] - 52) < 1e-9);
    checkShx(shx, got);
    const z = shp([[-116.5, 54.2]], 11);
    assert.equal(shpPoints(z.shp, true).points.length, 1);

    const swapped = Buffer.from(s);
    swapped.writeInt32BE(2, 100);
    assert.throws(() => shpPoints(swapped, true), /record 1 is out of its order/);
    assert.throws(() => shpPoints(s.subarray(0, s.length - 4), true), /length/);
    const other = Buffer.from(s);
    other.writeInt32LE(5, 100 + 8);
    assert.throws(() => shpPoints(other, true), /record 1 is not one point/);
    const index = Buffer.from(shx);
    index.writeInt32BE(0, 108);
    assert.throws(() => checkShx(index, got), /index does not point at record 2/);
  });

  test("a zone's files are found from any of its members, and none may be missing", () => {
    const names = [
      'Point data/Point_Data_Zone_Top_1_wgs84.dbf',
      'Point data/Point_Data_Zone_Top_1_wgs84.shp',
    ];
    assert.throws(() => pointFiles(names), /\.shx file is missing/);
    assert.throws(() => pointFiles(['readme.txt']), /no point files/);
  });

  test('only the two layouts the Survey uses are read', () => {
    assert.ok(AT);
    assert.equal(layoutOf(['well_ident', 'tvd_m']), null);
  });
});

describe('the picks', () => {
  test('one row a well; a pick listed twice that agrees kept once, one that disagrees left out', async () => {
    const folder = zones('picks', {
      Base_67_D_Ir: [
        pick({ pick: DUVERNAY, tvd: '3105.24' }),
        pick({ tvd: '3010.5', source: AER, kb: '812.399999999999977' }),
        pick({ well: '-9999' }),
        pick({ well: '100010101001W500', type: 'control points' }),
        pick({ well: '100010503705W10' }),
        // A well whose only pick disagrees with itself is no picked well.
        pick({ well: '100022303027W400', pick: DUVERNAY, tvd: '2000', licence: '' }),
      ],
      Top_68_D_Dv_Mu: [
        pick({ pick: DUVERNAY, tvd: '3.10524000000e+03', licence: '9.99999000000e+05' }),
        pick({
          well: '100062303027W400',
          tvd: '2990',
          lon: -116.52,
          lat: 54.21,
          licence: '',
          kb: '-9999',
        }),
        pick({ well: '100022303027W400', pick: DUVERNAY, tvd: '2001', licence: '' }),
        pick({
          well: '100112303027W400',
          pick: ['Leduc Formation top', '66_D_Le_top'],
          tvd: '-9999',
        }),
      ],
    });
    const reader = newPickReader();
    assert.equal(await readPicks(folder, reader), 2);
    assert.equal(reader.counts.notBorehole, 1);
    assert.equal(reader.counts.noWell, 1);
    assert.equal(reader.counts.notAlbertaIncomplete, 1);
    assert.equal(reader.counts.depthNotGiven, 1);
    assert.equal(reader.counts.kbUnknown, 1);
    assert.deepEqual(reader.named, ['Point_Data_Zone_Base_67_D_Ir_v4_wgs84, record 5']);

    const held = heldWells('0999999,-116.5,54.2,-116.49,54.25\n');
    const out = picksOut(reader, held);
    assert.equal(reader.counts.disagreeing, 1);
    assert.equal(reader.counts.wellsWithoutPicks, 1);
    assert.equal(out.skipped, 3, 'no well, written incompletely, depth not given (F-379-7-R2-02)');
    assert.deepEqual(
      out.wells.map((w) => w.uwi),
      ['00/06-23-030-27W4/0', '00/11-23-030-27W4/0'],
    );
    const own = out.wells[1];
    assert.equal(own.licence, '0999999', 'the same licence as text and as a dBase float');
    assert.deepEqual(own.tvd, ['3010.5', '3105.24'], 'shallowest first, every decimal kept');
    assert.deepEqual(own.sources, [2, 1]);
    assert.equal(own.kb, '812.4');
    assert.equal(out.wells[0].kb, null, 'a KB not given is unknown');
    assert.deepEqual(
      own.names.map((id) => out.names.find((n) => n.id === id).name),
      ['Ireton Formation top', 'Duvernay Formation top'],
    );
  });

  test("a well's KB or licence that its records give differently is unknown", () => {
    const reader = newPickReader();
    reader.add(row(pick({ kb: '700' })), AT, [-116.5, 54.2], 'f, record 1');
    reader.add(
      row(pick({ kb: '710', pick: DUVERNAY, licence: '5' })),
      AT,
      [-116.5, 54.2],
      'f, record 2',
    );
    const [well] = reader.finish().values();
    assert.equal(well.kb, null);
    assert.equal(well.licence, '');
    assert.equal(reader.counts.kbDisagree, 1);
    assert.equal(reader.counts.licenceDisagree, 1);
  });

  test('a KB that cannot be stored exactly does not hide a reading that disagrees (F-379-7-R1-03)', () => {
    const reader = newPickReader();
    reader.add(row(pick({ kb: '812.45' })), AT, [-116.5, 54.2], 'f, record 1');
    reader.add(row(pick({ kb: '912.451', pick: DUVERNAY })), AT, [-116.5, 54.2], 'f, record 2');
    assert.equal([...reader.finish().values()][0].kb, null);
    const one = newPickReader();
    one.add(row(pick({ kb: '812.451' })), AT, [-116.5, 54.2], 'f, record 1');
    assert.equal([...one.finish().values()][0].kb, null, 'one value the column would round');
    assert.equal(one.counts.kbOutOfColumn, 1);
  });

  test('two KB readings a float would make one are not one (F-379-7-R2-01)', () => {
    const reader = newPickReader();
    reader.add(row(pick({ kb: '812.45' })), AT, [-116.5, 54.2], 'f, record 1');
    reader.add(
      row(pick({ kb: '812.45000000000001', pick: DUVERNAY })),
      AT,
      [-116.5, 54.2],
      'f, record 2',
    );
    assert.equal([...reader.finish().values()][0].kb, null);
    assert.equal(reader.counts.kbDisagree, 1);
    const same = newPickReader();
    same.add(row(pick({ kb: '812.45' })), AT, [-116.5, 54.2], 'f, record 1');
    same.add(
      row(pick({ kb: '812.45000000000005', pick: DUVERNAY })),
      AT,
      [-116.5, 54.2],
      'f, record 2',
    );
    assert.equal(
      [...same.finish().values()][0].kb,
      '812.45',
      "a float's own expansion is its value",
    );
  });

  test("a well's place is its records' own 10TM places, never the point file's (F-379-7-R1-04)", () => {
    // Two wells 3 m apart, their points swapped: within the check's 5 m, but each well keeps
    // the place its own record gives.
    const reader = newPickReader();
    const a = pick({ well: '100112303027W400', lon: -116.5, lat: 54.2 });
    const b = pick({ well: '100062303027W400', lon: -116.5, lat: 54.200027 });
    reader.add(row(a), AT, b.point, 'f, record 1');
    reader.add(row(b), AT, a.point, 'f, record 2');
    const wells = reader.finish();
    const [lonA, latA] = [
      wells.get('00/11-23-030-27W4/0').lon,
      wells.get('00/11-23-030-27W4/0').lat,
    ];
    assert.ok(Math.abs(lonA + 116.5) < 1e-6 && Math.abs(latA - 54.2) < 1e-6);
    assert.ok(Math.abs(wells.get('00/06-23-030-27W4/0').lat - 54.200027) < 1e-6);
  });

  test('two records whose points were swapped are refused by their 10TM places', async () => {
    const a = pick({ well: '100112303027W400', lon: -116.5, lat: 54.2 });
    const b = pick({ well: '100062303027W400', lon: -116.52, lat: 54.21 });
    const folder = zones('swapped', { Top_1: [a, b] }, { dbf: { Top_1: [b, a] } });
    await refusedWith(
      readPicks(folder, newPickReader()),
      /record 1: its point is not at its record’s 10TM place/,
    );
  });

  test('a zone missing a member, a code page not UTF-8, or records and points not as many is refused', async () => {
    const ok = [pick({})];
    await refusedWith(
      readPicks(
        zones('missing', { Top_1: ok, Top_2: ok }, { missing: ['Top_2.dbf'] }),
        newPickReader(),
      ),
      /Point_Data_Zone_Top_2_v4_wgs84: its \.dbf file is missing/,
    );
    await refusedWith(
      readPicks(zones('latin', { Top_1: ok }, { cpg: '1252' }), newPickReader()),
      /code page is not UTF-8/,
    );
    await refusedWith(
      readPicks(
        zones('fewer', { Top_1: ok }, { points: { Top_1: [...ok, ...ok] } }),
        newPickReader(),
      ),
      /its records and its points are not as many/,
    );
    await refusedWith(
      readPicks(zones('layout', { Top_1: ok }, { fields: FIELDS.slice(1) }), newPickReader()),
      /not a layout the loader knows/,
    );
  });

  test('a record that cannot be read refuses the load, named by file and record, never a value', async () => {
    const cases = [
      [{ type: 'Borehole' }, /type the loader does not know/],
      [{ source: 'Someone' }, /source is not one the loader knows/],
      [{ well: '100112303027W4' }, /well identifier cannot be read/],
      [{ tvd: 'deep' }, /depth cannot be read/],
      [{ tvd: '9000.01' }, /depth is out of range/],
      [{ pick: ['Ireton', 'Ireton top'] }, /name or surface cannot be read/],
      [{ e: 'east' }, /10TM place cannot be read/],
      [{ lon: -100 }, /not in Alberta/],
    ];
    for (const [o, pattern] of cases) {
      const folder = zones('bad', { Top_1: [pick({}), pick(o)] });
      await assert.rejects(readPicks(folder, newPickReader()), (e) => {
        assert.ok(e instanceof GeologyRefusal);
        assert.match(e.message, /^Point_Data_Zone_Top_1_v4_wgs84, record 2: /);
        assert.match(e.message, pattern);
        for (const v of Object.values(o))
          assert.ok(!e.message.includes(String(v)) || String(v).length < 3);
        return true;
      });
    }
  });

  test('a zip is checked whole first; a broken one is refused', async () => {
    const folder = zones('zipped', { Top_1: [pick({}), pick({ pick: DUVERNAY, tvd: '3100' })] });
    const zip = join(dir, 'points.zip');
    rmSync(zip, { force: true });
    const z = spawnSync('zip', [
      '-qj',
      zip,
      ...['dbf', 'shp', 'shx', 'prj', 'cpg'].map((e) =>
        join(folder, `Point_Data_Zone_Top_1_v4_wgs84.${e}`),
      ),
    ]);
    assert.equal(z.status, 0, 'the zip command makes the test archive');
    const reader = newPickReader();
    assert.equal(await readPicks(zip, reader), 1);
    assert.equal(reader.counts.picks, 2);
    const bytes = Buffer.from(spawnSync('cat', [zip]).stdout);
    bytes[60] ^= 0xff;
    writeFileSync(zip, bytes);
    await refusedWith(readPicks(zip, newPickReader()), /The archive: it failed its check/);
  });

  test('a held licence is always kept; otherwise the nearest few within reach', () => {
    const well = (uwi, licence, lon, lat) => [uwi, { uwi, licence, lon, lat }];
    const wells = new Map([
      well('w-own', '0000001', -110.9, 59), // far away, but under a licence held
      well('w-near1', '', -116.501, 54.2),
      well('w-near2', '', -116.51, 54.2),
      well('w-near3', '', -116.52, 54.2),
      well('w-near4', '', -116.53, 54.2),
      well('w-far', '', -116.6, 54.2), // 6.5 km
    ]);
    const held = [
      {
        licence: '0000001',
        points: [
          [-116.5, 54.2],
          [-116.5, 54.21],
        ],
      },
    ];
    assert.deepEqual([...keptWells(wells, held, 3, 5)].sort(), [
      'w-near1',
      'w-near2',
      'w-near3',
      'w-own',
    ]);
    assert.deepEqual([...keptWells(wells, held, 10, 5)].sort(), [
      'w-near1',
      'w-near2',
      'w-near3',
      'w-near4',
      'w-own',
    ]);
  });
});

describe('the samples', () => {
  const line = (o) => SAMPLE_COLUMNS.map((h) => o[h] ?? '').join('\t');
  const base = {
    Sample_ID: '1',
    Site_Type: 'oil or gas well',
    UWI: '100/11-23-030-27W4/00',
    Lat_NAD83: '54.2',
    Long_NAD83: '-116.5',
    Depth_Unit_of_Measure: 'feet',
    Upper_Core_Depth: '10000',
    Stratigraphic_Unit: 'Duvernay',
    Lithology: 'shale',
    Date_Collected: '01-Sep-2007',
    Sample_Type: 'core',
    Lab_Name: 'Made-up Lab',
    S2: '6.1',
    Tmax: '448',
    TOC: '4.25',
    HI: '345.678901234567891',
  };
  const file = (...rows) =>
    [`${String.fromCharCode(0xfeff)}${SAMPLE_COLUMNS.join('\t')}`, ...rows.map(line)].join('\r\n');

  test("the Survey's -9999 is a value not given, never a measurement (F-379-7-R1-02)", () => {
    const { samples, unknown } = sampleRows(
      file({
        ...base,
        PI: '-9999',
        Ro_Calc: '-9999',
        Top_EL_MASL28: '-9999',
        Upper_Core_Depth: '-9999',
      }),
    );
    assert.deepEqual(
      [samples[0].pi, samples[0].roCalc, samples[0].topElevationM, samples[0].topM],
      [null, null, null, null],
    );
    assert.deepEqual(unknown, { PI: 1, Ro_Calc: 1, Top_EL_MASL28: 1, Upper_Core_Depth: 1 });
  });

  test("the laboratory's rows left out, a second run kept, feet made metres, every decimal kept", () => {
    const { samples, standards, unknown } = sampleRows(
      file(
        base,
        { ...base, Lab_Name: 'Second Lab', Tmax: '' },
        {
          ...base,
          Sample_ID: '2',
          Site_Type: 'standard',
          Sample_Type: 'standard_lab',
          Lat_NAD83: '',
        },
        { ...base, Sample_ID: '5', Sample_Type: 're-run_lab' },
        {
          ...base,
          Sample_ID: '3',
          Site_Type: 'outcrop',
          UWI: '',
          Sample_Type: 'outcrop',
          Depth_Unit_of_Measure: '',
          Upper_Core_Depth: '12',
          Top_EL_MASL28: '1327',
          Tmax: '1000',
          Date_Collected: '31-Feb-2007',
          Lithology: 'x'.repeat(81),
        },
      ),
    );
    assert.equal(standards, 2);
    assert.deepEqual(
      samples.map((s) => [s.id, s.run, s.site, s.uwi, s.topM, s.tmax, s.toc, s.hi, s.collected]),
      [
        [
          1,
          1,
          'well',
          '00/11-23-030-27W4/0',
          '3048.00',
          '448',
          '4.25',
          '345.678901234567891',
          '2007-09-01',
        ],
        [
          1,
          2,
          'well',
          '00/11-23-030-27W4/0',
          '3048.00',
          null,
          '4.25',
          '345.678901234567891',
          '2007-09-01',
        ],
        [3, 1, 'outcrop', null, null, null, '4.25', '345.678901234567891', null],
      ],
    );
    assert.equal(samples[2].topElevationM, '1327');
    assert.equal(samples[2].lithology, null, 'text past its column is unknown, never cut');
    assert.deepEqual(unknown, {
      Upper_Core_Depth: 1,
      Tmax: 1,
      Date_Collected: 1,
      Lithology: 1,
    });
  });

  test('a line that cannot be read refuses the load, named by line', () => {
    const cases = [
      [{ ...base, Sample_ID: '1e3' }, /line 3: its sample number cannot be read/],
      [{ ...base, Sample_Type: 'chips' }, /line 3: its site or sample type/],
      [{ ...base, Lat_NAD83: '' }, /line 3: its place cannot be read/],
      [{ ...base, Long_NAD83: '-116.1234567' }, /line 3: its place cannot be read/],
      [{ ...base, UWI: '100/11-23-030-27W4' }, /line 3: its UWI cannot be read/],
    ];
    for (const [row, pattern] of cases)
      assert.throws(() => sampleRows(file({ ...base, Sample_ID: '1000' }, row)), pattern);
    assert.throws(
      () => sampleRows(file(base).replace('\tUWI\t', '\tUWl\t')),
      /line 1: its columns/,
    );
    assert.throws(
      () => sampleRows(`${file(base)}\tx`),
      /line 2: it does not have the header’s fields/,
    );
  });
});

describe('the SQL', () => {
  const picks = {
    names: [{ id: 1, name: 'Duvernay Formation top', surface: '68_D_Dv_Mu_top' }],
    wells: [
      {
        uwi: '00/11-23-030-27W4/0',
        licence: '0999999',
        lon: -116.5,
        lat: 54.2,
        kb: '812.4',
        names: [1],
        tvd: ['1234.56'],
        sources: [1],
      },
    ],
    skipped: 3,
    counts: { noWell: 3 },
  };

  test('picks replace the whole set in one transaction, only at schema 36, every decimal as given', () => {
    const sql = sqlForPicks(picks, PICKS_SOURCE, '2026-10-31', 12345);
    assert.match(
      sql,
      /^\\set ON_ERROR_STOP on\nbegin isolation level read committed;\nset local lock_timeout = '10min';\nselect pg_advisory_xact_lock\(732303230325\);\nselect pg_advisory_xact_lock_shared\(732303230323\);\ndo \$\$ begin if [^\n]+ is distinct from 'a{32}' then raise exception [^\n]+ end \$\$;\ndo \$\$ begin if petro\.schema_version\(\) < 36 then raise exception [^\n]+; end if; end \$\$;\ntruncate petro\.formation_pick_wells, petro\.formation_pick_names;/,
    );
    assert.match(
      sql,
      /"00\/11-23-030-27W4\/0","0999999","-116\.500000","54\.200000","812\.4","\{1\}","\{1234\.56\}","\{1\}"/,
    );
    assert.match(sql, /values \('picks', '.*Point%20data\.zip', '2026-10-31', 1, 3\);/);
    assert.match(sql, /pg_database_size\(current_database\(\)\) \+ 12345 > 471859200/);
    assert.match(sql, /\ncommit;\n/);
  });

  test('samples too', () => {
    const { samples, unknown } = sampleRows(
      [
        SAMPLE_COLUMNS.join('\t'),
        SAMPLE_COLUMNS.map(
          (c) =>
            ({
              Sample_ID: '7',
              Site_Type: 'oil or gas well',
              UWI: '100/11-23-030-27W4/00',
              Lat_NAD83: '54.2',
              Long_NAD83: '-116.5',
              Tmax: '441.2345',
              HI: '12.345678901234567',
              Sample_Type: 'core',
            })[c] ?? '',
        ).join('\t'),
      ].join('\n'),
    );
    const sql = sqlForSamples({ samples, unknown }, SAMPLES_SOURCE, null, 1);
    assert.match(sql, /do \$\$ begin if petro\.schema_version\(\) < 36 /);
    assert.match(sql, /truncate petro\.maturity_samples;/);
    assert.match(
      sql,
      /"7","1","00\/11-23-030-27W4\/0","well",.*"441\.2345",.*"12\.345678901234567"/,
    );
    assert.match(sql, /values \('samples', '.*DIG_2013_0003\.zip', null, 1, 0\);/);
  });

  test('a well or sample the reader would never write stops the load, and another address is refused', () => {
    for (const bad of [
      { tvd: ['3105.2', '1'] },
      { tvd: [3105.2] },
      { tvd: ['9000.5'] },
      { kb: '812.456' },
      { names: [1, 1], tvd: ['1', '2'], sources: [1, 1] },
    ]) {
      writeFileSync(
        join(dir, 'bad.json'),
        JSON.stringify({ ...picks, wells: [{ ...picks.wells[0], ...bad }] }),
      );
      const r = run('sql', 'picks', join(dir, 'bad.json'), PICKS_SOURCE, '-', '1');
      assert.equal(r.status, 1, JSON.stringify(bad));
      assert.equal(r.stdout, '');
      assert.match(r.stderr, /nothing was loaded/);
    }

    writeFileSync(join(dir, 'ok.json'), JSON.stringify(picks));
    let r = run('sql', 'picks', join(dir, 'ok.json'), 'https://example.test/x.zip', '-', '1');
    assert.equal(r.status, 2, "only the Survey's own address");
    r = run('sql', 'picks', join(dir, 'ok.json'), PICKS_SOURCE, '-', '1');
    assert.equal(r.status, 0);

    const sample = {
      id: 1,
      run: 1,
      uwi: null,
      site: 'well',
      lon: '-116.5',
      lat: '54.2',
      sampleType: 'core',
      topM: null,
      baseM: null,
      topElevationM: null,
      collected: null,
      siteName: null,
      unit: null,
      lithology: null,
      lab: null,
      s1: null,
      s2: null,
      s3: null,
      tmax: null,
      toc: null,
      hi: null,
      oi: null,
      pi: null,
      roCalc: null,
    };
    for (const bad of [
      { uwi: 'x' },
      { hi: 'Infinity' },
      { tmax: '1000' },
      { lat: '54.1234567' },
      { id: 2147483648 },
    ]) {
      writeFileSync(
        join(dir, 'bad-sample.json'),
        JSON.stringify({ samples: [{ ...sample, ...bad }], unknown: {} }),
      );
      r = run('sql', 'samples', join(dir, 'bad-sample.json'), SAMPLES_SOURCE, '-', '1');
      assert.equal(r.status, 1, JSON.stringify(bad));
      assert.equal(r.stdout, '');
    }
    writeFileSync(
      join(dir, 'twice.json'),
      JSON.stringify({ samples: [sample, sample], unknown: {} }),
    );
    r = run('sql', 'samples', join(dir, 'twice.json'), SAMPLES_SOURCE, '-', '1');
    assert.equal(r.status, 1, 'a sample and run twice');
  });
});

// Properties, over generated inputs (F-405).
describe('properties', () => {
  const digit = fc.constantFrom(...'0123456789');
  const alnum = fc.constantFrom(...'0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ');
  const digits = (n) => fc.array(digit, { minLength: n, maxLength: n }).map((a) => a.join(''));

  test('a decimal reads the same as written plainly or as a dBase float, never changed', () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: -(10n ** 15n), max: 10n ** 15n }),
        fc.integer({ min: 0, max: 9 }),
        (n, scale) => {
          const neg = n < 0n;
          const abs = (neg ? -n : n).toString().padStart(scale + 1, '0');
          const plain = `${neg ? '-' : ''}${abs.slice(0, abs.length - scale)}${scale ? `.${abs.slice(-scale)}` : ''}`;
          const got = decimalOf(plain);
          // The same value, all its digits: as exact as the text, compared without a float.
          const back = got.replace('-', '');
          const [w, f = ''] = back.split('.');
          const value =
            BigInt(w + f.padEnd(scale, '0').slice(0, scale)) * (got.startsWith('-') ? -1n : 1n);
          assert.ok(f.length <= scale);
          assert.equal(value, n);
          // The dBase float spelling of the same number reads the same.
          const sig = abs.replace(/^0+/, '') || '0';
          const exp = sig === '0' ? 0 : sig.length - 1 - scale;
          const float = `${neg ? '-' : ''}${sig[0]}.${sig.slice(1).padEnd(11, '0')}e${exp < 0 ? '-' : '+'}${String(Math.abs(exp)).padStart(2, '0')}`;
          assert.equal(decimalOf(float), got);
        },
      ),
    );
  });

  test("an identifier gives a UWI only when it is that UWI in the Survey's form", () => {
    const survey = fc
      .tuple(alnum, alnum, digits(9), fc.constantFrom('4', '5', '6'), alnum)
      .map(([a, b, d, m, e]) => `1${a}${b}${d}W${m}0${e}`);
    const nearMiss = fc
      .tuple(survey, fc.nat(15), fc.constantFrom('', 'X', '0', '/', ' ', 'w'))
      .map(([s, i, c]) => s.slice(0, i) + c + s.slice(i + 1));
    fc.assert(
      fc.property(fc.oneof(survey, nearMiss, fc.string()), (text) => {
        const id = wellIdentifier(text);
        if (id?.uwi) {
          const m = /^(..)\/(..)-(..)-(...)-(..)W(.)\/(.)$/.exec(id.uwi);
          assert.equal(`1${m[1]}${m[2]}${m[3]}${m[4]}${m[5]}W${m[6]}0${m[7]}`, text);
        } else if (id?.left && id.left !== 'noWell') {
          assert.match(text, /^(SK-WI-)?1[0-9A-Z]{2}\d{9}W[1-6]/);
        }
      }),
    );
    fc.assert(fc.property(survey, (text) => assert.ok(wellIdentifier(text).uwi)));
  });

  test('the dBase reader gives the same records however the file is cut into chunks', async () => {
    const FEW = FIELDS.slice(10, 13);
    const value = fc.string({ maxLength: 6 }).map((s) => s.replace(/[\s\0]/g, 'x'));
    await fc.assert(
      fc.asyncProperty(
        fc.array(
          fc.record({ TVD_m: value, Well_Ident: value, WellLicNo: value, deleted: fc.boolean() }),
          { maxLength: 8 },
        ),
        fc.integer({ min: 1, max: 40 }),
        async (records, size) => {
          const buf = dbf(FEW, records);
          const chunks = [];
          for (let i = 0; i < buf.length; i += size) chunks.push(buf.subarray(i, i + size));
          const got = [];
          for await (const [i, row] of dbfRecords(Readable.from(chunks)))
            got.push([i, row.tvd_m, row.well_ident]);
          const want = records.flatMap((r, i) => (r.deleted ? [] : [[i, r.TVD_m, r.Well_Ident]]));
          // Each field kept whole when it fits its width (the generated ones do).
          assert.deepEqual(got, want);
        },
      ),
      { numRuns: 60 },
    );
  });

  test('a refusal never holds a value of the record that caused it', () => {
    const marker = fc.string({ minLength: 6, maxLength: 12 }).filter((s) => /^[a-z]+$/.test(s));
    fc.assert(
      fc.property(
        marker,
        fc.constantFrom('type', 'source', 'well', 'tvd', 'pick', 'e'),
        (m, field) => {
          const o = field === 'pick' ? { pick: [m, m] } : { [field]: m };
          try {
            newPickReader().add(row(pick(o)), AT, [-116.5, 54.2], 'f, record 1');
            assert.fail('refused');
          } catch (e) {
            assert.ok(e instanceof GeologyRefusal);
            assert.ok(!e.message.includes(m));
          }
        },
      ),
    );
  });

  test("the picks and wells kept do not depend on the records' order", () => {
    const well = fc.constantFrom('100112303027W400', '100062303027W400', '100022303027W400');
    const record = fc.record({
      well,
      pick: fc.constantFrom(IRETON, DUVERNAY),
      tvd: fc.constantFrom('3010.5', '3010.50', '3011', '-9999'),
      kb: fc.constantFrom('812.4', '812.40', '813', '-9999'),
      licence: fc.constantFrom('999999', '0999999', '5', ''),
      source: fc.constantFrom(AGS, AER),
      lon: fc.constantFrom(-116.5, -116.51),
    });
    const held = heldWells('0999999,-116.5,54.2,-116.49,54.25\n');
    const outOf = (records) => {
      const reader = newPickReader();
      for (const r of records) reader.add(row(pick(r)), AT, [r.lon, 54.2], 'f, record 1');
      const out = picksOut(reader, held);
      return { wells: out.wells, names: out.names, counts: reader.counts };
    };
    fc.assert(
      fc.property(
        fc
          .array(record, { maxLength: 10 })
          .chain((rs) =>
            fc.tuple(
              fc.constant(rs),
              fc.shuffledSubarray(rs, { minLength: rs.length, maxLength: rs.length }),
            ),
          ),
        ([records, shuffled]) => {
          assert.deepEqual(outOf(shuffled), outOf(records));
        },
      ),
    );
  });
});
