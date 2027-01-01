import postgres from 'postgres';
import { describe, expect, it } from 'vitest';

import { postgresPetroleum } from './petroleum-db';

// Integration test (F-285; F-332): the royalty prices read as the real `petro_api` role against
// the real migration. The rows are written as the database's owner, as the load does. Made-up
// prices only, in a month long before any the province publishes for (1994 on).
//
// Prices and their loads can never be changed or deleted (F-332): each run writes a series of its
// own, named afresh, with loads of its own, and leaves them.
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

// A made-up series of this run alone.
const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
const pick = () => LETTERS.charAt(Math.floor(Math.random() * LETTERS.length));
const SERIES = `test_series_${pick()}${pick()}${pick()}${pick()}${pick()}${pick()}`;

describe('prices as petro_api', () => {
  it("reads each month's latest version, a kept month with when it was last read, and the latest load", async () => {
    const admin = postgres(ADMIN, { max: 1 });
    const db = postgresPetroleum(PETRO_URL);
    try {
      // The first load reads January and February.
      const [first] = await admin<{ id: string; loaded_at: Date }[]>`
        insert into petro.price_loads (prices, first_month, last_month, unread, versions_added, revised, kept)
        values (2, '1994-01-01', '1994-02-01', '{}', 2, 0, 0)
        returning id::text as id, loaded_at`;
      await admin`
        insert into petro.reference_prices (series, month, price, unit, source_url, load_id) values
          (${SERIES}, '1994-02-01', 0.5, '$/m3', 'https://www.alberta.ca/example', ${first?.id ?? null}),
          (${SERIES}, '1994-01-01', 123.45, '$/m3', 'https://open.alberta.ca/example.pdf', ${first?.id ?? null})`;
      // The second revises January and cannot read February, which keeps its price.
      const [second] = await admin<{ id: string }[]>`
        insert into petro.price_loads (prices, first_month, last_month, unread, versions_added, revised, kept)
        values (1, '1994-01-01', '1994-01-01', '{https://open.alberta.ca/x.pdf}', 1, 1, 1)
        returning id::text as id`;
      await admin`
        insert into petro.reference_prices (series, month, price, unit, source_url, load_id) values
          (${SERIES}, '1994-01-01', 123.5, '$/m3', 'https://open.alberta.ca/example.pdf', ${second?.id ?? null})`;
      await admin`
        insert into petro.price_load_kept (load_id, series, month, last_read_load_id)
        values (${second?.id ?? null}, ${SERIES}, '1994-02-01', ${first?.id ?? null})`;

      // F-351: the second load could not read March's sheet; F-355: April's only version withdrawn.
      const scan = `https://open.alberta.ca/${SERIES}-1994-03.pdf`;
      await admin`
        insert into petro.price_load_unread (load_id, url, kind, first_month, last_month, reason) values
          (${second?.id ?? null}, ${scan}, 'sheet', '1994-03-01', '1994-03-01', 'scanned'),
          (${second?.id ?? null}, 'https://open.alberta.ca/elsewhere', 'sheet', null, null, 'unlisted')`;
      await admin`
        insert into petro.reference_prices (series, month, price, unit, source_url, load_id) values
          (${SERIES}, '1994-04-01', 1, '$/m3', 'https://open.alberta.ca/april.pdf', ${first?.id ?? null})`;
      await admin`
        insert into petro.price_withdrawals (series, month, load_id, reason)
        values (${SERIES}, '1994-04-01', ${first?.id ?? null}, 'F-351 test')`;

      const { load: latest, rows, unread, withdrawn } = await db.prices(member());
      // Only files that cover months, each with its load (F-351).
      expect(unread.filter((u) => u.url.includes(SERIES))).toEqual([
        {
          load_id: second?.id,
          url: scan,
          kind: 'sheet',
          first_month: '1994-03',
          last_month: '1994-03',
          reason: 'scanned',
        },
      ]);
      expect(unread.some((u) => u.url === 'https://open.alberta.ca/elsewhere')).toBe(false);
      expect(withdrawn.filter((w) => w.series === SERIES)).toEqual([
        { series: SERIES, month: '1994-04', source_url: 'https://open.alberta.ca/april.pdf' },
      ]);
      expect(latest).toMatchObject({
        // The load's own number (F-332-4).
        id: second?.id,
        prices: 1,
        firstMonth: '1994-01',
        lastMonth: '1994-01',
        unread: 1,
      });
      // Each with the load that last read it (F-351-R1-01).
      expect(rows.filter((r) => r.series === SERIES)).toEqual([
        {
          series: SERIES,
          month: '1994-01',
          price: '123.5000',
          unit: '$/m3',
          source_url: 'https://open.alberta.ca/example.pdf',
          kept_from: null,
          read_by: second?.id,
        },
        {
          series: SERIES,
          month: '1994-02',
          price: '0.5000',
          unit: '$/m3',
          source_url: 'https://www.alberta.ca/example',
          kept_from: first?.loaded_at.toISOString(),
          read_by: first?.id,
        },
      ]);
    } finally {
      await admin.end();
      await db.close();
    }
  });

  it('takes the latest load by its number, not by its text: 10 is later than 9 (F-568)', async () => {
    const admin = postgres(ADMIN, { max: 1 });
    const db = postgresPetroleum(PETRO_URL);
    try {
      // Loads are never deleted, so none is given a number of its own choosing: empty loads are
      // added until the newest is not the greatest as text (the tenth, in a fresh database).
      let newest: string | undefined;
      let greatestAsText: string | undefined;
      do {
        await admin`insert into petro.price_loads (prices) values (0)`;
        const [row] = await admin<{ newest: string; text: string }[]>`
          select max(id)::text as newest, max(id::text collate "C") as text
          from petro.price_loads`;
        newest = row?.newest;
        greatestAsText = row?.text;
      } while (newest === greatestAsText);

      const scan = `https://open.alberta.ca/${SERIES}-order.pdf`;
      for (const id of [greatestAsText ?? null, newest ?? null]) {
        await admin`
          insert into petro.price_load_unread (load_id, url, kind, first_month, last_month, reason)
          values (${id}, ${scan}, 'sheet', '1994-05-01', '1994-05-01', 'scanned')`;
      }

      const { load, unread } = await db.prices(member());
      expect(load?.id).toBe(newest);
      // Newest load first.
      expect(unread.filter((u) => u.url === scan).map((u) => u.load_id)).toEqual([
        newest,
        greatestAsText,
      ]);
    } finally {
      await admin.end();
      await db.close();
    }
  });
});
