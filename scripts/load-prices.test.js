// Tests of scripts/load-prices.js (F-285): the prices read become one transaction that adds each
// new or changed price as a version and records the months it kept (F-332), under the size guard.
// Made-up prices only; the fetch step is tested through packages/domain/src/prices.test.ts, and
// the SQL against a real database in scripts/prices-loader.db-test.js.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

// What a loader workflow hands every write (F-323-2): the applied migrations' fingerprint.
process.env.PETRO_MIGRATIONS_APPLIED = 'a'.repeat(32);

const SCRIPT = fileURLToPath(new URL('./load-prices.js', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'load-prices-'));
after(() => {
  rmSync(dir, { recursive: true, force: true });
});

const run = (...args) =>
  spawnSync(process.execPath, ['--experimental-strip-types', SCRIPT, ...args], {
    encoding: 'utf8',
  });

function file(name, content) {
  const path = join(dir, name);
  writeFileSync(path, JSON.stringify(content));
  return path;
}

const GAS = 'https://www.alberta.ca/alberta-natural-gas-reference-price';
const LETTER = 'https://inform.energy.gov.ab.ca/Documents/Published/IL-2030-43.pdf';

describe('load-prices.js report (F-351-2)', () => {
  test('one query in a read-only session, no temporary table, no write', () => {
    const result = run('report');
    assert.equal(result.status, 0, result.stderr);
    const lines = result.stdout.trimEnd().split('\n');
    assert.deepEqual(lines[0], '\\set ON_ERROR_STOP on');
    assert.equal(lines[1], 'set session characteristics as transaction read only;');
    assert.equal(lines.length, 3);
    assert.match(lines[2] ?? '', /^with this_load as /);
    assert.equal(/create|insert|update|delete|truncate|lock /i.test(lines[2] ?? ''), false);
    assert.match(lines[2] ?? '', /u\.reason = 'not-fetched' or not exists/);
    assert.match(
      lines[2] ?? '',
      /^with this_load as \(select max\(id\) as id from petro\.price_loads\)/,
    );
  });

  test('for a load named by its number, and nothing else (F-351-2-R1-01)', () => {
    const named = run('report', '42');
    assert.equal(named.status, 0, named.stderr);
    assert.match(
      named.stdout,
      /with this_load as \(select id from petro\.price_loads where id = 42\)/,
    );
    // A number no load has refuses the report (F-351-2-R2-01).
    assert.match(
      named.stdout,
      /if not exists \(select 1 from petro\.price_loads where id = 42\) then raise exception using errcode = 'PR052'/,
    );
    for (const bad of ['0', '-1', '4x', '1; drop table x', '1'.repeat(19)]) {
      const refused = run('report', bad);
      assert.equal(refused.status, 1, bad);
      assert.equal(refused.stdout, '');
    }
  });
});

describe('load-prices.js sql', () => {
  test('writes one transaction: versions added, months kept, the load recorded, the size guard', () => {
    const path = file('ok.json', {
      rows: [
        { series: 'gas_reference', month: '2030-02', price: '2.22', source: GAS },
        { series: 'gas_reference', month: '2030-01', price: '1.11', source: GAS },
        // A series and month already given, at the same amount: one (F-343).
        { series: 'gas_reference', month: '2030-01', price: '1.110', source: GAS },
        { series: 'oil_light_par', month: '2031-01', price: '0.00', source: LETTER },
      ],
      unread: [
        {
          url: "https://open.alberta.ca/x'y.pdf",
          kind: 'sheet',
          first: '2030-01',
          last: '2030-01',
          reason: 'scanned',
        },
        { url: LETTER, kind: 'letter', first: '2030-02', last: '2030-02', reason: 'not-fetched' },
        { url: LETTER, kind: 'letter', first: '2030-03', last: '2030-03', reason: 'not-fetched' },
        {
          url: 'https://open.alberta.ca/z.pdf',
          kind: 'sheet',
          first: null,
          last: null,
          reason: 'unlisted',
        },
        // Not the province's: left out, as before.
        {
          url: 'https://example.test/not-ours.pdf',
          kind: 'sheet',
          first: null,
          last: null,
          reason: 'unlisted',
        },
      ],
    });
    const result = run('sql', path, '1000');
    assert.equal(result.status, 0, result.stderr);
    const sql = result.stdout;
    assert.match(
      sql,
      /^\\set ON_ERROR_STOP on\nbegin isolation level read committed;\nset local lock_timeout = '10min';\nselect pg_advisory_xact_lock\(732303230325\);\nselect pg_advisory_xact_lock_shared\(732303230323\);\ndo \$\$ begin if [^\n]+ is distinct from 'a{32}' then raise exception [^\n]+ end \$\$;\ndo \$\$ begin if petro\.schema_version\(\) < 32 then raise exception using errcode = 'PR032', [^\n]+ end \$\$;\nlock table petro\.price_loads, petro\.reference_prices, petro\.price_load_kept, petro\.price_source_changes, petro\.price_load_unread in exclusive mode;\ncreate temp table incoming /,
    );
    assert.match(sql, /"gas_reference","2030-02-01","2.22","\$\/GJ","https:\/\/www\.alberta\.ca\//);
    assert.match(sql, /"oil_light_par","2031-01-01","0.00","\$\/m3",/);
    assert.equal(sql.includes('1.110'), false);
    assert.match(
      sql,
      /insert into petro\.price_loads \(prices, first_month, last_month, unread, versions_added, revised, kept, sources_changed\) values \(3, '2030-01-01', '2031-01-01', array\['https:\/\/open\.alberta\.ca\/x''y\.pdf', '[^']+IL-2030-43\.pdf', '[^']+IL-2030-43\.pdf', 'https:\/\/open\.alberta\.ca\/z\.pdf'\]::text\[\], /,
    );
    // F-351: each file not read, its kind, months and why, after the load's own row.
    assert.ok(
      sql.includes(
        [
          'copy unread_files (url, kind, first_month, last_month, reason) from stdin with (format csv);',
          `"https://open.alberta.ca/x'y.pdf","sheet","2030-01-01","2030-01-01","scanned"`,
          `"${LETTER}","letter","2030-02-01","2030-02-01","not-fetched"`,
          `"${LETTER}","letter","2030-03-01","2030-03-01","not-fetched"`,
          '"https://open.alberta.ca/z.pdf","sheet",,,"unlisted"',
          '\\.',
        ].join('\n'),
      ),
    );
    assert.equal(sql.includes('example.test'), false);
    assert.ok(
      sql.indexOf('insert into petro.price_load_unread') >
        sql.indexOf('insert into petro.price_loads'),
    );
    assert.match(sql, /More than 50 prices on show would be revised at once/);
    // F-332-5: the counts before the guard, and the guard's own code.
    assert.match(
      sql,
      /select count\(\*\) filter \(where revised\) as revised, count\(\*\) filter \(where not revised\) as new_prices from changed;\ndo \$\$ begin if /,
    );
    assert.match(sql, /raise exception using errcode = 'PR050', message = 'More than 50 prices/);
    assert.match(sql, /insert into petro\.price_load_kept /);
    // A republished file: the address recorded, never a version or a revision (F-332-4).
    assert.match(
      sql,
      /create temp table on_show on commit drop as select series, month, price, unit, source_url from petro\.reference_prices_current;/,
    );
    assert.match(
      sql,
      /insert into petro\.price_source_changes \(load_id, series, month, source_url\) select [^\n]+ from moved;/,
    );
    assert.match(sql, /pg_database_size\(current_database\(\)\) \+ 1000 > 471859200/);
    // Nothing is emptied or replaced; the summary is read before the commit, which ends the file.
    assert.equal(/truncate|delete from|update petro/i.test(sql), false);
    assert.match(
      sql,
      /from petro\.reference_prices_current group by series order by series;\ncommit;\n$/,
    );
  });

  test('refuses a price of no known series, an unparsed price, or another site', () => {
    const cases = [
      { series: 'gold', month: '2030-01', price: '1.00', source: GAS },
      { series: 'gas_reference', month: '2030-01', price: '1.0.0', source: GAS },
      { series: 'gas_reference', month: '2030-1', price: '1.00', source: GAS },
      { series: 'gas_reference', month: '2030-01', price: '1.00', source: 'https://example.test/' },
    ];
    cases.forEach((row, i) => {
      const result = run('sql', file(`bad-${String(i)}.json`, { rows: [row], unread: [] }), '0');
      assert.equal(result.status, 1, JSON.stringify(row));
      assert.equal(result.stdout, '');
    });
  });

  test('refuses two different prices for one series and month (F-343)', () => {
    const result = run(
      'sql',
      file('two.json', {
        rows: [
          { series: 'gas_reference', month: '2030-01', price: '1.11', source: GAS },
          { series: 'gas_reference', month: '2030-01', price: '1.12', source: GAS },
        ],
        unread: [],
      }),
      '0',
    );
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /Two prices for one series and month \(gas_reference\|2030-01\)/);
  });

  test('refuses an unread file not in the fetch step’s shape (F-351)', () => {
    const row = { series: 'gas_reference', month: '2030-01', price: '1.11', source: GAS };
    const good = {
      url: LETTER,
      kind: 'letter',
      first: '2030-01',
      last: '2030-01',
      reason: 'scanned',
    };
    const cases = [
      LETTER,
      { ...good, kind: 'gas' },
      { ...good, reason: 'lost' },
      { ...good, first: '2030-02' },
      { ...good, first: '2030-13', last: '2030-13' },
      { ...good, first: '1993-12', last: '1993-12' },
      { ...good, last: null },
      { ...good, first: null, last: null },
      { ...good, reason: 'unlisted' },
      { ...good, url: `${LETTER}${'x'.repeat(2000)}` },
    ];
    cases.forEach((u, i) => {
      const result = run(
        'sql',
        file(`unread-${String(i)}.json`, { rows: [row], unread: [u] }),
        '0',
      );
      assert.equal(result.status, 1, JSON.stringify(u));
      assert.equal(result.stdout, '');
    });
    const many = Array.from({ length: 1001 }, () => good);
    assert.equal(run('sql', file('many.json', { rows: [row], unread: many }), '0').status, 1);
    assert.equal(run('sql', file('none.json', { rows: [row] }), '0').status, 1);
  });

  test('keeps a refused foreign address as the listing address with its mark (F-343)', () => {
    const marked =
      'https://open.alberta.ca/api/3/action/package_show?id=monthly-reference-price-calculations-2030#not-the-province:1';
    const result = run(
      'sql',
      file('marked.json', {
        rows: [{ series: 'gas_reference', month: '2030-01', price: '1.11', source: GAS }],
        unread: [{ url: marked, kind: 'sheet', first: null, last: null, reason: 'unlisted' }],
      }),
      '0',
    );
    assert.equal(result.status, 0, result.stderr);
    assert.ok(result.stdout.includes(`array['${marked}']::text[]`));
  });

  test('loads nothing without prices or without the grain database size', () => {
    assert.equal(run('sql', file('empty.json', { rows: [], unread: [] }), '0').status, 2);
    assert.equal(
      run(
        'sql',
        file('one.json', {
          rows: [{ series: 'gas_reference', month: '2030-01', price: '1.00', source: GAS }],
          unread: [],
        }),
        'many',
      ).status,
      1,
    );
  });
});

// F-332-2: the workflow, switched on by hand only. It checks the database has the price sources
// (schema version 30, F-332-4) before anything is downloaded, and prints a refused write's code
// only (VERBOSITY=sqlstate), so neither a price nor a line of the province's files reaches the log.
describe('the price workflow', () => {
  const workflow = readFileSync(
    fileURLToPath(new URL('../.github/workflows/load-prices.yml', import.meta.url)),
    'utf8',
  );

  test('needs schema version 32, checked before the province is read (F-351-R1-04)', () => {
    assert.match(workflow, /if \[ "\$version" -lt 32 \]/);
    assert.ok(
      workflow.indexOf('-lt 32') < workflow.indexOf('load-prices.js fetch'),
      'checked before any download',
    );
  });

  // F-351-2: after the load, the files the programmer must hear of fail the run.
  test('reports the files not read after the load, failing the run on any line or error', () => {
    const load = workflow.indexOf('load-prices.js sql');
    const reportAt = workflow.indexOf('load-prices.js report');
    const cleanUp = workflow.indexOf('- name: Remove the files from the runner');
    assert.ok(
      load > 0 && reportAt > load && cleanUp > reportAt,
      'after the load, before the clean-up',
    );
    const step = workflow.slice(workflow.indexOf('- name: Report the files not read'), cleanUp);
    // Runs only when the load passed (no `if:`), with the error code only.
    assert.equal(/^\s+if:/m.test(step), false);
    assert.match(
      step,
      /if ! flagged=\$\(psql "\$PETROLEUM_STAGING_DB_URL" -v VERBOSITY=sqlstate -X -q -tA -v ON_ERROR_STOP=1 -f "\$dir\/report\.sql"\); then\n\s+echo "::error::The prices were loaded, but the check of the files not read could not be completed\."\n\s+exit 1/,
    );
    assert.match(
      step,
      /if \[ -n "\$flagged" \]; then\n\s+printf '%s\\n' "\$flagged"\n\s+echo "::error::The prices were loaded; the files listed above were not read[^"]*"\n\s+exit 1/,
    );
  });

  // F-353: the reader is checked against the province's files with Ubuntu 24.04's pdftotext; a
  // newer one (Ubuntu 26.04, GitHub's ubuntu-latest since late 2026) lays some sheets out
  // differently. The workflow runs there, and refuses any other version before reading.
  test('reads with the tested pdftotext only, on Ubuntu 24.04', () => {
    assert.equal(workflow.split(/^ {4}runs-on: /m).length - 1, 1);
    assert.match(workflow, /^ {4}runs-on: ubuntu-24\.04$/m);
    assert.match(
      workflow,
      /^ {10}if \[ "\$\(pdftotext -v 2>&1 \| head -n 1\)" != "pdftotext version 24\.02\.0" \]; then\n {12}echo "::error::[^"\n]*"\n {12}exit 1\n {10}fi$/m,
    );
    // The exact build is printed, so each run's reconciliation records it (F-353-D1-01).
    assert.match(
      workflow,
      /^ {10}echo "pdftotext: poppler-utils \$\(dpkg-query -W -f='\$\{Version\}' poppler-utils\)"$/m,
    );
    assert.ok(
      workflow.indexOf('dpkg-query') < workflow.indexOf('load-prices.js fetch'),
      'printed before reading',
    );
    const check = workflow.indexOf('pdftotext version 24.02.0');
    assert.ok(check > workflow.indexOf('apt-get install -y -q poppler-utils'), 'after installing');
    assert.ok(check < workflow.indexOf('load-prices.js fetch'), 'before reading');
  });

  test('writes through psql with the error code only', () => {
    assert.match(
      workflow,
      /^ {10}psql "\$PETROLEUM_STAGING_DB_URL" -v VERBOSITY=sqlstate -q -f "\$dir\/load\.sql"$/m,
    );
    // The load and the report of the files not read (F-351-2), each with the error code only.
    const files = workflow.split('\n').filter((line) => line.includes(' -f '));
    assert.equal(files.length, 2);
    for (const line of files)
      assert.match(line, /psql "\$PETROLEUM_STAGING_DB_URL" -v VERBOSITY=sqlstate /);
  });
});
