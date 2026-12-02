// Tests of scripts/load-land.js (F-241): the rows fetch writes become one transaction that
// replaces the copy under the size guard. Made-up land only; the fetch itself asks the
// province's services and is tried by hand.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { MALFORMED, ask, readLayer, refusalOf, writeLayer } from './load-land.js';

// What a loader workflow hands every write (F-323-2): the applied migrations' fingerprint.
process.env.PETRO_MIGRATIONS_APPLIED = 'a'.repeat(32);

const SCRIPT = fileURLToPath(new URL('./load-land.js', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'load-land-'));
after(() => {
  rmSync(dir, { recursive: true, force: true });
});

const run = (...args) =>
  spawnSync(process.execPath, ['--experimental-strip-types', SCRIPT, ...args], {
    encoding: 'utf8',
  });

const place = {
  bounds: [-116.1, 54, -116, 54.1],
  shape: [
    [
      [
        [-116.1, 54],
        [-116, 54],
        [-116, 54.1],
        [-116.1, 54],
      ],
    ],
  ],
};
const agreement = {
  rights: 'png',
  agreementType: '002',
  agreementNumber: '924',
  tract: '00',
  mineralType: 'NG',
  agreementGroup: 'LEASE',
  status: 'ACTIVE',
  vintage: null,
  holder: 'EXAMPLE "ENERGY" LTD.',
  parties: "EXAMPLE ENERGY LTD. 100%'); drop table x; --",
  zone: 'PNG TO BASE EXAMPLE',
  originalAreaHa: 256,
  areaHa: 256,
  termDate: '2020-02-17',
  continuationDate: null,
  expiryText: 'INDEFINITE',
  ...place,
};
const offset = {
  offsetType: 'AAY',
  offsetNumber: '2050843E02',
  tract: '00',
  holder: 'EXAMPLE ENERGY LTD.',
  expiryDate: '2027-05-08',
  zone: null,
  ...place,
};
const freehold = {
  landKey: 501032312,
  substances: 'ALL MINERALS EXCEPT GOLD,SILVER',
  nationalPark: null,
  reserveNumber: null,
  reserveName: null,
  ...place,
};

function files(into, rows) {
  const lines = (list) => list.map((r) => `${JSON.stringify(r)}\n`).join('');
  writeFileSync(join(into, 'png_agreements.ndjson'), lines(rows.png ?? [agreement]));
  writeFileSync(join(into, 'oil_sands_agreements.ndjson'), lines(rows.oilSands ?? []));
  writeFileSync(join(into, 'offset_notices.ndjson'), lines(rows.offsets ?? [offset]));
  writeFileSync(join(into, 'freehold.ndjson'), lines(rows.freehold ?? [freehold]));
}

describe('load-land.js', () => {
  test('sql: one transaction that replaces the copy, records the loads and checks the size', () => {
    files(dir, {});
    const out = run('sql', dir, '-117', '53', '-115', '55', '1000');
    assert.equal(out.status, 0, out.stderr);
    const sql = out.stdout;
    assert.match(
      sql,
      /^\\set ON_ERROR_STOP on\nbegin isolation level read committed;\nset local lock_timeout = '10min';\nselect pg_advisory_xact_lock\(732303230325\);\nselect pg_advisory_xact_lock_shared\(732303230323\);\ndo \$\$ begin if [^\n]+ is distinct from 'a{32}' then raise exception [^\n]+ end \$\$;/,
    );
    assert.match(sql, /truncate petro\.land_agreements;\ncopy petro\.land_agreements \(rights,/);
    assert.match(sql, /truncate petro\.land_offsets;\ncopy petro\.land_offsets/);
    assert.match(sql, /truncate petro\.land_freehold;\ncopy petro\.land_freehold/);
    // Quotes are doubled, so a holder's or party's text stays one value of the row.
    assert.ok(
      sql.includes('"EXAMPLE ""ENERGY"" LTD.","EXAMPLE ENERGY LTD. 100%\'); drop table x; --"'),
    );
    // The box is written as the database reads it: the north-east corner, then the south-west;
    // the shape as whole numbers, without the closing point, one ring needing no counts (F-310).
    assert.ok(
      sql.includes(
        '"(-116,54.1),(-116.1,54)","{-11610000,5400000,-11600000,5400000,-11600000,5410000}","{}"',
      ),
    );
    assert.doesNotMatch(sql, /, shape\)/);
    assert.match(
      sql,
      /values \('png_agreements', 'https:\/\/geospatial\.alberta\.ca\/titan\/rest\/services\/energy\/mineral_agreement\/MapServer\/8', -117, 53, -115, 55, 1\);/,
    );
    assert.match(sql, /values \('oil_sands_agreements', [^\n]+, 0\);/);
    // The old copies' size is taken before each is emptied and left out of the guard: their
    // files are freed only at the commit (F-310).
    for (const table of ['land_agreements', 'land_offsets', 'land_freehold']) {
      assert.ok(
        sql.includes(
          `pg_total_relation_size('petro.${table}'))::text, true);\ntruncate petro.${table};`,
        ),
        table,
      );
    }
    assert.match(
      sql,
      /pg_database_size\(current_database\(\)\) - coalesce\(nullif\(current_setting\('petro\.load_freed', true\), ''\), '0'\)::bigint \+ 1000 > 471859200/,
    );
    assert.ok(sql.indexOf('Size guard') < sql.indexOf('commit;'));
  });

  test('sql: without the offset notices file, the stored ones are kept and the rest loads', () => {
    const noOffsets = mkdtempSync(join(dir, 'no-offsets-'));
    files(noOffsets, {});
    rmSync(join(noOffsets, 'offset_notices.ndjson'));
    const out = run('sql', noOffsets, '-117', '53', '-115', '55', '1000');
    assert.equal(out.status, 0, out.stderr);
    const sql = out.stdout;
    assert.match(sql, /truncate petro\.land_agreements;/);
    assert.match(sql, /truncate petro\.land_freehold;/);
    // Neither emptied nor refilled; the closing summary still counts them.
    assert.doesNotMatch(sql, /(truncate|copy) petro\.land_offsets/);
    assert.doesNotMatch(sql, /'offset_notices'/);
    assert.match(sql, /values \('freehold', /);
    assert.match(sql, /Size guard/);
    assert.match(out.stderr, /offset_notices: not read this time; the stored copy is kept/);
  });

  test('sql: any other missing file loads nothing', () => {
    for (const name of ['png_agreements', 'oil_sands_agreements', 'freehold']) {
      const missing = mkdtempSync(join(dir, `no-${name}-`));
      files(missing, {});
      rmSync(join(missing, `${name}.ndjson`));
      const out = run('sql', missing, '-117', '53', '-115', '55', '0');
      assert.equal(out.status, 2, name);
      assert.equal(out.stdout, '');
    }
  });

  test('sql: a row in another form loads nothing', () => {
    const bad = mkdtempSync(join(dir, 'bad-'));
    files(bad, { freehold: [{ ...freehold, bounds: [-116.1, 54, -116, '54.1); drop table x'] }] });
    const out = run('sql', bad, '-117', '53', '-115', '55', '0');
    assert.equal(out.status, 2);
    assert.equal(out.stdout, '');
    assert.doesNotMatch(out.stderr, /drop table/);
    files(bad, { png: [{ ...agreement, agreementNumber: "1'; x" }] });
    assert.equal(run('sql', bad, '-117', '53', '-115', '55', '0').status, 2);
  });

  test('sql: no agreements, an area outside Alberta or a size that is no number load nothing', () => {
    const empty = mkdtempSync(join(dir, 'empty-'));
    files(empty, { png: [] });
    assert.equal(run('sql', empty, '-117', '53', '-115', '55', '0').status, 2);
    assert.equal(run('sql', dir, '-130', '53', '-115', '55', '0').status, 2);
    assert.equal(run('sql', dir, '-115', '53', '-117', '55', '0').status, 2);
    assert.equal(run('sql', dir, '-117', '53', '-115', '55', '1; drop').status, 2);
  });

  test('fetch: an unknown layer or a bad area asks nothing', () => {
    assert.equal(run('fetch', 'coal', '-117', '53', '-115', '55', join(dir, 'x')).status, 2);
    assert.equal(run('fetch', 'freehold', 'west', '53', '-115', '55', join(dir, 'x')).status, 2);
  });
});

// F-365-3: every shape of the province's answer is read, and the answer is as long as the
// service's own count, or the load is refused, named by position and reason only. Made-up shapes.
describe('fetch: a shape not read, or an answer cut short, loads nothing (F-365-3)', () => {
  const ring = [
    [-116.1, 54],
    [-116, 54],
    [-116, 54.1],
    [-116.1, 54],
  ];
  const shape = { geometry: { type: 'Polygon', coordinates: [ring] }, properties: {} };
  // A made-up service: `counts` are what it counts, asked in turn; each page is the next
  // `size` of `items` from the offset asked.
  const service = ({ counts, items, size = 1000, sent = [] }) => ({
    count: () => Promise.resolve(counts.length > 1 ? counts.shift() : counts[0]),
    page: (offset) => {
      sent.push(offset);
      return Promise.resolve(items.slice(offset, offset + size));
    },
  });
  const none = () => Promise.resolve();
  const many = (n) => Array.from({ length: n }, () => shape);

  test('a whole answer is read from where each page ended, to an empty page', async () => {
    const sent = [];
    // A service that sends 500 a page, fewer than asked: read on, not taken for the last page.
    const result = await readLayer(
      'freehold',
      service({ counts: [1200], items: many(1200), size: 500, sent }),
      none,
    );
    assert.equal(result.rows.length, 1200);
    assert.deepEqual(sent, [0, 500, 1000, 1200]);
    assert.equal(refusalOf('freehold', result), null);
    const empty = await readLayer('freehold', service({ counts: [0], items: [] }), none);
    assert.equal(refusalOf('freehold', empty), null);
  });

  test('an answer shorter or longer than the count is refused (D1-01)', async () => {
    const short = await readLayer('freehold', service({ counts: [1500], items: many(1400) }), none);
    assert.match(
      refusalOf('freehold', short) ?? '',
      /^freehold: the service counted 1500 shapes and sent 1400\. Nothing was written\.$/,
    );
    const long = await readLayer('freehold', service({ counts: [999], items: many(1000) }), none);
    assert.match(refusalOf('freehold', long) ?? '', /counted 999 shapes and sent 1000/);
  });

  test('a shape added after the count, on a page boundary, is not lost (R1-01)', async () => {
    // Counted 2,000; 2,001 by the time pages are read; the last page holds the one more.
    const sent = [];
    const result = await readLayer(
      'freehold',
      service({ counts: [2000, 2001], items: many(2001), sent }),
      none,
    );
    assert.deepEqual(sent, [0, 1000, 2000, 2001]);
    assert.match(refusalOf('freehold', result) ?? '', /counted 2000 shapes and sent 2001/);
    // Read as counted, yet counted differently after: refused too.
    const changed = await readLayer(
      'freehold',
      service({ counts: [1000, 1001], items: many(1000) }),
      none,
    );
    assert.match(
      refusalOf('freehold', changed) ?? '',
      /counted 1000 shapes \(then 1001\) and sent 1000/,
    );
  });

  test('an answer that is neither an error nor what was asked is refused (R1-02)', async () => {
    const bad = (count, page) => ({
      count: () => Promise.resolve(count),
      page: () => Promise.resolve(page),
    });
    for (const s of [bad(MALFORMED, []), bad(2, MALFORMED)]) {
      const result = await readLayer('offset_notices', s, none);
      assert.match(
        refusalOf('offset_notices', result) ?? '',
        /^offset_notices: the service sent an answer that is neither an error nor what was asked\. Nothing was written\.$/,
      );
    }
  });

  test('a malformed answer is not hidden by a later failure; a valid retry recovers (R2-01)', async () => {
    const real = globalThis.fetch;
    const answers = (list) => {
      globalThis.fetch = () => {
        const next = list.shift();
        return next instanceof Error
          ? Promise.reject(next)
          : Promise.resolve(new globalThis.Response(next.body, { status: next.status }));
      };
    };
    const layer = { url: 'https://example.test/MapServer/1' };
    const valid = (a) => Array.isArray(a?.features);
    const wait = () => Promise.resolve();
    try {
      answers([
        { status: 200, body: '{}' },
        { status: 500, body: '' },
        new Error('down'),
        new Error('down'),
      ]);
      assert.equal(await ask(layer, '', valid, wait), MALFORMED);
      answers([
        { status: 200, body: 'not json' },
        new Error('down'),
        new Error('down'),
        new Error('down'),
      ]);
      assert.equal(await ask(layer, '', valid, wait), MALFORMED);
      answers([
        { status: 200, body: '{}' },
        { status: 200, body: '{"features":[]}' },
      ]);
      assert.deepEqual(await ask(layer, '', valid, wait), { features: [] });
      // A service that reports its own error, or is down every time, did not answer.
      answers([
        { status: 200, body: '{"error":{"code":500}}' },
        new Error('down'),
        { status: 502, body: '' },
        new Error('down'),
      ]);
      await assert.rejects(ask(layer, '', valid, wait), /down/);
    } finally {
      globalThis.fetch = real;
    }
  });

  test('a refused shape stands when the service then stops answering (R2-02)', async () => {
    let counts = 0;
    const result = await readLayer(
      'offset_notices',
      {
        count: () => {
          counts += 1;
          return counts === 1 ? Promise.resolve(1) : Promise.reject(new Error('down'));
        },
        page: (offset) => Promise.resolve(offset === 0 ? [null] : []),
      },
      none,
    );
    assert.match(refusalOf('offset_notices', result) ?? '', /record 1 \(shape\)/);
    const stopped = await readLayer(
      'offset_notices',
      {
        count: () => Promise.resolve(1001),
        page: (offset) =>
          offset === 0 ? Promise.resolve([null, ...many(999)]) : Promise.reject(new Error('down')),
      },
      none,
    );
    assert.match(refusalOf('offset_notices', stopped) ?? '', /record 1 \(shape\)/);
  });

  test('a short read stands when the closing count then fails (the Codex bot on #88)', async () => {
    let counts = 0;
    const result = await readLayer(
      'freehold',
      {
        count: () => {
          counts += 1;
          return counts === 1 ? Promise.resolve(2) : Promise.reject(new Error('down'));
        },
        page: (offset) => Promise.resolve(offset === 0 ? many(1) : []),
      },
      none,
    );
    assert.equal(counts, 1);
    assert.match(refusalOf('freehold', result) ?? '', /counted 2 shapes and sent 1/);
  });

  test('a shape not read is named by its position in the whole answer and why', async () => {
    const secret = { geometry: null, properties: { LandKey: 424242, IndianReserveName: 'SECRET' } };
    const result = await readLayer(
      'freehold',
      service({ counts: [1003], items: [...many(1001), secret, null] }),
      none,
    );
    const words = refusalOf('freehold', result) ?? '';
    assert.match(
      words,
      /^freehold: 2 shape\(s\) cannot be read \(shape: 2\): record 1002 \(shape\); record 1003 \(shape\)\. Nothing was written\.$/,
    );
    assert.doesNotMatch(words, /424242|SECRET/);
    const lots = await readLayer(
      'freehold',
      service({ counts: [25], items: Array.from({ length: 25 }, () => null) }),
      none,
    );
    assert.match(refusalOf('freehold', lots) ?? '', /record 20 \(shape\), and 5 more\./);
  });

  test('a refused offset answer leaves its mark and no file, so the sql step loads nothing (R1-02)', async () => {
    const marked = mkdtempSync(join(dir, 'marked-'));
    files(marked, {});
    const out = join(marked, 'offset_notices.ndjson');
    rmSync(out);
    const result = await readLayer(
      'offset_notices',
      { count: () => Promise.resolve(MALFORMED), page: () => Promise.resolve([]) },
      none,
    );
    assert.equal(writeLayer('offset_notices', result, out), false);
    assert.ok(!existsSync(out));
    assert.match(readFileSync(`${out}.refused`, 'utf8'), /neither an error nor what was asked/);
    const sql = run('sql', marked, '-117', '53', '-115', '55', '0');
    assert.equal(sql.status, 2);
    assert.equal(sql.stdout, '');
  });

  test('sql: a layer whose fetch refused its answer loads nothing, offset notices too (D1-02)', () => {
    for (const name of ['offset_notices', 'freehold']) {
      const marked = mkdtempSync(join(dir, `refused-${name}-`));
      files(marked, {});
      if (name === 'offset_notices') rmSync(join(marked, 'offset_notices.ndjson'));
      writeFileSync(join(marked, `${name}.ndjson.refused`), 'counts only\n');
      const out = run('sql', marked, '-117', '53', '-115', '55', '0');
      assert.equal(out.status, 2, name);
      assert.equal(out.stdout, '');
      assert.match(out.stderr, new RegExp(`${name}: its fetch refused the province's answer`));
    }
  });
});
