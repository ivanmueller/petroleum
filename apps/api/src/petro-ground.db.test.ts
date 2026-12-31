import postgres from 'postgres';
import { describe, expect, it } from 'vitest';

import { squareSpan } from './petro-ground';
import { postgresPetroleum } from './petroleum-db';

// Integration test (F-557-5): the ground read as the real `petro_api` role against the real
// migration. The rows are written as the database's owner, as the manual load does. Made-up places
// only, in Alberta's far north-west corner, where no parcel is.
const PETRO_URL = process.env.PETROLEUM_TEST_DATABASE_URL;
const ADMIN = process.env.API_TEST_ADMIN_DATABASE_URL;
if (!PETRO_URL || !ADMIN) {
  throw new Error('Set PETROLEUM_TEST_DATABASE_URL and API_TEST_ADMIN_DATABASE_URL.');
}
const member = () => ({
  userId: crypto.randomUUID(),
  organizationId: crypto.randomUUID(),
  role: 'viewer',
  requestId: crypto.randomUUID(),
});
const CORNER = { west: -119.99, south: 59.9, east: -119.9, north: 59.99 };
const FAR = { west: -119.5, south: 59.4, east: -119.4, north: 59.5 };

describe('the ground as petro_api', () => {
  it('reads what touches a box, and the pictures of its squares', async () => {
    const admin = postgres(ADMIN, { max: 1 });
    const db = postgresPetroleum(PETRO_URL);
    const span = squareSpan(CORNER);
    let load: string | undefined;
    const clean = async () => {
      await admin`delete from petro.ground_squares where x = ${span.west} and y = ${span.north}`;
      await admin`delete from petro.ground_roads where seen = '1990-01-01'`;
      await admin`delete from petro.ground_sites where seen = '1990-01-01'`;
      await admin`delete from petro.reserves where code = 'ZZ001'`;
      if (load) await admin`delete from petro.ground_loads where id = ${load}`;
    };
    try {
      await clean();
      const [row] = await admin<{ id: string }[]>`
        insert into petro.ground_loads (parcels, wells_date) values (2, '1990-01-02')
        returning id::text as id`;
      load = row?.id;
      await admin`insert into petro.ground_squares values
        (${span.west}, ${span.north}, '1990-01-01', 0.75, decode(repeat('ff', 200), 'hex'))`;
      await admin`insert into petro.ground_roads (source, kind, seen, bounds, path) values
        ('map', 'gravel', '1990-01-01', box(point(-119.95, 59.95), point(-119.94, 59.96)),
         '{-11995000,5995000,-11994000,5996000}'),
        ('picture', null, '1990-01-01', box(point(-119.95, 59.95), point(-119.94, 59.96)),
         '{-11995000,5995000,-11994000,5996000}')`;
      await admin`insert into petro.ground_sites (seen, at, bounds, hectares, wells) values
        ('1990-01-01', point(-119.95, 59.95), box(point(-119.951, 59.949), point(-119.949, 59.951)), 1.4, 2)`;
      await admin`insert into petro.reserves (code, name, nation, bounds, path) values
        ('ZZ001', 'Example Reserve', 'Example Nation', box(point(-119.5, 59.4), point(-119.4, 59.5)),
         '{-11950000,5940000,-11940000,5940000,-11940000,5950000}')`;

      const found = await db.ground(member(), CORNER, span, FAR, 100);
      expect(found.load).toMatchObject({ parcels: 2, wellsDate: '1990-01-02' });
      expect(found.squares).toContainEqual({
        ...{ x: span.west, y: span.north, seen: '1990-01-01', read_share: 0.75 },
      });
      // Those the picture shows come first, so a crowded map never leaves them out.
      expect(found.roads.map((r) => r.source)).toEqual(['picture', 'map']);
      expect(found.sites).toEqual([
        { seen: '1990-01-01', lon: -119.95, lat: 59.95, hectares: 1.4, wells: 2 },
      ]);
      expect(found.reserves.map((r) => r.code)).toContain('ZZ001');

      const elsewhere = await db.ground(member(), FAR, squareSpan(FAR), CORNER, 100);
      expect([elsewhere.roads, elsewhere.sites, elsewhere.reserves]).toEqual([[], [], []]);

      const [picture] = await db.groundPictures(member(), span);
      expect(picture).toMatchObject({ x: span.west, y: span.north, seen: '1990-01-01' });
      expect(atob(picture?.jpeg ?? '')).toHaveLength(200);
    } finally {
      await clean();
      await admin.end();
      await db.close();
    }
  });
});
