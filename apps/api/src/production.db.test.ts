import { ST37_FORMATIONS } from '@grain/domain';
import postgres from 'postgres';
import { describe, expect, it } from 'vitest';

import { postgresPetroleum } from './petroleum-db';

// Integration test (F-252 step 3; F-331): monthly production read as the real `petro_api` role
// against the real migration. The rows are written as the database's owner, as the manual load
// does. Synthetic wells and volumes only, in months no load reaches.
//
// Production and its loads can never be changed or deleted (F-331): each run writes wells of its
// own, named afresh, with loads of its own, and leaves them. The ST37 wells are removed as before.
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

// A made-up first pair of characters, letters only (never Petrinex's), for this run alone.
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const pick = () => LETTERS.charAt(Math.floor(Math.random() * LETTERS.length));
const TAG = `${pick()}${pick()}`;
const [ONE, TWO, THREE, FOUR, FIVE, SIX] = [
  `${TAG}/01-01-126-01W6/0`,
  `${TAG}/02-01-126-01W6/2`,
  `${TAG}/04-01-126-01W6/0`,
  `${TAG}/05-01-126-01W6/0`,
  `${TAG}/06-01-126-01W6/0`,
  `${TAG}/07-01-126-01W6/0`,
];
const UWIS = [ONE, TWO, THREE, FOUR, FIVE, SIX];
// Its own name: the ST37 test counts the wells of `example_play` at the same time.
const PLAY = 'example_play_production';
const SOURCE = 'https://www.petrinex.gov.ab.ca/publicdata/API/Files/AB/Vol/';

describe('monthly production as petro_api', () => {
  it("reads each month's latest version of a well, and of one play's wells by month", async () => {
    const admin = postgres(ADMIN, { max: 1 });
    const db = postgresPetroleum(PETRO_URL);
    try {
      await admin`delete from petro.st37_wells where uwi in ${admin(UWIS)}`;
      // Both wells belong to a play of their own; a third well's production to no play.
      await admin`
        insert into petro.st37_wells (uwi, licence_number, status_class, formation,
          surface_longitude, surface_latitude, bottom_longitude, bottom_latitude)
        values (${ONE}, '0999001', 'producing', ${PLAY}, -119.9, 59.95, -119.91, 59.95),
               (${TWO}, '0999002', 'producing', ${PLAY}, -119.9, 59.96, -119.91, 59.96),
               (${FOUR}, '0999004', 'producing', ${PLAY}, -119.9, 59.97, -119.91, 59.97)`;
      // The first load reads January and February.
      const [first] = await admin<{ id: string }[]>`
        insert into petro.production_loads (source_url, formation, first_month, last_month, files, wells, well_months)
        values (${SOURCE}, ${PLAY}, '1990-01-01', '1990-02-01', 2, 3, 5) returning id`;
      await admin`
        insert into petro.well_production (uwi, month, oil_m3, gas_e3m3, water_m3, condensate_m3, hours, load_id)
        values
          (${ONE}, '1990-02-01', 280, 110.125, null, 12.5, 600, ${first?.id ?? null}),
          (${ONE}, '1990-01-01', 310.5, 120.25, 80, null, 744, ${first?.id ?? null}),
          (${TWO}, '1990-01-01', 100.25, null, 20, null, null, ${first?.id ?? null}),
          (${TWO}, '1990-02-01', 7, null, null, null, null, ${first?.id ?? null}),
          (${THREE}, '1990-01-01', 999, 999, 999, 999, 1, ${first?.id ?? null})`;
      await admin`
        insert into petro.production_load_wells (load_id, uwi)
        values (${first?.id ?? null}, ${ONE}), (${first?.id ?? null}, ${TWO}), (${first?.id ?? null}, ${THREE})`;
      // The second reads February and March: one February revised, the other gone from the file,
      // March new. January is not read again, and stays. It
      // also looks, for the first time, for FOUR, a well of the play the first load did not.
      const [second] = await admin<{ id: string }[]>`
        insert into petro.production_loads (source_url, formation, first_month, last_month, files, wells, well_months, versions_added, withdrawn)
        values (${SOURCE}, ${PLAY}, '1990-02-01', '1990-03-01', 2, 1, 2, 2, 1) returning id`;
      await admin`
        insert into petro.production_load_wells (load_id, uwi)
        values (${second?.id ?? null}, ${ONE}), (${second?.id ?? null}, ${TWO}), (${second?.id ?? null}, ${FOUR})`;
      await admin`
        insert into petro.well_production (uwi, month, oil_m3, gas_e3m3, water_m3, condensate_m3, hours, load_id, state)
        values
          (${ONE}, '1990-02-01', 285, 110.125, null, 12.5, 600, ${second?.id ?? null}, 'read'),
          (${ONE}, '1990-03-01', 50, null, null, null, 300, ${second?.id ?? null}, 'read'),
          (${TWO}, '1990-02-01', null, null, null, null, null, ${second?.id ?? null}, 'left_file')`;

      const well = await db.wellProduction(member(), ONE);
      expect(well.months).toEqual([
        { month: '1990-01', oil: 310.5, gas: 120.25, water: 80, condensate: null, hours: 744 },
        { month: '1990-02', oil: 285, gas: 110.125, water: null, condensate: 12.5, hours: 600 },
        { month: '1990-03', oil: 50, gas: null, water: null, condensate: null, hours: 300 },
      ]);
      // ONE was looked for by both loads: known from January.
      expect(well.load).toMatchObject({ firstMonth: '1990-01', lastMonth: '1990-03' });
      // FOUR was first looked for in February.
      expect((await db.wellProduction(member(), FOUR)).load).toMatchObject({
        firstMonth: '1990-02',
        lastMonth: '1990-03',
      });
      // A well no load looked for has no known history: the months are null.
      expect((await db.wellProduction(member(), `${TAG}/09-01-126-01W6/0`)).load).toMatchObject({
        firstMonth: null,
        lastMonth: null,
      });
      // F-331-R4-01: THREE's January was kept from the first load, which did look for it; a figure
      // kept from before F-331 (here SIX, whose load recorded no wells) is still read, its
      // history not known.
      const [old] = await admin<{ id: string }[]>`
        insert into petro.production_loads (source_url, formation, first_month, last_month, files, wells, well_months)
        values (${SOURCE}, ${PLAY}, '1989-01-01', '1989-12-01', 12, 1, 1) returning id`;
      await admin`
        insert into petro.well_production (uwi, month, oil_m3, load_id)
        values (${SIX}, '1989-06-01', 12.5, ${old?.id ?? null})`;
      const kept = await db.wellProduction(member(), SIX);
      expect(kept.months).toEqual([
        { month: '1989-06', oil: 12.5, gas: null, water: null, condensate: null, hours: null },
      ]);
      expect(kept.load).toMatchObject({ firstMonth: null, lastMonth: null });
      expect(kept.load?.loadedAt).toEqual(expect.any(String));
      expect((await db.wellProduction(member(), `${TAG}/03-01-126-01W6/0`)).months).toEqual([]);

      const formation = await db.formationProduction(member(), PLAY);
      const ours = formation.months.filter((m) => m.month.startsWith('1990-'));
      // The play's history is known from February, the first month every well of it was looked
      // for; January, outside it, is not given (F-331's round-3 observation, F-338-2).
      expect(formation.load).toMatchObject({ firstMonth: '1990-02', lastMonth: '1990-03' });
      expect(ours).toEqual([
        { month: '1990-02', oil: 285, gas: 110.125, water: null, condensate: 12.5, wells: 1 },
        { month: '1990-03', oil: 50, gas: null, water: null, condensate: null, wells: 1 },
      ]);

      expect((await db.formationProduction(member(), 'another_play')).months).toEqual([]);

      // F-331-R2-02: a well of the play that no load has looked for yet makes its history not
      // known at all, rather than the other wells' total shown as the play's.
      await admin`
        insert into petro.st37_wells (uwi, licence_number, status_class, formation,
          surface_longitude, surface_latitude, bottom_longitude, bottom_latitude)
        values (${FIVE}, '0999005', 'producing', ${PLAY}, -119.9, 59.98, -119.91, 59.98)`;
      expect((await db.formationProduction(member(), PLAY)).load).toMatchObject({
        firstMonth: null,
        lastMonth: null,
      });

      // Without a member the rows are not read at all.
      const nobody = { ...member(), role: 'stranger' };
      expect((await db.wellProduction(nobody, ONE)).months).toEqual([]);
    } finally {
      await admin`delete from petro.st37_wells where uwi in ${admin(UWIS)}`;
      await admin.end();
      await db.close();
    }
  });

  // F-338: a well's month whose line could not be read is not known: never in `months`, listed in
  // `notRead`; a play's month is not known when any of its wells' is; the newest load is named.
  it('leaves out a month not read, lists it, and names the newest load', async () => {
    const admin = postgres(ADMIN, { max: 1 });
    const db = postgresPetroleum(PETRO_URL);
    const NR_PLAY = 'example_play_not_read';
    const [A, B] = [`${TAG}/11-01-126-01W6/0`, `${TAG}/12-01-126-01W6/0`];
    try {
      await admin`delete from petro.st37_wells where uwi in ${admin([A, B])}`;
      await admin`
        insert into petro.st37_wells (uwi, licence_number, status_class, formation,
          surface_longitude, surface_latitude, bottom_longitude, bottom_latitude)
        values (${A}, '0999011', 'producing', ${NR_PLAY}, -119.9, 59.91, -119.91, 59.91),
               (${B}, '0999012', 'producing', ${NR_PLAY}, -119.9, 59.92, -119.91, 59.92)`;
      // F-338-R1-01: enough loads that the second below, the newest, would not be last if the
      // numbers were sorted as text (an earlier load's number, as text, sorts after its own: 9
      // after 10), so the test fails if the newest is found by the text.
      for (;;) {
        const [top] = await admin<{ max: string; text: string }[]>`
          select coalesce(max(id), 0)::text as max, coalesce(max(id::text), '') as text
          from petro.production_loads`;
        if (String(Number(top?.max ?? '0') + 2) < (top?.text ?? '')) break;
        await admin`
          insert into petro.production_loads (source_url, formation, first_month, last_month, files, wells, well_months)
          values (${SOURCE}, ${NR_PLAY}, '1980-01-01', '1980-01-01', 1, 0, 0)`;
      }
      const [first] = await admin<{ id: string }[]>`
        insert into petro.production_loads (source_url, formation, first_month, last_month, files, wells, well_months, versions_added, withdrawn, not_read)
        values (${SOURCE}, ${NR_PLAY}, '1991-01-01', '1991-02-01', 2, 2, 4, 4, 0, 0) returning id`;
      await admin`
        insert into petro.production_load_wells (load_id, uwi)
        values (${first?.id ?? null}, ${A}), (${first?.id ?? null}, ${B})`;
      await admin`
        insert into petro.well_production (uwi, month, oil_m3, hours, load_id)
        values (${A}, '1991-01-01', 10, 700, ${first?.id ?? null}),
               (${A}, '1991-02-01', 11, 700, ${first?.id ?? null}),
               (${B}, '1991-01-01', 20, 700, ${first?.id ?? null}),
               (${B}, '1991-02-01', 21, 700, ${first?.id ?? null})`;
      // The second load cannot read A's February: its older figure is not shown.
      const [second] = await admin<{ id: string }[]>`
        insert into petro.production_loads (source_url, formation, first_month, last_month, files, wells, well_months, versions_added, withdrawn, not_read)
        values (${SOURCE}, ${NR_PLAY}, '1991-01-01', '1991-02-01', 2, 2, 3, 0, 0, 1) returning id`;
      await admin`
        insert into petro.production_load_wells (load_id, uwi)
        values (${second?.id ?? null}, ${A}), (${second?.id ?? null}, ${B})`;
      await admin`
        insert into petro.well_production (uwi, month, load_id, state)
        values (${A}, '1991-02-01', ${second?.id ?? null}, 'not_read')`;

      const well = await db.wellProduction(member(), A);
      expect(well.months.map((m) => m.month)).toEqual(['1991-01']);
      expect(well.notRead).toEqual(['1991-02']);
      // The history is still known over the window: the month is known to be not known.
      expect(well.load).toMatchObject({ firstMonth: '1991-01', lastMonth: '1991-02' });
      const [newest] = await admin<{ id: string }[]>`
        select max(id)::text as id from petro.production_loads`;
      expect(well.load?.revision).toBe(newest?.id);
      expect(newest?.id).toBe(second?.id);
      expect((await db.wellProduction(member(), B)).notRead).toEqual([]);

      const play = await db.formationProduction(member(), NR_PLAY);
      // February has no total: one of the play's wells could not be read.
      expect(play.months).toEqual([
        { month: '1991-01', oil: 30, gas: null, water: null, condensate: null, wells: 2 },
      ]);
      expect(play.notRead).toEqual(['1991-02']);
      expect(play.load?.revision).toBe(newest?.id);

      const listed = await db.productionNotRead(member());
      expect(listed.load).toMatchObject({ revision: newest?.id, notRead: 1 });
      expect(listed.total).toBeGreaterThanOrEqual(1);
      expect(listed.items.length).toBeLessThanOrEqual(100);
      // Newest month first, then by UWI.
      const byMonthThenUwi = [...listed.items].sort((x, y) =>
        x.month === y.month ? (x.uwi < y.uwi ? -1 : 1) : x.month < y.month ? 1 : -1,
      );
      expect(listed.items).toEqual(byMonthThenUwi);
      if (listed.total <= 100) expect(listed.items).toContainEqual({ uwi: A, month: '1991-02' });

      // Read again by a third load: no longer not read, its new figure shown.
      const [third] = await admin<{ id: string }[]>`
        insert into petro.production_loads (source_url, formation, first_month, last_month, files, wells, well_months, versions_added, withdrawn, not_read)
        values (${SOURCE}, ${NR_PLAY}, '1991-01-01', '1991-02-01', 2, 2, 4, 1, 0, 0) returning id`;
      await admin`
        insert into petro.well_production (uwi, month, oil_m3, hours, load_id)
        values (${A}, '1991-02-01', 12, 700, ${third?.id ?? null})`;
      const again = await db.wellProduction(member(), A);
      expect(again.notRead).toEqual([]);
      expect(again.months.map((m) => `${m.month}=${String(m.oil)}`)).toEqual([
        '1991-01=10',
        '1991-02=12',
      ]);
      expect((await db.formationProduction(member(), NR_PLAY)).notRead).toEqual([]);

      // Without a member nothing is read.
      const nobody = { ...member(), role: 'stranger' };
      expect((await db.productionNotRead(nobody)).items).toEqual([]);
      expect((await db.wellProduction(nobody, A)).notRead).toEqual([]);
    } finally {
      await admin`delete from petro.st37_wells where uwi in ${admin([A, B])}`;
      await admin.end();
      await db.close();
    }
  });
  it("gives a play's totals only inside the months all its wells are known for", async () => {
    // F-331's round-3 observation: outside the play's known history one of its wells was not
    // looked for, so a month's total there would be partial.
    const admin = postgres(ADMIN, { max: 1 });
    const db = postgresPetroleum(PETRO_URL);
    const WINDOW_PLAY = 'example_play_window';
    const [C, D] = [`${TAG}/13-01-126-01W6/0`, `${TAG}/14-01-126-01W6/0`];
    try {
      await admin`delete from petro.st37_wells where uwi in ${admin([C, D])}`;
      await admin`
        insert into petro.st37_wells (uwi, licence_number, status_class, formation,
          surface_longitude, surface_latitude, bottom_longitude, bottom_latitude)
        values (${C}, '0999013', 'producing', ${WINDOW_PLAY}, -119.9, 59.93, -119.91, 59.93),
               (${D}, '0999014', 'producing', ${WINDOW_PLAY}, -119.9, 59.94, -119.91, 59.94)`;
      // The first load looks for C alone, January to March; the second for both, from February.
      const [first] = await admin<{ id: string }[]>`
        insert into petro.production_loads (source_url, formation, first_month, last_month, files, wells, well_months, versions_added, withdrawn, not_read)
        values (${SOURCE}, ${WINDOW_PLAY}, '1992-01-01', '1992-03-01', 3, 1, 3, 3, 0, 0) returning id`;
      await admin`
        insert into petro.production_load_wells (load_id, uwi) values (${first?.id ?? null}, ${C})`;
      await admin`
        insert into petro.well_production (uwi, month, oil_m3, hours, load_id)
        values (${C}, '1992-01-01', 10, 700, ${first?.id ?? null}),
               (${C}, '1992-02-01', 10, 700, ${first?.id ?? null}),
               (${C}, '1992-03-01', 10, 700, ${first?.id ?? null})`;
      const [second] = await admin<{ id: string }[]>`
        insert into petro.production_loads (source_url, formation, first_month, last_month, files, wells, well_months, versions_added, withdrawn, not_read)
        values (${SOURCE}, ${WINDOW_PLAY}, '1992-02-01', '1992-03-01', 2, 2, 2, 2, 0, 0) returning id`;
      await admin`
        insert into petro.production_load_wells (load_id, uwi)
        values (${second?.id ?? null}, ${C}), (${second?.id ?? null}, ${D})`;
      await admin`
        insert into petro.well_production (uwi, month, oil_m3, hours, load_id)
        values (${D}, '1992-02-01', 5, 700, ${second?.id ?? null}),
               (${D}, '1992-03-01', 5, 700, ${second?.id ?? null})`;

      const play = await db.formationProduction(member(), WINDOW_PLAY);
      expect(play.load).toMatchObject({ firstMonth: '1992-02', lastMonth: '1992-03' });
      // January has C alone, D not looked for: not given.
      expect(play.months.map((m) => `${m.month}=${String(m.oil)}/${String(m.wells)}`)).toEqual([
        '1992-02=15/2',
        '1992-03=15/2',
      ]);
    } finally {
      await admin`delete from petro.st37_wells where uwi in ${admin([C, D])}`;
      await admin.end();
      await db.close();
    }
  });

  // F-558-8: many wells in one answer, each the same as its own; and a play by month on production.
  it('gives each well of a list its own answer, in the order asked', async () => {
    const admin = postgres(ADMIN, { max: 1 });
    const db = postgresPetroleum(PETRO_URL);
    const [A, B, NONE] = ['21', '22', '23'].map((n) => `${TAG}/${n}-01-126-01W6/0`) as [
      string,
      string,
      string,
    ];
    try {
      // B was first looked for by the second load; A's February could not be read by it, and B's
      // March left the file.
      const load = async (first: string, last: string) => {
        const [row] = await admin<{ id: string }[]>`
          insert into petro.production_loads (source_url, formation, first_month, last_month, files, wells, well_months)
          values (${SOURCE}, 'example_play_list', ${first}, ${last}, 2, 2, 2) returning id`;
        return row?.id ?? null;
      };
      const one = await load('1993-01-01', '1993-03-01');
      const two = await load('1993-02-01', '1993-04-01');
      await admin`insert into petro.production_load_wells (load_id, uwi)
        values (${one}, ${A}), (${two}, ${A}), (${two}, ${B})`;
      await admin`
        insert into petro.well_production (uwi, month, oil_m3, hours, load_id, state)
        values (${A}, '1993-01-01', 10.5, 700, ${one}, 'read'),
               (${A}, '1993-02-01', 11, 700, ${one}, 'read'),
               (${A}, '1993-02-01', null, null, ${two}, 'not_read'),
               (${A}, '1993-04-01', 13, null, ${two}, 'read'),
               (${B}, '1993-03-01', 21, 700, ${one}, 'read'),
               (${B}, '1993-03-01', null, null, ${two}, 'left_file'),
               (${B}, '1993-04-01', 22, 700, ${two}, 'read')`;
      const asked = [B, NONE, A];
      const { revision, wells } = await db.wellsProduction(member(), asked);
      expect(wells.map((w) => w.uwi)).toEqual(asked);
      expect(revision).toBe(two);
      for (const { uwi, ...rest } of wells)
        expect(rest).toEqual(await db.wellProduction(member(), uwi));
      expect(wells[0]?.load).toMatchObject({ firstMonth: '1993-02', lastMonth: '1993-04' });
      expect(wells[0]?.months.map((m) => m.month)).toEqual(['1993-04']);
      expect(wells[1]).toMatchObject({ months: [], load: { firstMonth: null } });
      expect(wells[2]?.months.map((m) => m.month)).toEqual(['1993-01', '1993-04']);
      expect(wells[2]?.notRead).toEqual(['1993-02']);

      // Without a member no row is read.
      const nobody = { ...member(), role: 'stranger' };
      const refused = await db.wellsProduction(nobody, asked);
      expect(refused.wells.flatMap((w) => [...w.months, ...w.notRead])).toEqual([]);
    } finally {
      await admin.end();
      await db.close();
    }
  });

  it('works out a play’s middle well by month on production, and counts every well left out', async () => {
    const admin = postgres(ADMIN, { max: 1 });
    const db = postgresPetroleum(PETRO_URL);
    const play = ST37_FORMATIONS.duvernay;
    if (!play) throw new Error('no such play');
    const uwi = (n: number) => `${TAG}/${String(n)}-02-126-01W6/0`;
    const FIELD = 990_558;
    const all = Array.from({ length: 13 }, (_, i) => uwi(31 + i));
    try {
      await admin`delete from petro.st37_wells where uwi in ${admin(all)}`;
      // The wells loaded already, if any, stay as they are: the test reads what it adds.
      const before = await db.playMonths(member(), play);
      if (before === 'too-many') throw new Error('too many');
      expect(before.oil.wells).toBe(0);
      await admin`insert into petro.fields (field_code, name) values (${FIELD}, 'EXAMPLE 558')
        on conflict do nothing`;
      await admin`insert into petro.pools (field_code, pool_code, name)
        values (${FIELD}, 558001, 'DUVERNAY EXAMPLE'), (${FIELD}, 999660, 'COMMINGLED POOL 001'),
               (${FIELD}, 558002, 'DUVERNAY-MAJEAU LAKE FM EXAMPLE')
        on conflict do nothing`;
      const well = (
        n: number,
        extra: { spud?: string | null; pool?: number; fluid?: string; type?: string; cls?: string },
      ) => admin`
        insert into petro.st37_wells (uwi, licence_number, status_class, status_fluid, status_type,
          formation, field_code, pool_code, spud_date,
          surface_longitude, surface_latitude, bottom_longitude, bottom_latitude)
        values (${uwi(n)}, ${`0999${String(n)}`}, ${extra.cls ?? 'producing'},
          ${extra.fluid ?? 'Crude oil'}, ${extra.type ?? null}, 'duvernay', ${FIELD},
          ${extra.pool ?? 728001}, ${extra.spud === undefined ? '1994-01-15' : extra.spud},
          -119.9, 59.95, -119.91, 59.95)`;
      await well(31, {});
      await well(32, {});
      // By its pool's name, its code outside the play's own.
      await well(33, { pool: 558001 });
      // One in the play's pools, but loaded only for lying near a parcel on sale: not listed (F-569-4).
      await well(43, {});
      await admin`update petro.st37_wells set formation = null, near_parcel = true
        where uwi = ${uwi(43)}`;
      // Left out, and counted: spudded before any month loaded, on no day given, one month not read
      // before its start, no production, and a gas well.
      await well(34, { spud: '1950-01-01' });
      await well(35, { spud: null });
      await well(36, {});
      await well(37, {});
      await well(38, { spud: '1950-01-01', fluid: 'Gas' });
      // Not the play's producing wells: a commingled pool, a service well, one shut in.
      await well(39, { pool: 999660 });
      await well(40, { type: 'Injection' });
      // A pool whose name spans the Duvernay and the zones under it (F-558-8-R1-02).
      await well(42, { pool: 558002 });
      await well(41, { cls: 'suspended' });
      const [load] = await admin<{ id: string }[]>`
        insert into petro.production_loads (source_url, formation, first_month, last_month, files, wells, well_months)
        values (${SOURCE}, 'duvernay', '1994-01-01', '1994-05-01', 5, 11, 11) returning id`;
      const id = load?.id ?? null;
      await admin`insert into petro.production_load_wells (load_id, uwi)
        select ${id}, u from unnest(string_to_array(${all.join(',')}, ',')) as u`;
      const made = (n: number, month: string, volume: number | null, state = 'read') => admin`
        insert into petro.well_production (uwi, month, oil_m3, load_id, state)
        values (${uwi(n)}, ${month}, ${volume}, ${id}, ${state})`;
      // March has 31 days, April 30, May 31: 10, 20 and 30 a day, then 8, 16 and 24, then two wells.
      await made(31, '1994-03-01', 310);
      await made(31, '1994-04-01', 240);
      await made(31, '1994-05-01', 31);
      await made(32, '1994-03-01', 620);
      await made(32, '1994-04-01', 480);
      await made(32, '1994-05-01', 31);
      // Starts a month later than the others: its first month is its own.
      await made(33, '1994-04-01', 900);
      await made(33, '1994-05-01', 744);
      await made(34, '1994-03-01', 99_999);
      await made(36, '1994-02-01', null, 'not_read');
      await made(36, '1994-03-01', 99_999);
      await made(40, '1994-03-01', 99_999);

      const found = await db.playMonths(member(), play);
      if (found === 'too-many') throw new Error('too many');
      expect(found.load?.revision).toBe(id);
      expect(found.oil).toEqual({
        wells: 3,
        left: before.oil.left + 4,
        months: [
          { wells: 3, middle: 20 },
          { wells: 3, middle: 16 },
        ],
      });
      expect(found.gas).toEqual({ wells: 0, left: before.gas.left + 1, months: [] });

      // The limit counts a well's month once, whatever its versions (F-558-8-R1-03): 10 months of
      // the play's wells spudded in time, one of them revised by a second load.
      const [again] = await admin<{ id: string }[]>`
        insert into petro.production_loads (source_url, formation, first_month, last_month, files, wells, well_months)
        values (${SOURCE}, 'duvernay', '1994-01-01', '1994-05-01', 5, 11, 1) returning id`;
      await admin`insert into petro.well_production (uwi, month, oil_m3, load_id)
        values (${uwi(31)}, '1994-03-01', 310, ${again?.id ?? null})`;
      expect(await db.playMonths(member(), play, 9)).toBe('too-many');
      expect(await db.playMonths(member(), play, 10)).not.toBe('too-many');

      // Without a member no well is counted.
      const nobody = await db.playMonths({ ...member(), role: 'stranger' }, play);
      expect(nobody).toMatchObject({ oil: { wells: 0, left: 0 }, gas: { wells: 0, left: 0 } });
    } finally {
      await admin`delete from petro.st37_wells where uwi in ${admin(all)}`;
      await admin`delete from petro.fields where field_code = ${FIELD}`;
      await admin.end();
      await db.close();
    }
  });
});
