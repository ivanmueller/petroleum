import postgres from 'postgres';
import { describe, expect, it } from 'vitest';

import { postgresPetroleum } from './petroleum-db';

// Integration test (F-278): facilities read as the real `petro_api` role against the real
// migration. The rows are written as the database's owner, as the manual load does. Made-up
// facilities only, with IDs no AER facility has (ABZZ…).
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

describe('facilities as petro_api', () => {
  it('reads every facility and the latest load', async () => {
    const admin = postgres(ADMIN, { max: 1 });
    const db = postgresPetroleum(PETRO_URL);
    let load: string | undefined;
    const clean = async () => {
      await admin`delete from petro.facilities where facility_id like 'ABZZ%'`;
      if (load) await admin`delete from petro.facility_loads where id = ${load}`;
    };
    try {
      await clean();
      await admin`
        insert into petro.facilities
          (facility_id, name, operator_code, operator, sub_code, sub_type, licence_number,
           licence_type, licensee_code, licensee, status, location_source, longitude, latitude)
        values
          ('ABZZ9999901', 'EXAMPLE BATTERY', 'A0X1', 'Example Energy Ltd.', 311,
           'Crude Oil Single-Well Battery', '6422', 'F', 'A0X1', 'Example Energy Ltd.', 'Active',
           'Facility Licence', -119.95, 59.95),
          ('ABZZ9999902', null, null, null, null, null, null, null, null, null, null, null,
           -119.94, 59.94),
          ('ABZZ9999903', null, null, null, 351, null, null, null, null, null, 'Suspended', null,
           -119.93, 59.93),
          ('ABZZ9999904', null, null, null, 371, null, null, null, null, null, 'Active', null,
           -119.92, 59.92),
          ('ABZZ9999905', 'EXAMPLE GAS PLANT', null, null, 401, null, null, null, null, null,
           'Active', null, -119.91, 59.91),
          ('ABZZ9999906', null, null, null, 402, null, null, null, null, null, 'Suspended', null,
           -119.91, 59.91)`;
      const [row] = await admin<{ id: string }[]>`
        insert into petro.facility_loads (source_url, file_date, west, south, east, north, facilities)
        values ('https://static.aer.ca/prd/data/codes/ST102-SHP.zip', '2026-11-02',
                -120, 59.9, -119.9, 60, 2)
        returning id::text as id`;
      load = row?.id;

      const { load: latest, rows } = await db.facilities(member());
      expect(latest).toMatchObject({
        fileDate: '2026-11-02',
        area: { west: -120, south: 59.9, east: -119.9, north: 60 },
        facilities: 2,
      });
      const ours = rows.filter((r) => r.facility_id.startsWith('ABZZ'));
      expect(ours).toEqual([
        {
          facility_id: 'ABZZ9999901',
          name: 'EXAMPLE BATTERY',
          operator_code: 'A0X1',
          operator: 'Example Energy Ltd.',
          sub_code: 311,
          sub_type: 'Crude Oil Single-Well Battery',
          licence_number: '6422',
          licence_type: 'F',
          licensee_code: 'A0X1',
          licensee: 'Example Energy Ltd.',
          status: 'Active',
          location_source: 'Facility Licence',
          longitude: '-119.950000',
          latitude: '59.950000',
        },
        expect.objectContaining({ facility_id: 'ABZZ9999902', name: null, sub_code: null }),
        expect.objectContaining({ facility_id: 'ABZZ9999903', status: 'Suspended' }),
        expect.objectContaining({ facility_id: 'ABZZ9999904', sub_code: 371 }),
        expect.objectContaining({ facility_id: 'ABZZ9999905', sub_code: 401 }),
        expect.objectContaining({ facility_id: 'ABZZ9999906', status: 'Suspended' }),
      ]);

      // The active batteries alone: not one suspended, nor a test battery (F-542).
      const producing = await db.producingSites(member());
      expect(producing.load).toEqual(latest);
      expect(producing.rows.filter((r) => Number(r.latitude) > 59.9)).toEqual([
        { sub_code: 311, longitude: '-119.950000', latitude: '59.950000' },
      ]);

      // In a box, named: its edges are in it, what lies past them is not (F-550-3).
      const box = { west: -119.95, south: 59.9, east: -119.9, north: 60 };
      const near = await db.producingSitesIn(member(), box);
      expect(near.load).toEqual(latest);
      expect(near.rows).toEqual([
        {
          facility_id: 'ABZZ9999901',
          name: 'EXAMPLE BATTERY',
          operator: 'Example Energy Ltd.',
          sub_code: 311,
          longitude: '-119.950000',
          latitude: '59.950000',
        },
        // The active gas plant with them, not the one suspended (F-552-5).
        expect.objectContaining({ facility_id: 'ABZZ9999905', name: 'EXAMPLE GAS PLANT' }),
      ]);
      const inside = { west: -119.94, south: 59.92, east: -119.9, north: 60 };
      expect((await db.producingSitesIn(member(), inside)).rows).toEqual([]);
    } finally {
      await clean();
      await admin.end();
      await db.close();
    }
  });
});
