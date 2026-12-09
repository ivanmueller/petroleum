// Tests of the waterflood runner's command (F-523-2), on made-up records in the system's temporary
// folder: the exact command the owner runs, in a fresh process (F-523-2-D1-01), and the refusals
// that keep real data out of the repository.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { isInside, realPathOf } from './run-waterflood.js';

const SCRIPT = fileURLToPath(new URL('./run-waterflood.js', import.meta.url));
const REPO = resolve(dirname(SCRIPT), '..');
const TMP = mkdtempSync(join(tmpdir(), 'waterflood-test-'));
after(() => rmSync(TMP, { recursive: true, force: true }));

const COLUMNS =
  'uwi,month,source,oil_m3,gas_e3m3,water_m3_incl_load_recovered,inj_water_m3,producing_days,hours,oil_bbl_as_given,gas_mcf_as_given,water_bbl_as_given,inj_water_bbl_as_given,state,env_prod_id,water_m3_formation,load_water_recovered_m3,membership,role_st37';

function months(first, last) {
  const out = [];
  let [y, m] = first.split('-').map(Number);
  const [ly, lm] = last.split('-').map(Number);
  while (y < ly || (y === ly && m <= lm)) {
    out.push(`${String(y)}-${String(m).padStart(2, '0')}`);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}

function inputs() {
  const dir = mkdtempSync(join(TMP, 'in-'));
  const rows = [COLUMNS];
  const prod = (w, mo, oil, g = 'X_group', role = 'producer') =>
    `${w},${mo},s,${oil},1.5,2,,,,,,,,producing_reported,,,,${g},${role}`;
  for (const mo of months('2017-01', '2022-06')) {
    rows.push(prod('P1', mo, '30.25'), prod('P2', mo, '20'), prod('Q1', mo, '9', 'Y_other'));
  }
  for (const mo of months('2017-01', '2020-12'))
    rows.push(prod('I1', mo, '5', 'X_group', 'injector'));
  for (const mo of months('2021-01', '2022-06')) {
    rows.push(`I1,${mo},s,,,,150,,,,,,,injecting_reported,,,,X_group,injector`);
  }
  const wells = [
    'uwi,membership,role_st37,Well_Name,Final_Drill_Date,Final_Total_Depth,Max_True_Vertical_Depth,Licence_Status,dist_m',
    'P1,X_group,producer,N1,2016-01-01,1,1,Issued,0',
    'P2,X_group,producer,N2,2016-01-01,1,1,Issued,0',
    'I1,X_group,injector,N3,2016-01-01,1,1,Issued,0',
    'Q1,Y_other,producer,N4,2016-01-01,1,1,Issued,0',
  ];
  const facts = {
    firstInjection: '2021-01',
    analysisStart: '2018-01',
    provisional: ['2022-06'],
    excluded: [{ first: '2021-05', last: '2021-06', reason: 'an outage' }],
    groups: { X: 'X_group', Y: 'Y_other' },
    injectionGroup: 'X',
    breaks: [],
    interventions: [{ well: 'I1', month: '2021-01', kind: 'converted_to_injector' }],
  };
  writeFileSync(join(dir, 'months.csv'), rows.join('\n') + '\n');
  writeFileSync(join(dir, 'wells.csv'), wells.join('\n') + '\n');
  writeFileSync(join(dir, 'facts.json'), JSON.stringify(facts));
  return {
    dir,
    months: join(dir, 'months.csv'),
    wells: join(dir, 'wells.csv'),
    facts: join(dir, 'facts.json'),
  };
}

/** The exact command of the script's header, in a fresh process. */
const run = (...args) =>
  spawnSync(process.execPath, ['--experimental-strip-types', SCRIPT, ...args], {
    encoding: 'utf8',
    cwd: TMP,
  });

describe('run-waterflood.js', () => {
  it('runs the calculations in a fresh process and writes the same files twice, but for the manifest’s time', () => {
    const i = inputs();
    const out1 = join(TMP, 'out1');
    const out2 = join(TMP, 'out2');
    const r1 = run(
      'run',
      '--months',
      i.months,
      '--wells',
      i.wells,
      '--facts',
      i.facts,
      '--out',
      out1,
    );
    assert.equal(r1.status, 0, r1.stderr);
    assert.match(
      r1.stdout,
      /Rows read: 264; groups: X \(3 wells, \d+ months summed\), Y \(1 wells/,
    );
    const r2 = run(
      'run',
      '--months',
      i.months,
      '--wells',
      i.wells,
      '--facts',
      i.facts,
      '--out',
      out2,
    );
    assert.equal(r2.status, 0, r2.stderr);
    const names = readdirSync(out1).sort();
    assert.deepEqual(names, [
      'X_fits.csv',
      'X_group_months.csv',
      'X_incremental.csv',
      'X_summary.json',
      'X_well_months.csv',
      'Y_fits.csv',
      'Y_group_months.csv',
      'Y_incremental.csv',
      'Y_summary.json',
      'Y_well_months.csv',
      'comparability.csv',
      'manifest.json',
      'report.md',
    ]);
    for (const n of names) {
      if (n === 'manifest.json') continue;
      assert.equal(readFileSync(join(out1, n), 'utf8'), readFileSync(join(out2, n), 'utf8'), n);
    }
    const manifest = JSON.parse(readFileSync(join(out1, 'manifest.json'), 'utf8'));
    assert.equal(manifest.inputs.months.name, 'months.csv');
    assert.match(manifest.inputs.months.sha256, /^[0-9a-f]{64}$/);
    // Nothing of the rows reaches the console.
    assert.doesNotMatch(r1.stdout + r1.stderr, /30\.25|P1|Q1/);
  });

  it('refuses an output folder inside the repository, also through .. and a link, and leaves nothing', () => {
    const i = inputs();
    const inside = [
      join(REPO, 'waterflood-out-test'),
      join(REPO, 'scripts', '..', 'waterflood-out-test'),
      join(
        TMP,
        '..',
        ...REPO.split(/[\\/]/)
          .filter(Boolean)
          .map(() => '..'),
        REPO,
        'waterflood-out-test',
      ),
    ];
    const link = join(TMP, 'repo-link');
    symlinkSync(REPO, link, 'dir');
    inside.push(join(link, 'waterflood-out-test'));
    for (const out of inside) {
      const r = run(
        'run',
        '--months',
        i.months,
        '--wells',
        i.wells,
        '--facts',
        i.facts,
        '--out',
        out,
      );
      assert.equal(r.status, 1);
      assert.match(r.stderr, /Refused: output folder: inside the repository/);
    }
    assert.equal(existsSync(join(REPO, 'waterflood-out-test')), false);
    assert.equal(
      readdirSync(REPO).some((n) => n.startsWith('waterflood-out-test')),
      false,
    );
  });

  it('refuses an output folder inside any Git work tree', () => {
    const i = inputs();
    const tree = mkdtempSync(join(TMP, 'tree-'));
    spawnSync('git', ['init', '-q', tree]);
    const r = run(
      'run',
      '--months',
      i.months,
      '--wells',
      i.wells,
      '--facts',
      i.facts,
      '--out',
      join(tree, 'out'),
    );
    assert.equal(r.status, 1);
    assert.match(r.stderr, /Refused: output folder: inside a Git work tree/);
  });

  it('refuses an input file inside another Git checkout, asking Git from the file’s folder (F-523-2-R1-02)', () => {
    const i = inputs();
    const tree = mkdtempSync(join(TMP, 'checkout-'));
    spawnSync('git', ['init', '-q', tree]);
    const inTree = join(tree, 'months.csv');
    writeFileSync(inTree, readFileSync(i.months));
    const r = run(
      'run',
      '--months',
      inTree,
      '--wells',
      i.wells,
      '--facts',
      i.facts,
      '--out',
      join(TMP, 'never2'),
    );
    assert.equal(r.status, 1);
    assert.match(r.stderr, /Refused: months file: inside a Git work tree/);
    assert.equal(existsSync(join(TMP, 'never2')), false);
  });

  it('refuses a file in a checkout even with a GIT_DIR set elsewhere (F-523-2-R2-01)', () => {
    const i = inputs();
    const tree = mkdtempSync(join(TMP, 'checkout-env-'));
    spawnSync('git', ['init', '-q', tree]);
    const inTree = join(tree, 'months.csv');
    writeFileSync(inTree, readFileSync(i.months));
    const r = spawnSync(
      process.execPath,
      [
        '--experimental-strip-types',
        SCRIPT,
        'run',
        '--months',
        inTree,
        '--wells',
        i.wells,
        '--facts',
        i.facts,
        '--out',
        join(TMP, 'never3'),
      ],
      {
        encoding: 'utf8',
        cwd: TMP,
        env: { ...process.env, GIT_DIR: join(TMP, 'no-such-git-dir'), GIT_WORK_TREE: TMP },
      },
    );
    assert.equal(r.status, 1);
    assert.match(r.stderr, /Refused: months file: inside a Git work tree/);
    assert.equal(existsSync(join(TMP, 'never3')), false);
  });

  it('refuses an input file inside the repository', () => {
    const i = inputs();
    const r = run(
      'run',
      '--months',
      join(REPO, 'package.json'),
      '--wells',
      i.wells,
      '--facts',
      i.facts,
      '--out',
      join(TMP, 'never'),
    );
    assert.equal(r.status, 1);
    assert.match(r.stderr, /Refused: months file: inside the repository/);
    assert.equal(existsSync(join(TMP, 'never')), false);
  });

  it('never overwrites: an existing output folder refuses', () => {
    const i = inputs();
    const out = join(TMP, 'exists');
    mkdirSync(out);
    writeFileSync(join(out, 'keep.txt'), 'kept');
    const r = run(
      'run',
      '--months',
      i.months,
      '--wells',
      i.wells,
      '--facts',
      i.facts,
      '--out',
      out,
    );
    assert.equal(r.status, 1);
    assert.match(r.stderr, /already exists/);
    assert.deepEqual(readdirSync(out), ['keep.txt']);
  });

  it('writes nothing when the data refuses, naming line and column but not the value', () => {
    const i = inputs();
    const text = readFileSync(i.months, 'utf8').replace(',30.25,', ',30.2500001,');
    writeFileSync(i.months, text);
    const out = join(TMP, 'refused');
    const r = run(
      'run',
      '--months',
      i.months,
      '--wells',
      i.wells,
      '--facts',
      i.facts,
      '--out',
      out,
    );
    assert.equal(r.status, 1);
    assert.match(
      r.stderr,
      /Refused: months file, line 2, column oil_m3: not a volume of at most 3 decimals/,
    );
    assert.doesNotMatch(r.stderr, /30\.25/);
    assert.equal(existsSync(out), false);
    assert.equal(
      readdirSync(TMP).some((n) => n.startsWith('refused')),
      false,
    );
  });

  it('writes a draft facts file, which a run then refuses', () => {
    const i = inputs();
    const out = join(TMP, 'draft');
    const r = run('draft-facts', '--months', i.months, '--wells', i.wells, '--out', out);
    assert.equal(r.status, 0, r.stderr);
    const draft = JSON.parse(readFileSync(join(out, 'facts.draft.json'), 'utf8'));
    assert.equal(draft.draft, true);
    assert.equal(draft.firstInjection, '2021-01');
    const again = run(
      'run',
      '--months',
      i.months,
      '--wells',
      i.wells,
      '--facts',
      join(out, 'facts.draft.json'),
      '--out',
      join(TMP, 'from-draft'),
    );
    assert.equal(again.status, 1);
    assert.match(again.stderr, /Refused: facts file: a draft/);
  });

  it('refuses a wrong usage', () => {
    assert.match(run('run', '--months', 'x').stderr, /usage/);
    assert.match(run('other').stderr, /usage/);
  });
});

describe('the folder checks', () => {
  it('compares paths ignoring case on Windows only', () => {
    assert.equal(
      isInside('C:\\Dev\\Petroleum\\out'.replaceAll('\\', '/'), 'c:/dev/petroleum', true),
      true,
    );
    assert.equal(isInside('/a/Repo/out', '/a/repo', false), false);
    assert.equal(isInside('/a/repo-other', '/a/repo', false), false);
    assert.equal(isInside('/a/repo', '/a/repo', false), true);
  });

  it('resolves a path that does not exist yet through its nearest existing ancestor', () => {
    const link = join(TMP, 'link-for-real');
    symlinkSync(REPO, link, 'dir');
    assert.equal(realPathOf(join(link, 'a', 'b')), join(REPO, 'a', 'b'));
  });
});
