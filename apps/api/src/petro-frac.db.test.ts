import postgres from 'postgres';
import { describe, expect, it } from 'vitest';

import { postgresPetroleum } from './petroleum-db';

// Integration test (F-288): the frac data read as the real `petro_api` role against the real
// migration. The rows are written as the database's owner, as the load does. Made-up wells only,
// under a licence no real well has: every row written here is removed after.
const PETRO_URL = process.env.PETROLEUM_TEST_DATABASE_URL;
const ADMIN_URL = process.env.API_TEST_ADMIN_DATABASE_URL;
if (!PETRO_URL || !ADMIN_URL) {
  throw new Error('Set PETROLEUM_TEST_DATABASE_URL and API_TEST_ADMIN_DATABASE_URL.');
}
// One database holds both schemas now (F-313): the oil and gas tables are in the same one.
const ADMIN = ADMIN_URL;
const LICENCE = 'ZZTEST1';

const member = () => ({
  userId: crypto.randomUUID(),
  organizationId: crypto.randomUUID(),
  role: 'viewer',
  requestId: crypto.randomUUID(),
});

describe('frac data as petro_api', () => {
  it("reads one licence's well events, as written, and the latest load", async () => {
    const admin = postgres(ADMIN, { max: 1 });
    const db = postgresPetroleum(PETRO_URL);
    let load: string | undefined;
    const clean = async () => {
      await admin`delete from petro.frac_wells where licence_number = ${LICENCE}`;
      if (load) await admin`delete from petro.frac_loads where id = ${load}`;
    };
    try {
      await clean();
      await admin`
        insert into petro.frac_wells (uwi, licence_number, first_frac_date, last_frac_date, fracs,
          stages, water_m3, water_unknown_reports, proppant_t, upgrade_hint_t, refrac_proppant_t,
          max_tvd_m, suspect)
        values
          ('00/16-36-099-27W6/2', ${LICENCE}, '2013-01-02', '2014-02-03', 2, 20, 1000.5, 0,
           2000.25, 100, 50, 2500.5, false),
          ('00/16-36-099-27W6/0', ${LICENCE}, '2013-01-02', '2013-01-02', 1, null, 0, null, 0, 0,
           0, null, false),
          ('00/16-36-099-27W6/3', ${LICENCE}, '2013-01-02', '2013-01-05', 3, 9, null, 2, 10, 0,
           0, null, false)`;
      const [row] = await admin<{ id: string }[]>`
        insert into petro.frac_loads (source_url, source_date, wells, skipped)
        values ('https://static.aer.ca/prd/x.csv', '2013-02-01', 3, 0)
        returning id::text as id`;
      load = row?.id;

      const { load: latest, rows } = await db.fracOfLicence(member(), LICENCE);
      expect(latest).toMatchObject({ sourceDate: '2013-02-01', wells: 3 });
      expect(rows).toEqual([
        {
          uwi: '00/16-36-099-27W6/0',
          first_frac_date: '2013-01-02',
          last_frac_date: '2013-01-02',
          fracs: 1,
          stages: null,
          // Loaded before F-333: no count.
          water_m3: '0.000',
          water_unknown_reports: null,
          proppant_t: '0.000',
          upgrade_hint_t: '0.000',
          refrac_proppant_t: '0.000',
          proppant_unknown_components: null,
          refrac_unknown_components: null,
          max_tvd_m: null,
          suspect: false,
        },
        {
          uwi: '00/16-36-099-27W6/2',
          first_frac_date: '2013-01-02',
          last_frac_date: '2014-02-03',
          fracs: 2,
          stages: 20,
          water_m3: '1000.500',
          water_unknown_reports: 0,
          proppant_t: '2000.250',
          upgrade_hint_t: '100.000',
          refrac_proppant_t: '50.000',
          proppant_unknown_components: null,
          refrac_unknown_components: null,
          max_tvd_m: '2500.50',
          suspect: false,
        },
        {
          uwi: '00/16-36-099-27W6/3',
          first_frac_date: '2013-01-02',
          last_frac_date: '2013-01-05',
          fracs: 3,
          stages: 9,
          water_m3: null,
          water_unknown_reports: 2,
          proppant_t: '10.000',
          upgrade_hint_t: '0.000',
          refrac_proppant_t: '0.000',
          proppant_unknown_components: null,
          refrac_unknown_components: null,
          max_tvd_m: null,
          suspect: false,
        },
      ]);
    } finally {
      await clean();
      await admin.end();
      await db.close();
    }
  });

  it('never pairs a load with the rows of another, when a load commits during a read (F-333-D1-02)', async () => {
    const admin = postgres(ADMIN, { max: 2 });
    const db = postgresPetroleum(PETRO_URL);
    const loads: string[] = [];
    const well = (water: number) => admin`
      insert into petro.frac_wells (uwi, licence_number, first_frac_date, last_frac_date, fracs,
        water_m3, water_unknown_reports, proppant_t, upgrade_hint_t, refrac_proppant_t, suspect)
      values ('00/16-36-099-27W6/0', ${LICENCE}, '2013-01-02', '2013-01-02', 1, ${water}, 0, 5,
        0, 0, false)`;
    const recordLoad = async (q: postgres.Sql | postgres.ReservedSql, date: string) => {
      const [row] = await q<{ id: string }[]>`
        insert into petro.frac_loads (source_url, source_date, wells, skipped)
        values ('https://static.aer.ca/prd/x.csv', ${date}, 1, 0) returning id::text as id`;
      if (row) loads.push(row.id);
    };
    const loader = await admin.reserve();
    try {
      await admin`delete from petro.frac_wells where licence_number = ${LICENCE}`;
      // The load below empties the whole table, as the loader does: only on a database with no
      // other frac rows, such as CI's fresh one (F-333-R2-02).
      const [others] = await admin<{ n: number }[]>`
        select count(*)::int as n from petro.frac_wells where licence_number <> ${LICENCE}`;
      if ((others?.n ?? 0) > 0) {
        throw new Error('petro.frac_wells holds other rows: run this test on a fresh database.');
      }
      await well(100);
      await recordLoad(admin, '2013-02-01');

      // A load as the loader writes it: the table replaced whole, then the load recorded.
      await loader`begin`;
      await loader`truncate petro.frac_wells`;
      await loader`
        insert into petro.frac_wells (uwi, licence_number, first_frac_date, last_frac_date,
          fracs, water_m3, water_unknown_reports, proppant_t, upgrade_hint_t, refrac_proppant_t,
          suspect)
        values ('00/16-36-099-27W6/0', ${LICENCE}, '2013-01-02', '2013-01-02', 1, 200, 0, 5, 0,
          0, false)`;
      await recordLoad(loader, '2013-03-01');

      // The read starts while the load is open, and waits for it.
      const reading = db.fracOfLicence(member(), LICENCE);
      // Only once the read is seen waiting for the load's lock on the wells is the load
      // committed; if it is never seen, the test fails rather than test nothing (F-333-R2-01).
      let overlapped = false;
      for (let i = 0; i < 250 && !overlapped; i++) {
        const [waiting] = await admin<{ n: number }[]>`
          select count(*)::int as n from pg_locks l join pg_stat_activity a using (pid)
          where not l.granted and l.relation = 'petro.frac_wells'::regclass
            and a.usename = 'petro_api'`;
        overlapped = (waiting?.n ?? 0) > 0;
        if (!overlapped) await new Promise((resolve) => setTimeout(resolve, 20));
      }
      if (!overlapped) {
        await loader`rollback`;
        throw new Error('The read never waited for the load: the overlap was not tested.');
      }
      await loader`commit`;
      const { load, rows } = await reading;
      // The new load and its rows, together: never the old load with no rows.
      expect(load?.sourceDate).toBe('2013-03-01');
      expect(rows.map((r) => r.water_m3)).toEqual(['200.000']);
    } finally {
      loader.release();
      await admin`delete from petro.frac_wells where licence_number = ${LICENCE}`;
      for (const id of loads) await admin`delete from petro.frac_loads where id = ${id}`;
      await admin.end();
      await db.close();
    }
  });
});
