// Tests of scripts/load-land-sales.js (F-242): the sale files and the grid's sections become
// one transaction that replaces the copy under the size guard. Made-up parcels, buyers and
// prices only; the downloads ask the province's sites and are tried by hand.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { URLSearchParams, fileURLToPath } from 'node:url';

import {
  fetchSaleFiles,
  fetchSections,
  listingProblem,
  readSectionFeatures,
  saleFileProblem,
} from './load-land-sales.js';

// What a loader workflow hands every write (F-323-2): the applied migrations' fingerprint.
process.env.PETRO_MIGRATIONS_APPLIED = 'a'.repeat(32);

const SCRIPT = fileURLToPath(new URL('./load-land-sales.js', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'load-land-sales-'));
after(() => {
  rmSync(dir, { recursive: true, force: true });
});

const run = (...args) =>
  spawnSync(process.execPath, ['--experimental-strip-types', SCRIPT, ...args], {
    encoding: 'utf8',
  });

const land = (key, portion = '') =>
  `<Land><LandKey>${key}</LandKey><Portion></Portion><MetesBoundsIndicator>${portion}</MetesBoundsIndicator><MetesBounds></MetesBounds></Land>`;
const contract = (no, lands, zone = 'EXAMPLE FM', codes = '', reversion = '') =>
  `<Contract><ContractNo>${no}</ContractNo><Hectares>256</Hectares>${codes}<Tract><LandDescription>${lands}</LandDescription>` +
  `<ZoneDescription><Line><Substance>PETROLEUM AND NATURAL GAS</Substance><Qualifier>IN THE</Qualifier><ZoneName>${zone}</ZoneName>${reversion}</Line></ZoneDescription></Tract></Contract>`;
const notice = (date, contracts) =>
  `<?xml version="1.0"?><PublicOfferingNotice xmlns="http://tempuri.org/PON.xsd"><MineralType>PETROLEUM AND NATURAL GAS</MineralType><SaleDate>${date}</SaleDate>` +
  `<Schedule><ContractType>LEASE</ContractType><Region><Name>PLAINS</Name>${contracts}</Region></Schedule><AddendaAndContacts></AddendaAndContacts></PublicOfferingNotice>`;

const files = join(dir, 'files');
const LISTED = ['20261104PON', '20261104PSR', '20261202PON'];
const result = (no, status = 'NO OFFERS') =>
  `<Parcel><ParcelNumber>${no.slice(1)}</ParcelNumber><ContractFlag>${no[0]}</ContractFlag><Status>${status}</Status><Clients /></Parcel>`;
const results = (date, parcels) =>
  `<ROOT><MineralType>PETROLEUM AND NATURAL GAS<SaleDate>${date.replaceAll('-', '/')}${parcels}</SaleDate></MineralType></ROOT>`;
const sections = join(dir, 'sections.ndjson');
const square = [
  [-116, 54],
  [-115.975, 54],
  [-115.975, 54.0145],
  [-116, 54.0145],
];

function setUp(into, sold = 'EXAMPLE "LAND" LTD.\'); drop table x; --') {
  mkdirSync(into, { recursive: true });
  writeFileSync(
    join(into, '20261104PON.xml'),
    notice(
      '2026-11-04',
      contract(
        'A0001',
        land('51806024'),
        'EXAMPLE FM',
        '<RestrictionCodeApplies>SHA010301</RestrictionCodeApplies><RestrictionCodeApplies>SHA010401</RestrictionCodeApplies>',
        '<DRRZDCode>D00004</DRRZDCode>',
      ) +
        contract('A0002', land('51806024SW', 'P') + land('41203424')) +
        contract('A0003', land('41203424')),
    ),
  );
  writeFileSync(
    join(into, '20261104PSR.xml'),
    '<ROOT><MineralType>PETROLEUM AND NATURAL GAS<SaleDate>2026/11/04' +
      `<Parcel><ParcelNumber>0001</ParcelNumber><ContractFlag>A</ContractFlag><Status>ACCEPTED</Status><Bonus>56888.32</Bonus><DollarPerHectare>222.22</DollarPerHectare><Clients><ClientName>${sold.replaceAll('&', '&amp;')}</ClientName><Percentage>100.0000000</Percentage></Clients></Parcel>` +
      '<Parcel><ParcelNumber>0002</ParcelNumber><ContractFlag>A</ContractFlag><Status>NO OFFERS</Status><Clients /></Parcel>' +
      '</SaleDate></MineralType></ROOT>',
  );
  writeFileSync(
    join(into, '20261202PON.xml'),
    notice('2026-12-02', contract('A0001', land('5180602401'))),
  );
  writeFileSync(join(into, 'notes.txt'), 'not a sale file');
  writeFileSync(join(into, 'listed.json'), JSON.stringify(LISTED));
  writeFileSync(sections, `${JSON.stringify(['5-18-60-24', square])}\n`);
}

describe('load-land-sales.js', () => {
  test("area: the wells' box widened to hold the play's outline, no farther than Alberta", () => {
    const outline = join(dir, 'outline.geojson');
    const ring = (points) => [[...points, points[0]]];
    writeFileSync(
      outline,
      JSON.stringify({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'MultiPolygon',
              coordinates: [
                // Beyond the wells to the west and the north; inside them to the south.
                ring([
                  [-118.123, 53.5],
                  [-116, 53.5],
                  [-116, 55.4561],
                ]),
                // Beyond Alberta to the east: kept to the province's edge.
                ring([
                  [-112, 54],
                  [-109, 54],
                  [-112, 54.5],
                ]),
              ],
            },
          },
        ],
      }),
    );
    const out = run('area', '-117', '53', '-115', '55', outline);
    assert.equal(out.status, 0, out.stderr);
    assert.equal(out.stdout.trim(), '-118.13 53.00 -109.90 55.46');
    // The map's own outline of the Duvernay: wider than the box around its wells on every side.
    const duvernay = fileURLToPath(
      new URL('../apps/web/public/outlines/duvernay.geojson', import.meta.url),
    );
    assert.equal(
      run('area', '-118.75', '51.57', '-112.9', '55.28', duvernay).stdout.trim(),
      '-119.86 51.32 -110.97 56.23',
    );
    // No outline, or one with no points: no area.
    assert.equal(run('area', '-117', '53', '-115', '55', join(dir, 'none.geojson')).status, 2);
    const empty = join(dir, 'empty.geojson');
    writeFileSync(empty, JSON.stringify({ type: 'FeatureCollection', features: [] }));
    assert.equal(run('area', '-117', '53', '-115', '55', empty).status, 2);
    assert.equal(run('area', '-117', '53', '-115', outline).status, 2);
  });

  test('sql: one transaction that replaces the copy, joins the results and checks the size', () => {
    setUp(files);
    const out = run('sql', files, sections, '-117', '53', '-115', '55', '1000');
    assert.equal(out.status, 0, out.stderr);
    const sql = out.stdout;
    assert.match(
      sql,
      /^\\set ON_ERROR_STOP on\nbegin isolation level read committed;\nset local lock_timeout = '10min';\nselect pg_advisory_xact_lock\(732303230325\);\nselect pg_advisory_xact_lock_shared\(732303230323\);\ndo \$\$ begin if [^\n]+ is distinct from 'a{32}' then raise exception [^\n]+ end \$\$;/,
    );
    assert.match(
      sql,
      /truncate petro\.land_sale_parcels;\ncopy petro\.land_sale_parcels \(sale_date,/,
    );
    // The sold parcel: its money as published, its buyer's quotes doubled so it stays one value.
    assert.ok(
      sql.includes(
        '"2026-11-04","A0001","LEASE","PLAINS","256","PETROLEUM AND NATURAL GAS IN THE EXAMPLE FM","51806024","f","ACCEPTED","56888.32","222.22","EXAMPLE ""LAND"" LTD.\'); drop table x; -- 100%","SHA010301 SHA010401","D00004","[""PETROLEUM AND NATURAL GAS IN THE EXAMPLE FM""]","(-115.975,54.0145),(-116,54)"',
      ),
      sql,
    );
    // Part of its land outside the area, and a portion: kept, marked inexact, with no offers.
    // It has no codes: none are written. Its rights tract by tract are, as a list (F-276).
    assert.match(
      sql,
      /"2026-11-04","A0002",[^\n]*"51806024SW 41203424","t","NO OFFERS",,,,,,"\[""PETROLEUM AND NATURAL GAS IN THE [^"]+""\]","\(/,
    );
    // A parcel wholly outside the area is left out; one of a sale not held yet has no result.
    assert.doesNotMatch(sql, /"A0003"/);
    assert.match(sql, /"2026-12-02","A0001",[^\n]*"5180602401","f",,,,,/);
    assert.match(
      sql,
      /values \('https:\/\/content2\.energy\.alberta\.ca\/[^']+', '2026-11-04', '2026-12-02', -117, 53, -115, 55, 2, 3, '\{\}'::jsonb\)\nreturning 'Load ' \|\| id/,
    );
    // The shape as whole numbers, one ring needing no counts (F-310).
    assert.ok(
      sql.includes(
        '"(-115.975,54.0145),(-116,54)","{-11600000,5400000,-11597500,5400000,-11597500,5401450,-11600000,5401450}","{}"',
      ),
    );
    // The old copy's size is taken before it is emptied and left out of the guard: its files
    // are freed only at the commit (F-310).
    assert.match(
      sql,
      /set_config\('petro\.load_freed', pg_total_relation_size\('petro\.land_sale_parcels'\)::text, true\);\ncreate temporary table land_sale_parcels_before [^\n]+\ntruncate petro\.land_sale_parcels;/,
    );
    assert.match(
      sql,
      /pg_database_size\(current_database\(\)\) - current_setting\('petro\.load_freed'\)::bigint \+ 1000 > 471859200/,
    );
    assert.ok(sql.indexOf('Size guard') < sql.indexOf('\ncommit;\n'));
    assert.match(
      out.stderr,
      /2 sales from 2026-11-04 to 2026-12-02, 1 results files; 3 parcels in the area, 1 outside it\./,
    );
  });

  test('sql: the PDF links fetch kept go with the load, only for its sales and in their form', () => {
    const into = join(dir, 'with-documents');
    setUp(into);
    writeFileSync(
      join(into, 'documents.json'),
      JSON.stringify({
        '2026-11-04': {
          notice: '/download/?s=png&id=20261104PON&ft=.pdf',
          results: "/download/?s=png&id=20261104PSR&ft=.pdf'); drop table x; --",
        },
        '2026-12-02': { notice: 'https://example.test/notice.pdf' },
        // A sale not among those read.
        '2020-01-08': { notice: '/download/?s=png&id=20200108PON&ft=.pdf&y=2020' },
      }),
    );
    const out = run('sql', into, sections, '-117', '53', '-115', '55', '1000');
    assert.equal(out.status, 0, out.stderr);
    assert.ok(
      out.stdout.includes(
        `, 2, 3, '{"2026-11-04":{"notice":"/download/?s=png&id=20261104PON&ft=.pdf"}}'::jsonb)\nreturning`,
      ),
      out.stdout,
    );
    assert.doesNotMatch(out.stdout, /example\.test|drop table x; --"|20200108/);
    // A list in another form loads nothing.
    writeFileSync(join(into, 'documents.json'), 'not json');
    const refused = run('sql', into, sections, '-117', '53', '-115', '55', '1000');
    assert.equal(refused.status, 2);
  });

  test('sql: no sale files, no parcel in the area or sections in another form load nothing', () => {
    const empty = join(dir, 'empty');
    mkdirSync(empty);
    assert.equal(run('sql', empty, sections, '-117', '53', '-115', '55', '0').status, 2);
    const elsewhere = join(dir, 'elsewhere.ndjson');
    writeFileSync(elsewhere, `${JSON.stringify(['4-1-1-1', square])}\n`);
    assert.equal(run('sql', files, elsewhere, '-117', '53', '-115', '55', '0').status, 2);
    const bad = join(dir, 'bad.ndjson');
    writeFileSync(bad, `${JSON.stringify(["5-18-60-24'); drop", square])}\n`);
    const refused = run('sql', files, bad, '-117', '53', '-115', '55', '0');
    assert.equal(refused.status, 2);
    assert.equal(refused.stdout, '');
  });

  test('sql: a parcel on a section whose outline was not read refuses the load (F-363)', () => {
    setUp(files);
    // A0002 and A0003 of the sale of 2026-11-04 have land on 4-12-34-24.
    const onIt = join(dir, 'unread-used.ndjson');
    writeFileSync(
      onIt,
      `${JSON.stringify(['5-18-60-24', square])}\n${JSON.stringify(['4-12-34-24', null])}\n`,
    );
    const refused = run('sql', files, onIt, '-117', '53', '-115', '55', '0');
    assert.equal(refused.status, 2);
    assert.equal(refused.stdout, '');
    assert.match(refused.stderr, /^2 parcel\(s\) of 1 sale\(s\) lie on a section .*F-363/m);
    // Counts only: no land key, section or contract in the message (F-363-D1-03).
    assert.doesNotMatch(refused.stderr, /4-12-34-24|41203424|A000/);
    // A section not read that no parcel lies on changes nothing.
    const unused = join(dir, 'unread-unused.ndjson');
    writeFileSync(
      unused,
      `${JSON.stringify(['5-18-60-24', square])}\n${JSON.stringify(['4-1-1-1', null])}\n`,
    );
    const loaded = run('sql', files, unused, '-117', '53', '-115', '55', '0');
    assert.equal(loaded.status, 0, loaded.stderr);
    assert.equal(
      loaded.stdout,
      run('sql', files, sections, '-117', '53', '-115', '55', '0').stdout,
    );
  });

  test('sql: a parcel a part of which, placed and rounded, encloses no area refuses the load (F-363)', () => {
    setUp(files);
    // A section 0.000012 of a degree across: whole, rounded to five decimals, it still encloses
    // an area; a legal subdivision of it, a quarter as wide, rounds to a line.
    const tiny = [
      [-116, 54],
      [-115.999988, 54],
      [-115.999988, 54.000012],
      [-116, 54.000012],
    ];
    const file = join(dir, 'tiny.ndjson');
    writeFileSync(file, `${JSON.stringify(['5-18-60-24', tiny])}\n`);
    const refused = run('sql', files, file, '-117', '53', '-115', '55', '0');
    assert.equal(refused.status, 2);
    assert.equal(refused.stdout, '');
    assert.match(
      refused.stderr,
      /^\d+ parcel\(s\) of \d+ sale\(s\) would be drawn with a part enclosing no area \(F-363\)/m,
    );
  });

  test('sql: a section twice, or a line in another form, loads nothing (F-363)', () => {
    setUp(files);
    for (const lines of [
      [
        ['5-18-60-24', square],
        ['5-18-60-24', square],
      ],
      [
        ['5-18-60-24', square],
        ['5-18-60-24', null],
      ],
      [
        ['5-18-60-24', null],
        ['5-18-60-24', square],
      ],
      [['5-18-60-24', square, 'x']],
      [['5-18-60-24']],
      [['5-18-60-24', 'pieces']],
    ]) {
      const file = join(dir, 'twice.ndjson');
      writeFileSync(file, `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`);
      const refused = run('sql', files, file, '-117', '53', '-115', '55', '0');
      assert.equal(refused.status, 2, JSON.stringify(lines));
      assert.equal(refused.stdout, '');
    }
  });

  test('sections: each read, in pieces or enclosing no area kept unread, counted (F-363)', () => {
    const ring = [...square, square[0]];
    const piece = (dx) => [
      [-116 + dx, 54],
      [-115.998 + dx, 54],
      [-115.998 + dx, 54.0145],
      [-116 + dx, 54.0145],
      [-116 + dx, 54],
    ];
    const feature = (sec, geometry) => ({
      type: 'Feature',
      properties: { M: 5, RGE: 18, TWP: 60, SEC: sec },
      geometry,
    });
    const seen = new Set();
    const page = readSectionFeatures(
      [
        feature(24, { type: 'Polygon', coordinates: [ring] }),
        feature(23, { type: 'MultiPolygon', coordinates: [[piece(0)], [piece(0.023)]] }),
        feature(22, {
          type: 'Polygon',
          coordinates: [
            [
              [-116, 54],
              [-116, 54],
              [-116, 54],
              [-116, 54],
            ],
          ],
        }),
        feature(21, null),
        feature(20, { type: 'Polygon', coordinates: [ring, piece(0.01)] }),
        {
          ...feature(19, { type: 'Polygon', coordinates: [ring] }),
          properties: { M: 6, RGE: 34, TWP: 126, SEC: 36 },
        },
      ],
      0,
      seen,
    );
    assert.deepEqual(page.lines, [
      JSON.stringify(['5-18-60-24', square]),
      JSON.stringify(['5-18-60-23', null]),
      JSON.stringify(['5-18-60-22', null]),
      JSON.stringify(['5-18-60-21', null]),
      JSON.stringify(['5-18-60-20', null]),
      // The bounds of the shared grid code (F-363-R1-03).
      JSON.stringify(['6-34-126-36', square]),
    ]);
    assert.deepEqual(page.unread, { pieces: 1, holes: 1, 'no-area': 1, 'not-readable': 1 });
    assert.deepEqual(page.refused, []);
    // A key cannot be made, or comes twice: refused by page and position, never by its numbers.
    const bad = readSectionFeatures(
      [
        { properties: { M: 5, RGE: 18, TWP: 60, SEC: 0 } },
        { properties: { M: 5, RGE: 18, TWP: 60, SEC: '24' } },
        { properties: { M: 7, RGE: 18, TWP: 60, SEC: 1 } },
        { properties: { M: 5, RGE: 35, TWP: 60, SEC: 1 } },
        { properties: { M: 5, RGE: 18.5, TWP: 60, SEC: 1 } },
        {},
        feature(24, { type: 'Polygon', coordinates: [ring] }),
      ],
      2,
      seen,
    );
    assert.deepEqual(bad.lines, []);
    assert.deepEqual(bad.refused, [
      'page 3, feature 1 (numbers not readable)',
      'page 3, feature 2 (numbers not readable)',
      'page 3, feature 3 (numbers not readable)',
      'page 3, feature 4 (numbers not readable)',
      'page 3, feature 5 (numbers not readable)',
      'page 3, feature 6 (numbers not readable)',
      'page 3, feature 7 (a section answered twice)',
    ]);
  });

  test('sections: an error, a page cut short or a feature refused writes nothing (F-363)', async () => {
    const ring = [...square, square[0]];
    const feature = (twp, sec) => ({
      type: 'Feature',
      properties: { M: 5, RGE: 18, TWP: twp, SEC: sec },
      geometry: { type: 'Polygon', coordinates: [ring] },
    });
    const full = Array.from({ length: 1000 }, (_, i) =>
      feature(1 + Math.floor(i / 36), 1 + (i % 36)),
    );
    const site = (pages) => {
      const asked = [];
      return {
        asked,
        get: async (_url, init) => {
          const offset = Number(new URLSearchParams(init.body).get('resultOffset'));
          asked.push(offset);
          const answer = pages[offset / 1000];
          return { json: async () => answer };
        },
        sleep: () => Promise.resolve(),
      };
    };
    const area = { west: -117, south: 53, east: -115, north: 55 };
    const two = site([{ features: full }, { features: [feature(100, 1)] }]);
    const read = await fetchSections(area, two);
    assert.equal(read.lines.length, 1001);
    assert.deepEqual(two.asked, [0, 1000]);
    assert.deepEqual(read.unread, { pieces: 0, holes: 0, 'no-area': 0, 'not-readable': 0 });
    // A section on the second page already on the first.
    await assert.rejects(
      fetchSections(area, site([{ features: full }, { features: [feature(1, 1)] }])),
      /^Error: 1 feature\(s\) .*page 2, feature 1 \(a section answered twice\); nothing was written\.$/,
    );
    // More than twenty refused: twenty named, the rest counted.
    const many = Array.from({ length: 25 }, () => ({ properties: {} }));
    await assert.rejects(
      fetchSections(area, site([{ features: many }])),
      (error) =>
        /^25 feature\(s\)/.test(error.message) &&
        error.message.includes('page 1, feature 20 (numbers not readable), and 5 more;') &&
        !error.message.includes('feature 21'),
    );
    await assert.rejects(
      fetchSections(area, site([{ error: { code: 400, message: 'Example' } }])),
      /answered an error \(400\)/,
    );
    await assert.rejects(
      fetchSections(area, site([{ features: [feature(1, 1)], exceededTransferLimit: true }])),
      /cut page 1 short/,
    );
    await assert.rejects(
      fetchSections(
        area,
        site([{ features: [feature(1, 1)], properties: { exceededTransferLimit: true } }]),
      ),
      /cut page 1 short/,
    );
    await assert.rejects(fetchSections(area, site([{}])), /no list of sections/);
    await assert.rejects(fetchSections(area, site([{ features: [] }])), /No sections in the area/);
  });

  test('sql: an area outside Alberta or a size that is no number loads nothing', () => {
    assert.equal(run('sql', files, sections, '-130', '53', '-115', '55', '0').status, 2);
    assert.equal(run('sql', files, sections, '-117', '53', '-115', '55', '1; drop').status, 2);
  });

  test('fetch and sections: a year before the files, or a bad area, asks nothing', () => {
    assert.equal(run('fetch', dir, '1999').status, 2);
    assert.equal(run('fetch', dir, 'all').status, 2);
    assert.equal(run('sections', 'west', '53', '-115', '55', join(dir, 'x')).status, 2);
  });

  test('a sale file is read whole, or named as not loadable (F-334)', () => {
    const pon = notice(
      '2026-11-04',
      contract('A0001', land('51806024')) + contract('A0002', land('51806024')),
    );
    assert.equal(saleFileProblem('20261104PON', pon), null);
    assert.equal(saleFileProblem('20261104PON', `\uFEFF${pon}\r\n`), null);
    // A notice cut after its header: no closing tag.
    assert.match(
      String(saleFileProblem('20261104PON', pon.slice(0, pon.indexOf('<Schedule>')))),
      /not a whole notice/,
    );
    // A contract the reader passes over (its number not of the form) refuses the file.
    const odd = notice(
      '2026-11-04',
      contract('A0001', land('51806024')) + contract('X12', land('51806024')),
    );
    assert.match(
      String(saleFileProblem('20261104PON', odd)),
      /1 of its 2 contracts cannot be read/,
    );
    assert.match(String(saleFileProblem('20261104PON', notice('2026-11-04', ''))), /no contract/);
    assert.match(String(saleFileProblem('20261118PON', pon)), /sale date is not that of its name/);
    const psr = results('2026-11-04', result('A0001', 'ACCEPTED') + result('A0002'));
    assert.equal(saleFileProblem('20261104PSR', psr), null);
    // Results cut after one parcel, part way through the next.
    const cut = psr.slice(0, psr.indexOf('<ParcelNumber>0002'));
    assert.match(String(saleFileProblem('20261104PSR', cut)), /not a whole results file/);
    // A parcel the reader passes over (no status), with the file whole around it.
    const noStatus = results(
      '2026-11-04',
      result('A0001') +
        '<Parcel><ParcelNumber>0002</ParcelNumber><ContractFlag>A</ContractFlag></Parcel>',
    );
    assert.match(
      String(saleFileProblem('20261104PSR', noStatus)),
      /1 of its 2 parcels cannot be read/,
    );
    assert.match(
      String(
        saleFileProblem(
          '20261104PSR',
          results('2026-11-04', result('A0001') + result('A0001', 'ACCEPTED')),
        ),
      ),
      /a contract twice/,
    );
    assert.match(String(saleFileProblem('20261104PSR', results('2026-11-04', ''))), /no parcel/);
    // The site's answer for a file it does not have, and each kind offered as the other.
    assert.match(
      String(saleFileProblem('20261104PSR', '<p>No file</p>')),
      /not a whole results file/,
    );
    assert.notEqual(saleFileProblem('20261104PON', psr), null);
    assert.notEqual(saleFileProblem('20261104PSR', pon), null);
    assert.match(String(saleFileProblem('2026110PON', pon)), /name/);
  });

  const link = (id, year) =>
    `<a href='/download/?s=png&amp;id=${id}&amp;ft=.xml${year ? `&amp;y=${year}` : ''}'>x</a>`;
  const page = (chosen, links) =>
    `<html><body><form method="post"><select id='ddlYear' name="ddlYear"><option value="">Current<option value='2025' ${chosen === 2025 ? 'selected' : ''}>2025</select></form>${links}</body></html>\n`;

  test('a page of the list is the one asked for, whole, or it is named (F-334)', () => {
    const current = page(null, link('20261104PON') + link('20261104PSR'));
    assert.equal(listingProblem(current, null), null);
    const y2025 = page(2025, link('20251105PON', 2025) + link('20251105PSR', 2025));
    assert.equal(listingProblem(y2025, 2025), null);
    // A short page answered with status 200, a page cut short, no year chosen, another year.
    assert.match(String(listingProblem('<p>Try again later</p>', 2025)), /not whole/);
    assert.match(String(listingProblem(y2025.slice(0, -20), 2025)), /not whole/);
    assert.match(String(listingProblem(page(null, ''), null)), /no sale file/);
    assert.match(String(listingProblem(current, 2025)), /not the list of 2025/);
    assert.match(String(listingProblem(y2025, null)), /a year is chosen/);
    assert.match(
      String(listingProblem(page(2025, link('20241105PON', 2024)), 2025)),
      /other than 2025/,
    );
    assert.match(String(listingProblem('<html></html>', null)), /no list of years/);
  });

  /** A stand-in for the department's site: answers by request, never the network. */
  function site(answers) {
    const asked = [];
    return {
      asked,
      sleep: () => Promise.resolve(),
      get: async (url, init) => {
        const key = init?.body
          ? `year ${String(init.body.get('ddlYear'))}`
          : url.includes('/download/')
            ? new URL(url).searchParams.get('id')
            : 'current';
        asked.push(key);
        const answer = answers[key];
        const next = Array.isArray(answer) ? answer.shift() : answer;
        if (next instanceof Error) throw next;
        if (next === undefined) throw new Error('no stand-in answer');
        return { text: async () => next };
      },
    };
  }

  const goodSite = () => ({
    current: page(null, link('20261104PON') + link('20261104PSR')),
    'year 2025': page(2025, link('20251105PON', 2025)),
    '20261104PON': notice('2026-11-04', contract('A0001', land('51806024'))),
    '20261104PSR': results('2026-11-04', result('A0001')),
    '20251105PON': notice('2025-11-05', contract('A0001', land('51806024'))),
  });

  test('fetch: every listed file saved, then the list of names last (F-334)', async () => {
    const into = join(dir, 'fetched');
    mkdirSync(into);
    const answers = goodSite();
    // A short page first, then the file: fetched again.
    answers['20261104PSR'] = ['<p>busy</p>', answers['20261104PSR']];
    const stand = site(answers);
    const done = await fetchSaleFiles(into, 2025, 2026, stand);
    assert.deepEqual(done, { listed: 3, documents: 0 });
    assert.deepEqual(JSON.parse(readFileSync(join(into, 'listed.json'), 'utf8')), [
      '20251105PON',
      '20261104PON',
      '20261104PSR',
    ]);
    assert.equal(stand.asked.filter((k) => k === '20261104PSR').length, 2);
  });

  test("fetch: a year's list that fails, a missing year or a file never read writes no list (F-334)", async () => {
    const cases = [
      // A year's list answered with a short page and status 200.
      [{ 'year 2025': '<p>Try again later</p>' }, /The list of 2025: the page is not whole/],
      // The form offers no 2025: that year has no file.
      [
        {
          current: page(null, link('20261104PON') + link('20261104PSR')).replace(
            /<option value='2025'[^<]*/,
            '',
          ),
        },
        /No sale file is listed for 2025/,
      ],
      // A file the site has removed: each download refused (after get's own attempts), then named.
      [
        { '20261104PSR': new Error('content2.energy.alberta.ca answered 404') },
        /The sale file 20261104PSR could not be read \(content2\.energy\.alberta\.ca answered 404\)/,
      ],
      // A short page each time.
      [
        { '20261104PSR': '<p>No file</p>' },
        /The sale file 20261104PSR could not be read \(a short page\)/,
      ],
      // Results cut part way.
      [
        { '20261104PSR': results('2026-11-04', result('A0001')).slice(0, 60) },
        /20261104PSR could not be read/,
      ],
    ];
    for (const [i, [change, message]] of cases.entries()) {
      const into = join(dir, `refused-${String(i)}`);
      mkdirSync(into);
      await assert.rejects(
        fetchSaleFiles(into, 2025, 2026, site({ ...goodSite(), ...change })),
        message,
      );
      assert.equal(existsSync(join(into, 'listed.json')), false);
      assert.equal(existsSync(join(into, 'documents.json')), false);
    }
  });

  test('sql: a file missing, unlisted, unreadable or a list not in its form loads nothing (F-334)', () => {
    const refused = (name, change, message) => {
      const into = join(dir, `sql-${name}`);
      setUp(into);
      change(into);
      const out = run('sql', into, sections, '-117', '53', '-115', '55', '0');
      assert.equal(out.status, 2, name);
      assert.equal(out.stdout, '', name);
      assert.match(out.stderr, message, name);
    };
    refused(
      'no-list',
      (into) => rmSync(join(into, 'listed.json')),
      /list of sale files is missing/,
    );
    refused(
      'not-a-list',
      (into) => writeFileSync(join(into, 'listed.json'), '{"a":1}'),
      /not in the form/,
    );
    refused(
      'bad-name',
      (into) => writeFileSync(join(into, 'listed.json'), JSON.stringify([...LISTED, '../x'])),
      /not in the form/,
    );
    refused(
      'twice',
      (into) => writeFileSync(join(into, 'listed.json'), JSON.stringify([...LISTED, LISTED[0]])),
      /not in the form/,
    );
    refused(
      'missing',
      (into) => rmSync(join(into, '20261104PSR.xml')),
      /listed sale file 20261104PSR is missing/,
    );
    refused(
      'unlisted',
      (into) =>
        writeFileSync(join(into, '20261118PSR.xml'), results('2026-11-18', result('A0001'))),
      /not on the list[^\n]*20261118PSR/,
    );
    refused(
      'cut',
      (into) =>
        writeFileSync(
          join(into, '20261104PSR.xml'),
          results('2026-11-04', result('A0001')).slice(0, 80),
        ),
      /20261104PSR cannot be loaded: it is not a whole results file/,
    );
    // Results of a later year than the first with no notice: a notice lost.
    refused(
      'no-notice',
      (into) => {
        writeFileSync(join(into, '20271103PSR.xml'), results('2027-11-03', result('A0001')));
        writeFileSync(join(into, 'listed.json'), JSON.stringify([...LISTED, '20271103PSR']));
      },
      /results 20271103PSR have no notice on the list/,
    );
    refused(
      'dated',
      (into) =>
        writeFileSync(
          join(into, '20261202PON.xml'),
          notice('2026-12-03', contract('A0001', land('5180602401'))),
        ),
      /20261202PON cannot be loaded: its sale date/,
    );
  });

  test('sql: results with no notice, or matching none of its contracts, are counted by file (F-334)', () => {
    const into = join(dir, 'sql-counted');
    setUp(into);
    // Results of a sale whose notice came before the first year loaded.
    writeFileSync(
      join(into, '20260107PSR.xml'),
      results('2026-01-07', result('A0001', 'ACCEPTED')),
    );
    // The held sale's results: one contract not in its notice, and A0002 and A0003 without one.
    writeFileSync(
      join(into, '20261104PSR.xml'),
      results('2026-11-04', result('A0001', 'ACCEPTED') + result('B0009')),
    );
    writeFileSync(join(into, 'listed.json'), JSON.stringify([...LISTED, '20260107PSR']));
    const out = run('sql', into, sections, '-117', '53', '-115', '55', '0');
    assert.equal(out.status, 0, out.stderr);
    assert.match(
      out.stderr,
      /4 files listed and read; 2 sales from 2026-11-04 to 2026-12-02, 1 results files;/,
    );
    assert.match(
      out.stderr,
      /Results of the first year with no notice on the list: 20260107PSR\. Results matching no contract of their notice: 20261104PSR 1\. Contracts of a held sale with no result: 20261104PON 2\./,
    );
    assert.match(out.stdout, /"2026-11-04","A0001",[^\n]*"ACCEPTED"/);
    assert.doesNotMatch(out.stdout, /B0009|2026-01-07/);
  });

  test('fetch: an earlier fetch in the directory, or a PDF linked with no XML, writes no list (F-334)', async () => {
    const used = join(dir, 'used');
    mkdirSync(used);
    writeFileSync(join(used, 'listed.json'), '[]');
    await assert.rejects(fetchSaleFiles(used, 2025, 2026, site(goodSite())), /not empty/);
    // The results linked as PDF, their XML link gone from a page otherwise whole.
    const lost = join(dir, 'lost-link');
    mkdirSync(lost);
    const answers = goodSite();
    answers.current = page(
      null,
      link('20261104PON') + "<a href='/download/?s=png&amp;id=20261104PSR&amp;ft=.pdf'>x</a>",
    );
    await assert.rejects(
      fetchSaleFiles(lost, 2025, 2026, site(answers)),
      /links 20261104PSR as PDF but not as XML/,
    );
    assert.equal(existsSync(join(lost, 'listed.json')), false);
  });

  test('sql: a result on show that the new copy loses refuses the load, in its transaction (F-334)', () => {
    setUp(files);
    const sql = run('sql', files, sections, '-117', '53', '-115', '55', '0').stdout;
    const at = (text) => {
      const i = sql.indexOf(text);
      assert.notEqual(i, -1, text);
      return i;
    };
    const kept = at(
      'create temporary table land_sale_parcels_before on commit drop as select sale_date, contract_no, status is not null as had_result from petro.land_sale_parcels;',
    );
    const check = at('create temporary table land_sale_lost on commit drop');
    assert.ok(at('select pg_advisory_xact_lock(732303230325);') < kept);
    assert.ok(kept < at('truncate petro.land_sale_parcels;'));
    assert.ok(at('\\.') < check);
    assert.ok(check < at("select format('Sales on show before this load"));
    // A sale, a parcel and a result lost, and the size guard, each refuse with a code of its
    // own, so the run's log, which shows codes only, tells them apart (F-334-2).
    assert.match(sql, /'Sales: % parcel\(s\) of sales on show[^\n]+using errcode = 'PL002';/);
    assert.match(sql, /'Parcels: % parcel\(s\) on show[^\n]+using errcode = 'PL004';/);
    assert.match(sql, /'Results: % result\(s\) on show[^\n]+using errcode = 'PL001';/);
    assert.match(sql, /'Size guard: [^\n]+using errcode = 'PL003';/);
    assert.match(sql, /where sale_lost;\n {2}if lost > 0 then/);
    assert.match(sql, /where parcel_lost;\n {2}if lost > 0 then/);
    assert.match(sql, /where result_lost;\n {2}if lost > 0 then/);
    assert.ok(at("select format('Sales on show before this load") < at("errcode = 'PL002'"));
    assert.ok(at("errcode = 'PL002'") < at("errcode = 'PL004'"));
    assert.ok(at("errcode = 'PL004'") < at("errcode = 'PL001'"));
    const dropped = at('drop table land_sale_parcels_before, land_sale_lost;');
    assert.ok(at("errcode = 'PL001'") < dropped);
    assert.ok(dropped < at('Size guard'));
    assert.ok(at('Size guard') < at('\ncommit;\n'));
  });
});
