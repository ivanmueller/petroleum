import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Database } from './db';
import { createApp } from './index';
import { PRICES_SCHEMA_VERSION, pricesAnswer } from './petro-prices';
import type { PriceDbRow, UnreadDbRow } from './petro-prices-db';
import type { PetroleumFactory } from './petroleum-db';
import { ENV, fakeDatabase, mockAuthServer, USER_ID, VALID_TOKEN } from './testing/helpers';
import { fakePetroleum } from './testing/petroleum';

// The prices route (F-285): Alberta's royalty prices by month, membership first, in one answer
// the browser keeps. Made-up prices only.

let db = fakeDatabase();
let petroleum = fakePetroleum();
const openDatabase = vi.fn<(url: string) => Database>(() => db);
const openPetroleum = vi.fn<PetroleumFactory>(() => petroleum);
const app = createApp(openDatabase, { petroleum: openPetroleum, petroleumReadyCacheMs: 0 });

const WITH_PETROLEUM = {
  ...ENV,
  PETROLEUM_DATABASE_URL: 'postgresql://petro_api.ref:secret@db.example.test:5432/postgres',
};
const AUTH = { Authorization: `Bearer ${VALID_TOKEN}` };
const GAS = 'https://www.alberta.ca/alberta-natural-gas-reference-price';
const LETTER = 'https://inform.energy.gov.ab.ca/Documents/Published/IL-2030-43.pdf';

const row = (over: Partial<PriceDbRow>): PriceDbRow => ({
  series: 'gas_reference',
  month: '2030-01',
  price: '1.1100',
  unit: '$/GJ',
  source_url: GAS,
  kept_from: null,
  ...over,
});
const LOAD = {
  id: '12',
  loadedAt: '2030-02-01T15:30:00.000Z',
  prices: 3,
  firstMonth: '2030-01',
  lastMonth: '2031-01',
  unread: 1,
};

beforeEach(() => {
  mockAuthServer(Response.json({ id: USER_ID, email: 'adam@example.test' }));
  petroleum.schemaVersion.mockResolvedValue(PRICES_SCHEMA_VERSION);
});

afterEach(() => {
  vi.unstubAllGlobals();
  db = fakeDatabase();
  petroleum = fakePetroleum();
  openPetroleum.mockClear();
});

describe('pricesAnswer', () => {
  it('names, for a price kept from an earlier load, when that load ran, and for no other (F-332)', () => {
    const answer = pricesAnswer(LOAD, [
      row({ month: '2030-01' }),
      row({ month: '2030-02', price: '2.2200', kept_from: '2030-01-01T15:30:00.000Z' }),
    ]);
    expect(answer.series[0]?.points).toEqual([
      ['2030-01', '1.1100', 0],
      ['2030-02', '2.2200', 0, '2030-01-01T15:30:00.000Z'],
    ]);
  });

  it('lists the series in their own order, each month in order, each source once', () => {
    const answer = pricesAnswer(LOAD, [
      row({
        series: 'oil_light_par',
        month: '2031-01',
        price: '0.0000',
        unit: '$/m3',
        source_url: LETTER,
      }),
      row({ month: '2030-02', price: '2.2200' }),
      row({}),
    ]);
    expect(answer.sources).toEqual([LETTER, GAS]);
    expect(answer.series).toEqual([
      {
        key: 'gas_reference',
        name: 'Gas reference price',
        unit: '$/GJ',
        points: [
          ['2030-01', '1.1100', 1],
          ['2030-02', '2.2200', 1],
        ],
        gaps: [],
      },
      {
        key: 'oil_light_par',
        name: 'Light oil par price',
        unit: '$/m3',
        points: [['2031-01', '0.0000', 0]],
        gaps: [],
      },
    ]);
  });

  describe('labels a month with no price (F-351)', () => {
    const SHEET = 'https://open.alberta.ca/dataset/x/resource/y/download/sheet-2030-02.pdf';
    const SCAN = 'https://open.alberta.ca/dataset/x/resource/y/download/sheet-2030-03.pdf';
    const propane = (month: string, kept: string | null = null) =>
      row({
        series: 'propane_reference',
        month,
        unit: '$/m3',
        source_url: SHEET,
        kept_from: kept,
      });
    const oil = (month: string) =>
      row({ series: 'oil_light_par', month, unit: '$/m3', source_url: LETTER });
    const unread = (
      over: Partial<UnreadDbRow> & Pick<UnreadDbRow, 'first_month'>,
    ): UnreadDbRow => ({
      load_id: '12',
      url: SCAN,
      kind: 'sheet',
      last_month: over.first_month,
      reason: 'scanned',
      ...over,
    });
    const gapsOf = (answer: ReturnType<typeof pricesAnswer>, key: string) =>
      (answer.series.find((s) => s.key === key)?.gaps ?? []).map(
        ([month, label, at]) => `${month} ${label} ${String(answer.sources[at])}`,
      );

    it('a scan, any other cause as not read, and a month with no record as none published', () => {
      const answer = pricesAnswer(LOAD, [row({}), propane('2030-01'), propane('2030-05')], {
        unread: [
          unread({ first_month: '2030-03' }),
          unread({ first_month: '2030-04', url: SHEET, reason: 'not-fetched' }),
        ],
        withdrawn: [],
      });
      expect(gapsOf(answer, 'propane_reference')).toEqual([
        `2030-03 scanned ${SCAN}`,
        `2030-04 not-read ${SHEET}`,
      ]);
      // The gas archive is never unread; another kind of file says nothing of a sheet's months.
      expect(gapsOf(answer, 'gas_reference')).toEqual([]);
    });

    it('withdrawn before anything else, with the withdrawn version’s address', () => {
      const answer = pricesAnswer(LOAD, [propane('2030-01'), propane('2030-03')], {
        unread: [unread({ first_month: '2030-02', reason: 'other-month' })],
        withdrawn: [{ series: 'propane_reference', month: '2030-02', source_url: SHEET }],
      });
      expect(gapsOf(answer, 'propane_reference')).toEqual([`2030-02 withdrawn ${SHEET}`]);
    });

    it('a month whose file the latest load read is none published, for a series it lacks', () => {
      const answer = pricesAnswer(
        LOAD,
        [
          propane('2030-01'),
          propane('2030-03'),
          row({ series: 'ethane_par', month: '2030-02', source_url: SHEET }),
        ],
        { unread: [unread({ first_month: '2030-02', load_id: '11' })], withdrawn: [] },
      );
      expect(gapsOf(answer, 'propane_reference')).toEqual([]);
    });

    it('keeps an earlier load’s record when a later listing leaves the file out (F-351-D1-04)', () => {
      const answer = pricesAnswer(
        LOAD,
        [propane('2030-01'), propane('2030-03', '2030-01-01T00:00:00.000Z')],
        {
          unread: [unread({ first_month: '2030-02', load_id: '9' })],
          withdrawn: [],
        },
      );
      expect(gapsOf(answer, 'propane_reference')).toEqual([`2030-02 scanned ${SCAN}`]);
    });

    it('a failure a later load resolved stays resolved when the file is later left out (F-351-R1-01)', () => {
      // Load 9 could not fetch February's sheet; load 10 read it (ethane, no propane); load 12,
      // the latest, did not list it, so ethane is kept, last read by load 10.
      const answer = pricesAnswer(
        LOAD,
        [
          { ...propane('2030-01'), read_by: '12' },
          { ...propane('2030-03'), read_by: '12' },
          {
            ...row({
              series: 'ethane_par',
              month: '2030-02',
              source_url: SHEET,
              kept_from: '2030-01-01T00:00:00.000Z',
            }),
            read_by: '10',
          },
        ],
        {
          unread: [unread({ first_month: '2030-02', load_id: '9', reason: 'not-fetched' })],
          withdrawn: [],
        },
      );
      expect(gapsOf(answer, 'propane_reference')).toEqual([]);
      // Failed again after that read (load 11): not read once more.
      const again = pricesAnswer(
        LOAD,
        [
          { ...propane('2030-01'), read_by: '12' },
          { ...propane('2030-03'), read_by: '12' },
          {
            ...row({
              series: 'ethane_par',
              month: '2030-02',
              source_url: SHEET,
              kept_from: '2030-01-01T00:00:00.000Z',
            }),
            read_by: '10',
          },
        ],
        {
          unread: [unread({ first_month: '2030-02', load_id: '11', reason: 'not-fetched' })],
          withdrawn: [],
        },
      );
      expect(gapsOf(again, 'propane_reference')).toEqual([`2030-02 not-read ${SCAN}`]);
    });

    it('a month’s own sheet read beside another month’s sheet set aside, in one load: none published (F-351-R2-01)', () => {
      const answer = pricesAnswer(
        LOAD,
        [
          { ...propane('2030-01'), read_by: '12' },
          { ...propane('2030-03'), read_by: '12' },
          {
            ...row({ series: 'ethane_par', month: '2030-02', source_url: SHEET }),
            read_by: '12',
          },
        ],
        {
          unread: [
            unread({ first_month: '2030-02', url: `${SCAN}#for-2031-02`, reason: 'other-month' }),
          ],
          withdrawn: [],
        },
      );
      expect(gapsOf(answer, 'propane_reference')).toEqual([]);
    });

    it('takes the newest load’s files for a month; a scan only when all are scans', () => {
      const answer = pricesAnswer(LOAD, [propane('2030-01'), propane('2030-03')], {
        unread: [
          unread({ first_month: '2030-02', load_id: '12' }),
          unread({ first_month: '2030-02', load_id: '12', url: SHEET, reason: 'no-month' }),
          unread({ first_month: '2030-02', load_id: '9', reason: 'not-fetched' }),
        ],
        withdrawn: [],
      });
      expect(gapsOf(answer, 'propane_reference')).toEqual([`2030-02 not-read ${SHEET}`]);
    });

    it('a letter’s months for the oil series only; a year not listed covers its months', () => {
      const answer = pricesAnswer(LOAD, [propane('2030-01'), oil('2030-01')], {
        unread: [
          unread({ first_month: '2030-02', kind: 'letter', url: LETTER, reason: 'not-fetched' }),
          unread({ first_month: '2030-02', last_month: '2030-03', reason: 'not-fetched' }),
        ],
        withdrawn: [],
      });
      expect(gapsOf(answer, 'oil_light_par')).toEqual([`2030-02 not-read ${LETTER}`]);
      // The answer runs to the last month with a gap, past the last price (F-351-D1-01).
      expect(gapsOf(answer, 'propane_reference')).toEqual([
        `2030-02 not-read ${SCAN}`,
        `2030-03 not-read ${SCAN}`,
      ]);
    });
  });

  it('leaves out a series it does not know', () => {
    expect(pricesAnswer(null, [row({ series: 'gold' })]).series).toEqual([]);
  });
});

describe('GET /api/v1/petroleum/prices', () => {
  it('sends a member every price of the latest load, kept until it changes', async () => {
    petroleum.prices.mockResolvedValueOnce({
      load: LOAD,
      rows: [row({})],
      unread: [],
      withdrawn: [],
    });
    const res = await app.request('/api/v1/petroleum/prices', { headers: AUTH }, WITH_PETROLEUM);
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('private, no-cache');
    const tag = res.headers.get('ETag');
    expect(tag).toMatch(/^"[0-9a-f]{32}"$/);
    const body = await res.json<{ load: unknown; series: unknown[] }>();
    expect(body.load).toEqual(LOAD);
    expect(body.series).toHaveLength(1);
    expect(petroleum.prices).toHaveBeenCalledWith({
      userId: USER_ID,
      organizationId: 'org-a',
      role: 'trader',
      requestId: expect.any(String) as string,
    });

    petroleum.prices.mockResolvedValueOnce({
      load: LOAD,
      rows: [row({})],
      unread: [],
      withdrawn: [],
    });
    const again = await app.request(
      '/api/v1/petroleum/prices',
      { headers: { ...AUTH, 'If-None-Match': tag ?? '' } },
      WITH_PETROLEUM,
    );
    expect(again.status).toBe(304);
  });

  it('refuses a person who is not a member, without opening the oil and gas database', async () => {
    db.memberships.mockResolvedValueOnce([]);
    const res = await app.request('/api/v1/petroleum/prices', { headers: AUTH }, WITH_PETROLEUM);
    expect(res.status).toBe(403);
    expect(openPetroleum).not.toHaveBeenCalled();
    expect((await app.request('/api/v1/petroleum/prices', {}, WITH_PETROLEUM)).status).toBe(401);
  });

  it('waits for the migration it needs', async () => {
    petroleum.schemaVersion.mockResolvedValue(18);
    const res = await app.request('/api/v1/petroleum/prices', { headers: AUTH }, WITH_PETROLEUM);
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ error: { code: 'PETROLEUM_NOT_READY' } });
    expect(petroleum.prices).not.toHaveBeenCalled();
  });
});
