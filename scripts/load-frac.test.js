// Tests of scripts/load-frac.js (F-288): the wells read become one transaction that replaces the
// copy under the size guard. Made-up wells only; the reading itself is tested in
// packages/domain/src/frac.test.ts.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

// What a loader workflow hands every write (F-323-2): the applied migrations' fingerprint.
process.env.PETRO_MIGRATIONS_APPLIED = 'a'.repeat(32);

const SCRIPT = fileURLToPath(new URL('./load-frac.js', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'load-frac-'));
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

const WELL = {
  uwi: '00/11-23-030-27W4/0',
  licenceNumber: '0999999',
  firstFracDate: '2030-01-02',
  lastFracDate: '2030-01-20',
  fracs: 1,
  stages: 30,
  waterM3: '40000.5',
  waterUnknownReports: 0,
  proppantUnknownComponents: 0,
  refracUnknownComponents: 0,
  proppantT: '4784.9',
  upgradeHintT: '0',
  refracProppantT: '0',
  maxTvdM: '2233.5',
  suspect: false,
};

describe('load-frac.js sql', () => {
  test('writes one transaction: the copy replaced, the load recorded, the size guard', () => {
    const path = file('ok.json', {
      wells: [
        WELL,
        { ...WELL, uwi: '00/11-23-030-27W4/2', stages: null, maxTvdM: null },
        // Water unknown (F-333): an empty field, with the count of reports that gave none.
        { ...WELL, uwi: '00/11-23-030-27W4/3', fracs: 3, waterM3: null, waterUnknownReports: 2 },
        // Proppant left out (F-360): empty fields, with both counts.
        {
          ...WELL,
          uwi: '00/11-23-030-27W4/4',
          proppantT: null,
          upgradeHintT: null,
          refracProppantT: null,
          proppantUnknownComponents: 1,
          refracUnknownComponents: 2,
        },
      ],
      sourceDate: '2030-01-28',
    });
    const out = run('sql', path, '1000');
    assert.equal(out.status, 0, out.stderr);
    const sql = out.stdout;
    assert.match(
      sql,
      /^\\set ON_ERROR_STOP on\nbegin isolation level read committed;\nset local lock_timeout = '10min';\nselect pg_advisory_xact_lock\(732303230325\);\nselect pg_advisory_xact_lock_shared\(732303230323\);\ndo \$\$ begin if [^\n]+ is distinct from 'a{32}' then raise exception [^\n]+ end \$\$;\nselect 'Wells in this file: 4; in the last load: ' [^\n]+;\ndo \$\$\nbegin\n {2}if 4::bigint \* 100 < 99 \* coalesce\(\(select wells from petro\.frac_loads order by id desc limit 1\), 0\)::bigint then\n {4}raise exception '[^']+' using errcode = 'PF001';\n {2}end if;\nend\n\$\$;\ntruncate petro\.frac_wells;/,
    );
    assert.match(
      sql,
      /"00\/11-23-030-27W4\/0","0999999","2030-01-02","2030-01-20","1","30","40000\.5","0","4784\.9","0","0","0","0","2233\.5","false"/,
    );
    // Nulls as empty fields.
    assert.match(
      sql,
      /"00\/11-23-030-27W4\/2","0999999","2030-01-02","2030-01-20","1",,"40000\.5","0"/,
    );
    assert.match(
      sql,
      /"00\/11-23-030-27W4\/3","0999999","2030-01-02","2030-01-20","3","30",,"2","4784\.9"/,
    );
    assert.match(
      sql,
      /stages, water_m3, water_unknown_reports, proppant_t, upgrade_hint_t, refrac_proppant_t, proppant_unknown_components, refrac_unknown_components, max_tvd_m,/,
    );
    assert.match(
      sql,
      /"00\/11-23-030-27W4\/4","0999999","2030-01-02","2030-01-20","1","30","40000\.5","0",,,,"1","2",/,
    );
    assert.match(
      sql,
      /insert into petro\.frac_loads \(source_url, source_date, wells, skipped\) values \('https:\/\/static\.aer\.ca\/[^']+', '2030-01-28', 4, 0\) returning 'Load ' \|\| id \|\| ' awaiting commit; [^']+' \|\| id \|\| ' before any retry\.' as load;/,
    );
    assert.match(sql, /pg_database_size\(current_database\(\)\) \+ 1000 > 471859200/);
    assert.match(sql, /commit;/);
  });

  test('refuses a well the reader would never write, without echoing it', () => {
    for (const bad of [
      { ...WELL, uwi: "00/11-23-030-27W4/0'; drop table x; --" },
      { ...WELL, proppantT: '1e9' },
      { ...WELL, lastFracDate: '2029-12-31' },
      { ...WELL, suspect: 'no' },
      // Water and its count disagree, or the count is impossible (F-333).
      { ...WELL, waterM3: null, waterUnknownReports: 0 },
      { ...WELL, waterM3: '0', waterUnknownReports: 1 },
      { ...WELL, waterM3: null, waterUnknownReports: 2 },
      { ...WELL, waterM3: null, waterUnknownReports: -1 },
      { ...WELL, waterM3: null, waterUnknownReports: 1.5 },
      { ...WELL, waterUnknownReports: undefined },
      { ...WELL, waterM3: '1e3' },
      // Proppant and its counts disagree (F-360).
      { ...WELL, proppantT: null, upgradeHintT: null },
      { ...WELL, proppantUnknownComponents: 1 },
      { ...WELL, proppantT: null, proppantUnknownComponents: 1 },
      { ...WELL, upgradeHintT: null },
      { ...WELL, refracProppantT: null },
      { ...WELL, refracUnknownComponents: 1 },
      { ...WELL, proppantUnknownComponents: -1 },
      { ...WELL, refracUnknownComponents: undefined },
      // Not a real day (F-333).
      { ...WELL, firstFracDate: '2030-02-30', lastFracDate: '2030-03-01' },
      { ...WELL, lastFracDate: '2030-04-31' },
    ]) {
      const out = run('sql', file('bad.json', { wells: [bad], skipped: 0, sourceDate: null }), '0');
      assert.equal(out.status, 1);
      assert.equal(out.stdout, '');
      assert.doesNotMatch(out.stderr, /drop table/);
    }
  });

  test('refuses a reading with lines skipped, from the reader before F-333-4', () => {
    const out = run(
      'sql',
      file('skipped.json', { wells: [WELL], skipped: 2, sourceDate: null }),
      '0',
    );
    assert.equal(out.status, 1);
    assert.equal(out.stdout, '');
    assert.match(out.stderr, /lines skipped/);
    assert.equal(
      run('sql', file('zero.json', { wells: [WELL], skipped: 0, sourceDate: null }), '0').status,
      0,
    );
  });

  test('refuses no wells, and a missing size', () => {
    assert.equal(run('sql', file('none.json', { wells: [], skipped: 0 }), '0').status, 2);
    assert.equal(run('sql', file('ok2.json', { wells: [WELL] })).status, 1);
  });
});

describe('load-frac.js read', () => {
  const HEADER =
    'Well_Licence_Number|Last_Submission_Date|UWI|Number_Of_Stages|Max_True_Vertical_Depth|Total_Water_Volume|Start_Date|End_Date|Component_Type|Component_Trade_Name|Component_Quantity_UOM|Total_Component_Volume_or_Weight|Component_Supplier_Name|Ingredient_Name';

  test('logs every unreadable line before it exits, even into a slow pipe (F-333-4-R1-02)', async () => {
    const lines = 10_000;
    const source = join(dir, 'many-bad.csv');
    writeFileSync(
      source,
      ['Disclaimer', HEADER, ...Array.from({ length: lines }, () => 'a|b')].join('\n'),
    );
    const out = join(dir, 'many-bad');
    const child = spawn(
      process.execPath,
      ['--experimental-strip-types', SCRIPT, 'read', source, out],
      { stdio: ['ignore', 'ignore', 'pipe'] },
    );
    // Nothing is read from the pipe for a while: the writes queue behind it.
    child.stderr.pause();
    await sleep(500);
    let text = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => {
      text += chunk;
    });
    child.stderr.resume();
    const code = await new Promise((resolve) => child.on('close', resolve));
    assert.equal(code, 3);
    assert.equal(text.match(/^Line \d+ cannot be read: field count\.$/gm)?.length, lines);
    assert.match(text, /^Line 10002 cannot be read: field count\.$/m);
    assert.match(
      text,
      /10000 lines that cannot be read: .*, and 9980 more\. Nothing was loaded\.$/m,
    );
    assert.equal(existsSync(join(out, 'frac.json')), false);
  });
});
