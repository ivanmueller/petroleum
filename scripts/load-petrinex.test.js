// Tests of scripts/load-petrinex.js (F-252 step 3; F-331; F-338): a month's file becomes rows, and
// the wells whose line cannot be read become months not read; both become one transaction that
// only adds versions, under the size guard.
// Made-up wells and volumes only. What the SQL does in a database: petrinex-loader.db-test.js.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { TEMPORARY } from './load-petrinex.js';

// What a loader workflow hands every write (F-323-2): the applied migrations' fingerprint.
process.env.PETRO_MIGRATIONS_APPLIED = 'a'.repeat(32);

const SCRIPT = fileURLToPath(new URL('./load-petrinex.js', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'load-petrinex-'));
after(() => {
  rmSync(dir, { recursive: true, force: true });
});

const run = (...args) =>
  spawnSync(process.execPath, ['--experimental-strip-types', SCRIPT, ...args], {
    encoding: 'utf8',
  });

const HEADER =
  'ProductionMonth,OperatorName,ActivityID,ProductID,FromToIDType,FromToIDIdentifier,Volume,Energy,Hours';
const vol = join(dir, 'Vol_2026-08-AB.CSV');
writeFileSync(
  vol,
  [
    HEADER,
    '2026-08,"EXAMPLE ENERGY, LTD.",PROD,OIL,WI,100112303027W402,310.5,,744',
    '2026-08,"EXAMPLE ENERGY, LTD.",PROD,GAS,WI,100112303027W402,120.25,,',
    '2026-08,"EXAMPLE ENERGY, LTD.",PROD,GAS,WI,100020606503W400,9,,100',
    '2026-08,"EXAMPLE ENERGY, LTD.",FUEL,GAS,WI,100112303027W402,5,,',
    '',
  ].join('\r\n'),
);
const uwis = join(dir, 'uwis.txt');
writeFileSync(uwis, '00/11-23-030-27W4/2\n00/01-27-030-27W4/0\n');
const none = join(dir, 'none.csv');
writeFileSync(none, '');
/** A fresh, empty not-read file for the month step to append to. */
let fresh = 0;
const notReadFile = () => {
  fresh += 1;
  const file = join(dir, `not-read-${String(fresh)}.csv`);
  writeFileSync(file, '');
  return file;
};

describe('load-petrinex.js', () => {
  test('month: the rows of the wells asked for, and no others', () => {
    const notRead = notReadFile();
    const out = run('month', vol, '2026-08', uwis, notRead);
    assert.equal(out.status, 0, out.stderr);
    assert.equal(out.stdout, '00/11-23-030-27W4/2,2026-08-01,310.500,120.250,,,744\n');
    assert.match(
      out.stderr,
      /2026-08: 1 of 2 wells produced; 0 lines of 0 wells could not be read\./,
    );
    assert.equal(readFileSync(notRead, 'utf8'), '');
  });

  // F-338: the well with a line that cannot be read becomes a month not read; the others load.
  test('month: a well whose line cannot be read is a month not read, the others its rows', () => {
    const odd = join(dir, 'odd.CSV');
    writeFileSync(
      odd,
      [
        HEADER,
        '2026-08,"EXAMPLE ENERGY, LTD.",PROD,OIL,WI,100112303027W402,310.5,,744',
        '2026-08,"EXAMPLE ENERGY, LTD.",PROD,GAS,WI,100112303027W402,12x,,',
        '2026-08,"EXAMPLE ENERGY, LTD.",PROD,OIL,WI,100012703027W400,5,,9999',
        '2026-08,"EXAMPLE ENERGY, LTD.",PROD,GAS,WI,100020606503W400,9,,100',
      ].join('\n'),
    );
    const notRead = notReadFile();
    writeFileSync(notRead, '00/11-23-030-27W4/2,2026-07-01\n');
    const both = join(dir, 'both-uwis.txt');
    writeFileSync(both, '00/11-23-030-27W4/2\n00/01-27-030-27W4/0\n00/02-06-065-03W4/0\n');
    const out = run('month', odd, '2026-08', both, notRead);
    assert.equal(out.status, 0, out.stderr);
    assert.equal(out.stdout, '00/02-06-065-03W4/0,2026-08-01,,9.000,,,100\n');
    // Appended, sorted by UWI; a volume or hours that cannot be read both hold the well.
    assert.equal(
      readFileSync(notRead, 'utf8'),
      '00/11-23-030-27W4/2,2026-07-01\n00/01-27-030-27W4/0,2026-08-01\n00/11-23-030-27W4/2,2026-08-01\n',
    );
    assert.match(
      out.stderr,
      /2026-08: 1 of 3 wells produced; 2 lines of 2 wells could not be read \(volume not a number 1, hours over 744 1\): line 3 \(volume not a number\); line 4 \(hours over 744\)\./,
    );
    // Counts only: no figure, no UWI in the log.
    assert.doesNotMatch(out.stderr, /310|12x|9999|W4|W40/);
  });

  // F-341: hours withheld: the row has the volumes and no hours, and the line counts them.
  test('month: hours Petrinex withheld leave the row its volumes and no hours', () => {
    const starred = join(dir, 'starred.CSV');
    writeFileSync(
      starred,
      [
        HEADER,
        '2026-08,"EXAMPLE ENERGY, LTD.",PROD,OIL,WI,100112303027W402,310.5,,***',
        '2026-08,"EXAMPLE ENERGY, LTD.",PROD,GAS,WI,100112303027W402,12.25,,***',
      ].join('\n'),
    );
    const notRead = notReadFile();
    const out = run('month', starred, '2026-08', uwis, notRead);
    assert.equal(out.status, 0, out.stderr);
    assert.equal(out.stdout, '00/11-23-030-27W4/2,2026-08-01,310.500,12.250,,,\n');
    assert.equal(readFileSync(notRead, 'utf8'), '');
    assert.match(
      out.stderr,
      /2026-08: 1 of 2 wells produced; 0 lines of 0 wells could not be read; hours withheld on 2 lines of 1 wells\.\n$/,
    );
    assert.doesNotMatch(out.stderr, /310|12\.25|W4/);
  });

  // F-379-5-R4-02 (the owner, 2026-12-03): a meridian letter in lower case is the same well,
  // read with W and its line named; any other identifier not in the form still refuses.
  test('month: a well identifier with its meridian in lower case is read as W, its line named', () => {
    const lower = join(dir, 'lower.CSV');
    writeFileSync(
      lower,
      [
        HEADER,
        '2026-08,"EXAMPLE ENERGY, LTD.",PROD,OIL,WI,100112303027w402,310.5,,744',
        '2026-08,"EXAMPLE ENERGY, LTD.",PROD,GAS,WI,100112303027W402,120.25,,',
      ].join('\n'),
    );
    const out = run('month', lower, '2026-08', uwis, notReadFile());
    assert.equal(out.status, 0, out.stderr);
    assert.equal(out.stdout, '00/11-23-030-27W4/2,2026-08-01,310.500,120.250,,,744\n');
    assert.match(
      out.stderr,
      /2026-08: 1 of 2 wells produced; 0 lines of 0 wells could not be read; a well's meridian in lower case, read as W: line 2\.\n$/,
    );
    assert.doesNotMatch(out.stderr, /310|w402|W402/);
    writeFileSync(
      lower,
      [HEADER, '2026-08,"EXAMPLE ENERGY, LTD.",PROD,OIL,WI,100112303027w702,310.5,,744'].join('\n'),
    );
    const refused = run('month', lower, '2026-08', uwis, notReadFile());
    assert.notEqual(refused.status, 0);
    assert.match(refused.stderr, /2026-08: Line 2: a well's production whose well identifier/);
  });

  // F-340: why lines could not be read, by kind, in fixed words and their order; never a value.
  test('month: the lines that could not be read are counted by kind, naming no value', () => {
    const marked = join(dir, 'marked.CSV');
    writeFileSync(
      marked,
      [
        HEADER,
        '2026-08,"EXAMPLE ENERGY, LTD.",PROD,OIL,WI,100112303027W402,,,744',
        '2026-08,"EXAMPLE ENERGY, LTD.",PROD,GAS,WI,100112303027W402,MARKER1,,',
        '2026-08,"EXAMPLE ENERGY, LTD.",PROD,OIL,WI,100012703027W400,-4.5,,',
        '2026-08,"EXAMPLE ENERGY, LTD.",PROD,GAS,WI,100012703027W400,5,,MARKER2',
        '2026-08,"EXAMPLE ENERGY, LTD.",PROD,WATER,WI,100012703027W400,5,,0007',
      ].join('\n'),
    );
    const out = run('month', marked, '2026-08', uwis, notReadFile());
    assert.equal(out.status, 0, out.stderr);
    assert.match(
      out.stderr,
      /2026-08: 0 of 2 wells produced; 5 lines of 2 wells could not be read \(volume blank 1, volume negative 1, volume not a number 1, hours with leading zeros 1, hours with letters 1\): line 2 \(volume blank\); line 3 \(volume not a number\); line 4 \(volume negative\); line 5 \(hours with letters\); line 6 \(hours with leading zeros\)\.\n$/,
    );
    assert.doesNotMatch(out.stderr, /MARKER|4\.5|0007|W4/);
  });

  // F-379-5: at most 20 lines named, the rest counted; a record cut short refuses the month.
  test('month: names at most 20 lines, and refuses a record cut short by its line', () => {
    const many = join(dir, 'many.CSV');
    const blank = '2026-08,"EXAMPLE ENERGY, LTD.",PROD,OIL,WI,100112303027W402,,,';
    writeFileSync(many, [HEADER, ...Array.from({ length: 23 }, () => blank)].join('\n'));
    const out = run('month', many, '2026-08', uwis, notReadFile());
    assert.equal(out.status, 0, out.stderr);
    assert.match(out.stderr, /: line 2 \(volume blank\); line 3 \(volume blank\);/);
    assert.match(out.stderr, /line 21 \(volume blank\), and 3 more\.\n$/);
    assert.doesNotMatch(out.stderr, /line 22/);

    const cut = join(dir, 'cut.CSV');
    writeFileSync(
      cut,
      [
        HEADER,
        '2026-08,"EXAMPLE ENERGY, LTD.",PROD,OIL,WI,100112303027W402,310.5,,744',
        '',
        '2026-08,"EXAMPLE ENERGY, LTD.",PROD,GAS,WI,100012703027W400,2',
      ].join('\n'),
    );
    const notRead = notReadFile();
    const refused = run('month', cut, '2026-08', uwis, notRead);
    assert.equal(refused.status, 1);
    assert.equal(refused.stdout, '');
    assert.equal(refused.stderr, "2026-08: Line 4: a record without its header's fields.\n");
    assert.equal(readFileSync(notRead, 'utf8'), '');
  });

  test('month: without a not-read file, the run is refused', () => {
    const out = run('month', vol, '2026-08', uwis);
    assert.equal(out.status, 2);
    assert.equal(out.stdout, '');
  });

  test('month: a wells list with a line that is not a UWI is refused', () => {
    const odd = join(dir, 'odd-uwis.txt');
    writeFileSync(odd, '00/11-23-030-27W4/2\nnot a well\n');
    const out = run('month', vol, '2026-08', odd, notReadFile());
    assert.equal(out.status, 2);
    assert.equal(out.stdout, '');
  });

  test('month: a file of another month is refused', () => {
    const out = run('month', vol, '2026-07', uwis, notReadFile());
    assert.equal(out.status, 1);
    assert.match(out.stderr, /not of 2026-07: the file is not the one asked for/);
    assert.equal(out.stdout, '');
  });

  // F-331-2-D1-04, F-339-D1-02: what the log gets names the month asked for, never a field.
  test('month: a malformed month field is refused, and never printed', () => {
    const odd = join(dir, 'Vol_odd-AB.CSV');
    writeFileSync(
      odd,
      [HEADER, 'MARKER-1234,"EXAMPLE ENERGY, LTD.",PROD,OIL,WI,100112303027W402,1,,', ''].join(
        '\r\n',
      ),
    );
    const notRead = notReadFile();
    const out = run('month', odd, '2026-08', uwis, notRead);
    assert.equal(out.status, 1);
    assert.match(out.stderr, /not of 2026-08/);
    assert.doesNotMatch(out.stderr, /MARKER/);
    assert.equal(out.stdout, '');
    assert.equal(readFileSync(notRead, 'utf8'), '');
  });

  // F-339-D1-01: a record over two lines, its activity quoted with a line break, is read whole.
  test('month: a record that runs over two lines is read as one', () => {
    const split = join(dir, 'Vol_split-AB.CSV');
    writeFileSync(
      split,
      [
        HEADER,
        '2026-08,"EXAMPLE ENERGY, LTD.",PROD,OIL,WI,100112303027W402,10,,',
        '2026-08,"EXAMPLE ENERGY, LTD.","',
        'PROD",OIL,WI,100112303027W402,20,,',
        '',
      ].join('\r\n'),
    );
    const out = run('month', split, '2026-08', uwis, notReadFile());
    assert.equal(out.status, 0, out.stderr);
    assert.equal(out.stdout, '00/11-23-030-27W4/2,2026-08-01,30.000,,,,\n');
  });

  test('sql: one transaction that only adds, records the load and checks the size', () => {
    const rows = join(dir, 'rows.csv');
    writeFileSync(
      rows,
      '00/11-23-030-27W4/2,2026-07-01,300.000,,,,700\n00/11-23-030-27W4/2,2026-08-01,310.500,120.250,,,744\n',
    );
    const sql = execFileSync(
      process.execPath,
      [
        '--experimental-strip-types',
        SCRIPT,
        'sql',
        rows,
        none,
        uwis,
        'duvernay',
        '2022-01',
        '2026-08',
        '56',
        '1000',
      ],
      { encoding: 'utf8' },
    );
    assert.match(
      sql,
      /^\\set ON_ERROR_STOP on\nbegin isolation level read committed;\nset local lock_timeout = '10min';\nselect pg_advisory_xact_lock\(732303230325\);\nselect pg_advisory_xact_lock_shared\(732303230323\);\ndo \$\$ begin if [^\n]+ is distinct from 'a{32}' then raise exception [^\n]+ end \$\$;/,
    );
    // F-331: nothing is changed or deleted; versions are added.
    assert.doesNotMatch(sql, /\b(delete|truncate|update)\b/i);
    assert.match(
      sql,
      /copy incoming \(uwi, month, oil_m3, gas_e3m3, water_m3, condensate_m3, hours\) from stdin/,
    );
    assert.match(sql, /insert into petro\.well_production \(/);
    assert.match(
      sql,
      /values \('https:\/\/www\.petrinex\.gov\.ab\.ca\/publicdata\/API\/Files\/AB\/Vol\/', 'duvernay', '2022-01-01', '2026-08-01', 56, 1, 2, \(select count\(\*\) from changed\), \(select count\(\*\) from gone\), \(select count\(\*\) from not_read_in\)\)/,
    );
    assert.match(
      sql,
      /where uwi in \(select uwi from looked_for\) and month between '2022-01-01' and '2026-08-01'/,
    );
    assert.match(sql, /from petro\.well_production_current;\n$/);
    // What stays is measured: every temporary table is left out, and nothing else (F-576-2).
    const made = [...sql.matchAll(/create temp table (\w+) /g)].map(([, name]) => name);
    assert.deepEqual(TEMPORARY, made);
    assert.ok(
      sql.includes(
        `if pg_database_size(current_database()) - (select sum(pg_total_relation_size(t::regclass)) from unnest(array[${made.map((t) => `'pg_temp.${t}'`).join(', ')}]) t) + 1000 > 471859200 then`,
      ),
    );
    assert.match(sql, /Size guard[^\n]+ using errcode = 'PL003';/);
    assert.ok(sql.indexOf('Size guard') < sql.indexOf('commit;'));
  });

  test('sql: rows in another form, or none, load nothing', () => {
    const bad = join(dir, 'bad.csv');
    writeFileSync(bad, "00/11-23-030-27W4/2,2026-08-01,1.000'); drop table x; --,,,,\n");
    const refused = run('sql', bad, none, uwis, '-', '2026-08', '2026-08', '1', '0');
    assert.equal(refused.status, 2);
    assert.equal(refused.stdout, '');
    assert.doesNotMatch(refused.stderr, /drop table/);
    // No rows and nothing not read: the SQL decides (it refuses, unless all the run does is close
    // months not read before; F-338-R1-03).
    const empty = join(dir, 'empty.csv');
    writeFileSync(empty, '');
    const nothing = run('sql', empty, none, uwis, '-', '2026-08', '2026-08', '1', '0');
    assert.equal(nothing.status, 0, nothing.stderr);
    assert.match(nothing.stdout, /No production found for these wells: nothing was loaded\./);
  });

  test('sql: a row outside the months read, or a well-month twice, loads nothing', () => {
    const rows = join(dir, 'one.csv');
    writeFileSync(rows, '00/11-23-030-27W4/2,2026-08-01,1.000,,,,1\n');
    assert.equal(run('sql', rows, none, uwis, '-', '2026-07', '2026-07', '1', '0').status, 2);
    const twice = join(dir, 'twice.csv');
    writeFileSync(
      twice,
      '00/11-23-030-27W4/2,2026-08-01,1.000,,,,1\n00/11-23-030-27W4/2,2026-08-01,2.000,,,,1\n',
    );
    assert.equal(run('sql', twice, none, uwis, '-', '2026-08', '2026-08', '1', '0').status, 2);
    assert.equal(run('sql', rows, none, uwis, '-', '2026-08', '2026-08', '1', '0').status, 0);
  });

  // F-338: the months not read are checked as the rows are, and past 20 the run is refused.
  test('sql: months not read are loaded as such, checked, and past 20 refused', () => {
    const rows = join(dir, 'nr-rows.csv');
    writeFileSync(rows, '00/11-23-030-27W4/2,2026-08-01,1.000,,,,1\n');
    const nr = (name, lines) => {
      const file = join(dir, name);
      writeFileSync(file, lines.length ? `${lines.join('\n')}\n` : '');
      return file;
    };
    const one = nr('nr-one.csv', ['00/01-27-030-27W4/0,2026-08-01']);
    const made = run('sql', rows, one, uwis, '-', '2026-08', '2026-08', '1', '0');
    assert.equal(made.status, 0, made.stderr);
    assert.match(
      made.stdout,
      /copy not_read_in \(uwi, month\) from stdin with \(format csv\);\n00\/01-27-030-27W4\/0,2026-08-01\n\\\.\n/,
    );
    assert.match(
      made.stdout,
      /select s\.uwi, s\.month, load\.id, 'not_read' from still_not_read s, load/,
    );
    assert.match(
      made.stdout,
      /> 20 then\n {4}raise exception 'Too many well-months could not be read/,
    );
    assert.doesNotMatch(made.stdout, /\b(delete|truncate|update)\b/i);
    // Only months not read, no rows: loaded (the file had lines; the wells were looked for).
    const empty = nr('nr-no-rows.csv', []);
    assert.equal(run('sql', empty, one, uwis, '-', '2026-08', '2026-08', '1', '0').status, 0);
    const refused = (file, why) => {
      const out = run('sql', rows, file, uwis, '-', '2026-08', '2026-08', '1', '0');
      assert.equal(out.status, 2, why);
      assert.equal(out.stdout, '', why);
      assert.doesNotMatch(out.stderr, /W4/, why);
    };
    refused(nr('nr-form.csv', ["00/01-27-030-27W4/0,2026-08-01'); drop table x; --"]), 'form');
    refused(nr('nr-window.csv', ['00/01-27-030-27W4/0,2026-07-01']), 'outside the months read');
    refused(
      nr('nr-twice.csv', ['00/01-27-030-27W4/0,2026-08-01', '00/01-27-030-27W4/0,2026-08-01']),
      'twice',
    );
    refused(nr('nr-both.csv', ['00/11-23-030-27W4/2,2026-08-01']), 'both read and not read');
    refused(nr('nr-other.csv', ['00/03-27-030-27W4/0,2026-08-01']), 'a well not asked for');
    const many = join(dir, 'many-uwis.txt');
    const wells = Array.from(
      { length: 21 },
      (_, i) => `00/${String(i + 10).padStart(2, '0')}-27-030-27W4/0`,
    );
    writeFileSync(many, `${['00/11-23-030-27W4/2', ...wells].join('\n')}\n`);
    const twenty = nr(
      'nr-20.csv',
      wells.slice(0, 20).map((w) => `${w},2026-08-01`),
    );
    assert.equal(run('sql', rows, twenty, many, '-', '2026-08', '2026-08', '1', '0').status, 0);
    const over = nr(
      'nr-21.csv',
      wells.map((w) => `${w},2026-08-01`),
    );
    const out = run('sql', rows, over, many, '-', '2026-08', '2026-08', '1', '0');
    assert.equal(out.status, 2);
    assert.equal(out.stdout, '');
    assert.match(out.stderr, /21 well-months could not be read, more than 20/);
  });

  // F-331-D1-05, F-338: the workflow calls the loader as it now reads, and needs schema 28 before
  // it downloads anything.
  test('the workflow hands the loader its wells and months not read, and waits for schema 39', () => {
    const workflow = readFileSync(
      fileURLToPath(new URL('../.github/workflows/load-petrinex.yml', import.meta.url)),
      'utf8',
    ).replace(/\\\n\s*/g, '');
    assert.match(
      workflow,
      /load-petrinex\.js"\s+month "\$csv" "\$month" uwis\.txt not-read\.csv >> rows\.csv/,
    );
    assert.match(workflow, /: > rows\.csv\n\s*: > not-read\.csv\n/);
    assert.match(
      workflow,
      /load-petrinex\.js sql "\$RUNNER_TEMP\/petrinex\/rows\.csv" "\$RUNNER_TEMP\/petrinex\/not-read\.csv" "\$RUNNER_TEMP\/petrinex\/uwis\.txt" "\$FORMATION" "\$FIRST_MONTH" "\$LAST_MONTH" "\$FILES" 0 >/,
    );
    assert.match(workflow, /if \[ "\$version" -lt 39 \]/);
    assert.ok(
      workflow.indexOf('-lt 39') < workflow.indexOf('curl '),
      'checked before any download',
    );
  });

  // F-331-2: the workflow's two steps that read, run as they stand with stand-ins for psql, curl,
  // unzip and the loader, in a folder of their own. Made-up wells only.
  const workflowText = readFileSync(
    fileURLToPath(new URL('../.github/workflows/load-petrinex.yml', import.meta.url)),
    'utf8',
  );
  /** The run script of one step, as GitHub hands it to bash. */
  const stepScript = (name) => {
    const start = workflowText.indexOf(`      - name: ${name}\n`);
    assert.ok(start >= 0, name);
    const rest = workflowText.slice(start).split('\n').slice(1);
    const at = rest.findIndex((line) => line === '        run: |');
    const body = [];
    for (const line of rest.slice(at + 1)) {
      if (line !== '' && !line.startsWith('          ')) break;
      body.push(line.slice(10));
    }
    return body.join('\n');
  };
  /** Runs a step with stand-in commands (name → shell body); returns its status, output and env. */
  const runStep = (name, stubs) => {
    const root = mkdtempSync(join(tmpdir(), 'petrinex-step-'));
    try {
      const bin = join(root, 'bin');
      const temp = join(root, 'temp');
      mkdirSync(bin);
      mkdirSync(join(temp, 'petrinex'), { recursive: true });
      writeFileSync(join(temp, 'petrinex', 'uwis.txt'), 'W1\n');
      const env = join(root, 'env');
      writeFileSync(env, '');
      const calls = join(root, 'calls');
      writeFileSync(calls, '');
      for (const [command, body] of Object.entries(stubs)) {
        writeFileSync(join(bin, command), `#!/bin/bash\necho ${command} >> "${calls}"\n${body}\n`);
        chmodSync(join(bin, command), 0o755);
      }
      const result = spawnSync('bash', ['-e', '-c', stepScript(name)], {
        cwd: root,
        encoding: 'utf8',
        env: {
          PATH: `${bin}:${process.env.PATH}`,
          RUNNER_TEMP: temp,
          GITHUB_ENV: env,
          GITHUB_WORKSPACE: root,
          PETROLEUM_STAGING_DB_URL: 'postgresql://postgres:pw@db.example.invalid:5432/postgres',
        },
      });
      let uwisAfter = '';
      try {
        uwisAfter = readFileSync(join(temp, 'petrinex', 'uwis.txt'), 'utf8');
      } catch {
        // No list was written.
      }
      return {
        status: result.status,
        out: result.stdout + result.stderr,
        env: readFileSync(env, 'utf8'),
        calls: readFileSync(calls, 'utf8').trim().split('\n').filter(Boolean),
        uwis: uwisAfter,
      };
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  };

  // The months the step reads, as it works them out: January of the fifth year before this one, while
  // Petrinex still gives that year (F-569-6), to this month.
  const today = new Date();
  const window = [];
  for (
    let y = today.getUTCFullYear() - 5, m = 1;
    y < today.getUTCFullYear() || (y === today.getUTCFullYear() && m <= today.getUTCMonth() + 1);
    m === 12 ? ((m = 1), (y += 1)) : (m += 1)
  )
    window.push(`${String(y)}-${String(m).padStart(2, '0')}`);
  const last = window.length - 1;
  /**
   * A stand-in for curl: the month in the address picks the answer. `answers` maps a month to
   * `404`, `500`, `exit <n>` (no answer) or `bad` (an archive that does not open); any other
   * month is a good file.
   */
  const curl = (answers) => {
    const cases = Object.entries(answers)
      .map(([month, answer]) => {
        if (answer.startsWith('exit ')) return `  *"/${month}/"*) exit ${answer.slice(5)} ;;`;
        if (answer === 'bad') return `  *"/${month}/"*) echo bad > "$out"; printf 200 ;;`;
        return `  *"/${month}/"*) printf ${answer} ;;`;
      })
      .join('\n');
    return [
      'out=""; prev=""; for a in "$@"; do [ "$prev" = "-o" ] && out="$a"; prev="$a"; url="$a"; done',
      `case "$url" in\n${cases}\n  *) echo good > "$out"; printf 200 ;;\nesac`,
    ].join('\n');
  };
  // A stand-in for unzip: an archive reading "good" opens into one table; anything else fails.
  const unzip = [
    // Called as: unzip -q -o <archive> -d <folder>.
    'src="$3"; dir="$5"',
    'case "$src" in *"*"*) touch "$dir/Vol.CSV"; exit 0 ;; esac',
    'grep -qx good "$src" || exit 9',
  ].join('\n');
  const loader = 'echo "W1,row"';
  const read = (answers) =>
    runStep("Read each month's file", { curl: curl(answers), unzip, node: loader });
  const months = (from, to) => Object.fromEntries(window.slice(from, to).map((m) => [m, '404']));

  test('the workflow passes over up to four months at the end that Petrinex has no file for', () => {
    const out = read(months(last - 2));
    assert.equal(out.status, 0, out.out);
    assert.match(out.env, new RegExp(`^LAST_MONTH=${window[last - 3]}$`, 'm'));
    assert.match(out.env, new RegExp(`^FILES=${String(window.length - 3)}$`, 'm'));
    const five = read(months(last - 4));
    assert.notEqual(five.status, 0);
    assert.match(five.out, /More than four months are missing at the end/);
    const middle = read({ [window[3]]: '404' });
    assert.notEqual(middle.status, 0);
    assert.match(middle.out, new RegExp(`gave no file for ${window[3]}, but one for ${window[4]}`));
  });

  // F-569-6: the fifth year before goes when Petrinex drops it; no other month does.
  test('the workflow begins at the first month Petrinex still gives, the fourth year at the latest', () => {
    const begins = (out) => /^FIRST_MONTH=(.*)$/m.exec(out.env)?.[1];
    const whole = read({});
    assert.equal(whole.status, 0, whole.out);
    assert.equal(begins(whole), window[0]);
    assert.match(whole.env, new RegExp(`^FILES=${String(window.length)}$`, 'm'));
    for (const gone of [5, 12]) {
      const out = read(months(0, gone));
      assert.equal(out.status, 0, out.out);
      assert.equal(begins(out), window[gone]);
      assert.match(out.env, new RegExp(`^FILES=${String(window.length - gone)}$`, 'm'));
    }
    // The fourth year's own first month missing, or one missing after a file: nothing is loaded.
    for (const answers of [months(0, 13), months(12, 13), months(3, 5)]) {
      const out = read(answers);
      assert.notEqual(out.status, 0);
      assert.match(out.out, /gave no file for.*; nothing was loaded/);
      assert.equal(begins(out), undefined);
    }
    // Another answer there is a failure, never a month no longer given.
    const failed = read({ [window[0]]: '500' });
    assert.notEqual(failed.status, 0);
    assert.match(failed.out, new RegExp(`answered HTTP 500 for ${window[0]}`));
  });

  // F-331-2-D1-02: a failure that is not Petrinex saying "no such file" stops the run, even where
  // a month not yet published would have been passed over.
  test('the workflow stops at a download that fails, whatever the months after it', () => {
    const newest = window[last - 3];
    for (const [answer, message] of [
      ['exit 28', `file for ${newest} could not be downloaded \\(curl exit 28\\)`],
      ['500', `answered HTTP 500 for ${newest}`],
      ['403', `answered HTTP 403 for ${newest}`],
      ['bad', `file for ${newest} did not open as an archive`],
    ]) {
      const out = read({ ...months(last - 2), [newest]: answer });
      assert.notEqual(out.status, 0, answer);
      assert.match(out.out, new RegExp(`::error::Petrinex.*${message}`), answer);
      assert.doesNotMatch(out.env, /LAST_MONTH=/, answer);
    }
  });

  // F-331-2-D1-03: the wells and what chooses among them come from one psql call, one statement; the
  // choice and the label are near-production.test.js's.
  test('the workflow hands the wells read in one statement to what chooses them', () => {
    const name = 'List the wells to look for';
    const list = (node, psql = `printf '{"wells":[]}'`) => runStep(name, { psql, node });
    // Called as: node --experimental-strip-types <script> wells.json uwis.txt.
    const choose = `case "$2" in */scripts/near-production.js) ;; *) exit 9 ;; esac
grep -q wells "$3" || exit 9
echo W7 > "$4"
echo duvernay`;
    const ok = list(choose);
    assert.equal(ok.status, 0, ok.out);
    assert.deepEqual(ok.calls, ['psql', 'node']);
    assert.equal(ok.uwis, 'W7\n');
    assert.match(ok.env, /^FORMATION=duvernay$/m);
    const odd = list('echo "Not A Name"');
    assert.notEqual(odd.status, 0);
    assert.match(odd.out, /Unexpected formation name/);
    for (const out of [list('exit 1'), list(choose, 'exit 3')]) {
      assert.notEqual(out.status, 0);
      assert.doesNotMatch(out.env, /FORMATION/);
    }
    assert.equal(stepScript(name).split(/\bpsql\b/).length - 1, 1);
  });
});
