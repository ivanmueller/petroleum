// Tests of scripts/load-licences.js (F-295): today's holders compared with the last load become
// one transaction that records the transfers and replaces the holdings, refused when it reads as
// a list gone wrong. Made-up companies and licences only; the reading itself is tested in
// packages/domain/src/licenceHolders.test.ts.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

// What a loader workflow hands every write (F-323-2): the applied migrations' fingerprint.
process.env.PETRO_MIGRATIONS_APPLIED = 'a'.repeat(32);

const SCRIPT = fileURLToPath(new URL('./load-licences.js', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'load-licences-'));
after(() => {
  rmSync(dir, { recursive: true, force: true });
});

const run = (...args) =>
  spawnSync(process.execPath, ['--experimental-strip-types', SCRIPT, ...args], {
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });

function file(name, content) {
  const path = join(dir, name);
  writeFileSync(path, typeof content === 'string' ? content : JSON.stringify(content));
  return path;
}

/** As many made-up licences of a kind as the floors ask for, all held by ZZ01. */
function many(prefix, count) {
  return Array.from({ length: count }, (_, i) => [`${prefix}${String(i + 1)}`, 'ZZ01']);
}

const TODAY = {
  day: '2030-01-02',
  today: {
    well: [['W 0000001', 'ZZ02'], ...many('W 1', 400_000).slice(1)],
    facility: many('F', 35_000),
    pipeline: many('P', 50_000),
  },
  names: { ZZ01: 'Test Oil Corp.', ZZ02: 'Example "Energy", Ltd.' },
  skipped: 0,
  ambiguous: 0,
};

// The last load: W 0000001 and W 0000002, a hundred more wells (so one change is not a tenth)
// and a facility.
const HOLDINGS = [
  'well,ZZ01,W 0000001',
  'well,ZZ01,W 0000002',
  ...many('W 1', 101)
    .slice(1)
    .map(([l]) => `well,ZZ01,${l}`),
  'facility,ZZ01,F1',
  '',
].join('\n');

describe('load-licences.js sql', () => {
  test('a later day: the changes recorded with their names, the holdings replaced, the guards', () => {
    const out = run('sql', file('today.json', TODAY), file('h.csv', HOLDINGS), '7', '1000');
    assert.equal(out.status, 0, out.stderr);
    const sql = out.stdout;
    assert.match(
      sql,
      /^\\set ON_ERROR_STOP on\nbegin isolation level read committed;\nset local lock_timeout = '10min';\nselect pg_advisory_xact_lock\(732303230325\);\nselect pg_advisory_xact_lock_shared\(732303230323\);\ndo \$\$ begin if [^\n]+ is distinct from 'a{32}' then raise exception [^\n]+ end \$\$;\nlock table petro\.licence_loads/,
    );
    assert.match(sql, /coalesce\(\(select max\(id\) from petro\.licence_loads\), 0\) <> 7/);
    // W 0000001 moved from ZZ01 to ZZ02: one transfer.
    assert.match(sql, /values \('2030-01-02', 7, 400000, 35000, 50000, \d+, 1, 0, 0\);/);
    assert.match(sql, /\n"well","W 0000001","ZZ01","ZZ02"\n\\\./);
    // Names quoted for COPY.
    assert.match(sql, /\n"ZZ02","Example ""Energy"", Ltd\."\n/);
    // W 0000002, not in today's lists, keeps its holder.
    assert.match(sql, /"well","ZZ01","\{""W 0000002"",/);
    assert.match(sql, /truncate petro\.licence_holdings;/);
    assert.match(sql, /pg_database_size\(current_database\(\)\) \+ 1000 > 471859200/);
    assert.match(sql, /\ncommit;\n/);
  });

  test('the first day records who holds what and no transfers', () => {
    const out = run('sql', file('today.json', TODAY), file('empty.csv', ''), '0', '1000');
    assert.equal(out.status, 0, out.stderr);
    assert.match(
      out.stdout,
      /values \('2030-01-02', null, 400000, 35000, 50000, 485000, 0, 0, 0\);/,
    );
    assert.match(
      out.stdout,
      /copy today_transfers \(kind, licence, from_ba, to_ba\) from stdin with \(format csv\);\n\\\./,
    );
  });

  test('refuses when more than a tenth of a kind changed company, unless accepted', () => {
    const moved = {
      ...TODAY,
      today: { ...TODAY.today, facility: many('F', 35_000).map(([l]) => [l, 'ZZ02']) },
    };
    const holdings = file(
      'all.csv',
      many('F', 35_000)
        .map(([l]) => `facility,ZZ01,${l}`)
        .join('\n'),
    );
    const refused = run('sql', file('moved.json', moved), holdings, '7', '1000');
    assert.equal(refused.status, 4);
    assert.match(refused.stderr, /more than a tenth/);
    const accepted = run('sql', file('moved.json', moved), holdings, '7', '1000', 'accept-large');
    assert.equal(accepted.status, 0, accepted.stderr);
    assert.match(accepted.stdout, /, 35000, 0, 0\);/);
  });

  test('refuses what is not in the form expected', () => {
    const badLicence = {
      ...TODAY,
      today: { ...TODAY.today, well: [['X1', 'ZZ01'], ...TODAY.today.well] },
    };
    assert.equal(
      run('sql', file('bad.json', badLicence), file('h2.csv', HOLDINGS), '7', '1').status,
      1,
    );
    const few = { ...TODAY, today: { ...TODAY.today, pipeline: many('P', 10) } };
    assert.equal(run('sql', file('few.json', few), file('h3.csv', HOLDINGS), '7', '1').status, 3);
    // Holdings and the last load must agree.
    assert.equal(run('sql', file('t.json', TODAY), file('h4.csv', HOLDINGS), '0', '1').status, 1);
    assert.equal(run('sql', file('t2.json', TODAY), file('h5.csv', ''), '7', '1').status, 1);
    assert.equal(
      run('sql', file('t3.json', TODAY), file('h6.csv', 'well,zz,W 1'), '7', '1').status,
      1,
    );
  });

  test('refuses a reading with lines left out, from the reader before F-379-4', () => {
    for (const [name, reading] of [
      ['skipped.json', { ...TODAY, skipped: 2 }],
      ['ambiguous.json', { ...TODAY, ambiguous: 1 }],
      ['older.json', { ...TODAY, skipped: undefined }],
    ]) {
      const out = run('sql', file(name, reading), file('h7.csv', HOLDINGS), '7', '1');
      assert.equal(out.status, 2, name);
      assert.match(out.stderr, /could not be read or licences under two companies/);
    }
  });
});

// readDay, run as the workflow's fetch runs it, on made-up lists instead of the AER's.
const readDay = (lists) => {
  const input = file('lists.json', lists);
  const out = spawnSync(
    process.execPath,
    [
      '--experimental-strip-types',
      '--input-type=module',
      '-e',
      `import { readFileSync } from 'node:fs';
       const { readDay } = await import(${JSON.stringify(SCRIPT)});
       process.stdout.write(JSON.stringify(readDay(JSON.parse(readFileSync(${JSON.stringify(input)}, 'utf8')), '2030-01-02')));`,
    ],
    { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 },
  );
  assert.equal(out.status, 0, out.stderr);
  return JSON.parse(out.stdout);
};

const WELL_HEADER =
  '01.Licence Number,02.Company Name,03.Latitude,04.Longitude,05.Surface Location,06.Energy Development Category Type,07.Rating Level,08.Licence Status,09.Licence Status Date,10.Non-Routine Licence (Y or N),11.Non-Routine Status';
const FACILITY_HEADER =
  '01.Licence Number,02.Company Name,03.Latitude,04.Longitude,05.Surface Location,06.Energy Development Category Type,07.Rating Level,08.Licence Status,09.Licence Status Date,10.Max H2S Concentration,11.Non-Routine Licence (Y or N),12.Non-Routine Status';
const PIPELINE_HEADER =
  '01.Licence Number,02.Licensee,03.Licence Status,04.Licence Status Date,05.Energy Development Category Type,06.H2S Content,07.Non-Routine Licence (Y or N),08.Non-Routine Status';
const wellLine = (licence, holder, status) =>
  `${licence},${holder},52.1,-114.2,04-31-035-10W4,360,J,${status},04 Jan 2020,N,`;
const STATUSES = ['Issued', 'Amended', 'Abandoned', 'Cancelled', 'RecCertified', 'RecExempt'];

/** The day's eight lists, made up and small; `wells` adds lines to a status's list. */
function lists(wells = {}) {
  return [
    ...STATUSES.map((status) => ({
      kind: 'well',
      status,
      text: [WELL_HEADER, ...(wells[status] ?? []), ''].join('\r\n'),
    })),
    { kind: 'facility', status: null, text: `${FACILITY_HEADER}\r\n` },
    { kind: 'pipeline', status: null, text: `${PIPELINE_HEADER}\r\n` },
  ];
}

describe('load-licences.js reading the day', () => {
  test('a line it cannot read refuses the day, named by list and line, nothing of it', () => {
    const result = readDay(
      lists({
        Issued: [
          wellLine('W 0000001', 'Test Oil Corp.(ZZ01)', 'Issued'),
          // A holder whose quotes are not where CSV puts them: not read as ZZ02 (F-379-4-D1-01).
          wellLine('W 0000002', '"Test Oil Corp.(ZZ01)"(ZZ02)', 'Issued'),
        ],
        Amended: [wellLine('W 0000003', 'Test Oil Corp.(ZZ01)', 'Issued')],
      }),
    );
    assert.equal(result.code, 2);
    assert.equal(result.reading, undefined);
    assert.equal(
      result.message,
      '2 licence record(s) cannot be read (columns: 1, status: 1): well list Issued line 3 (columns); well list Amended line 2 (status); nothing was loaded.',
    );
    assert.doesNotMatch(result.message, /W 000|ZZ0|Test Oil/);
  });

  test('a licence under two companies refuses the day, naming both lists and lines', () => {
    const result = readDay(
      lists({
        Issued: [wellLine('W 0000001', 'Test Oil Corp.(ZZ01)', 'Issued')],
        Abandoned: [
          wellLine('W 0000009', 'Test Oil Corp.(ZZ01)', 'Abandoned'),
          wellLine('W 0000001', 'Example Energy Ltd.(ZZ02)', 'Abandoned'),
        ],
      }),
    );
    assert.equal(result.code, 2);
    assert.equal(
      result.message,
      '1 licence record(s) cannot be read (another company: 1): well list Abandoned line 3 (another company than well list Issued line 2); nothing was loaded.',
    );
  });

  test('lists read whole give the reading, or are refused as too few', () => {
    const result = readDay(
      lists({ Issued: [wellLine('W 0000001', 'Test Oil Corp.(ZZ01)', 'Issued')] }),
    );
    // Read whole, but far fewer licences than the floors: nothing is loaded.
    assert.equal(result.code, 3);
    assert.match(result.message, /^Only 1 well licences read/);
    assert.deepEqual(result.counts.slice(0, 2), [
      'well list Issued: 1 licences read, 0 lines cannot be read.',
      'well list Amended: 0 licences read, 0 lines cannot be read.',
    ]);
  });

  test('a list with another header is named, and the other lists still read', () => {
    const day = lists({ RecExempt: [wellLine('W 0000001', 'Test Oil Corp.(ZZ01)', 'Issued')] });
    day[6] = { ...day[6], text: `${PIPELINE_HEADER}\r\n` };
    day[7] = { ...day[7], text: `${PIPELINE_HEADER}\r\nP1,Test Pipelines Ltd.(ZZ01)\r\n` };
    const result = readDay(day);
    assert.equal(result.code, 2);
    assert.equal(
      result.message,
      '3 licence record(s) cannot be read (status: 1, header: 1, columns: 1): well list RecExempt line 2 (status); facility list line 1 (header); pipeline list line 2 (columns); nothing was loaded.',
    );
    assert.equal(result.counts[6], 'facility list: not read, its header is not the one expected.');
  });
});
