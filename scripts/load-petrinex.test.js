// Tests of scripts/load-petrinex.js (F-252 step 3; F-331): a month's file becomes rows and held
// well-months, the rows become one transaction that only adds versions, under the size guard.
// Made-up wells and volumes only. What the SQL does in a database: petrinex-loader.db-test.js.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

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
const held = join(dir, 'held.csv');
writeFileSync(held, '');

describe('load-petrinex.js', () => {
  test('month: the rows of the wells asked for, and no others', () => {
    const out = run('month', vol, '2026-08', uwis, held);
    assert.equal(out.status, 0, out.stderr);
    assert.equal(out.stdout, '00/11-23-030-27W4/2,2026-08-01,310.500,120.250,,,744\n');
    assert.match(out.stderr, /2026-08: 1 of 2 wells produced\./);
  });

  test('month: a well with an unreadable line is held, its UWI and month only', () => {
    const odd = join(dir, 'odd.CSV');
    writeFileSync(
      odd,
      [
        HEADER,
        '2026-08,"EXAMPLE ENERGY, LTD.",PROD,OIL,WI,100112303027W402,310.5,,744',
        '2026-08,"EXAMPLE ENERGY, LTD.",PROD,GAS,WI,100112303027W402,12x,,',
      ].join('\n'),
    );
    const heldHere = join(dir, 'held-here.csv');
    writeFileSync(heldHere, '');
    const out = run('month', odd, '2026-08', uwis, heldHere);
    assert.equal(out.status, 0, out.stderr);
    assert.equal(out.stdout, '');
    assert.equal(readFileSync(heldHere, 'utf8'), '00/11-23-030-27W4/2,2026-08-01\n');
    assert.match(out.stderr, /1 lines unreadable, 1 wells held/);
    assert.doesNotMatch(out.stderr, /310|12x/);
  });

  test('month: a wells list with a line that is not a UWI is refused', () => {
    const odd = join(dir, 'odd-uwis.txt');
    writeFileSync(odd, '00/11-23-030-27W4/2\nnot a well\n');
    const out = run('month', vol, '2026-08', odd, held);
    assert.equal(out.status, 2);
    assert.equal(out.stdout, '');
  });

  test('month: a file of another month is refused', () => {
    const out = run('month', vol, '2026-07', uwis, held);
    assert.equal(out.status, 1);
    assert.match(out.stderr, /holds 2026-08, not 2026-07/);
    assert.equal(out.stdout, '');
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
        held,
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
      /^\\set ON_ERROR_STOP on\nbegin isolation level read committed;\nselect pg_advisory_xact_lock_shared\(732303230323\);\ndo \$\$ begin if [^\n]+ is distinct from 'a{32}' then raise exception [^\n]+ end \$\$;/,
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
      /values \('https:\/\/www\.petrinex\.gov\.ab\.ca\/publicdata\/API\/Files\/AB\/Vol\/', 'duvernay', '2022-01-01', '2026-08-01', 56, 1, 2, \(select count\(\*\) from changed\), \(select count\(\*\) from gone\), 0\)/,
    );
    assert.match(
      sql,
      /where uwi in \(select uwi from looked_for\) and month between '2022-01-01' and '2026-08-01'/,
    );
    assert.match(sql, /from petro\.well_production_current;\n$/);
    assert.match(sql, /pg_database_size\(current_database\(\)\) \+ 1000 > 471859200/);
    assert.ok(sql.indexOf('Size guard') < sql.indexOf('commit;'));
  });

  test('sql: rows in another form, or none, load nothing', () => {
    const bad = join(dir, 'bad.csv');
    writeFileSync(bad, "00/11-23-030-27W4/2,2026-08-01,1.000'); drop table x; --,,,,\n");
    const refused = run('sql', bad, held, uwis, '-', '2026-08', '2026-08', '1', '0');
    assert.equal(refused.status, 2);
    assert.equal(refused.stdout, '');
    assert.doesNotMatch(refused.stderr, /drop table/);
    const empty = join(dir, 'empty.csv');
    writeFileSync(empty, '');
    assert.equal(run('sql', empty, held, uwis, '-', '2026-08', '2026-08', '1', '0').status, 2);
  });

  test('sql: more than 20 held well-months, a held line in another form, or a row outside the months read, load nothing', () => {
    const rows = join(dir, 'one.csv');
    writeFileSync(rows, '00/11-23-030-27W4/2,2026-08-01,1.000,,,,1\n');
    const many = join(dir, 'many-held.csv');
    writeFileSync(
      many,
      Array.from({ length: 21 }, (_, i) => `00/${String(i + 30)}-23-030-27W4/2,2026-08-01\n`).join(
        '',
      ),
    );
    const manyUwis = join(dir, 'many-uwis.txt');
    writeFileSync(
      manyUwis,
      [
        '00/11-23-030-27W4/2',
        ...Array.from({ length: 21 }, (_, i) => `00/${String(i + 30)}-23-030-27W4/2`),
      ].join('\n'),
    );
    const tooMany = run('sql', rows, many, manyUwis, '-', '2026-08', '2026-08', '1', '0');
    assert.equal(tooMany.status, 2);
    assert.match(tooMany.stderr, /21 well-months could not be read/);
    const oddHeld = join(dir, 'odd-held.csv');
    writeFileSync(oddHeld, '00/11-23-030-27W4/2,2026-08-01,1.000\n');
    assert.equal(run('sql', rows, oddHeld, uwis, '-', '2026-08', '2026-08', '1', '0').status, 2);
    assert.equal(run('sql', rows, held, uwis, '-', '2026-07', '2026-07', '1', '0').status, 2);
    assert.equal(run('sql', rows, held, uwis, '-', '2026-08', '2026-08', '1', '0').status, 0);
  });

  // F-331-D1-05: the workflow, still off, calls the loader as it now reads, and needs schema 27
  // before it downloads anything.
  test('the workflow hands the loader its wells and held months, and waits for schema 27', () => {
    const workflow = readFileSync(
      fileURLToPath(new URL('../.github/workflows-off/load-petrinex.yml', import.meta.url)),
      'utf8',
    ).replace(/\\\n\s*/g, '');
    assert.match(
      workflow,
      /load-petrinex\.js"\s+month "\$csv" "\$month" uwis\.txt held\.csv >> rows\.csv/,
    );
    assert.match(
      workflow,
      /load-petrinex\.js sql "\$RUNNER_TEMP\/petrinex\/rows\.csv" "\$RUNNER_TEMP\/petrinex\/held\.csv" "\$RUNNER_TEMP\/petrinex\/uwis\.txt" "\$FORMATION" "\$FIRST_MONTH" "\$LAST_MONTH" "\$FILES" 0 >/,
    );
    assert.match(workflow, /if \[ "\$version" -lt 27 \]/);
    assert.ok(
      workflow.indexOf('-lt 27') < workflow.indexOf('curl '),
      'checked before any download',
    );
  });
});
