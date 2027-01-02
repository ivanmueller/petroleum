import postgres from 'postgres';
import { describe, expect, it } from 'vitest';

import { postgresPetroleum } from './petroleum-db';

// Integration test (F-243 part 4): the ST37 wells read as the real `petro_api` role against the
// real migration. The wells are written as the database's owner, as the manual load does.
// Synthetic wells only, in a far corner of Alberta no load covers.
const PETRO_URL = process.env.PETROLEUM_TEST_DATABASE_URL;
const ADMIN_URL = process.env.API_TEST_ADMIN_DATABASE_URL;
if (!PETRO_URL || !ADMIN_URL) {
  throw new Error('Set PETROLEUM_TEST_DATABASE_URL and API_TEST_ADMIN_DATABASE_URL.');
}
// One database holds both schemas now (F-313): the oil and gas tables are in the same one.
const ADMIN = ADMIN_URL;

const member = () => ({
  userId: crypto.randomUUID(),
  organizationId: crypto.randomUUID(),
  role: 'viewer',
  requestId: crypto.randomUUID(),
});

const BOX = { west: -119.95, south: 59.9, east: -119.85, north: 60 };
const [ONE, TWO] = ['00/01-01-125-01W6/0', '00/02-01-125-01W6/2'];
const UWIS = [ONE, TWO];

describe('the ST37 wells as petro_api', () => {
  it('reads the wells in a box, with their paths, and says when there are more', async () => {
    const admin = postgres(ADMIN, { max: 1 });
    const db = postgresPetroleum(PETRO_URL);
    try {
      await admin`delete from petro.st37_wells where uwi in ${admin(UWIS)}`;
      await admin`
        insert into petro.st37_wells (uwi, licence_number, licensee, status_class, status_fluid,
          spud_date, total_depth_m, surface_longitude, surface_latitude, bottom_longitude,
          bottom_latitude, path, licence_date, planned_operation, planned_formation,
          planned_depth_m, planned_bottom_longitude, planned_bottom_latitude)
        values
          (${ONE}, '0999001', 'Example Energy Ltd.', 'producing', 'Crude oil',
           '2023-09-03', 5846, -119.9, 59.95, -119.91, 59.95,
           '[[-119.9, 59.95], [-119.91, 59.95]]', null, null, null, null, null, null),
          (${TWO}, '0999002', 'Example Energy Ltd.', 'abandoned', null,
           null, null, -119.88, 59.96, -119.88, 59.96, null, '2026-11-19', 'Horizontal',
           'Duvernay Fm', 5300, -119.93, 59.97)`;

      const { wells } = await db.st37Wells(member(), BOX, 10);
      const ours = wells.filter((w) => UWIS.includes(w.uwi));
      expect(ours).toHaveLength(2);
      expect(ours.find((w) => w.statusClass === 'producing')).toMatchObject({
        licenceNumber: '0999001',
        statusFluid: 'Crude oil',
        spudDate: '2023-09-03',
        totalDepthM: 5846,
        surface: [-119.9, 59.95],
        path: [
          [-119.9, 59.95],
          [-119.91, 59.95],
        ],
      });
      expect(ours.find((w) => w.statusClass === 'producing')?.plannedBottom).toBeNull();
      expect(ours.find((w) => w.statusClass === 'abandoned')?.path).toBeNull();
      // What the licence planned, and the planned bottom hole (F-243 part 4b).
      expect(ours.find((w) => w.statusClass === 'abandoned')).toMatchObject({
        licenceDate: '2026-11-19',
        plannedOperation: 'Horizontal',
        plannedFormation: 'Duvernay Fm',
        plannedDepthM: 5300,
        plannedBottom: [-119.93, 59.97],
      });

      // One more than the limit comes back, so the route can say the view holds more.
      expect((await db.st37Wells(member(), BOX, 1)).wells).toHaveLength(2);
      // Outside the box, nothing of ours.
      const elsewhere = await db.st37Wells(member(), { ...BOX, west: -119.86 }, 10);
      expect(elsewhere.wells.filter((w) => UWIS.includes(w.uwi))).toHaveLength(0);
    } finally {
      await admin`delete from petro.st37_wells where uwi in ${admin(UWIS)}`;
      await admin.end();
      await db.close();
    }
  });

  it('reads a well with its depths, its other legs and the wells nearby, the nearest first (F-261)', async () => {
    const admin = postgres(ADMIN, { max: 1 });
    const db = postgresPetroleum(PETRO_URL);
    // One well of two legs (one not drilled yet), a well 1 km away, one 2 km away with no
    // depths, and one far beyond the 3 km asked for. At a place and under licences of their own:
    // the other database tests, run at the same time, write wells at 59.95 N (F-507-1).
    const [LEG, NEAR, FLAT, FAR] = [
      '02/01-01-125-01W6/0',
      '00/03-01-125-01W6/0',
      '00/04-01-125-01W6/0',
      '00/05-01-125-01W6/0',
    ];
    const ALL = [...UWIS, LEG, NEAR, FLAT, FAR];
    const deep = (lon: number, lat: number) =>
      admin.json([
        [lon, lat, 700.5],
        [lon, lat, -1500],
        [lon - 0.02, lat, -1550.2],
      ]);
    try {
      await admin`delete from petro.st37_wells where uwi in ${admin(ALL)}`;
      await admin`
        insert into petro.st37_wells (uwi, licence_number, licensee, status_class,
          surface_longitude, surface_latitude, bottom_longitude, bottom_latitude, path_3d,
          path_surveyed, kb_elevation_m, ground_elevation_m)
        values
          (${ONE}, '0997101', 'Example Energy Ltd.', 'producing', -119.9, 58.45, -119.92, 58.45,
           ${deep(-119.9, 58.45)}, true, 700.5, 695),
          (${LEG}, '0997101', 'Example Energy Ltd.', 'licensed', -119.9, 58.45, -119.9, 58.45,
           null, null, null, null),
          (${NEAR}, '0997103', 'Example Resources Inc', 'suspended', -119.9, 58.459, -119.92,
           58.459, ${deep(-119.9, 58.459)}, false, 701, null),
          (${TWO}, '0997102', null, 'abandoned', -119.9, 58.455, -119.92, 58.455,
           ${deep(-119.9, 58.455)}, true, null, null),
          (${FLAT}, '0997104', null, 'producing', -119.9, 58.468, -119.9, 58.468, null, null,
           null, null),
          (${FAR}, '0997105', null, 'producing', -119.9, 58.49, -119.92, 58.49,
           ${deep(-119.9, 58.49)}, true, null, null)`;

      const { legs, loadedAt } = await db.st37Well3d(member(), ONE, 3, 10);
      // The leg asked for, its well's other leg, then the others by distance; not the well
      // without depths, nor the one beyond 3 km.
      expect(legs.map((leg) => [leg.uwi, leg.own])).toEqual([
        [ONE, true],
        [LEG, true],
        [TWO, false],
        [NEAR, false],
      ]);
      expect(legs[0]).toMatchObject({
        licenceNumber: '0997101',
        licensee: 'Example Energy Ltd.',
        statusClass: 'producing',
        surveyed: true,
        surface: [-119.9, 58.45],
        kbElevationM: 700.5,
        groundElevationM: 695,
      });
      expect(legs[0]?.points?.[2]).toEqual([-119.92, 58.45, -1550.2]);
      expect(legs[1]?.points).toBeNull();
      expect(legs[3]).toMatchObject({ surveyed: false, kbElevationM: 701 });
      expect(loadedAt === null || typeof loadedAt === 'string').toBe(true);

      // One more than the limit comes back, so the route can say there are more.
      expect((await db.st37Well3d(member(), ONE, 3, 1)).legs).toHaveLength(4);
      expect((await db.st37Well3d(member(), ONE, 3, 0)).legs).toHaveLength(3);
      // A well that is not loaded, and a caller who is no member: nothing.
      expect((await db.st37Well3d(member(), '00/16-36-126-01W6/0', 3, 10)).legs).toEqual([]);
      expect((await db.st37Well3d({ ...member(), role: 'stranger' }, ONE, 3, 10)).legs).toEqual([]);
    } finally {
      await admin`delete from petro.st37_wells where uwi in ${admin(ALL)}`;
      await admin.end();
      await db.close();
    }
  });

  it("reads each play's latest load, a well's field and pool by name, and a play's drilled wells", async () => {
    const admin = postgres(ADMIN, { max: 1 });
    const db = postgresPetroleum(PETRO_URL);
    const PLAY = 'example_play';
    try {
      await admin`delete from petro.st37_wells where uwi in ${admin(UWIS)}`;
      await admin`delete from petro.st37_loads where formation = ${PLAY}`;
      await admin`delete from petro.fields where field_code = 990002`;
      await admin`insert into petro.fields (field_code, name) values (990002, 'EXAMPLE SOUTH')`;
      await admin`
        insert into petro.pools (field_code, pool_code, name) values (990002, 728001, 'EXAMPLE A')`;
      // Two loads of the play: the later one is the one named.
      await admin`
        insert into petro.st37_loads (source_url, west, south, east, north, wells, formation)
        values ('https://static.aer.ca/x', -119.99, 59.9, -119.8, 60, 1, ${PLAY}),
               ('https://static.aer.ca/x', -119.95, 59.9, -119.85, 60, 2, ${PLAY})`;
      await admin`
        insert into petro.st37_wells (uwi, licence_number, status_class, pool_code, field_code,
          formation, surface_longitude, surface_latitude, bottom_longitude, bottom_latitude)
        values (${ONE}, '0999001', 'producing', 728001, 990002, ${PLAY}, -119.9, 59.95, -119.91, 59.95),
               (${TWO}, '0999002', 'licensed', 728099, 990002, ${PLAY}, -119.88, 59.96, -119.88, 59.96)`;

      const { loads, wells } = await db.st37Wells(member(), BOX, 10);
      const ours = loads.filter((load) => load.formation === PLAY);
      expect(ours).toHaveLength(1);
      expect(ours[0]).toMatchObject({
        area: { west: -119.95, south: 59.9, east: -119.85, north: 60 },
        totals: { producing: 1, licensed: 1 },
      });
      expect(wells.find((w) => w.uwi === ONE)).toMatchObject({
        formation: PLAY,
        fieldCode: 990002,
        fieldName: 'EXAMPLE SOUTH',
        poolCode: 728001,
        poolName: 'EXAMPLE A',
      });
      // A pool the list does not name: its field is still named, the pool by its code only.
      expect(wells.find((w) => w.uwi === TWO)).toMatchObject({
        fieldName: 'EXAMPLE SOUTH',
        poolCode: 728099,
        poolName: null,
      });

      // The drilled wells of the play: not the licensed one, and none of another play.
      expect(await db.st37Drilled(member(), PLAY)).toEqual([
        { surface: [-119.9, 59.95], bottom: [-119.91, 59.95] },
      ]);
      expect(await db.st37Drilled(member(), 'another_play')).toEqual([]);
      expect(await db.st37Drilled({ ...member(), role: 'stranger' }, PLAY)).toEqual([]);

      // A field found by its name as typed, any case, or by the start of its name (F-254 part 3b).
      expect(await db.st37FieldFind(member(), 'example south', null)).toEqual({
        field: { code: 990002, name: 'EXAMPLE SOUTH' },
        pool: null,
        wells: 2,
        bounds: [-119.91, 59.95, -119.88, 59.96],
      });
      expect(await db.st37FieldFind(member(), 'Example Sou', 'example a')).toEqual({
        field: { code: 990002, name: 'EXAMPLE SOUTH' },
        pool: { code: 728001, name: 'EXAMPLE A' },
        wells: 1,
        bounds: [-119.91, 59.95, -119.9, 59.95],
      });
      // No such pool in the field; no such field; a LIKE wildcard taken literally.
      expect(await db.st37FieldFind(member(), 'example south', 'example z')).toMatchObject({
        pool: null,
        wells: 0,
        bounds: null,
      });
      expect((await db.st37FieldFind(member(), 'nowhere at all', null)).field).toBeNull();
      expect((await db.st37FieldFind(member(), 'EXAMPLE%', null)).field).toBeNull();
      // Someone not a member reads no field.
      expect(
        (await db.st37FieldFind({ ...member(), role: 'stranger' }, 'example south', null)).field,
      ).toBeNull();

      // A play whose wells are gone is no longer listed.
      await admin`delete from petro.st37_wells where uwi in ${admin(UWIS)}`;
      const after = await db.st37Wells(member(), BOX, 10);
      expect(after.loads.some((load) => load.formation === PLAY)).toBe(false);
    } finally {
      await admin`delete from petro.st37_wells where uwi in ${admin(UWIS)}`;
      await admin`delete from petro.st37_loads where formation = ${PLAY}`;
      await admin`delete from petro.fields where field_code = 990002`;
      await admin.end();
      await db.close();
    }
  });
  it("dates each well by its own play's latest load, each with its own day (F-507-1)", async () => {
    const admin = postgres(ADMIN, { max: 1 });
    const db = postgresPetroleum(PETRO_URL);
    const [OLD, NEW] = ['example_play_old', 'example_play_new'];
    try {
      await admin`delete from petro.st37_wells where uwi in ${admin(UWIS)}`;
      await admin`delete from petro.st37_loads where formation in ${admin([OLD, NEW])}`;
      // The older play was loaded twice: only its later load dates its wells. The newer play's
      // file came undated.
      await admin`
        insert into petro.st37_loads (source_url, west, south, east, north, wells, formation,
          loaded_at, source_date)
        values ('https://static.aer.ca/x', -119.99, 59.9, -119.8, 60, 1, ${OLD},
                '2026-09-01T06:00:00Z', '2026-08-28'),
               ('https://static.aer.ca/x', -119.99, 59.9, -119.8, 60, 1, ${OLD},
                '2026-10-01T06:00:00Z', '2026-09-29'),
               ('https://static.aer.ca/x', -119.99, 59.9, -119.8, 60, 1, ${NEW},
                '2026-11-20T06:00:00Z', null)`;
      await admin`
        insert into petro.st37_wells (uwi, licence_number, status_class, formation,
          surface_longitude, surface_latitude, bottom_longitude, bottom_latitude)
        values (${ONE}, '0999001', 'producing', ${OLD}, -119.9, 59.95, -119.9, 59.95),
               (${TWO}, '0999002', 'licensed', ${NEW}, -119.88, 59.96, -119.88, 59.96)`;

      const { loads, wells } = await db.st37Wells(member(), BOX, 10);
      const dateOf = (uwi: string) => {
        const row = wells.find((w) => w.uwi === uwi);
        const load = loads.find((l) => l.formation === row?.formation);
        return load && { loadedAt: load.loadedAt, sourceDate: load.sourceDate };
      };
      expect(loads.filter((l) => l.formation === OLD)).toHaveLength(1);
      expect(dateOf(ONE)).toEqual({
        loadedAt: '2026-10-01T06:00:00.000Z',
        sourceDate: '2026-09-29',
      });
      expect(dateOf(TWO)).toEqual({ loadedAt: '2026-11-20T06:00:00.000Z', sourceDate: null });

      // The later load by its number, not its text: 1000000000 is after 999999999, though
      // '999999999' sorts after '1000000000' as text (F-507-1-R1-01).
      await admin`
        insert into petro.st37_loads (id, source_url, west, south, east, north, wells, formation,
          loaded_at, source_date)
        overriding system value
        values (999999999, 'https://static.aer.ca/x', -119.99, 59.9, -119.8, 60, 1, ${NEW},
                '2026-11-21T06:00:00Z', '2026-11-19'),
               (1000000000, 'https://static.aer.ca/x', -119.99, 59.9, -119.8, 60, 1, ${NEW},
                '2026-11-22T06:00:00Z', '2026-11-21')`;
      const later = await db.st37Wells(member(), BOX, 10);
      expect(later.loads.filter((l) => l.formation === NEW)).toEqual([
        expect.objectContaining({ id: '1000000000', sourceDate: '2026-11-21' }),
      ]);
    } finally {
      await admin`delete from petro.st37_wells where uwi in ${admin(UWIS)}`;
      await admin`delete from petro.st37_loads where formation in ${admin([OLD, NEW])}`;
      await admin.end();
      await db.close();
    }
  });

  // F-452: every leg of one licence, wherever its surface hole lies, for the well's panel.
  it('reads every leg of a licence, wherever it lies, and says when there are more', async () => {
    const admin = postgres(ADMIN, { max: 1 });
    const db = postgresPetroleum(PETRO_URL);
    const legs = ['00/03-01-125-01W6/0', '02/03-01-125-01W6/0', '00/04-30-124-02W6/0'];
    const other = '00/05-01-125-01W6/0';
    const all = [...legs, other];
    try {
      await admin`delete from petro.st37_wells where uwi in ${admin(all)}`;
      await admin`
        insert into petro.st37_wells (uwi, licence_number, licensee, status_class,
          surface_longitude, surface_latitude, bottom_longitude, bottom_latitude)
        values
          (${legs[0] ?? ''}, '0999101', 'Example Energy Ltd.', 'producing',
           -119.9, 59.95, -119.91, 59.95),
          (${legs[1] ?? ''}, '0999101', 'Example Energy Ltd.', 'producing',
           -119.9, 59.95, -119.92, 59.95),
          (${legs[2] ?? ''}, '0999101', 'Example Energy Ltd.', 'licensed',
           -119.5, 59.5, -119.5, 59.5),
          (${other}, '0999102', 'Example Energy Ltd.', 'producing',
           -119.9, 59.95, -119.93, 59.95)`;

      const found = await db.st37Licence(member(), '0999101', 10);
      expect(found.map((w) => w.uwi)).toEqual([...legs].sort());
      expect(found.every((w) => w.licenceNumber === '0999101')).toBe(true);
      // One more than the limit comes back, so the route can say the licence holds more.
      expect(await db.st37Licence(member(), '0999101', 1)).toHaveLength(2);
      expect(await db.st37Licence(member(), '0999199', 10)).toEqual([]);
    } finally {
      await admin`delete from petro.st37_wells where uwi in ${admin(all)}`;
      await admin.end();
      await db.close();
    }
  });

  // F-569-4: until the Wells page is made for them (F-569-5), a well loaded only for lying near a
  // parcel on sale changes no answer, nor brings back the load of a rectangle long gone.
  it('gives no well loaded only for lying near a parcel, and no old rectangle with it', async () => {
    const admin = postgres(ADMIN, { max: 1 });
    const db = postgresPetroleum(PETRO_URL);
    const [OWN, NEAR] = ['00/09-09-126-03W6/0', '00/09-09-126-03W6/2'];
    const [LICENCE, LICENSEE] = ['ZZNEAR1', 'ZQXNEAR ENERGY LTD.'];
    const place = { west: -118.52, south: 59.93, east: -118.48, north: 59.97 };
    const clear = async () => {
      await admin`delete from petro.st37_wells where uwi in ${admin([OWN, NEAR])}`;
      await admin`delete from petro.st37_loads where id = 888888888`;
      await admin`delete from petro.fields where field_code = 990009`;
    };
    const answers = async () => ({
      wells: (await db.st37Wells(member(), place, 10)).wells,
      deep: (await db.st37Well3d(member(), OWN, 3, 10)).legs,
      near: (await db.st37Well3d(member(), NEAR, 3, 10)).legs,
      licence: await db.st37Licence(member(), LICENCE, 10),
      field: await db.st37FieldFind(member(), 'ZQXNEAR FIELD', null),
      operator: (await db.operators(member())).filter((o) => o.name === LICENSEE),
      geology: await db.geologyOfWell(member(), OWN),
      geologyNear: (await db.geologyOfWell(member(), NEAR)).well,
    });
    const insert = (uwi: string, near: boolean) => admin`
      insert into petro.st37_wells (uwi, licence_number, licensee, status_class, status_fluid,
        field_code, pool_code, formation, near_parcel, surface_longitude, surface_latitude,
        bottom_longitude, bottom_latitude, path_3d)
      values (${uwi}, ${LICENCE}, ${LICENSEE}, 'producing', 'Gas', 990009, 990101,
        ${near ? null : 'example_near_play'}, ${near}, -118.5, 59.95, -118.5, 59.95,
        '[[-118.5, 59.95, 700], [-118.5, 59.95, -900]]')`;
    try {
      await clear();
      await admin`insert into petro.fields (field_code, name) values (990009, 'ZQXNEAR FIELD')`;
      await insert(OWN, false);
      const without = await answers();
      expect(without.wells).toHaveLength(1);
      expect(without.operator).toHaveLength(1);

      await admin`
        insert into petro.st37_loads (id, source_url, west, south, east, north, wells, formation)
        overriding system value
        values (888888888, 'https://static.aer.ca/x', -119, 59, -118, 60, 1, null)`;
      await insert(NEAR, true);
      expect(await answers()).toEqual(without);
      // Another file's tests, run at the same time, hold wells of no play for a moment.
      await expect
        .poll(async () => (await db.st37Wells(member(), place, 10)).loads.map((l) => l.id), {
          timeout: 4_000,
        })
        .not.toContain('888888888');

      // One of the play lying near a parcel too is given as before.
      await admin`update petro.st37_wells set near_parcel = true where uwi = ${OWN}`;
      expect(await answers()).toEqual(without);
    } finally {
      await clear();
      await admin.end();
      await db.close();
    }
  });

  // F-569-5: to the one page that asks, with the circles that say where every producing well is.
  it('gives the wells near a parcel to who asks for them, with their circle and its date', async () => {
    const admin = postgres(ADMIN, { max: 1 });
    const db = postgresPetroleum(PETRO_URL);
    const [OWN, NEAR, MIXED] = [
      '00/09-10-126-03W6/0',
      '00/09-10-126-03W6/2',
      '00/09-10-126-03W6/3',
    ];
    const place = { west: -117.52, south: 59.93, east: -117.48, north: 59.97 };
    const LOAD = 777777777;
    const clear = async () => {
      await admin`delete from petro.st37_circles where load_id = ${LOAD}`;
      await admin`delete from petro.st37_wells where uwi in ${admin([OWN, NEAR, MIXED])}`;
      await admin`delete from petro.st37_loads where id = ${LOAD}`;
      await admin`delete from petro.fields where field_code = 990010`;
    };
    const insert = (uwi: string, pool: number, formation: string | null, near: boolean) => admin`
      insert into petro.st37_wells (uwi, licence_number, status_class, status_fluid, field_code,
        pool_code, formation, near_parcel, surface_longitude, surface_latitude, bottom_longitude,
        bottom_latitude)
      values (${uwi}, 'ZZNEAR2', 'producing', 'Gas', 990010, ${pool}, ${formation}, ${near},
              -117.5, 59.95, -117.5, 59.95)`;
    try {
      await clear();
      await admin`insert into petro.fields (field_code, name) values (990010, 'ZQXNEAR TWO')`;
      await admin`
        insert into petro.pools (field_code, pool_code, name, members)
        values (990010, 990102, 'COMMINGLED POOL 001', array['EXAMPLE A', 'EXAMPLE B'])`;
      await insert(OWN, 990101, 'example_near_play', true);
      await insert(NEAR, 990101, null, true);
      await insert(MIXED, 990102, null, true);
      const plain = await db.st37Wells(member(), place, 10);
      expect(plain.wells.map((w) => w.uwi)).toEqual([OWN]);
      expect(plain.wells[0]).not.toHaveProperty('nearParcel');
      expect(plain).not.toHaveProperty('near');

      await admin`
        insert into petro.st37_loads (id, source_url, source_date, loaded_at, west, south, east,
          north, wells, formation, circles, near_wells)
        overriding system value
        values (${LOAD}, 'https://static.aer.ca/x', '2026-12-03', '2026-12-04T06:00:00Z',
                -119, 59, -117, 60, 1, 'example_near_play', 2, 3)`;
      await admin`
        insert into petro.st37_circles (load_id, longitude, latitude, km)
        values (${LOAD}, -117.5, 59.951, 10.05), (${LOAD}, -116.5, 59.951, 10.05)`;
      const found = await db.st37NearWells(member(), place, 10);
      expect(found.wells.map((w) => [w.uwi, w.formation, w.nearParcel, w.pools])).toEqual([
        [OWN, 'example_near_play', true, null],
        [NEAR, null, true, null],
        [MIXED, null, true, ['EXAMPLE A', 'EXAMPLE B']],
      ]);
      // The circle in the box alone, of the load whose date its wells have.
      expect(found.near).toEqual({
        loadedAt: '2026-12-04T06:00:00.000Z',
        sourceDate: '2026-12-03',
        circles: [{ at: [-117.5, 59.951], km: 10.05 }],
      });
      // No rectangle's load is brought back by a well of no play, and only the play's own is counted.
      const play = found.loads.find((l) => l.formation === 'example_near_play');
      expect(play?.totals).toEqual({ producing: 1 });
      expect(found.loads.map((l) => l.id)).toEqual(
        (await db.st37Wells(member(), place, 10)).loads.map((l) => l.id),
      );
      // Of whatever loads the tests run beside this one hold then; none is null.
      expect(found.productionFrom ?? '2022-01').toMatch(/^\d{4}-\d{2}$/);
      // One more than the limit says the box holds more.
      expect((await db.st37NearWells(member(), place, 1)).wells).toHaveLength(2);

      // Circles, none of them here: not loaded here, which is not the same as no circle at all.
      const away = await db.st37NearWells(member(), { ...place, south: 59.96 }, 10);
      expect(away.near?.circles).toEqual([]);
    } finally {
      await clear();
      await admin.end();
      await db.close();
    }
  });
});
