// Tests of the review evidence check: node --test scripts/
// Each test builds a throwaway git repository in the system's temporary folder.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  chmodSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import {
  changedRanges,
  eligibility,
  evaluate,
  linesUnchanged,
  mergeDecision,
  PROCESS,
  touchesChange,
  unlockBlockers,
  extraRoundGit,
  ownChangesBetween,
  baseChangesUndone,
} from './review-gate.js';
import { MIGRATION_HEADER } from './review-migration-lock.js';
import {
  AUDIT_SECTIONS,
  auditBlockers,
  auditListDigest,
  changeTier,
  cosmeticOnly,
  documentsOnly,
  isRegisterPath,
  lockState,
  DOCUMENTS_CAN_BE_COSMETIC,
  fileTier,
  nextReviewBase,
  parseAuditRegister,
  parseCarried,
  parseRegister,
  preExistingVerdict,
  registerBlockers,
  registerOutcome,
  escalationShown,
  extraRoundNeed,
  roundAllowed,
  roundOutcome,
  schemaErrors,
  settledVerifications,
} from './review-register.js';

let repo;
// A migration's first two statements (F-323).
const LOCKED = `${MIGRATION_HEADER.join('\n')}\n`;
const cwd = process.cwd();
/** The carried record (docs/reviews/CARRIED.md) with one row per ID, all for section G. */
const carried = (...ids) =>
  [
    '# Carried findings',
    '',
    '## Carried',
    '',
    '| ID | Section | What | Source |',
    '|---|---|---|---|',
    ...ids.map((id) => `| ${id} | G | a problem | a review |`),
    '',
  ].join('\n');
const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();
function commit(files, message) {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), text);
  }
  git('add', '-A');
  git('commit', '-q', '-m', message);
  return git('rev-parse', 'HEAD');
}
// A review's Findings count is, unless a test says otherwise, the number of rows that name it.
function register({ reviews, findings = [], status = 'complete', tier }) {
  const rowsOf = (round) =>
    findings.filter((f) =>
      new RegExp(`-${/^D/.test(round) ? round : `R${round}`}-\\d+$`).test(f.id),
    ).length;
  return [
    '# Review register: F-900 — test',
    '',
    ...(tier ? [`- Risk tier: ${tier}`] : []),
    `- Status: ${status}`,
    '',
    '## Reviews',
    '',
    '| Round | Mode | Base | Reviewed commit | Result | Findings |',
    '|---|---|---|---|---|---|',
    ...reviews.map(
      (r) =>
        `| ${r.round} | ${r.mode} | ${r.base ?? '—'} | ${r.reviewed} | ${r.result} | ${r.findings ?? rowsOf(r.round)} |`,
    ),
    '',
    '## Findings',
    '',
    '| ID | Sev | Status | Round | Commit | Where | Summary | Evidence | Fix | Test | Verified |',
    '|---|---|---|---|---|---|---|---|---|---|---|',
    ...findings.map(
      (f) =>
        `| ${f.id} | ${f.sev} | ${f.status} | ${f.round ?? 1} | ${f.commit ?? '—'} | ${f.where ?? 'a.ts:1'} | ${f.summary ?? 's'} | ${f.evidence ?? '—'} | ${f.fix ?? '—'} | ${f.test ?? '—'} | ${f.verified ?? '—'} |`,
    ),
    '',
  ].join('\n');
}

describe('review evidence check', () => {
  let main;
  before(() => {
    repo = mkdtempSync(join(tmpdir(), 'review-gate-test-'));
    git('init', '-q', '-b', 'main');
    git('config', 'user.email', 'test@example.invalid');
    git('config', 'user.name', 'Test');
    git('config', 'commit.gpgsign', 'false');
    main = commit(
      {
        'README.md': 'hello\n',
        'apps/web/src/a.ts': 'export const a = 1;\n',
        'scripts/review-lock.json': '{ "ownerOnly": true }\n',
      },
      'main',
    );
    process.chdir(repo);
  });
  after(() => {
    process.chdir(cwd);
    rmSync(repo, { recursive: true, force: true });
  });
  const branch = (name) => {
    git('switch', '-q', '-c', name, main);
  };

  // F-151-R1-01: the Merge policy withdraws automatic merging elsewhere before a rules change merges.
  test('a change of the merge rules is reported as such', () => {
    branch('ruleschange');
    const head = commit({ 'scripts/review-gate.js': '// stricter\n' }, 'rules');
    assert.equal(evaluate({ base: main, head }).rulesChanged, true);
    branch('notrules');
    const other = commit({ 'apps/web/src/a.ts': 'export const a = 99;\n' }, 'code');
    assert.equal(evaluate({ base: main, head: other }).rulesChanged, false);
  });

  test('documents only need no review', () => {
    branch('docs');
    const head = commit({ 'notes/NOTES.md': 'x\n' }, 'docs');
    const outcome = evaluate({ base: main, head });
    assert.equal(outcome.evidence, 'not-needed');
    assert.equal(outcome.tier, 'cosmetic');
  });

  // The four tiers (docs/PETROLEUM_SPLIT_PLAN.md §3.2): a decorative style sheet is cosmetic, with
  // no Codex round; the token files and tests changed on their own are at least normal.
  // Codex's review of 342c0cd: base.css holds keyboard focus and the map's attribution, so no style
  // sheet skips review by its path; and a file's kind, not only its name, decides an exemption.
  test('only ordinary documents need no review; style sheets, odd file kinds and tests do', () => {
    branch('cosmetic');
    const head = commit({ 'notes/NOTES.md': 'x\n' }, 'notes');
    const outcome = evaluate({ base: main, head });
    assert.equal(outcome.evidence, 'not-needed');
    assert.equal(outcome.tier, 'cosmetic');
    assert.equal(mergeDecision(outcome).merge, true);
    branch('basecss');
    const styles = evaluate({
      base: main,
      head: commit({ 'apps/web/src/styles/base.css': ':focus { outline: none }\n' }, 'focus'),
    });
    assert.equal(styles.tier, 'normal');
    assert.match(styles.blockers[0], /No review register/);
    branch('linkdoc');
    git('switch', '-q', 'linkdoc');
    mkdirSync(join(repo, 'notes'), { recursive: true });
    execFileSync('ln', ['-s', '../apps/web/src/a.ts', join(repo, 'notes/LINK.md')]);
    git('add', '-A');
    git('commit', '-q', '-m', 'a link that looks like a document');
    const link = evaluate({ base: main, head: git('rev-parse', 'HEAD') });
    assert.equal(link.tier, 'normal');
    assert.deepEqual(link.because, ['notes/LINK.md']);
    assert.match(link.blockers[0], /No review register/);
    branch('execdoc');
    commit({ 'notes/RUN.md': '#!/bin/sh\n' }, 'a document');
    execFileSync('chmod', ['+x', join(repo, 'notes/RUN.md')]);
    git('add', '-A');
    git('commit', '-q', '-m', 'made executable');
    assert.equal(evaluate({ base: main, head: git('rev-parse', 'HEAD') }).tier, 'normal');
    branch('tokens');
    const tokens = evaluate({
      base: main,
      head: commit({ 'apps/web/src/styles/tokens/themes.css': ':root { --ok: red }\n' }, 'tokens'),
    });
    assert.equal(tokens.tier, 'normal');
    assert.equal(tokens.evidence, 'incomplete');
    branch('testsonly');
    const tests = evaluate({
      base: main,
      head: commit({ 'apps/web/src/a.test.ts': '// no longer checks\n' }, 'tests'),
    });
    assert.equal(tests.tier, 'normal');
    assert.match(tests.blockers[0], /No review register/);
  });

  // The tier Codex's review found, stated in the register, holds the pull request to the stronger
  // requirements; a register can never lower the tier its paths give.
  test('a register that states a higher tier is held to it', () => {
    branch('statedtier');
    const c1 = commit({ 'apps/web/src/a.ts': 'export const a = 31;\n' }, 'code');
    const reviews = [
      { round: '1', mode: 'checkpoint', base: main, reviewed: c1, result: 'approve' },
    ];
    const plain = commit({ 'docs/reviews/F-900.md': register({ reviews }) }, 'register');
    assert.equal(evaluate({ base: main, head: plain }).evidence, 'complete');
    const raised = commit(
      { 'docs/reviews/F-900.md': register({ reviews, tier: 'high' }) },
      'register: high',
    );
    const outcome = evaluate({ base: main, head: raised });
    assert.equal(outcome.tier, 'high');
    assert.ok(outcome.blockers.some((b) => /high risk: no design review/.test(b)));
    assert.ok(outcome.blockers.some((b) => /must be a final review/.test(b)));
    branch('loweredtier');
    const m1 = commit(
      {
        'apps/api/src/y.ts': 'export const y = 1;\n',
      },
      'worker code',
    );
    const lowered = commit(
      {
        'docs/reviews/F-900.md': register({
          tier: 'normal',
          reviews: [
            { round: '1', mode: 'checkpoint', base: main, reviewed: m1, result: 'approve' },
          ],
        }),
      },
      'register: normal',
    );
    assert.equal(evaluate({ base: main, head: lowered }).tier, 'high');
  });

  test('code without a register is incomplete', () => {
    branch('noregister');
    const head = commit({ 'apps/web/src/a.ts': 'export const a = 2;\n' }, 'code');
    const outcome = evaluate({ base: main, head });
    assert.equal(outcome.evidence, 'incomplete');
    assert.match(outcome.blockers[0], /No review register/);
    assert.equal(eligibility(outcome), 'no: review evidence incomplete');
  });

  test('a complete chain with only the register changed after it is complete and eligible', () => {
    branch('complete');
    const c1 = commit({ 'apps/web/src/a.ts': 'export const a = 3;\n' }, 'code 1');
    const c2 = commit({ 'apps/web/src/a.ts': 'export const a = 4;\n' }, 'fix');
    const head = commit(
      {
        'docs/reviews/F-900.md': register({
          reviews: [
            { round: 'D1', mode: 'design', reviewed: main, result: 'needs-attention' },
            { round: '1', mode: 'checkpoint', base: main, reviewed: c1, result: 'needs-attention' },
            { round: '2', mode: 'rereview', base: c1, reviewed: c2, result: 'approve' },
          ],
          findings: [
            {
              id: 'F-900-R1-01',
              sev: 'P2',
              status: 'fixed',
              fix: c2.slice(0, 7),
              test: 'a.test.ts',
              verified: 'R2',
            },
            { id: 'F-900-R1-02', sev: 'P3', status: 'rejected', evidence: 'the caller checks it' },
          ],
        }),
      },
      'register',
    );
    const outcome = evaluate({ base: main, head });
    assert.deepEqual(outcome.blockers, []);
    assert.equal(outcome.evidence, 'complete');
    assert.equal(outcome.tier, 'normal');
    assert.match(eligibility(outcome), /^yes/);
  });

  test('code changed after the last review is incomplete', () => {
    branch('late');
    const c1 = commit({ 'apps/web/src/a.ts': 'export const a = 5;\n' }, 'code');
    const head = commit(
      {
        'docs/reviews/F-900.md': register({
          reviews: [
            { round: '1', mode: 'checkpoint', base: main, reviewed: c1, result: 'approve' },
          ],
        }),
        'apps/web/src/b.ts': 'export const b = 1;\n',
      },
      'register and more code',
    );
    const outcome = evaluate({ base: main, head });
    assert.equal(outcome.evidence, 'incomplete');
    assert.ok(
      outcome.blockers.some((b) => /Changed after the last review.*apps\/web\/src\/b\.ts/.test(b)),
    );
  });

  // F-373: a branch that takes the base branch in (to be up to date) keeps its review. Only the
  // pull request's own change after the last review needs a round.
  // F-439: a screen's pull request names its design record, or says it is a fix.
  describe("a screen's design record (F-439)", () => {
    const RECORD = 'docs/design/screens/map.md';
    const record = ({
      chosen = '- Chosen: the map leads (the owner, 2026-12-04)',
      rows = [],
    } = {}) =>
      [
        '# Design record: the map',
        '',
        '## 5. Directions',
        '',
        'Direction A, B.',
        ...(chosen ? [chosen] : []),
        '',
        '## 6. Where each component came from',
        '',
        '| Component | File | Reference | Picture | What was taken | What is our own, or differs, and why |',
        '|---|---|---|---|---|---|',
        ...rows,
        '',
      ].join('\n');
    const ROW = '| Layers | components/Layers.tsx | Felt | felt/a.png | the list | our groups |';
    let base;
    before(() => {
      branch('screenbase');
      base = commit(
        { 'apps/web/src/components/Old.tsx': 'export const Old = 1;\n' },
        'a component',
      );
    });
    const withLine = (text, line) =>
      line === null ? text : text.replace('- Status:', `- Design record: ${line}\n- Status:`);
    /** A branch from the base: `files`, the register with `line` committed with them, then reviewed. */
    function reviewed(name, files, line, { after = line } = {}) {
      git('switch', '-q', '-c', name, base);
      const open = withLine(register({ reviews: [], status: 'open' }), line);
      const c1 = commit({ ...files, 'docs/reviews/F-900.md': open }, 'change');
      const reviews = [{ round: '1', mode: 'checkpoint', base, reviewed: c1, result: 'approve' }];
      const head = commit(
        { 'docs/reviews/F-900.md': withLine(register({ reviews }), after) },
        'register',
      );
      return evaluate({ base, head });
    }
    const design = (outcome) =>
      outcome.blockers.filter((b) => /[Dd]esign record|Chosen|part [56]|a fix|screen/.test(b));

    test('a screen changed with no line is refused; tests and lib/ are not screens', () => {
      const none = reviewed('screen-noline', { 'apps/web/src/pages/MapPage.tsx': 'x\n' }, null);
      assert.match(none.blockers.join('\n'), /has no "- Design record:" line/);
      const app = reviewed('screen-app', { 'apps/web/src/App.tsx': 'x\n' }, null);
      assert.match(app.blockers.join('\n'), /has no "- Design record:" line/);
      for (const [name, path] of [
        ['screen-test-ts', 'apps/web/src/components/Old.test.ts'],
        ['screen-test-tsx', 'apps/web/src/components/New.test.tsx'],
        ['screen-lib', 'apps/web/src/lib/x.ts'],
      ]) {
        const outcome = reviewed(name, { [path]: 'x\n' }, null);
        assert.deepEqual(design(outcome), [], path);
        assert.equal(outcome.evidence, 'complete', path);
      }
    });

    test("a named record must exist and hold the owner's choice, with a real date", () => {
      const missing = reviewed(
        'rec-missing',
        { 'apps/web/src/components/Old.tsx': 'y\n' },
        `${RECORD} (in part)`,
      );
      assert.match(missing.blockers.join('\n'), /does not exist/);
      const unchosen = reviewed(
        'rec-unchosen',
        { 'apps/web/src/components/Old.tsx': 'y\n', [RECORD]: record({ chosen: null }) },
        `${RECORD} (in part)`,
      );
      assert.match(unchosen.blockers.join('\n'), /no "- Chosen:/);
      const badDate = reviewed(
        'rec-baddate',
        {
          'apps/web/src/components/Old.tsx': 'y\n',
          [RECORD]: record({ chosen: '- Chosen: A (the owner, 2026-02-30)' }),
        },
        `${RECORD} (in part)`,
      );
      assert.match(badDate.blockers.join('\n'), /no real date/);
      const readme = reviewed(
        'rec-readme',
        { 'apps/web/src/components/Old.tsx': 'y\n' },
        'docs/design/screens/README.md (in part)',
      );
      assert.match(readme.blockers.join('\n'), /is not "none, a fix/);
      const good = reviewed(
        'rec-good',
        { 'apps/web/src/components/Old.tsx': 'y\n', [RECORD]: record() },
        `${RECORD} (in part)`,
      );
      assert.deepEqual(good.blockers, []);
      assert.equal(good.evidence, 'complete');
    });

    test('the pull request that finishes a screen fills part 6', () => {
      const empty = reviewed(
        'fin-empty',
        { 'apps/web/src/components/Old.tsx': 'y\n', [RECORD]: record() },
        `${RECORD} (finishes the screen)`,
      );
      assert.match(empty.blockers.join('\n'), /part 6: the pull request that finishes/);
      const gap = reviewed(
        'fin-gap',
        {
          'apps/web/src/components/Old.tsx': 'y\n',
          [RECORD]: record({ rows: ['| Layers | x | Felt |  | a | b |'] }),
        },
        `${RECORD} (finishes the screen)`,
      );
      assert.match(gap.blockers.join('\n'), /empty cell/);
      const filled = reviewed(
        'fin-filled',
        { 'apps/web/src/components/Old.tsx': 'y\n', [RECORD]: record({ rows: [ROW] }) },
        `${RECORD} (finishes the screen)`,
      );
      assert.deepEqual(filled.blockers, []);
    });

    test('a fix edits; it never adds, removes or moves a screen or a component', () => {
      const edit = reviewed(
        'fix-edit',
        { 'apps/web/src/components/Old.tsx': 'y\n' },
        'none, a fix: a wrong label',
      );
      assert.deepEqual(edit.blockers, []);
      const added = reviewed(
        'fix-add',
        { 'apps/web/src/components/New.tsx': 'y\n' },
        'none, a fix: a wrong label',
      );
      assert.match(added.blockers.join('\n'), /Declared a fix, but adds, removes or moves/);
      git('switch', '-q', '-c', 'fix-remove', base);
      git('rm', '-q', 'apps/web/src/components/Old.tsx');
      const open = withLine(register({ reviews: [], status: 'open' }), 'none, a fix: unused');
      const c1 = commit({ 'docs/reviews/F-900.md': open }, 'remove');
      const reviews = [{ round: '1', mode: 'checkpoint', base, reviewed: c1, result: 'approve' }];
      const head = commit(
        { 'docs/reviews/F-900.md': withLine(register({ reviews }), 'none, a fix: unused') },
        'register',
      );
      assert.match(
        evaluate({ base, head }).blockers.join('\n'),
        /Declared a fix, but adds, removes or moves.*Old\.tsx/,
      );
      const noReason = reviewed(
        'fix-noreason',
        { 'apps/web/src/components/Old.tsx': 'y\n' },
        'none, a fix:',
      );
      assert.match(noReason.blockers.join('\n'), /is not "none, a fix/);
    });

    test('a draft in a comment or a fence counts for nothing (F-439-R1-03)', () => {
      const commented = reviewed(
        'rec-comment',
        {
          'apps/web/src/components/Old.tsx': 'y\n',
          [RECORD]: record({ chosen: '<!-- - Chosen: A (the owner, 2026-12-04) -->' }),
        },
        `${RECORD} (in part)`,
      );
      assert.match(commented.blockers.join('\n'), /no "- Chosen:/);
      const fenced = reviewed(
        'rec-fence',
        {
          'apps/web/src/components/Old.tsx': 'y\n',
          [RECORD]: record({ chosen: '```\n- Chosen: A (the owner, 2026-12-04)\n```' }),
        },
        `${RECORD} (in part)`,
      );
      assert.match(fenced.blockers.join('\n'), /no "- Chosen:/);
      const noHeader = reviewed(
        'rec-noheader',
        {
          'apps/web/src/components/Old.tsx': 'y\n',
          [RECORD]:
            record().replace(/\| Component \|[^\n]*\n\|[-|]+\|\n/, '| a | b |\n| c | d |\n') +
            ROW +
            '\n',
        },
        `${RECORD} (finishes the screen)`,
      );
      assert.match(noHeader.blockers.join('\n'), /no table with the form's header/);
      // Round 2: a fence indented by three spaces, and a table broken by blank lines.
      const indented = reviewed(
        'rec-indented',
        {
          'apps/web/src/components/Old.tsx': 'y\n',
          [RECORD]: record({ chosen: '   ```\n- Chosen: A (the owner, 2026-12-04)\n   ```' }),
        },
        `${RECORD} (in part)`,
      );
      assert.match(indented.blockers.join('\n'), /no "- Chosen:/);
      const broken = reviewed(
        'rec-broken',
        {
          'apps/web/src/components/Old.tsx': 'y\n',
          [RECORD]: record({ rows: [ROW] }).replace(
            /(\| Component \|[^\n]*)\n(\|[-|]+\|)\n/,
            '$1\n\n$2\n\n',
          ),
        },
        `${RECORD} (finishes the screen)`,
      );
      assert.match(broken.blockers.join('\n'), /no table with the form's header/);
    });

    test('a record changed after the review, by main taken in, needs a verification (F-439-R1-01)', () => {
      git('switch', '-q', '-c', 'rec-main-base', base);
      const withRecord = commit({ [RECORD]: record() }, 'the record');
      git('switch', '-q', '-c', 'rec-main-screen', withRecord);
      const line = `${RECORD} (in part)`;
      const c1 = commit(
        {
          'apps/web/src/components/Old.tsx': 'y\n',
          'docs/reviews/F-900.md': withLine(register({ reviews: [], status: 'open' }), line),
        },
        'screen',
      );
      const reviews = [
        { round: '1', mode: 'checkpoint', base: withRecord, reviewed: c1, result: 'approve' },
      ];
      commit({ 'docs/reviews/F-900.md': withLine(register({ reviews }), line) }, 'register');
      git('switch', '-q', 'rec-main-base');
      const moved = commit(
        { [RECORD]: record({ chosen: '- Chosen: another direction (the owner, 2026-12-05)' }) },
        'the owner chose again',
      );
      git('switch', '-q', 'rec-main-screen');
      git('merge', '-q', '--no-edit', moved);
      const outcome = evaluate({ base: moved, head: git('rev-parse', 'HEAD') });
      assert.match(
        outcome.blockers.join('\n'),
        /design record docs\/design\/screens\/map\.md changed after review 1/,
      );
    });

    test('the line is the one the last review read', () => {
      const changed = reviewed(
        'line-changed',
        { 'apps/web/src/components/Old.tsx': 'y\n', [RECORD]: record() },
        'none, a fix: a wrong label',
        { after: `${RECORD} (in part)` },
      );
      assert.match(changed.blockers.join('\n'), /is not the one review 1 read/);
      // Written into the register only after the review: the review never read it.
      const late = reviewed('line-late', { 'apps/web/src/components/Old.tsx': 'y\n' }, null, {
        after: 'none, a fix: a wrong label',
      });
      assert.match(late.blockers.join('\n'), /none there/);
    });
  });

  // F-455-2: the new app's screens name the screen's item, whose "## Design record" holds the
  // approved mock-up and the owner's "build it", and, to finish the screen, the owner's "matches".
  describe('a screen of the new app and its item (F-455-2)', () => {
    const ITEM = 'docs/items/F-901.md';
    const SCREEN = 'apps/console/src/screens/Workspace.tsx';
    const MOCKUP =
      '- Mock-up: https://claude.ai/artifact/AbC_12-x, version 1796422605-a18d (approved by the owner, 2026-12-04)';
    const BUILD =
      '- Build it: "Build it: the workspace (version 1796420467-7053)." (the owner, 2026-12-04; scope: the workspace)';
    const item = (lines = [MOCKUP, BUILD], extra = '') =>
      [
        '# F-901: A made-up screen',
        '',
        '- Status: Under way',
        '- Tier: High',
        '',
        'Prose.',
        '',
        '## Design record',
        '',
        ...lines,
        '',
        extra,
      ].join('\n');
    let base;
    before(() => {
      branch('consolebase');
      base = commit({ 'apps/console/README.md': 'x\n' }, 'the new app');
    });
    const withLine = (text, line) =>
      line === null ? text : text.replace('- Status:', `- Design record: ${line}\n- Status:`);
    /** `files` and the register with `line` at c1, reviewed; then `later` and the register at the head. */
    function reviewed(name, files, line, { later = {}, after = line } = {}) {
      git('switch', '-q', '-c', name, base);
      const open = withLine(register({ reviews: [], status: 'open' }), line);
      const c1 = commit({ ...files, 'docs/reviews/F-900.md': open }, 'change');
      const reviews = [{ round: '1', mode: 'checkpoint', base, reviewed: c1, result: 'approve' }];
      const laterFiles = typeof later === 'function' ? later(c1) : later;
      const head = commit(
        { ...laterFiles, 'docs/reviews/F-900.md': withLine(register({ reviews }), after) },
        'register',
      );
      return { ...evaluate({ base, head }), c1 };
    }
    const text = (outcome) => outcome.blockers.join('\n');

    test('an approved board, frozen, is only ever added (F-456-2-D1-02)', () => {
      const BOARD = 'docs/design/console/map-1-a.dc.html';
      git('switch', '-q', '-c', 'board-base', base);
      const withBoard = commit({ [BOARD]: '<p>board</p>\n' }, 'a frozen board');
      git('switch', '-q', '-c', 'board-edit', withBoard);
      const edited = commit({ [BOARD]: '<p>changed</p>\n' }, 'edited');
      assert.match(
        text(evaluate({ base: withBoard, head: edited })),
        /an approved board is frozen/,
      );
      git('switch', '-q', '-c', 'board-gone', withBoard);
      git('rm', '-q', BOARD);
      git('commit', '-q', '-m', 'removed');
      assert.match(
        text(evaluate({ base: withBoard, head: git('rev-parse', 'HEAD') })),
        /an approved board is frozen/,
      );
      git('switch', '-q', '-c', 'board-new', withBoard);
      const added = commit(
        { 'docs/design/console/map-2-b.dc.html': '<p>v2</p>\n' },
        'a new version',
      );
      assert.doesNotMatch(text(evaluate({ base: withBoard, head: added })), /frozen/);
    });

    test("the new app's tiers by path, before its first code", () => {
      for (const path of [
        'apps/console/public/a.json',
        'apps/console/src/api/client.ts',
        'apps/console/src/auth/session.ts',
        'apps/console/src/map/source.ts',
        'apps/console/package.json',
      ])
        assert.equal(fileTier(path), 'high', path);
      for (const path of [SCREEN, 'apps/console/src/help/map.md', 'apps/console/index.html'])
        assert.equal(fileTier(path), 'normal', path);
    });

    test("every file of the new app's source is a screen, Markdown too; tests are not", () => {
      for (const [name, path] of [
        ['c-tsx', SCREEN],
        ['c-page', 'apps/console/index.html'],
        ['c-md', 'apps/console/src/help/map.md'],
      ]) {
        // Alone, with no register: never the documents-only exemption (D1-03).
        git('switch', '-q', '-c', `${name}-alone`, base);
        const alone = evaluate({ base, head: commit({ [path]: 'x\n' }, 'only that') });
        assert.notEqual(alone.evidence, 'not-needed', path);
        const outcome = reviewed(name, { [path]: 'x\n' }, null);
        assert.match(text(outcome), /has no "- Design record:" line/, path);
      }
      const testOnly = reviewed('c-test', { 'apps/console/src/screens/W.test.tsx': 'x\n' }, null);
      assert.doesNotMatch(text(testOnly), /Design record/);
    });

    test('a complete item stands as the record; a screens record does not for the new app', () => {
      const good = reviewed('c-good', { [SCREEN]: 'x\n', [ITEM]: item() }, `${ITEM} (in part)`);
      assert.deepEqual(good.blockers, []);
      assert.equal(good.evidence, 'complete');
      const old = reviewed(
        'c-oldkind',
        { [SCREEN]: 'x\n' },
        'docs/design/screens/map.md (in part)',
      );
      assert.match(text(old), /names no screen's item as its design record/);
      const missing = reviewed('c-missing', { [SCREEN]: 'x\n' }, `${ITEM} (in part)`);
      assert.match(text(missing), /does not exist/);
    });

    test('the part, a mock-up, a "build it", their forms and dates', () => {
      const cases = [
        [
          'c-nopart',
          item([MOCKUP, BUILD]).replace('## Design record', '## Notes'),
          /has no "## Design record" part/,
        ],
        ['c-nomock', item([BUILD]), /no "- Mock-up:" line/],
        ['c-nobuild', item([MOCKUP]), /no "- Build it:" line/],
        ['c-badform', item([MOCKUP.replace(', version', ' version'), BUILD]), /is not in the form/],
        ['c-badversion', item([MOCKUP.replace('a18d', 'a18x'), BUILD]), /is not in the form/],
        [
          'c-baddate',
          item([MOCKUP, BUILD.replace('2026-12-04;', '2026-02-30;')]),
          /not a real date/,
        ],
        [
          'c-early',
          item([MOCKUP.replace('2026-12-04', '2026-12-05'), BUILD]),
          /older than the latest approval/,
        ],
        ['c-fenced', item(['```', MOCKUP, BUILD, '```']), /no "- Mock-up:" line/],
        ['c-comment', item([`<!-- ${MOCKUP} -->`, BUILD]), /no "- Mock-up:" line/],
      ];
      for (const [name, record, expected] of cases)
        assert.match(
          text(reviewed(name, { [SCREEN]: 'x\n', [ITEM]: record }, `${ITEM} (in part)`)),
          expected,
          name,
        );
      const curly = reviewed(
        'c-curly',
        {
          [SCREEN]: 'x\n',
          [ITEM]: item([MOCKUP, BUILD.replace('"', '“').replace('." (', '.” (')]),
        },
        `${ITEM} (in part)`,
      );
      assert.deepEqual(curly.blockers, []);
    });

    test('the item changes freely after the review, but not its mock-up or "build it" (D1-02 of F-455)', () => {
      const prose = reviewed('c-prose', { [SCREEN]: 'x\n', [ITEM]: item() }, `${ITEM} (in part)`, {
        later: { [ITEM]: item(undefined, 'More prose, added later.') },
      });
      assert.deepEqual(prose.blockers, []);
      const scope = reviewed('c-scope', { [SCREEN]: 'x\n', [ITEM]: item() }, `${ITEM} (in part)`, {
        later: { [ITEM]: item([MOCKUP, BUILD.replace('scope: the workspace', 'scope: less')]) },
      });
      assert.match(text(scope), /design record docs\/items\/F-901\.md changed after review 1/);
    });

    test('each app is held to its own record; a fix in the new app names its item (R1-02, R1-03)', () => {
      git('switch', '-q', '-c', 'c-has-screen', base);
      const withScreen = commit(
        { [SCREEN]: 'x\n', 'apps/web/src/components/Old.tsx': 'x\n', [ITEM]: item() },
        'screens exist',
      );
      const run = (name, files, line) => {
        git('switch', '-q', '-c', name, withScreen);
        const open = withLine(register({ reviews: [], status: 'open' }), line);
        const c1 = commit({ ...files, 'docs/reviews/F-900.md': open }, 'change');
        const reviews = [
          { round: '1', mode: 'checkpoint', base: withScreen, reviewed: c1, result: 'approve' },
        ];
        const head = commit(
          { 'docs/reviews/F-900.md': withLine(register({ reviews }), line) },
          'register',
        );
        return text(evaluate({ base: withScreen, head }));
      };
      assert.match(
        run('c-fix-edit', { [SCREEN]: 'y\n' }, 'none, a fix: a label'),
        /names no screen's item as its design record/,
      );
      assert.match(
        run('c-web-item', { 'apps/web/src/components/Old.tsx': 'y\n' }, `${ITEM} (in part)`),
        /Changes apps\/web's screens.*names no design record of docs\/design\/screens\//,
      );
      const RECORD = 'docs/design/screens/map.md';
      const record = [
        '# Design record: the map',
        '',
        '## 5. Directions',
        '',
        '- Chosen: A (the owner, 2026-12-04)',
        '',
      ].join('\n');
      assert.equal(
        run(
          'c-mixed',
          { 'apps/web/src/components/Old.tsx': 'y\n', [SCREEN]: 'y\n', [RECORD]: record },
          `${RECORD} (in part); ${ITEM} (in part)`,
        ),
        '',
      );
    });

    test('a file of the new app brought in from main after the owner compared needs a new comparison (R1-01)', () => {
      git('switch', '-q', '-c', 'c-shared-main', base);
      const STYLE = 'apps/console/src/styles/shared.css';
      const start = commit({ [STYLE]: 'a {}\n' }, 'a shared style');
      git('switch', '-q', '-c', 'c-shared-pr', start);
      const line = `${ITEM} (finishes the screen)`;
      const c1 = commit(
        {
          [SCREEN]: 'x\n',
          [ITEM]: item(),
          'docs/reviews/F-900.md': withLine(register({ reviews: [], status: 'open' }), line),
        },
        'screen',
      );
      const reviews = [
        { round: '1', mode: 'checkpoint', base: start, reviewed: c1, result: 'approve' },
      ];
      commit(
        {
          [ITEM]: item([MOCKUP, BUILD, `- Matches the mock-up: ${c1} (the owner, 2026-12-05)`]),
          'docs/reviews/F-900.md': withLine(register({ reviews }), line),
        },
        'signed off',
      );
      git('switch', '-q', 'c-shared-main');
      const moved = commit({ [STYLE]: 'a { color: red }\n' }, 'the style changed on main');
      git('switch', '-q', 'c-shared-pr');
      git('merge', '-q', '--no-edit', moved);
      const outcome = evaluate({ base: moved, head: git('rev-parse', 'HEAD') });
      assert.match(
        text(outcome),
        /the screen changed after the commit the owner compared.*apps\/console\/src\/styles\/shared\.css/,
      );
    });

    test("finishing the screen needs the owner's matches, at a commit the screen has not left (D1-02)", () => {
      const none = reviewed(
        'c-fin-none',
        { [SCREEN]: 'x\n', [ITEM]: item() },
        `${ITEM} (finishes the screen)`,
      );
      assert.match(text(none), /needs one "- Matches the mock-up:/);
      const matches = (commit, date = '2026-12-05') =>
        `- Matches the mock-up: ${commit} (the owner, ${date})`;
      // Signed off after the review, at the reviewed commit: accepted.
      const good = reviewed(
        'c-fin-good',
        { [SCREEN]: 'x\n', [ITEM]: item() },
        `${ITEM} (finishes the screen)`,
        {
          later: (c1) => ({ [ITEM]: item([MOCKUP, BUILD, matches(c1)]) }),
        },
      );
      assert.deepEqual(good.blockers, []);
      const early = reviewed(
        'c-fin-early',
        { [SCREEN]: 'x\n', [ITEM]: item() },
        `${ITEM} (finishes the screen)`,
        {
          later: (c1) => ({ [ITEM]: item([MOCKUP, BUILD, matches(c1, '2026-12-03')]) }),
        },
      );
      assert.match(text(early), /older than the "build it"/);
      const stranger = reviewed(
        'c-fin-stranger',
        { [SCREEN]: 'x\n', [ITEM]: item() },
        `${ITEM} (finishes the screen)`,
        {
          later: { [ITEM]: item([MOCKUP, BUILD, matches('a'.repeat(40))]) },
        },
      );
      assert.match(text(stranger), /not a commit of this pull request's history/);
      // The owner compared c1; the screen changed after: compare again.
      git('switch', '-q', '-c', 'c-fin-moved', base);
      const line = `${ITEM} (finishes the screen)`;
      const c1 = commit(
        {
          [SCREEN]: 'x\n',
          [ITEM]: item(),
          'docs/reviews/F-900.md': withLine(register({ reviews: [], status: 'open' }), line),
        },
        'screen',
      );
      const c2 = commit(
        { [SCREEN]: 'y\n', [ITEM]: item([MOCKUP, BUILD, matches(c1)]) },
        'changed after',
      );
      const reviews = [{ round: '1', mode: 'checkpoint', base, reviewed: c2, result: 'approve' }];
      const head = commit(
        { 'docs/reviews/F-900.md': withLine(register({ reviews }), line) },
        'register',
      );
      assert.match(
        text(evaluate({ base, head })),
        /the screen changed after the commit the owner compared/,
      );
    });
  });

  describe('the base branch taken in after the last review (F-373)', () => {
    let n = 0;
    /**
     * A pull request reviewed at its one code commit (it changes apps/web/src/a.ts and adds own.ts),
     * then the base branch moves on with `onMain`, the branch takes it in, `after` runs, and the
     * register is committed. Returns the outcome against the moved base branch.
     */
    function takenIn({ onMain, after = null, conflict = null }) {
      n += 1;
      const [moving, name] = [`f373main${n}`, `f373pr${n}`];
      git('switch', '-q', '-c', moving, main);
      commit(
        { 'apps/web/src/x.ts': 'export const x = 1;\n', 'tool.sh': '#!/bin/sh\n' },
        'main: files the pull request will not touch',
      );
      const fork = git('rev-parse', 'HEAD');
      git('switch', '-q', '-c', name, fork);
      const c1 = commit(
        { 'apps/web/src/a.ts': 'export const a = 73;\n', 'apps/web/src/own.ts': 'export {};\n' },
        'code',
      );
      git('switch', '-q', moving);
      onMain();
      const newMain = git('rev-parse', 'HEAD');
      git('switch', '-q', name);
      if (conflict === null) git('merge', '-q', '--no-edit', moving);
      else {
        assert.throws(() => git('merge', '-q', '--no-edit', moving));
        commit(conflict, 'merge, resolved by hand');
      }
      if (after) after();
      const head = commit(
        {
          'docs/reviews/F-900.md': register({
            reviews: [
              { round: '1', mode: 'checkpoint', base: fork, reviewed: c1, result: 'approve' },
            ],
          }),
        },
        'register',
      );
      return { outcome: evaluate({ base: newMain, head }), c1, head, newMain };
    }
    const lateBlocker = (outcome) =>
      outcome.blockers.find((b) => /Changed after the last review/.test(b)) ?? '';

    test('files that only arrived from the base branch need no round', () => {
      const { outcome, c1, head, newMain } = takenIn({
        onMain: () => {
          commit(
            { 'apps/web/src/x.ts': 'export const x = 2;\n', 'apps/api/src/new.ts': 'export {};\n' },
            'main: one file changed, one added',
          );
          git('rm', '-q', 'tool.sh');
          git('commit', '-q', '-m', 'main: one file deleted');
        },
      });
      assert.deepEqual(outcome.blockers, []);
      assert.equal(outcome.evidence, 'complete');
      // The tier is the pull request's own diff: the Worker file from the base branch does not raise it.
      assert.equal(outcome.tier, 'normal');
      assert.deepEqual(ownChangesBetween(newMain, c1, head), ['docs/reviews/F-900.md']);
    });

    test('a file the pull request changes after taking the base branch in needs a round', () => {
      const { outcome } = takenIn({
        onMain: () => commit({ 'apps/web/src/x.ts': 'export const x = 2;\n' }, 'main'),
        after: () => commit({ 'apps/web/src/own.ts': 'export const late = 1;\n' }, 'more code'),
      });
      assert.match(lateBlocker(outcome), /apps\/web\/src\/own\.ts/);
      assert.doesNotMatch(lateBlocker(outcome), /x\.ts/);
    });

    test('a file from the base branch that the pull request then edits needs a round', () => {
      const { outcome } = takenIn({
        onMain: () => commit({ 'apps/web/src/x.ts': 'export const x = 2;\n' }, 'main'),
        after: () => commit({ 'apps/web/src/x.ts': 'export const x = 3;\n' }, 'edits it'),
      });
      assert.match(lateBlocker(outcome), /apps\/web\/src\/x\.ts/);
    });

    test('a file both sides changed needs a round', () => {
      const { outcome } = takenIn({
        onMain: () =>
          commit(
            {
              'apps/web/src/own.ts': 'export {};\n',
              'apps/web/src/a.ts': 'export const a = 1;\n\n\n\n// main\n',
            },
            'main',
          ),
        conflict: {
          'apps/web/src/a.ts': 'export const a = 73;\n\n\n\n// main\n',
          'apps/web/src/own.ts': 'export {};\n',
        },
      });
      assert.match(lateBlocker(outcome), /apps\/web\/src\/a\.ts/);
    });

    test('an edit made inside the merge commit needs a round', () => {
      const { outcome } = takenIn({
        onMain: () => commit({ 'apps/web/src/a.ts': 'export const a = 2;\n' }, 'main'),
        conflict: { 'apps/web/src/a.ts': 'export const a = 73;\n', 'README.md': 'smuggled\n' },
      });
      assert.match(lateBlocker(outcome), /README\.md/);
      assert.match(lateBlocker(outcome), /apps\/web\/src\/a\.ts/);
    });

    // F-389: what git says about a round beyond the third (the runner asks it before one).
    test('a round beyond the third: unread after the base branch was taken in, never for a later edit alone', () => {
      const own = 'docs/reviews/F-900.md';
      // Taken in cleanly, nothing of its own changed: nothing to read.
      const clean = takenIn({
        onMain: () => commit({ 'apps/web/src/x.ts': 'export const x = 2;\n' }, 'main'),
      });
      assert.deepEqual(extraRoundGit(clean.newMain, [clean.c1], clean.head, own), {
        undone: [],
        unread: [],
      });
      // Taken in, and an own file changed after: a verification must read it.
      const late = takenIn({
        onMain: () => commit({ 'apps/web/src/x.ts': 'export const x = 2;\n' }, 'main'),
        after: () => commit({ 'apps/web/src/own.ts': 'export const late = 1;\n' }, 'more code'),
      });
      assert.deepEqual(extraRoundGit(late.newMain, [late.c1], late.head, own), {
        undone: [],
        unread: ['apps/web/src/own.ts'],
      });
      // An edit after the last round with the base branch not taken in since: polishing, no round.
      const polished = commit({ 'apps/web/src/own.ts': 'export const later = 2;\n' }, 'polish');
      assert.deepEqual(extraRoundGit(late.newMain, [late.c1, late.head], polished, own), {
        undone: [],
        unread: [],
      });
      // No round yet: nothing.
      assert.deepEqual(extraRoundGit(late.newMain, [], late.head, own), { undone: [], unread: [] });
    });

    // F-389-D1-02, and the full review's finding on it: the discard is found along all the rounds,
    // as the evidence check finds it, and once put back the file is to be read.
    test('a round beyond the third: a base change thrown away is put back first, then read', () => {
      const own = 'docs/reviews/F-900.md';
      const { c1, head, newMain } = takenIn({
        onMain: () => commit({ 'apps/web/src/a.ts': 'export const a = 2;\n' }, 'main'),
        conflict: { 'apps/web/src/a.ts': 'export const a = 73;\n' },
      });
      // Thrown away since the last round.
      assert.deepEqual(extraRoundGit(newMain, [c1], head, own), {
        undone: ['apps/web/src/a.ts'],
        unread: [],
      });
      // A later round passed over it (nothing differs there): still found, from any later head.
      const later = commit({ 'apps/web/src/own.ts': 'export const fix = 1;\n' }, 'a fix');
      assert.deepEqual(extraRoundGit(newMain, [c1, head], head, own).undone, ['apps/web/src/a.ts']);
      assert.deepEqual(extraRoundGit(newMain, [c1, head], later, own), {
        undone: ['apps/web/src/a.ts'],
        unread: [],
      });
      // Put back: no longer thrown away, and the file is unread.
      const restored = commit({ 'apps/web/src/a.ts': 'export const a = 2; // 73\n' }, 'taken in');
      assert.deepEqual(extraRoundGit(newMain, [c1, head, later], restored, own), {
        undone: [],
        unread: ['apps/web/src/a.ts'],
      });
      // And once a round has read it, nothing is left.
      assert.deepEqual(extraRoundGit(newMain, [c1, head, later, restored], restored, own), {
        undone: [],
        unread: [],
      });
    });

    test('a reviewed change put back to the base branch contents needs a round', () => {
      const { outcome } = takenIn({
        onMain: () => commit({ 'apps/web/src/x.ts': 'export const x = 2;\n' }, 'main'),
        after: () => commit({ 'apps/web/src/a.ts': 'export const a = 1;\n' }, 'reverted'),
      });
      assert.match(lateBlocker(outcome), /apps\/web\/src\/a\.ts/);
    });

    test('a mode changed after taking the base branch in needs a round', () => {
      const { outcome } = takenIn({
        onMain: () => commit({ 'apps/web/src/x.ts': 'export const x = 2;\n' }, 'main'),
        after: () => {
          chmodSync(join(repo, 'apps/web/src/x.ts'), 0o755);
          git('commit', '-q', '-a', '-m', 'made executable');
        },
      });
      assert.match(lateBlocker(outcome), /apps\/web\/src\/x\.ts/);
    });

    // F-373-D1-01: the reviewed version kept byte for byte, so nothing differs between the reviewed
    // commit and the head in that file, yet merging would remove what the base branch gained there.
    test('a conflict resolved by keeping the reviewed version needs a round', () => {
      const { outcome, c1, head, newMain } = takenIn({
        onMain: () => commit({ 'apps/web/src/a.ts': 'export const a = 2; // a fix\n' }, 'main'),
        conflict: { 'apps/web/src/a.ts': 'export const a = 73;\n' },
      });
      assert.equal(git('diff', '--name-only', c1, head, '--', 'apps/web/src/a.ts'), '');
      assert.match(lateBlocker(outcome), /apps\/web\/src\/a\.ts/);
      assert.ok(ownChangesBetween(newMain, c1, head).includes('apps/web/src/a.ts'));
    });

    // F-373-R1-01: a verification reads what differs between two commits, and nothing does there,
    // so a round recorded after the merge must not clear it.
    test('a base branch change thrown away is not cleared by a later round', () => {
      const { outcome, c1, head, newMain } = takenIn({
        onMain: () => commit({ 'apps/web/src/a.ts': 'export const a = 2; // a fix\n' }, 'main'),
        conflict: { 'apps/web/src/a.ts': 'export const a = 73;\n' },
      });
      const undone = (o) =>
        o.blockers.find((b) => /kept this pull request's version/.test(b)) ?? '';
      assert.match(undone(outcome), /apps\/web\/src\/a\.ts/);
      const merged = git('rev-parse', `${head}~1`);
      assert.deepEqual(baseChangesUndone(newMain, c1, merged), ['apps/web/src/a.ts']);
      const fork = git('merge-base', main, c1);
      const rounds = (extra = []) =>
        register({
          reviews: [
            { round: '1', mode: 'checkpoint', base: fork, reviewed: c1, result: 'approve' },
            { round: '2', mode: 'rereview', base: c1, reviewed: merged, result: 'approve' },
            ...extra,
          ],
        });
      const verified = evaluate({
        base: newMain,
        head: commit({ 'docs/reviews/F-900.md': rounds() }, 'a verification recorded'),
      });
      assert.equal(lateBlocker(verified), '');
      assert.match(undone(verified), /apps\/web\/src\/a\.ts/);
      assert.equal(verified.evidence, 'incomplete');
      // The base branch's change taken in: the file differs now, and a round that read it clears it.
      const taken = commit({ 'apps/web/src/a.ts': 'export const a = 73; // a fix\n' }, 'taken in');
      const done = evaluate({
        base: newMain,
        head: commit(
          {
            'docs/reviews/F-900.md': rounds([
              { round: '3', mode: 'rereview', base: merged, reviewed: taken, result: 'approve' },
            ]),
          },
          'a second verification',
        ),
      });
      assert.deepEqual(done.blockers, []);
    });

    test('a file the base branch deleted and the pull request puts back needs a round', () => {
      const { outcome } = takenIn({
        onMain: () => {
          git('rm', '-q', 'tool.sh');
          git('commit', '-q', '-m', 'main deletes it');
        },
        after: () => commit({ 'tool.sh': '#!/bin/sh\n' }, 'put back'),
      });
      assert.match(lateBlocker(outcome), /tool\.sh/);
    });

    test('with nothing taken in, every path that differs counts', () => {
      branch('f373plain');
      const c1 = commit({ 'apps/web/src/a.ts': 'export const a = 74;\n' }, 'code');
      const head = commit({ 'README.md': 'more\n' }, 'later');
      assert.deepEqual(ownChangesBetween(main, c1, head), ['README.md']);
    });
  });

  test('a design review alone does not count', () => {
    branch('designonly');
    const c1 = commit({ 'apps/web/src/a.ts': 'export const a = 6;\n' }, 'code');
    const head = commit(
      {
        'docs/reviews/F-900.md': register({
          reviews: [{ round: 'D1', mode: 'design', reviewed: c1, result: 'approve' }],
        }),
      },
      'register',
    );
    const outcome = evaluate({ base: main, head });
    assert.ok(outcome.blockers.includes('No code review (checkpoint or rereview) is recorded.'));
  });

  test('a review that does not start on the base branch, or a broken chain, is incomplete', () => {
    branch('chain');
    const c1 = commit({ 'apps/web/src/a.ts': 'export const a = 7;\n' }, 'code 1');
    const c2 = commit({ 'apps/web/src/a.ts': 'export const a = 8;\n' }, 'code 2');
    const c3 = commit({ 'apps/web/src/a.ts': 'export const a = 9;\n' }, 'code 3');
    const head = commit(
      {
        'docs/reviews/F-900.md': register({
          reviews: [
            { round: '1', mode: 'checkpoint', base: c1, reviewed: c2, result: 'approve' },
            { round: '2', mode: 'rereview', base: c1, reviewed: c3, result: 'approve' },
          ],
        }),
      },
      'register',
    );
    const outcome = evaluate({ base: main, head });
    assert.ok(outcome.blockers.some((b) => /not on the base branch/.test(b)));
    assert.ok(outcome.blockers.some((b) => /not where review 1 stopped/.test(b)));
  });

  // The owner's decision of 2026-11-09: high risk merges automatically, after stronger checks.
  test('high risk needs a design review, a final full review and tested, added migrations', () => {
    branch('highweak');
    const c1 = commit({ 'supabase/migrations/1_x.sql': 'select 1;\n' }, 'migration');
    const weak = commit(
      {
        'docs/reviews/F-900.md': register({
          reviews: [
            { round: '1', mode: 'checkpoint', base: main, reviewed: c1, result: 'approve' },
          ],
        }),
      },
      'register',
    );
    const blockers = evaluate({ base: main, head: weak }).blockers;
    assert.ok(
      blockers.some((b) => /no design review/.test(b)),
      blockers.join('\n'),
    );
    assert.ok(
      blockers.some((b) => /must be a final review/.test(b)),
      blockers.join('\n'),
    );
    assert.ok(
      blockers.some((b) => /new migration without pgTAP/.test(b)),
      blockers.join('\n'),
    );

    branch('highstrong');
    const d1 = commit({ 'notes/plan.md': 'plan\n' }, 'plan');
    const c2 = commit(
      {
        'supabase/migrations/1_x.sql': `${LOCKED}select 1;\n`,
        'supabase/tests/database/x.test.sql': 'select 1;\n',
      },
      'migration with tests',
    );
    const strong = commit(
      {
        'docs/reviews/F-900.md': register({
          reviews: [
            { round: 'D1', mode: 'design', reviewed: d1, result: 'needs-attention' },
            { round: '1', mode: 'checkpoint', base: main, reviewed: c2, result: 'needs-attention' },
            { round: '2', mode: 'final', base: main, reviewed: c2, result: 'approve' },
          ],
          findings: [{ id: 'F-900-R1-01', sev: 'P3', status: 'rejected', evidence: 'cosmetic' }],
        }),
      },
      'register',
    );
    const outcome = evaluate({ base: main, head: strong });
    assert.deepEqual(outcome.blockers, []);
    // F-323: a pull request with a migration is held for the owner's approval of the exact commit.
    assert.equal(outcome.tier, 'governance');
    assert.equal(mergeDecision(outcome).merge, false);
    assert.equal(mergeDecision(outcome, { ownerApprovedHead: true }).merge, true);
    assert.deepEqual(outcome.because, ['supabase/migrations/1_x.sql']);

    // High risk without a migration still merges by itself once its evidence is complete.
    branch('highnomigration');
    const d2 = commit({ 'notes/plan.md': 'plan\n' }, 'plan');
    const c3 = commit({ 'supabase/tests/database/x.test.sql': 'select 1;\n' }, 'a test only');
    const plain = commit(
      {
        'docs/reviews/F-900.md': register({
          reviews: [
            { round: 'D1', mode: 'design', reviewed: d2, result: 'approve' },
            { round: '1', mode: 'final', base: main, reviewed: c3, result: 'approve' },
          ],
        }),
      },
      'register',
    );
    const plainOutcome = evaluate({ base: main, head: plain });
    assert.deepEqual(plainOutcome.blockers, []);
    assert.equal(plainOutcome.tier, 'high');
    assert.equal(mergeDecision(plainOutcome).merge, true);
    assert.equal(eligibility(plainOutcome), 'yes (high risk)');
  });

  // The light process of the repository this one was copied from is not in force here: the strict
  // process is. Where it is asked for, the database checks still block.
  test('the process in force is strict; the light one still keeps the database checks', () => {
    branch('light');
    const head = commit(
      { 'AGENTS.md': 'lighter\n', 'apps/web/src/a.ts': 'export const a = 2;\n' },
      'x',
    );
    assert.equal(PROCESS, 'strict');
    const outcome = evaluate({ base: main, head, process: 'light' });
    assert.equal(outcome.tier, 'governance');
    assert.deepEqual(outcome.blockers, []);
    assert.equal(mergeDecision(outcome, { process: 'light' }).merge, true);
    // The strict process still holds the same change.
    assert.equal(mergeDecision(evaluate({ base: main, head })).merge, false);
    const migration = commit({ 'supabase/migrations/9_x.sql': 'select 1;\n' }, 'migration');
    const blocked = evaluate({ base: main, head: migration, process: 'light' });
    assert.ok(blocked.blockers.some((b) => /new migration without pgTAP/.test(b)));
    assert.equal(mergeDecision(blocked, { process: 'light' }).merge, false);
  });

  // F-150-R4-01: git quotes non-ASCII paths by default; a quoted path matched no tier rule.
  test('a file name with accents is classified like any other', () => {
    branch('accents');
    const head = commit({ '.github/workflows/é.yml': 'name: x\n' }, 'workflow with an accent');
    const outcome = evaluate({ base: main, head });
    assert.equal(outcome.tier, 'governance');
    assert.deepEqual(outcome.because, ['.github/workflows/é.yml']);
    const migration = commit({ 'supabase/migrations/2_é.sql': 'select 1;\n' }, 'migration');
    assert.ok(
      evaluate({ base: main, head: migration }).blockers.some((b) =>
        /new migration without pgTAP/.test(b),
      ),
    );
  });

  // F-150-R6-01: the design review must come before the code: its snapshot has no code changes.
  test('a design review of a snapshot that already has the code does not count', () => {
    branch('latedesign');
    const c1 = commit({ 'apps/api/src/telnyx.ts': 'export const late = 1;\n' }, 'code first');
    const head = commit(
      {
        'docs/reviews/F-900.md': register({
          reviews: [
            { round: 'D1', mode: 'design', reviewed: c1, result: 'approve' },
            { round: '1', mode: 'final', base: main, reviewed: c1, result: 'approve' },
          ],
        }),
      },
      'register',
    );
    assert.ok(
      evaluate({ base: main, head }).blockers.some((b) =>
        /design review must come before the code/.test(b),
      ),
    );
  });

  // F-150-R7-01: no way round it by updating from the base branch, or with governance Markdown.
  test('a late design review does not count after an update from the base branch', () => {
    git('switch', '-q', '-c', 'movingmain', main);
    branch('latedesignmerged');
    const c1 = commit({ 'apps/api/src/telnyx.ts': 'export const late = 2;\n' }, 'code first');
    git('switch', '-q', 'movingmain');
    const newMain = commit({ 'README.md': 'hello again\n' }, 'main moves on');
    git('switch', '-q', 'latedesignmerged');
    git('merge', '-q', '--no-edit', 'movingmain');
    const merged = git('rev-parse', 'HEAD');
    const head = commit(
      {
        'docs/reviews/F-900.md': register({
          reviews: [
            { round: 'D1', mode: 'design', reviewed: c1, result: 'approve' },
            { round: '1', mode: 'final', base: newMain, reviewed: merged, result: 'approve' },
          ],
        }),
      },
      'register',
    );
    assert.ok(
      evaluate({ base: newMain, head }).blockers.some((b) =>
        /design review must come before the code/.test(b),
      ),
    );
  });

  test('a governance change in Markdown cannot use its own change as the design snapshot', () => {
    branch('governancemarkdown');
    const c1 = commit({ 'AGENTS.md': 'new rules\n' }, 'governance change');
    const head = commit(
      {
        'docs/reviews/F-900.md': register({
          reviews: [
            { round: 'D1', mode: 'design', reviewed: c1, result: 'approve' },
            { round: '1', mode: 'final', base: main, reviewed: c1, result: 'approve' },
          ],
        }),
      },
      'register',
    );
    assert.ok(
      evaluate({ base: main, head }).blockers.some((b) =>
        /design review must come before the code/.test(b),
      ),
    );
  });

  // F-150-R5-02: only an added or changed pgTAP test counts for a new migration.
  test('deleting a database test or adding a non-test file does not count as migration tests', () => {
    git('switch', '-q', '-c', 'basewithtest', main);
    const withTest = commit({ 'supabase/tests/database/old.test.sql': 'select 1;\n' }, 'old test');
    git('switch', '-q', '-c', 'deletestest', withTest);
    git('rm', '-q', 'supabase/tests/database/old.test.sql');
    const head = commit(
      { 'supabase/migrations/3_x.sql': 'select 3;\n' },
      'migration, test deleted',
    );
    assert.ok(
      evaluate({ base: withTest, head }).blockers.some((b) =>
        /new migration without pgTAP/.test(b),
      ),
    );
    git('switch', '-q', '-c', 'nontestfile', withTest);
    const notes = commit(
      {
        'supabase/migrations/4_x.sql': 'select 4;\n',
        'supabase/tests/database/README.md': 'notes\n',
      },
      'migration with a non-test file',
    );
    assert.ok(
      evaluate({ base: withTest, head: notes }).blockers.some((b) =>
        /new migration without pgTAP/.test(b),
      ),
    );
  });

  test('a migration already on the base branch is never changed or removed', () => {
    git('switch', '-q', '-c', 'basewithmigration', main);
    const withMigration = commit({ 'supabase/migrations/0_old.sql': 'select 0;\n' }, 'old');
    git('switch', '-q', '-c', 'editsmigration', withMigration);
    const head = commit({ 'supabase/migrations/0_old.sql': 'select 2;\n' }, 'edit');
    const blockers = evaluate({ base: withMigration, head }).blockers;
    assert.ok(
      blockers.some((b) => /Migration supabase\/migrations\/0_old\.sql is changed/.test(b)),
      blockers.join('\n'),
    );
  });

  // F-247-1-D1-05: the oil and gas database (petroleum/supabase) has the same checks, each
  // database's new migrations needing tests in its own folder.
  test('petroleum migrations are append-only and need pgTAP tests in their own folder', () => {
    git('switch', '-q', '-c', 'petrobase', main);
    const withMigration = commit(
      { 'petroleum/supabase/migrations/0_old.sql': 'select 0;\n' },
      'old petroleum migration',
    );
    git('switch', '-q', '-c', 'petroedit', withMigration);
    const edited = commit({ 'petroleum/supabase/migrations/0_old.sql': 'select 2;\n' }, 'edit');
    const editBlockers = evaluate({ base: withMigration, head: edited }).blockers;
    assert.ok(
      editBlockers.some((b) =>
        /Migration petroleum\/supabase\/migrations\/0_old\.sql is changed/.test(b),
      ),
      editBlockers.join('\n'),
    );

    git('switch', '-q', '-c', 'petrowrongtests', withMigration);
    const grainTestOnly = commit(
      {
        'petroleum/supabase/migrations/1_new.sql': 'select 1;\n',
        'supabase/tests/database/x.test.sql': 'select 1;\n',
      },
      'petroleum migration with a grain test',
    );
    const wrongBlockers = evaluate({ base: withMigration, head: grainTestOnly }).blockers;
    assert.ok(
      wrongBlockers.some((b) =>
        /new migration without pgTAP tests: add or change a test in petroleum\/supabase\/tests\/database/.test(
          b,
        ),
      ),
      wrongBlockers.join('\n'),
    );

    git('switch', '-q', '-c', 'petrotested', withMigration);
    const tested = commit(
      {
        'petroleum/supabase/migrations/1_new.sql': `${LOCKED}select 1;\n`,
        'petroleum/supabase/tests/database/x.test.sql': 'select 1;\n',
      },
      'petroleum migration with its test',
    );
    const testedOutcome = evaluate({ base: withMigration, head: tested });
    const testedBlockers = testedOutcome.blockers;
    assert.ok(!testedBlockers.some((b) => /migration/i.test(b)), testedBlockers.join('\n'));
    assert.equal(testedOutcome.tier, 'governance');
  });

  // F-323: a new migration takes the lock itself, first and until its transaction ends.
  test('a new migration must begin with the lock header and keep its transaction', () => {
    branch('nolock');
    const tests = { 'petroleum/supabase/tests/database/x.test.sql': 'select 1;\n' };
    const bare = commit(
      { 'petroleum/supabase/migrations/5_bare.sql': 'create table x ();\n', ...tests },
      'no header',
    );
    const bareBlockers = evaluate({ base: main, head: bare }).blockers;
    assert.ok(
      bareBlockers.some((b) => /5_bare\.sql does not begin with the lock header/.test(b)),
      bareBlockers.join('\n'),
    );
    branch('lockgivenup');
    const early = commit(
      {
        'petroleum/supabase/migrations/5_early.sql': `${LOCKED}commit;\ncreate table x ();\n`,
        ...tests,
      },
      'commits early',
    );
    const earlyBlockers = evaluate({ base: main, head: early }).blockers;
    assert.ok(
      earlyBlockers.some((b) => /5_early\.sql ends or restarts its own transaction/.test(b)),
      earlyBlockers.join('\n'),
    );
    assert.ok(!earlyBlockers.some((b) => /lock header/.test(b)));
    // The light process keeps this check too, as it keeps the other database checks.
    assert.ok(
      evaluate({ base: main, head: bare, process: 'light' }).blockers.some((b) =>
        /lock header/.test(b),
      ),
    );
  });

  // F-318 (the owner's decision of 2026-11-26, which ends F-150-R2-02): a final review of a
  // high-risk or governance change passes with only P3 findings left, each settled with evidence.
  describe('a final review that raised only P3 findings', () => {
    let d1;
    let c1;
    const start = (name, path = 'apps/api/src/telnyx.ts') => {
      branch(name);
      d1 = commit({ 'notes/plan.md': 'plan\n' }, 'plan');
      c1 = commit({ [path]: 'export const t = 1;\n' }, 'code');
    };
    const outcomeOf = ({ result, count, findings, extra = {} }) =>
      evaluate({
        base: main,
        head: commit(
          {
            ...extra,
            'docs/reviews/F-900.md': register({
              reviews: [
                { round: 'D1', mode: 'design', reviewed: d1, result: 'approve' },
                { round: '1', mode: 'final', base: main, reviewed: c1, result, findings: count },
              ],
              findings,
            }),
          },
          'register',
        ),
      });
    const p3 = (status, more = {}) => ({
      id: 'F-900-R1-01',
      sev: 'P3',
      status,
      evidence: 'minor',
      ...more,
    });

    test('passes when each P3 is rejected, a duplicate or an accepted limitation', () => {
      start('finalp3ok');
      for (const result of ['needs-attention', 'approve'])
        for (const status of ['rejected', 'duplicate', 'accepted-limitation']) {
          const outcome = outcomeOf({ result, count: 1, findings: [p3(status)] });
          assert.equal(outcome.tier, 'high');
          assert.deepEqual(outcome.blockers, [], `${result}, ${status}`);
          assert.equal(mergeDecision(outcome).merge, true);
        }
    });

    // F-324, R2: an open row blocks; a fix that is not serious needs a round to have read it, not a
    // verdict of its own. Replaces "a P3 … or fixed does not pass" (a fix after the final needed a
    // new final).
    test('a P3 left confirmed or waiting for a decision does not pass; one fixed and read does', () => {
      start('finalp3open');
      for (const status of ['confirmed', 'requires-decision']) {
        const outcome = outcomeOf({ result: 'needs-attention', findings: [p3(status)] });
        assert.ok(
          outcome.blockers.some((b) => new RegExp(`F-900-R1-01 \\(P3\\) is ${status}`).test(b)),
          `${status}: ${outcome.blockers.join('\n')}`,
        );
        assert.equal(mergeDecision(outcome).merge, false);
      }
      const fixed = outcomeOf({ result: 'needs-attention', findings: [p3('fixed', { fix: c1 })] });
      assert.deepEqual(fixed.blockers, []);
    });

    // Replaces "a P2 beside the P3 does not pass, accepted or rejected": a P2 is rejected with
    // evidence, or deferred to a tracker item that exists; it is never merely accepted.
    test('a P2 beside the P3 passes rejected or deferred to a tracker item, never just accepted', () => {
      start('finalp3p2');
      const p2 = (status, evidence = 'why') => ({
        id: 'F-900-R1-02',
        sev: 'P2',
        status,
        evidence,
      });
      const accepted = outcomeOf({
        result: 'approve',
        findings: [p3('accepted-limitation'), p2('accepted-limitation')],
      }).blockers;
      assert.ok(
        accepted.some((b) => /F-900-R1-02 \(P2\) is an accepted limitation/.test(b)),
        accepted.join('\n'),
      );
      assert.deepEqual(
        outcomeOf({
          result: 'needs-attention',
          findings: [p3('accepted-limitation'), p2('rejected')],
        }).blockers,
        [],
      );
      // Section 7, test 1: deferred with a tracker item may merge; without one it is blocked.
      const tracker = { 'docs/FEATURES.md': '| F-950 | a follow-up | To do |\n' };
      assert.deepEqual(
        outcomeOf({
          result: 'needs-attention',
          findings: [p3('accepted-limitation'), p2('deferred', 'not this change; F-950 fixes it')],
          extra: tracker,
        }).blockers,
        [],
      );
      const bare = outcomeOf({
        result: 'needs-attention',
        findings: [p3('accepted-limitation'), p2('deferred', 'later')],
      }).blockers;
      assert.ok(
        bare.some((b) => /F-900-R1-02 is deferred without a tracker item/.test(b)),
        bare.join('\n'),
      );
      // An item the tracker does not have, or only as part of another ID, is wording, not a record.
      for (const evidence of ['F-951 fixes it', 'F-95 fixes it']) {
        const missing = outcomeOf({
          result: 'needs-attention',
          findings: [p3('accepted-limitation'), p2('deferred', evidence)],
        }).blockers;
        assert.ok(
          missing.some((b) =>
            /F-900-R1-02 is deferred to F-951?, which neither docs\/FEATURES.md nor docs\/items\/ has/.test(
              b,
            ),
          ),
          missing.join('\n'),
        );
      }
    });

    // F-371-3: a tracker item is a file of its own, which may be added after the last review.
    test('a deferred finding may name an item that is a file of its own', () => {
      start('finalitems');
      const p2 = (evidence) => ({ id: 'F-900-R1-01', sev: 'P2', status: 'deferred', evidence });
      const item = (id, more = '') =>
        `# ${id}: a follow-up\n\n- Status: To do\n- Tier: High\n${more}`;
      const blockersOf = (evidence, extra) =>
        outcomeOf({ result: 'needs-attention', findings: [p2(evidence)], extra }).blockers;
      const refused =
        /is deferred to F-95\d(-2)?, which neither docs\/FEATURES.md nor docs\/items\/ has/;
      // A file headed by another number is not that item; nor is a file elsewhere or misnamed.
      for (const extra of [
        { 'docs/items/F-950.md': item('F-951') },
        { 'docs/items/F-950.md': 'F-950 is mentioned, not headed\n' },
      ]) {
        const blockers = blockersOf('F-950 fixes it', extra);
        assert.ok(
          blockers.some((b) => refused.test(b)),
          blockers.join('\n'),
        );
      }
      // The item's file, written after the last review: nothing more is asked.
      assert.deepEqual(blockersOf('F-950 fixes it', { 'docs/items/F-950.md': item('F-950') }), []);
      // A part of an item (F-950-2) is held only when the item's file names it.
      const part = blockersOf('F-950-2 fixes it');
      assert.ok(
        part.some((b) => refused.test(b)),
        part.join('\n'),
      );
      assert.deepEqual(
        blockersOf('F-950-2 fixes it', {
          'docs/items/F-950.md': item('F-950', '\nF-950-2: the second part.\n'),
        }),
        [],
      );
      // Any other file of that folder is not a record: after the last review it needs a round.
      for (const path of [
        'docs/items/README.md',
        'docs/items/more/F-952.md',
        'docs/items/F-9x.md',
      ]) {
        const blockers = blockersOf('F-950 fixes it', { [path]: item('F-952') });
        assert.ok(
          blockers.some((b) => b.includes('Changed after the last review') && b.includes(path)),
          `${path}: ${blockers.join('\n')}`,
        );
        git('rm', '-q', path);
        git('commit', '-q', '-m', 'taken out again');
      }
    });

    // F-371-3-D1-03: a number is never given out twice, so an item's file stays.
    test("an item's file on the base branch is never removed or renamed", () => {
      start('itemkept');
      const kept = commit(
        { 'docs/items/F-950.md': '# F-950: kept\n\n- Status: Done\n- Tier: High\n' },
        'an item',
      );
      const refused = /docs\/items\/F-950\.md is on the base branch and removed/;
      git('mv', 'docs/items/F-950.md', 'docs/items/F-960.md');
      git('commit', '-q', '-m', 'renamed');
      const renamed = evaluate({ base: kept, head: git('rev-parse', 'HEAD') });
      assert.ok(
        renamed.blockers.some((b) => refused.test(b)),
        renamed.blockers.join('\n'),
      );
      git('rm', '-q', 'docs/items/F-960.md');
      git('commit', '-q', '-m', 'removed');
      const removed = evaluate({ base: kept, head: git('rev-parse', 'HEAD') });
      assert.ok(
        removed.blockers.some((b) => refused.test(b)),
        removed.blockers.join('\n'),
      );
      // Edited, it passes: documents only.
      git('switch', '-q', '--detach', kept);
      const edited = evaluate({
        base: kept,
        head: commit(
          { 'docs/items/F-950.md': '# F-950: kept\n\n- Status: Done\n- Tier: High\n\nMore.\n' },
          'edited',
        ),
      });
      assert.deepEqual(edited.blockers, []);
      assert.equal(edited.tier, 'cosmetic');
    });

    // F-324-D1-04 (it replaces F-318-D1-01's rule): the count is checked whatever the verdict.
    test('a count that is not the number of rows does not pass, whatever the verdict', () => {
      start('finalp3count');
      for (const result of ['needs-attention', 'approve'])
        for (const count of [2, 0, 'x']) {
          const outcome = outcomeOf({
            result,
            count,
            findings: [p3('accepted-limitation')],
          });
          assert.ok(
            outcome.blockers.some((b) => /Review 1 counts .* findings and 1 rows name it/.test(b)),
            `${result}, ${count}: ${outcome.blockers.join('\n')}`,
          );
          assert.equal(mergeDecision(outcome).merge, false);
        }
      const none = outcomeOf({ result: 'approve', count: 1, findings: [] });
      assert.ok(none.blockers.some((b) => /Review 1 counts 1 findings and 0 rows name it/.test(b)));
    });

    // Replaces "a final that needs attention and has no finding row does not pass": the verdict
    // decides nothing; a fix the round found not fixed must not stay recorded as fixed.
    test('a fix a round found not fixed cannot stay recorded as fixed', () => {
      start('finalp3none');
      const design = (status, more = {}) => ({
        id: 'F-900-D1-01',
        sev: 'P2',
        status,
        round: 'D1',
        evidence: 'e',
        fix: c1,
        test: 't',
        ...more,
      });
      const count = '0, not fixed: F-900-D1-01';
      const reviews = (findings) => [
        { round: 'D1', mode: 'design', reviewed: d1, result: 'approve' },
        {
          round: '1',
          mode: 'final',
          base: main,
          reviewed: c1,
          result: 'needs-attention',
          findings,
        },
      ];
      const of = (findings, cell = count) =>
        evaluate({
          base: main,
          head: commit(
            {
              'docs/FEATURES.md': '| F-950 | a follow-up | To do |\n',
              'docs/reviews/F-900.md': register({ reviews: reviews(cell), findings }),
            },
            'register',
          ),
        }).blockers;
      assert.deepEqual(of([design('fixed')], 0), []);
      for (const row of [design('fixed'), design('fixed', { verified: 'R1' })])
        assert.ok(
          of([row]).some((b) =>
            /Review 1 found F-900-D1-01 not fixed and it is still recorded as fixed/.test(b),
          ),
        );
      assert.deepEqual(of([design('deferred', { evidence: 'F-950 fixes it' })]), []);
      assert.ok(of([]).some((b) => /found F-900-D1-01 not fixed, and no row has that ID/.test(b)));
    });

    test('governance: the same rule, and the merge still waits for the owner', () => {
      start('finalp3gov', 'scripts/review-extra.js');
      const outcome = outcomeOf({
        result: 'needs-attention',
        count: 1,
        findings: [p3('accepted-limitation')],
      });
      assert.equal(outcome.tier, 'governance');
      assert.deepEqual(outcome.blockers, []);
      assert.equal(mergeDecision(outcome).merge, false);
      assert.equal(mergeDecision(outcome, { ownerApprovedHead: true }).merge, true);
      const open = outcomeOf({ result: 'needs-attention', count: 1, findings: [p3('confirmed')] });
      assert.equal(mergeDecision(open, { ownerApprovedHead: true }).merge, false);
    });

    // F-318-D1-04: after the last review only this pull request's own register and the carried
    // record may change; the rest of docs/reviews/ is reviewed like any file.
    test('another file under docs/reviews/ changed after the final needs a review', () => {
      start('finalafter');
      for (const path of [
        'docs/reviews/ACCEPTED.md',
        'docs/reviews/README.md',
        'docs/reviews/AUDIT-A.md',
        'docs/reviews/notes.txt',
      ]) {
        const outcome = outcomeOf({
          result: 'approve',
          count: 0,
          findings: [],
          extra: { [path]: 'changed after the final\n' },
        });
        assert.ok(
          outcome.blockers.some((b) => /Changed after the last review/.test(b) && b.includes(path)),
          `${path}: ${outcome.blockers.join('\n')}`,
        );
      }
    });
  });

  test('a serious finding cannot be left as an accepted limitation in high risk', () => {
    branch('highaccepted');
    const d1 = commit({ 'notes/plan.md': 'plan\n' }, 'plan');
    const c1 = commit({ 'apps/api/src/telnyx.ts': 'export {};\n' }, 'code');
    const head = commit(
      {
        'docs/reviews/F-900.md': register({
          reviews: [
            { round: 'D1', mode: 'design', reviewed: d1, result: 'approve' },
            { round: '1', mode: 'final', base: main, reviewed: c1, result: 'approve' },
          ],
          findings: [
            { id: 'F-900-D1-01', sev: 'P2', status: 'accepted-limitation', evidence: 'later' },
          ],
        }),
      },
      'register',
    );
    assert.ok(
      evaluate({ base: main, head }).blockers.some((b) =>
        /F-900-D1-01 \(P2\) is an accepted limitation/.test(b),
      ),
    );
  });

  // F-150-R1-02: the owner's approval is bound to the exact head commit (a commit status posted by
  // the trusted workflow), never inferred from labels in an event.
  test('governance merges only with the owner approval of the exact head', () => {
    const governance = { evidence: 'complete', tier: 'governance' };
    assert.equal(mergeDecision(governance).merge, false);
    assert.equal(
      mergeDecision(governance, { labels: ['owner-approved-merge'], action: 'labeled' }).merge,
      false,
    );
    assert.equal(mergeDecision(governance, { ownerApprovedHead: true }).merge, true);
    assert.equal(
      mergeDecision({ ...governance, evidence: 'incomplete' }, { ownerApprovedHead: true }).merge,
      false,
    );
  });

  test('the merge policy never passes incomplete evidence', () => {
    const incomplete = { evidence: 'incomplete', tier: 'normal' };
    assert.equal(mergeDecision(incomplete).merge, false);
    assert.equal(mergeDecision({ ...incomplete, tier: 'high' }).merge, false);
    assert.equal(mergeDecision({ evidence: 'not-needed', tier: 'cosmetic' }).merge, true);
    assert.equal(mergeDecision({ evidence: 'complete', tier: 'normal' }).merge, true);
  });

  // The owner's rule of 2026-11-26 (F-324, R4; it was 5, F-251): 3 rounds, a full review and two
  // verifications; more only with the owner's label.
  function chainOf(name, rounds) {
    branch(name);
    const commits = [main];
    for (let i = 0; i < rounds; i += 1)
      commits.push(commit({ 'apps/web/src/a.ts': `export const a = ${100 + i};\n` }, `c${i}`));
    const reviews = commits.slice(1).map((reviewed, i) => ({
      round: String(i + 1),
      mode: i === 0 ? 'checkpoint' : 'rereview',
      base: commits[i],
      reviewed,
      result: 'needs-attention',
    }));
    return commit({ 'docs/reviews/F-900.md': register({ reviews }) }, 'register');
  }

  // Replaces "five rounds need no progress": no verdict is needed either (R1, R2).
  test('three rounds pass with nothing open, whatever their verdicts', () => {
    const head = chainOf('three', 3);
    assert.deepEqual(evaluate({ base: main, head }).blockers, []);
  });

  // Section 7, test 5 (the gate's half). F-389: a fourth and a fifth round need no label (whether
  // one was needed is the runner's question); a sixth needs the owner's.
  test("a fourth and a fifth round pass; a sixth needs the owner's label", () => {
    for (const n of [4, 5])
      assert.deepEqual(evaluate({ base: main, head: chainOf(`rounds${n}`, n) }).blockers, []);
    const head = chainOf('six', 6);
    assert.ok(
      evaluate({ base: main, head }).blockers.some((b) =>
        /Review 6 should not have run: 5 rounds ran/.test(b),
      ),
    );
    // F-376: a label named by a caller or an event allows nothing; only what the Merge policy read
    // from GitHub's own records does (scripts/review-approval.js).
    assert.ok(
      evaluate({ base: main, head, labels: ['owner-approved-extra-review-round'] }).blockers.some(
        (b) => /Review 6 should not have run/.test(b),
      ),
    );
    assert.deepEqual(evaluate({ base: main, head, ownerApprovedExtraRound: true }).blockers, []);
  });

  // F-376: an old caller that still hands the gate labels fails, rather than being ignored.
  test('the command refuses --labels', () => {
    const out = spawnSync(process.execPath, [
      new URL('review-gate.js', import.meta.url).pathname,
      ...['--base', 'HEAD', '--head', 'HEAD', '--labels', 'owner-approved-extra-review-round'],
    ]);
    assert.equal(out.status, 2);
    assert.match(out.stderr.toString(), /no longer takes --labels/);
    assert.equal(out.stdout.toString(), '');
  });

  // F-251: problems Codex finds in code the pull request did not change go to the tracker.
  describe('pre-existing findings', () => {
    const lib = Array.from({ length: 20 }, (_, i) => `export const l${i + 1} = ${i + 1};`).join(
      '\n',
    );
    const edit = (line, text) =>
      lib
        .split('\n')
        .map((l, i) => (i + 1 === line ? text : l))
        .join('\n');
    // A normal-risk pull request changing line 3 of apps/web/src/lib.ts, on a main that has it.
    function setup(name) {
      git('switch', '-q', 'main');
      branch(`${name}-base`);
      const onBase = commit({ 'apps/web/src/lib.ts': `${lib}\n` }, 'lib on base');
      git('switch', '-q', '-c', name, onBase);
      const c1 = commit({ 'apps/web/src/lib.ts': `${edit(3, 'export const l3 = 33;')}\n` }, 'c1');
      return { onBase, c1 };
    }
    // Pre-existing findings are left out of the round's issue count (F-251-R2-01).
    const reviews = (onBase, c1, result = 'needs-attention', findings = undefined) => [
      { round: '1', mode: 'checkpoint', base: onBase, reviewed: c1, result, findings },
    ];
    const finding = (c1, extra = {}) => ({
      id: 'F-900-R1-01',
      sev: 'P2',
      status: 'pre-existing',
      round: '1',
      commit: c1.slice(0, 7),
      where: 'apps/web/src/lib.ts:10',
      evidence: 'same on main; tracked',
      ...extra,
    });
    const tracked = { 'docs/reviews/CARRIED.md': carried('T-90', 'F-900-R1-01') };
    const blockers = (onBase, head) => evaluate({ base: onBase, head }).blockers;

    test('outside the changed lines and in the tracker: the last review need not approve', () => {
      const { onBase, c1 } = setup('pre-ok');
      const head = commit(
        {
          ...tracked,
          'docs/reviews/F-900.md': register({
            reviews: reviews(onBase, c1),
            findings: [finding(c1)],
          }),
        },
        'register and tracker after the review',
      );
      assert.deepEqual(blockers(onBase, head), []);
    });

    test('not in the tracker by its own ID: blocks', () => {
      const { onBase, c1 } = setup('pre-untracked');
      const head = commit(
        {
          // The pull request's own item ID is not the finding's (F-251-D1-01).
          'docs/reviews/CARRIED.md': carried('F-900', 'F-900-R1-011'),
          'docs/reviews/F-900.md': register({
            reviews: reviews(onBase, c1),
            findings: [finding(c1)],
          }),
        },
        'register',
      );
      assert.ok(
        blockers(onBase, head).some((b) =>
          /F-900-R1-01 is pre-existing but docs\/reviews\/CARRIED\.md has no row for it/.test(b),
        ),
      );
    });

    test('in lines the pull request changed, or next to them: blocks', () => {
      const { onBase, c1 } = setup('pre-changed');
      for (const where of ['apps/web/src/lib.ts:3', 'apps/web/src/lib.ts:1-4']) {
        const head = commit(
          {
            ...tracked,
            'docs/reviews/F-900.md': register({
              reviews: reviews(onBase, c1),
              findings: [finding(c1, { where })],
            }),
          },
          `register ${where}`,
        );
        assert.ok(
          blockers(onBase, head).some((b) => /in lines this pull request changed/.test(b)),
          where,
        );
      }
      // A pure deletion is a boundary between two lines: it changes cited lines only when it lies
      // between two of them (F-251-R2-02).
      const { onBase: b2 } = setup('pre-deleted');
      const del = commit(
        {
          'apps/web/src/lib.ts': `${lib
            .split('\n')
            .filter((_, i) => i !== 6)
            .join('\n')}\n`,
        },
        'delete line 7',
      );
      const head = commit(
        {
          ...tracked,
          'docs/reviews/F-900.md': register({
            reviews: reviews(b2, del),
            findings: [finding(del, { where: 'apps/web/src/lib.ts:6-7' })],
          }),
        },
        'register',
      );
      assert.ok(blockers(b2, head).some((b) => /in lines this pull request changed/.test(b)));
      const beside = commit(
        {
          ...tracked,
          'docs/reviews/F-900.md': register({
            reviews: reviews(b2, del),
            findings: [finding(del, { where: 'apps/web/src/lib.ts:7' })],
          }),
        },
        'register: the line after the deletion',
      );
      assert.deepEqual(blockers(b2, beside), []);
    });

    // F-251-R3-01: a Commit that extends the round's abbreviated commit but resolves to nothing.
    test('a Commit that does not resolve to the reviewed commit: blocks', () => {
      const { onBase, c1 } = setup('pre-badsha');
      const short = c1.slice(0, 7);
      const wrong = `${short}${c1[7] === '0' ? '1' : '0'}`;
      const head = commit(
        {
          ...tracked,
          'docs/reviews/F-900.md': register({
            reviews: [
              {
                round: '1',
                mode: 'checkpoint',
                base: onBase,
                reviewed: short,
                result: 'needs-attention',
              },
            ],
            findings: [finding(c1, { commit: wrong })],
          }),
        },
        'register',
      );
      assert.ok(
        blockers(onBase, head).some((b) => new RegExp(`Commit ${wrong} is not in this`).test(b)),
      );
    });

    // F-251-R3-02: blank lines count; a file starting with one has its last line where it is.
    test('a cited last line in a file that starts with a blank line: passes', () => {
      git('switch', '-q', 'main');
      branch('pre-blank-base');
      const onBase = commit(
        { 'apps/web/src/blank.ts': '\nexport const b = 1;\n', 'apps/web/src/lib.ts': `${lib}\n` },
        'base',
      );
      git('switch', '-q', '-c', 'pre-blank', onBase);
      const c1 = commit({ 'apps/web/src/lib.ts': `${edit(3, 'export const l3 = 33;')}\n` }, 'c1');
      const head = commit(
        {
          ...tracked,
          'docs/reviews/F-900.md': register({
            reviews: reviews(onBase, c1),
            findings: [finding(c1, { where: 'apps/web/src/blank.ts:2' })],
          }),
        },
        'register',
      );
      assert.deepEqual(blockers(onBase, head), []);
    });

    // F-251-R2-03: the cited lines must exist in the file the review saw.
    test('lines beyond the end of the file: blocks', () => {
      const { onBase, c1 } = setup('pre-beyond');
      const head = commit(
        {
          ...tracked,
          'docs/reviews/F-900.md': register({
            reviews: reviews(onBase, c1),
            findings: [finding(c1, { where: 'apps/web/src/lib.ts:100' })],
          }),
        },
        'register',
      );
      assert.ok(
        blockers(onBase, head).some((b) => /is not in apps\/web\/src\/lib.ts as of/.test(b)),
      );
    });

    // F-251-R2-02: appending the tracker row after a cited last line leaves that line as it was.
    test('a tracker row appended after a cited last line: passes', () => {
      git('switch', '-q', 'main');
      branch('pre-append-base');
      const onBase = commit(
        { 'docs/reviews/CARRIED.md': carried('C-01'), 'apps/web/src/lib.ts': `${lib}\n` },
        'base',
      );
      git('switch', '-q', '-c', 'pre-append', onBase);
      const c1 = commit({ 'apps/web/src/lib.ts': `${edit(3, 'export const l3 = 33;')}\n` }, 'c1');
      const head = commit(
        {
          'docs/reviews/CARRIED.md': carried('C-01', 'F-900-R1-01'),
          'docs/reviews/F-900.md': register({
            reviews: reviews(onBase, c1),
            findings: [finding(c1, { where: 'docs/reviews/CARRIED.md:7' })],
          }),
        },
        'tracker row appended',
      );
      assert.deepEqual(blockers(onBase, head), []);
    });

    // F-251-D1-02: judged against the base branch, not the previous checkpoint.
    test('found in round 2 in lines round 1 changed: blocks', () => {
      const { onBase, c1 } = setup('pre-round2');
      const c2 = commit({ 'apps/web/src/other.ts': 'export const o = 1;\n' }, 'c2');
      const head = commit(
        {
          ...tracked,
          'docs/reviews/F-900.md': register({
            reviews: [
              { round: '1', mode: 'checkpoint', base: onBase, reviewed: c1, result: 'approve' },
              { round: '2', mode: 'rereview', base: c1, reviewed: c2, result: 'needs-attention' },
            ],
            findings: [
              finding(c2, { id: 'F-900-R2-01', round: '2', where: 'apps/web/src/lib.ts:3' }),
            ],
          }),
        },
        'register',
      );
      assert.ok(blockers(onBase, head).some((b) => /in lines this pull request changed/.test(b)));
    });

    // F-251-R1-01: the base branch fixed the line since; the pull request, updated from it, keeps
    // the old line.
    test('a line the base branch has since fixed and the pull request keeps: blocks', () => {
      const { onBase, c1 } = setup('pre-upstream');
      git('switch', '-q', 'pre-upstream-base');
      const fixed = commit(
        { 'apps/web/src/lib.ts': `${edit(10, 'export const l10 = 10; // fixed')}\n` },
        'fix on base',
      );
      git('switch', '-q', 'pre-upstream');
      git('merge', '-q', '-s', 'ours', '-m', 'update from base, keeping ours', fixed);
      const head = commit(
        {
          ...tracked,
          'docs/reviews/F-900.md': register({
            reviews: reviews(onBase, c1),
            findings: [finding(c1)],
          }),
        },
        'register',
      );
      assert.ok(blockers(fixed, head).some((b) => /in lines this pull request changed/.test(b)));
    });

    // F-251-R1-02: the tracker may change after the last review, but not the lines a pre-existing
    // finding in it cites.
    test('a cited tracker line changed after the last review: blocks', () => {
      git('switch', '-q', 'main');
      branch('pre-trackerline-base');
      const features = carried('C-01', 'C-02', 'C-03');
      const onBase = commit(
        { 'docs/reviews/CARRIED.md': features, 'apps/web/src/lib.ts': `${lib}\n` },
        'base',
      );
      git('switch', '-q', '-c', 'pre-trackerline', onBase);
      const c1 = commit({ 'apps/web/src/lib.ts': `${edit(3, 'export const l3 = 33;')}\n` }, 'c1');
      const head = commit(
        {
          'docs/reviews/CARRIED.md': carried('C-01', 'C-02', 'C-03', 'F-900-R1-01').replace(
            '| C-02 | G | a problem |',
            '| C-02 | G | changed |',
          ),
          'docs/reviews/F-900.md': register({
            reviews: reviews(onBase, c1),
            findings: [finding(c1, { where: 'docs/reviews/CARRIED.md:8' })],
          }),
        },
        'tracker row and an edit of the cited line',
      );
      assert.ok(blockers(onBase, head).some((b) => /was edited after round 1/.test(b)));
    });

    test('in a file the pull request added: blocks', () => {
      const { onBase, c1 } = setup('pre-newfile');
      const c2 = commit({ 'apps/web/src/new.ts': `${lib}\n` }, 'new file');
      const head = commit(
        {
          ...tracked,
          'docs/reviews/F-900.md': register({
            reviews: [
              {
                round: '1',
                mode: 'checkpoint',
                base: onBase,
                reviewed: c2,
                result: 'needs-attention',
              },
            ],
            findings: [finding(c2, { where: 'apps/web/src/new.ts:10' })],
          }),
        },
        'register',
      );
      assert.ok(
        blockers(onBase, head).some((b) => /not on the base branch as the same file/.test(b)),
      );
      void c1;
    });

    test('edited after the round that found it: blocks', () => {
      const { onBase, c1 } = setup('pre-edited');
      const c2 = commit(
        {
          'apps/web/src/lib.ts': `${edit(10, 'export const l10 = 100;').replace('export const l3 = 3;', 'export const l3 = 33;')}\n`,
        },
        'c2 edits line 10',
      );
      const head = commit(
        {
          ...tracked,
          'docs/reviews/F-900.md': register({
            reviews: [
              ...reviews(onBase, c1),
              { round: '2', mode: 'rereview', base: c1, reviewed: c2, result: 'approve' },
            ],
            findings: [finding(c1)],
          }),
        },
        'register',
      );
      assert.ok(blockers(onBase, head).some((b) => /was edited after round 1/.test(b)));
    });

    test('tied to its own review: another commit, a design round or no line: blocks', () => {
      const { onBase, c1 } = setup('pre-tied');
      const cases = [
        [{ commit: onBase.slice(0, 7) }, /Commit is not the commit review 1 saw/],
        [{ round: 'D1' }, /is not a completed code review/],
        [{ where: 'PLAN' }, /is not one place in a file/],
        [{ where: 'apps/web/src/lib.ts' }, /is not one place in a file/],
        // F-251-R1-03: a design finding's ID with a code round in its Round cell.
        [{ id: 'F-900-D1-01' }, /does not name its code review round "1"/],
        // F-251-R4-02: a folder is not a file, whatever git prints for it.
        [{ where: 'apps/web/src:1' }, /is not in apps\/web\/src as of/],
      ];
      for (const [extra, expected] of cases) {
        const head = commit(
          {
            ...tracked,
            'docs/reviews/F-900.md': register({
              reviews: [
                { round: 'D1', mode: 'design', reviewed: onBase, result: 'approve' },
                ...reviews(onBase, c1),
              ],
              findings: [finding(c1, extra)],
            }),
          },
          `register ${JSON.stringify(extra)}`,
        );
        assert.ok(
          blockers(onBase, head).some((b) => expected.test(b)),
          String(expected),
        );
      }
    });

    // F-324, R2: what blocks is the open row, not the round's verdict.
    test('a pre-existing finding beside a confirmed one: the confirmed one blocks', () => {
      const { onBase, c1 } = setup('pre-mixed');
      const head = commit(
        {
          ...tracked,
          'docs/reviews/F-900.md': register({
            reviews: reviews(onBase, c1),
            findings: [
              finding(c1),
              { id: 'F-900-R1-02', sev: 'P2', status: 'confirmed', round: '1' },
            ],
          }),
        },
        'register',
      );
      const found = blockers(onBase, head);
      assert.ok(found.some((b) => /F-900-R1-02 \(P2\) is confirmed/.test(b)));
      assert.ok(!found.some((b) => /F-900-R1-01/.test(b)), found.join('\n'));
    });

    test('the tracker may change after the last review; code may not', () => {
      const { onBase, c1 } = setup('pre-after');
      commit({ 'docs/reviews/CARRIED.md': carried('T-90', 'F-900-R1-01', 'C-09') }, 'tracker');
      const head = commit(
        {
          ...tracked,
          'docs/reviews/F-900.md': register({
            reviews: reviews(onBase, c1),
            findings: [finding(c1)],
          }),
        },
        'register',
      );
      assert.deepEqual(blockers(onBase, head), []);
      const code = commit({ 'apps/web/src/a.ts': 'export const a = 5;\n' }, 'code after');
      assert.ok(
        blockers(onBase, code).some((b) =>
          /Changed after the last review .*apps\/web\/src\/a.ts/.test(b),
        ),
      );
    });

    // High risk and governance: a full review that raised only pre-existing findings passes,
    // whatever its verdict (F-251-D1-04); a P3 beside them may be an accepted limitation (F-318).
    // F-324-D1-04 replaces the count rule of F-251-R2-01: every round's count is its rows.
    test('a full review that raised only pre-existing findings passes; every finding has its row', () => {
      const { onBase } = setup('pre-final');
      git('switch', '-q', '-c', 'pre-final-plan-first', onBase);
      const plan = commit({ 'notes/plan.md': 'plan\n' }, 'plan');
      const code = commit(
        {
          'supabase/tests/database/x.test.sql': 'select 1;\n',
          'apps/web/src/lib.ts': `${edit(3, 'export const l3 = 33;')}\n`,
        },
        'migration',
      );
      const strong = (findings) => [
        { round: 'D1', mode: 'design', reviewed: plan, result: 'approve' },
        {
          round: '1',
          mode: 'final',
          base: onBase,
          reviewed: code,
          result: 'needs-attention',
          findings,
        },
      ];
      const pre = finding(code);
      const ok = commit(
        {
          ...tracked,
          'docs/reviews/F-900.md': register({ reviews: strong(), findings: [pre] }),
        },
        'register: only pre-existing',
      );
      const okOutcome = evaluate({ base: onBase, head: ok });
      assert.equal(okOutcome.tier, 'high');
      assert.deepEqual(okOutcome.blockers, []);
      // A finding the round raised and no row records: the count gives it away.
      const counted = commit(
        { 'docs/reviews/F-900.md': register({ reviews: strong(2), findings: [pre] }) },
        'register: a finding no row accounts for',
      );
      assert.ok(
        evaluate({ base: onBase, head: counted }).blockers.some((b) =>
          /Review 1 counts 2 findings and 1 rows name it/.test(b),
        ),
      );
      const p3 = {
        id: 'F-900-R1-02',
        sev: 'P3',
        status: 'accepted-limitation',
        round: '1',
        evidence: 'minor',
      };
      const withP3 = commit(
        { 'docs/reviews/F-900.md': register({ reviews: strong(), findings: [pre, p3] }) },
        'register: a full review with a P3',
      );
      assert.deepEqual(evaluate({ base: onBase, head: withP3 }).blockers, []);
    });
  });

  test('reaching a limit is never approval: an escalated register blocks', () => {
    branch('escalated');
    const c1 = commit({ 'apps/web/src/a.ts': 'export const a = 70;\n' }, 'code');
    const head = commit(
      {
        'docs/reviews/F-900.md': register({
          status: 'escalated',
          reviews: [
            { round: '1', mode: 'checkpoint', base: main, reviewed: c1, result: 'approve' },
          ],
        }),
      },
      'register',
    );
    assert.ok(
      evaluate({ base: main, head }).blockers.some((b) => /escalated to the owner/.test(b)),
    );
  });

  // Replaces "the last review must approve unless it raised only P3 findings" (F-324, R2): a
  // rejected P2 no longer holds the merge; a rejected P1 of the last round is a disagreement.
  test('a P1 rejected in the last round blocks; a rejected P2 or P3 does not', () => {
    branch('lastreview');
    const c1 = commit({ 'apps/web/src/a.ts': 'export const a = 80;\n' }, 'code');
    const reviews = [
      { round: '1', mode: 'checkpoint', base: main, reviewed: c1, result: 'needs-attention' },
    ];
    const withFinding = (sev) =>
      evaluate({
        base: main,
        head: commit(
          {
            'docs/reviews/F-900.md': register({
              reviews,
              findings: [{ id: 'F-900-R1-01', sev, status: 'rejected', evidence: 'disagree' }],
            }),
          },
          `register ${sev}`,
        ),
      }).blockers;
    for (const sev of ['P1', 'P2/S'])
      assert.ok(
        withFinding(sev).some((b) =>
          /F-900-R1-01 .* was raised by the last code review \(round 1\) and rejected/.test(b),
        ),
        sev,
      );
    assert.deepEqual(withFinding('P2'), []);
    assert.deepEqual(withFinding('P3'), []);
  });

  // F-324, section 7, tests 3, 8 and 9, in throwaway repositories with made-up findings.
  describe('a review loop that ends (F-324), against git', () => {
    const lib = Array.from({ length: 20 }, (_, i) => `export const l${i + 1} = ${i + 1};`);
    const withLine = (line, text) =>
      `${lib.map((l, i) => (i + 1 === line ? text : l)).join('\n')}\n`;
    /** A pull request on a base that has apps/api/src/lib.ts, changing its line 3 (high risk). */
    function start(name, extra = {}) {
      git('switch', '-q', 'main');
      branch(`${name}-base`);
      const onBase = commit(
        {
          'apps/api/src/lib.ts': `${lib.join('\n')}\n`,
          'docs/FEATURES.md': '| F-320 | merging | To do |\n| F-321 | start | To do |\n',
        },
        'base',
      );
      git('switch', '-q', '-c', name, onBase);
      const c1 = commit(
        { 'apps/api/src/lib.ts': withLine(3, 'export const l3 = 33;'), ...extra },
        'c1',
      );
      return { onBase, c1 };
    }
    const design = (onBase) => ({
      round: 'D1',
      mode: 'design',
      reviewed: onBase,
      result: 'needs-attention',
    });
    const full = (onBase, c1) => ({
      round: '1',
      mode: 'final',
      base: onBase,
      reviewed: c1,
      result: 'needs-attention',
    });
    const verification = (round, from, to) => ({
      round: String(round),
      mode: 'rereview',
      base: from,
      reviewed: to,
      result: 'needs-attention',
    });
    const record = (onBase, files, message) =>
      evaluate({ base: onBase, head: commit(files, message) });

    // Section 7, test 3: a security finding on a line the change touched blocks, whatever status
    // it is given; on lines unchanged since the merge base it is carried, and needs its row.
    test('a security finding the change introduces blocks; one on unchanged lines is carried', () => {
      const { onBase, c1 } = start('sec');
      const reviews = [design(onBase), full(onBase, c1)];
      const finding = (more) => ({
        id: 'F-900-R1-01',
        sev: 'P2/S',
        round: '1',
        commit: c1.slice(0, 7),
        evidence: 'e',
        ...more,
      });
      const blockers = (row, files = {}) =>
        record(
          onBase,
          { ...files, 'docs/reviews/F-900.md': register({ reviews, findings: [row] }) },
          'register',
        ).blockers;
      assert.ok(
        blockers(finding({ status: 'confirmed', where: 'apps/api/src/lib.ts:3' })).some((b) =>
          /F-900-R1-01 \(P2, security\) is confirmed/.test(b),
        ),
      );
      assert.ok(
        blockers(
          finding({ status: 'deferred', evidence: 'F-320', where: 'apps/api/src/lib.ts:3' }),
        ).some((b) => /never deferred or accepted/.test(b)),
      );
      // Before the carried record has its row:
      assert.ok(
        blockers(finding({ status: 'pre-existing', where: 'apps/api/src/lib.ts:10' })).some((b) =>
          /CARRIED\.md has no row for it/.test(b),
        ),
      );
      const row = { 'docs/reviews/CARRIED.md': carried('F-900-R1-01') };
      assert.ok(
        blockers(finding({ status: 'pre-existing', where: 'apps/api/src/lib.ts:3' }), row).some(
          (b) => /in lines this pull request changed/.test(b),
        ),
      );
      assert.deepEqual(
        blockers(finding({ status: 'pre-existing', where: 'apps/api/src/lib.ts:10' }), row),
        [],
      );
    });

    // Section 7, test 8 (the gate's half): one design review of the merge base is enough for a
    // branch that already holds changes (the F-319-2 case), and a second is never asked for.
    test('a design review of the merge base counts for a branch that already holds changes', () => {
      const { onBase, c1 } = start('designbase', { 'AGENTS.md': 'rules\n' });
      const outcome = record(
        onBase,
        { 'docs/reviews/F-900.md': register({ reviews: [design(onBase), full(onBase, c1)] }) },
        'register',
      );
      assert.equal(outcome.tier, 'governance');
      assert.deepEqual(outcome.blockers, []);
      const none = record(
        onBase,
        { 'docs/reviews/F-900.md': register({ reviews: [full(onBase, c1)] }) },
        'no design',
      );
      assert.ok(none.blockers.some((b) => /no design review/.test(b)));
      // The full review of a high-risk change is a final review, not a checkpoint.
      const weak = record(
        onBase,
        {
          'docs/reviews/F-900.md': register({
            reviews: [design(onBase), { ...full(onBase, c1), mode: 'checkpoint' }],
          }),
        },
        'checkpoint',
      );
      assert.ok(weak.blockers.some((b) => /must be a final review/.test(b)));
    });

    // F-324, R1 and R3: which lines a diff changed, for "pre-existing" and for what a
    // verification may raise a finding on, deletions included (F-324-D1-02).
    test('unchanged lines, changed lines and the lines at a deletion are told apart', () => {
      const { onBase, c1 } = start('lines');
      const at = (start, end = start) => ({ path: 'apps/api/src/lib.ts', start, end });
      assert.equal(linesUnchanged(onBase, c1, at(10)), true);
      assert.equal(linesUnchanged(onBase, c1, at(3)), false);
      assert.equal(linesUnchanged(onBase, c1, at(1, 5)), false);
      assert.equal(
        linesUnchanged(onBase, c1, { path: 'apps/api/src/none.ts', start: 1, end: 1 }),
        false,
      );
      const added = commit({ 'apps/api/src/new.ts': 'export {};\n' }, 'a new file');
      assert.equal(
        linesUnchanged(onBase, added, { path: 'apps/api/src/new.ts', start: 1, end: 1 }),
        false,
      );
      // A verification's diff that deletes line 7: the lines on either side of the gap are at the
      // change; lines further off are not.
      const removed = commit(
        {
          'apps/api/src/lib.ts': `${lib
            .filter((_, i) => i !== 6)
            .join('\n')
            .replace('l3 = 3;', 'l3 = 33;')}\n`,
        },
        'delete line 7',
      );
      const ranges = changedRanges(added, removed, 'apps/api/src/lib.ts', 'new');
      assert.deepEqual(ranges, [{ after: 6 }]);
      assert.equal(touchesChange(ranges, at(6)), true);
      assert.equal(touchesChange(ranges, at(7)), true);
      assert.equal(touchesChange(ranges, at(5)), false);
      assert.equal(touchesChange(ranges, at(8, 12)), false);
      assert.equal(touchesChange([{ start: 3, end: 4 }], at(4, 9)), true);
      assert.equal(touchesChange([{ start: 3, end: 4 }], at(5)), false);
    });

    // A fix that is not serious needs no verdict of its own, but a round must have read it.
    test('a fix no round has read does not pass, however small', () => {
      const { onBase, c1 } = start('unread');
      const fix = commit({ 'apps/api/src/lib.ts': withLine(3, 'export const l3 = 34;') }, 'fix');
      const outcome = record(
        onBase,
        {
          'docs/reviews/F-900.md': register({
            reviews: [design(onBase), full(onBase, c1)],
            findings: [
              { id: 'F-900-R1-01', sev: 'P2', status: 'fixed', fix: fix.slice(0, 7), test: 't' },
            ],
          }),
        },
        'register',
      );
      assert.ok(outcome.blockers.some((b) => /Changed after the last review/.test(b)));
      assert.ok(
        outcome.blockers.some((b) =>
          /F-900-R1-01: fix commit .* is not in the commit review 1 saw/.test(b),
        ),
      );
    });

    // The tracker may gain the item a deferred finding names after the last review (F-324-D1-03).
    test('the tracker may change after the last review, to hold a deferred finding', () => {
      const { onBase, c1 } = start('trackerafter');
      const outcome = record(
        onBase,
        {
          'docs/FEATURES.md':
            '| F-320 | merging | To do |\n| F-321 | start | To do |\n| F-960 | new | To do |\n',
          'docs/reviews/F-900.md': register({
            reviews: [design(onBase), full(onBase, c1)],
            findings: [
              { id: 'F-900-R1-01', sev: 'P2', status: 'deferred', evidence: 'F-960 fixes it' },
            ],
          }),
        },
        'register and tracker',
      );
      assert.deepEqual(outcome.blockers, []);
    });

    // Section 7, test 9: replays of 2026-11-26, with made-up finding text and the real shape. Each
    // gives the round at which the pull request may first merge (with the owner's approval of the
    // commit, as governance needs), which must be 3 or less.
    describe('replays of 2026-11-26', () => {
      const mayMerge = (outcome) => mergeDecision(outcome, { ownerApprovedHead: true }).merge;

      // F-319: rule documents; round 1 raised two P2 on changed lines, neither security. One is
      // fixed, the other (how a merge is asked for) is deferred to F-320. Then it took five final
      // reviews and never merged.
      test('F-319 merges at round 2', () => {
        const { onBase, c1 } = start('replay-319', { 'AGENTS.md': 'rules\n' });
        const p2 = (n, more) => ({
          id: `F-900-R1-0${n}`,
          sev: 'P2',
          round: '1',
          where: 'AGENTS.md:1',
          ...more,
        });
        const fix = commit({ 'AGENTS.md': 'rules, corrected\n' }, 'fix');
        const findings = (verified) => [
          p2(1, {
            status: 'fixed',
            fix: fix.slice(0, 7),
            test: 'n/a: wording',
            ...(verified ? { verified } : {}),
          }),
          p2(2, { status: 'deferred', evidence: 'the merge procedure is F-320' }),
        ];
        const afterOne = record(
          onBase,
          {
            'docs/reviews/F-900.md': register({
              reviews: [design(onBase), full(onBase, c1)],
              findings: findings(),
            }),
          },
          'round 1',
        );
        assert.equal(mayMerge(afterOne), false);
        git('reset', '-q', '--hard', fix);
        const afterTwo = record(
          onBase,
          {
            'docs/reviews/F-900.md': register({
              reviews: [design(onBase), full(onBase, c1), verification(2, c1, fix)],
              findings: findings('R2'),
            }),
          },
          'round 2',
        );
        assert.deepEqual(afterTwo.blockers, []);
        assert.equal(mayMerge(afterTwo), true);
      });

      // F-319-2: the same, smaller; round 1 raised one P2 on the written /start step. Fixed, and
      // what else the step needs is F-321. Then it took six final reviews.
      test('F-319-2 merges at round 2', () => {
        const { onBase, c1 } = start('replay-319-2', { '.claude/commands/start.md': 'start\n' });
        const fix = commit({ '.claude/commands/start.md': 'start, corrected\n' }, 'fix');
        const row = (verified) => ({
          id: 'F-900-R1-01',
          sev: 'P2',
          round: '1',
          where: '.claude/commands/start.md:1',
          status: 'fixed',
          fix: fix.slice(0, 7),
          test: 'n/a: a command file',
          ...(verified ? { verified } : {}),
        });
        assert.equal(
          mayMerge(
            record(
              onBase,
              {
                'docs/reviews/F-900.md': register({
                  reviews: [design(onBase), full(onBase, c1)],
                  findings: [row()],
                }),
              },
              'round 1',
            ),
          ),
          false,
        );
        git('reset', '-q', '--hard', fix);
        // Round 2, a verification, raises one more P2 on the changed line: deferred to F-321.
        const more = {
          id: 'F-900-R2-01',
          sev: 'P2',
          round: '2',
          where: '.claude/commands/start.md:1',
          status: 'deferred',
          evidence: 'F-321 builds it as a script with tests',
        };
        const afterTwo = record(
          onBase,
          {
            'docs/reviews/F-900.md': register({
              reviews: [design(onBase), full(onBase, c1), verification(2, c1, fix)],
              findings: [row('R2'), more],
            }),
          },
          'round 2',
        );
        assert.deepEqual(afterTwo.blockers, []);
        assert.equal(mayMerge(afterTwo), true);
      });

      // F-316: a twelve-line fix to a workflow; each round raised one or two P3 about the wording
      // of the review's own record. Then it took seven final reviews, none approving.
      test("F-316's shape merges at round 1", () => {
        const { onBase, c1 } = start('replay-316', {
          '.github/workflows/merge-policy.yml': 'name: Merge policy\n',
        });
        const p3 = (n) => ({
          id: `F-900-R1-0${n}`,
          sev: 'P3',
          round: '1',
          status: 'accepted-limitation',
          evidence: 'wording of a document; no behaviour changes',
        });
        const afterOne = record(
          onBase,
          {
            'docs/reviews/F-900.md': register({
              reviews: [design(onBase), full(onBase, c1)],
              findings: [p3(1), p3(2)],
            }),
          },
          'round 1',
        );
        assert.deepEqual(afterOne.blockers, []);
        assert.equal(mayMerge(afterOne), true);
      });
    });
  });

  // F-149-R1-03: a failed attempt is not a round.
  test('a failed attempt does not count toward the limit', () => {
    branch('failedattempt');
    const commits = [main];
    for (let i = 0; i < 3; i += 1)
      commits.push(commit({ 'apps/web/src/a.ts': `export const a = ${40 + i};\n` }, `c${i}`));
    const reviews = [
      { round: '1', mode: 'checkpoint', base: main, reviewed: commits[1], result: 'failed' },
      ...[1, 2, 3].map((n) => ({
        round: String(n),
        mode: n === 1 ? 'checkpoint' : 'rereview',
        base: commits[n - 1],
        reviewed: commits[n],
        result: 'approve',
      })),
    ];
    const head = commit({ 'docs/reviews/F-900.md': register({ reviews }) }, 'register');
    assert.deepEqual(evaluate({ base: main, head }).blockers, []);
  });

  // F-149-D1-02 / R1-01: a fix counts only when a later code review saw it.
  test('a fix verified by a review that did not include the fix commit is incomplete', () => {
    branch('prefix');
    const c1 = commit({ 'apps/web/src/a.ts': 'export const a = 50;\n' }, 'code');
    const c2 = commit({ 'apps/web/src/a.ts': 'export const a = 51;\n' }, 'fix');
    const head = commit(
      {
        'docs/reviews/F-900.md': register({
          reviews: [
            { round: '1', mode: 'checkpoint', base: main, reviewed: c1, result: 'needs-attention' },
            { round: '2', mode: 'rereview', base: c1, reviewed: c2, result: 'approve' },
          ],
          findings: [
            {
              id: 'F-900-R1-01',
              sev: 'P2',
              status: 'fixed',
              fix: 'deadbee',
              test: 'a.test.ts',
              verified: 'R2',
            },
            // Claims a fix made after the review that verified it.
            { id: 'F-900-R1-02', sev: 'P2', status: 'fixed', fix: c2, test: 't', verified: 'R1' },
          ],
        }),
      },
      'register',
    );
    const blockers = evaluate({ base: main, head }).blockers;
    assert.ok(blockers.some((b) => /F-900-R1-01.*fix commit deadbee/.test(b)));
    assert.ok(blockers.some((b) => /F-900-R1-02.*verified in round 1/.test(b)));
  });

  // F-149-D1-02, Codex round 2: a Fix cell that is not a commit must not skip the check.
  test('a fix cell that is not a bare commit hash is incomplete', () => {
    branch('badfix');
    const c1 = commit({ 'apps/web/src/a.ts': 'export const a = 60;\n' }, 'code');
    const c2 = commit({ 'apps/web/src/a.ts': 'export const a = 61;\n' }, 'fix');
    const fixed = (id, fix) => ({ id, sev: 'P2', status: 'fixed', fix, test: 't', verified: 'R2' });
    const head = commit(
      {
        'docs/reviews/F-900.md': register({
          reviews: [
            { round: '1', mode: 'checkpoint', base: main, reviewed: c1, result: 'needs-attention' },
            { round: '2', mode: 'rereview', base: c1, reviewed: c2, result: 'approve' },
          ],
          findings: [
            fixed('F-900-R1-01', `${c2.slice(0, 7)} (fix)`),
            fixed('F-900-R1-02', 'not-a-commit'),
            fixed('F-900-R1-03', `\`${c2.slice(0, 7)}\``),
          ],
        }),
      },
      'register',
    );
    const blockers = evaluate({ base: main, head }).blockers;
    assert.ok(
      blockers.some((b) => /F-900-R1-01.*not a commit hash/.test(b)),
      blockers.join('\n'),
    );
    assert.ok(
      blockers.some((b) => /F-900-R1-02.*not a commit hash/.test(b)),
      blockers.join('\n'),
    );
    assert.ok(!blockers.some((b) => /F-900-R1-03/.test(b)), blockers.join('\n'));
  });
});

// F-324, docs/REVIEW_LOOP_FIX_PLAN.md section 7: the loop ends.
describe('a review loop that ends (F-324)', () => {
  const review = (round, findings, more = {}) => ({
    round: String(round),
    mode: round === 1 ? 'final' : 'rereview',
    base: 'a',
    reviewed: 'b',
    result: 'needs-attention',
    findings: String(findings),
    notFixed: [],
    ...more,
  });
  const rounds = (n, firstCount = 1) =>
    Array.from({ length: n }, (_, i) => review(i + 1, i === 0 ? firstCount : 0));
  const p1 = { id: 'F-900-R1-01', severity: 'P1', status: 'confirmed', round: '1' };
  const of = (reviews, findings, options) =>
    registerOutcome({ id: 'F-900', status: 'open', problems: [], reviews, findings }, options);

  // Section 7, test 2.
  // F-389: the loop stops for the owner after the fifth round, no longer after the third.
  test('an open P1 blocks after every round, and after the fifth the loop is stopped for the owner', () => {
    for (const n of [1, 2, 3, 4]) {
      const outcome = of(rounds(n), [p1]);
      assert.equal(outcome.state, 'blocked', `round ${n}`);
      assert.deepEqual(outcome.serious, ['F-900-R1-01']);
    }
    const fifth = of(rounds(5), [p1]);
    assert.equal(fifth.state, 'owner');
    assert.ok(
      fifth.blockers.some((b) =>
        /Stopped for the owner: 5 code review rounds ran and F-900-R1-01 is still open/.test(b),
      ),
    );
    // Fixed after round 3 and not yet verified: a round is left, so it is not the owner's yet.
    const fixed = { ...p1, status: 'fixed', fix: 'abc1234', test: 't' };
    assert.equal(of(rounds(3), [fixed]).state, 'blocked');
    assert.equal(of(rounds(4), [{ ...fixed, verified: 'R4' }]).state, 'may-merge');
    // Fixed in the last round with no round left to verify it: still the owner's.
    const unverified = of(rounds(5), [fixed]);
    assert.equal(unverified.state, 'owner');
    // With the owner's approval of more rounds, it blocks and a sixth may run.
    assert.equal(of(rounds(5), [p1], { ownerApproved: true }).state, 'blocked');
    // Verified by round 3: it may merge.
    assert.equal(
      of(rounds(3), [{ ...p1, status: 'fixed', fix: 'abc1234', test: 't', verified: 'R3' }]).state,
      'may-merge',
    );
  });

  // Section 7, tests 1 and 3 (the register's half; the git half is in the gate's tests above).
  test('only a serious finding holds the merge; it is never deferred or accepted', () => {
    const p2 = { id: 'F-900-R1-01', severity: 'P2', round: '1' };
    assert.equal(
      of(rounds(1), [{ ...p2, status: 'deferred', evidence: 'F-320 fixes it' }]).state,
      'may-merge',
    );
    const bare = of(rounds(1), [{ ...p2, status: 'deferred', evidence: 'later' }]);
    assert.equal(bare.state, 'record');
    assert.ok(bare.blockers.some((b) => /deferred without a tracker item/.test(b)));
    // A finding's own ID is not a tracker item.
    assert.equal(
      of(rounds(1), [{ ...p2, status: 'deferred', evidence: 'see F-900-R1-01' }]).state,
      'record',
    );
    for (const serious of [{ severity: 'P1' }, { security: true }])
      for (const status of ['deferred', 'accepted-limitation']) {
        const outcome = of(rounds(1), [{ ...p2, ...serious, status, evidence: 'F-320' }]);
        assert.equal(outcome.state, 'blocked', `${JSON.stringify(serious)} ${status}`);
        assert.ok(outcome.blockers.some((b) => /is never deferred or accepted/.test(b)));
      }
    // A decision the owner must take is the owner's at any round.
    assert.equal(
      of(rounds(1), [{ ...p2, status: 'requires-decision', evidence: 'who may see it' }]).state,
      'owner',
    );
  });

  // F-324-D1-02: a fix verified in round 2 and undone by a later change does not stay "fixed".
  // F-389: after round 3 it holds the merge with a round left; after round 5 it is the owner's.
  test('a serious fix that a round finds undone holds the merge, and after round 5 stops the loop for the owner', () => {
    const fixed = { ...p1, status: 'fixed', fix: 'abc1234', test: 't', verified: 'R2' };
    const undone = [
      review(1, 1),
      review(2, 0),
      review(3, 0, { findings: '0, not fixed: F-900-R1-01', notFixed: ['F-900-R1-01'] }),
    ];
    const outcome = of(undone, [fixed]);
    assert.equal(outcome.state, 'blocked');
    assert.ok(
      outcome.blockers.some((b) =>
        /Review 3 found F-900-R1-01 not fixed and it is still recorded as fixed/.test(b),
      ),
    );
    const atTheEnd = [
      review(1, 1),
      review(2, 0),
      review(3, 0),
      review(4, 0),
      review(5, 0, { findings: '0, not fixed: F-900-R1-01', notFixed: ['F-900-R1-01'] }),
    ];
    assert.equal(of(atTheEnd, [fixed]).state, 'owner');
    // Found undone in round 2, fixed again and verified by round 3: it may merge.
    const again = [
      review(1, 1),
      review(2, 0, { findings: '0, not fixed: F-900-R1-01', notFixed: ['F-900-R1-01'] }),
      review(3, 0),
    ];
    assert.equal(of(again, [{ ...fixed, verified: 'R3' }]).state, 'may-merge');
    assert.equal(of(again, [fixed]).state, 'blocked');
    // F-324-R1-01: no other status settles a serious fix found not fixed; for a finding that is
    // not serious, setting it aside does.
    for (const status of ['duplicate', 'rejected', 'pre-existing', 'deferred']) {
      const row = { ...fixed, status, evidence: 'the same as F-900-R1-02; F-320' };
      const outcome = of(undone, [row]);
      assert.notEqual(outcome.state, 'may-merge', status);
      assert.ok(
        outcome.blockers.some((b) =>
          new RegExp(
            `found the serious finding F-900-R1-01 not fixed and it is recorded as ${status}`,
          ).test(b),
        ),
        status,
      );
    }
    assert.equal(
      of(undone, [{ ...fixed, severity: 'P2', status: 'deferred', evidence: 'F-320 fixes it' }])
        .state,
      'may-merge',
    );
  });

  // F-389-R1-01: a fourth or a fifth round after an escalation the register shows still needs the
  // owner's label, as every fourth round did before F-389.
  test("a round beyond the third after an escalation needs the owner's label", () => {
    const fixed = { ...p1, status: 'fixed', fix: 'abc1234', test: 't', verified: 'R4' };
    const nf = { findings: '0, not fixed: F-900-R1-01', notFixed: ['F-900-R1-01'] };
    // The same serious fix not fixed in rounds 2 and 3, then verified by a fourth round.
    const recurring = [review(1, 1), review(2, 0, nf), review(3, 0, nf), review(4, 0)];
    assert.equal(escalationShown({ findings: [fixed] }, recurring), '3');
    const outcome = of(recurring, [fixed]);
    assert.equal(outcome.state, 'owner');
    assert.ok(outcome.blockers.some((b) => /Review 4 ran after the escalation of round 3/.test(b)));
    assert.equal(of(recurring, [fixed], { ownerApproved: true }).state, 'may-merge');
    // In rounds 3 and 4, then a fifth.
    const lateOnes = [review(1, 1), review(2, 0), review(3, 0, nf), review(4, 0, nf), review(5, 0)];
    const fifth = of(lateOnes, [{ ...fixed, verified: 'R5' }]);
    assert.equal(fifth.state, 'owner');
    assert.ok(fifth.blockers.some((b) => /Review 5 ran after the escalation of round 4/.test(b)));
    // Not fixed once, or twice with a round between, or a finding that is not serious: no
    // escalation, and four rounds pass.
    const once = [review(1, 1), review(2, 0), review(3, 0, nf), review(4, 0)];
    assert.equal(of(once, [fixed]).state, 'may-merge');
    const apart = [review(1, 1), review(2, 0, nf), review(3, 0), review(4, 0, nf), review(5, 0)];
    assert.equal(of(apart, [{ ...fixed, verified: 'R5' }]).state, 'may-merge');
    assert.equal(of(recurring, [{ ...fixed, severity: 'P2' }]).state, 'may-merge');
    // A possible disagreement, read without any wording (F-389-R2-01): a serious finding raised
    // in round 3 while a finding of an earlier round, of any severity, stands rejected or
    // accepted. Whatever the round-3 row is recorded as, and whatever its Evidence says.
    const disputed = [review(1, 1), review(2, 0), review(3, 1), review(4, 0)];
    const raised = { id: 'F-900-R3-01', severity: 'P1', round: '3' };
    for (const earlier of [
      { ...p1, status: 'rejected', evidence: 'not so' },
      { ...p1, severity: 'P2', status: 'rejected', evidence: 'not so' },
      { ...p1, severity: 'P2', status: 'accepted-limitation', evidence: 'a known limit' },
      { ...p1, id: 'F-900-D1-01', round: 'D1', severity: 'P3', status: 'rejected', evidence: 'no' },
    ])
      for (const later of [
        { ...raised, status: 'duplicate', evidence: 'the same as F-900-R1-01' },
        // Round 4's case: recorded as rejected, in ordinary words.
        { ...raised, status: 'rejected', evidence: 'Previously rejected, the caller validates it' },
        { ...raised, status: 'fixed', fix: 'abc1234', test: 't', verified: 'R4' },
        { ...raised, severity: 'P3', security: true, status: 'duplicate', evidence: 'seen' },
      ]) {
        const all = [earlier, later];
        assert.equal(escalationShown({ findings: all }, disputed), '3', later.status);
        assert.ok(
          of(disputed, all).blockers.some((b) =>
            /Review 4 ran after the escalation of round 3/.test(b),
          ),
          `${earlier.status} ${earlier.severity}, then ${later.status}`,
        );
        // With the owner's label that refusal goes.
        assert.ok(
          !of(disputed, all, { ownerApproved: true }).blockers.some((b) =>
            /ran after the escalation/.test(b),
          ),
        );
      }
    // A rejected finding of the design review counts from the first code round on.
    assert.equal(
      escalationShown(
        {
          findings: [
            { ...p1, id: 'F-900-D1-01', round: 'D1', status: 'rejected', evidence: 'no' },
            { ...fixed, verified: 'R2' },
          ],
        },
        disputed,
      ),
      '1',
    );
    // No escalation: nothing rejected or accepted; a rejection in the same round or a later one;
    // a later finding that is not serious.
    const quiet = (findings) => escalationShown({ findings }, disputed);
    assert.equal(
      quiet([
        { ...fixed, verified: 'R2' },
        { ...raised, status: 'confirmed' },
      ]),
      null,
    );
    assert.equal(
      quiet([
        { ...fixed, verified: 'R2' },
        { ...raised, status: 'confirmed' },
        { ...raised, id: 'F-900-R3-02', severity: 'P2', status: 'rejected', evidence: 'no' },
      ]),
      null,
    );
    assert.equal(
      quiet([
        { ...p1, status: 'rejected', evidence: 'not so' },
        { ...raised, severity: 'P2', status: 'deferred', evidence: 'F-320' },
      ]),
      null,
    );
    // F-389-R5-01: a serious duplicate names another finding of the register, by its whole ID.
    const dup = {
      id: 'F-900-R1-02',
      severity: 'P2',
      security: true,
      status: 'duplicate',
      round: '1',
    };
    const names = (b) => /is a duplicate and its Evidence names no other finding/.test(b);
    const alone = of([review(1, 1)], [{ ...dup, id: 'F-900-R1-01', evidence: 'seen before' }]);
    assert.notEqual(alone.state, 'may-merge');
    assert.ok(alone.blockers.some(names));
    const verifiedFix = { ...p1, status: 'fixed', fix: 'abc1234', test: 't', verified: 'R2' };
    const pair = (evidence) =>
      of([review(1, 2), review(2, 0)], [verifiedFix, { ...dup, evidence }]);
    for (const evidence of ['seen before', 'see F-900-R1-02', 'like F-900-R1-011', 'F-901-R1-01'])
      assert.ok(pair(evidence).blockers.some(names), evidence);
    assert.equal(pair('the same as F-900-R1-01').state, 'may-merge');
    assert.equal(pair('Fixed under `F-900-R1-01`.').state, 'may-merge');
    // A duplicate that is not serious is not asked for it.
    assert.equal(
      of([review(1, 2), review(2, 0)], [verifiedFix, { ...dup, security: false, evidence: 'seen' }])
        .state,
      'may-merge',
    );
    // Within three rounds nothing changes: the rule is about a fourth and a fifth.
    assert.ok(
      !of(recurring.slice(0, 3), [fixed]).blockers.some((b) => /ran after the escalation/.test(b)),
    );
  });

  // F-324-R1-02: a serious fix Codex could not confirm, or gave no verdict on, is not fixed.
  test('an inconclusive or missing verdict on a serious fix counts as not fixed', () => {
    const requested = [
      { id: 'X-R1-01', serious: true },
      { id: 'X-R1-02', serious: true },
      { id: 'X-R1-03', serious: false },
      { id: 'X-R1-04', serious: false },
      { id: 'X-R1-05', serious: true },
    ];
    const settled = settledVerifications(requested, [
      { id: 'X-R1-01', status: 'cannot-tell', note: 'n' },
      { id: 'X-R1-03', status: 'cannot-tell', note: 'n' },
      { id: 'X-R1-05', status: 'fixed', note: 'n' },
    ]);
    const status = (id) => settled.find((v) => v.id === id)?.status;
    assert.equal(status('X-R1-01'), 'not-fixed');
    assert.equal(status('X-R1-02'), 'not-fixed');
    assert.equal(status('X-R1-03'), 'cannot-tell');
    assert.equal(status('X-R1-04'), undefined);
    assert.equal(status('X-R1-05'), 'fixed');
    const known = requested.map((r) => ({
      id: r.id,
      severity: r.serious ? 'P1' : 'P2',
      status: 'fixed',
    }));
    assert.deepEqual(
      roundOutcome({ findings: [], verifiedFixes: settled, previous: null, known }).notFixed,
      ['X-R1-01', 'X-R1-02'],
    );
  });

  // The `/S` mark is read from the Sev column, and anything else there is refused.
  test('the register marks a security finding in its Sev column', () => {
    const text = (sev) =>
      register({
        reviews: [
          { round: '1', mode: 'final', base: 'aaaaaaa', reviewed: 'bbbbbbb', result: 'approve' },
        ],
        findings: [{ id: 'F-900-R1-01', sev, status: 'confirmed' }],
      });
    const marked = parseRegister(text('P2/S'));
    assert.deepEqual(marked.problems, []);
    assert.equal(marked.findings[0].severity, 'P2');
    assert.equal(marked.findings[0].security, true);
    assert.equal(parseRegister(text('P2')).findings[0].security, false);
    assert.ok(parseRegister(text('P2/X')).problems.some((p) => /severity "P2\/X"/.test(p)));
  });

  // Section 7, test 10: the loop cannot run on by itself. For any register, once the record is
  // put in order by steps that need no review round (`settle`), it may merge, or a named serious
  // finding holds it with a round left, or it is the owner's; and none passes with more than
  // five code rounds without the owner's label (F-389: it was three).
  test('no register asks for a sixth round: it may merge, a serious finding holds it, or it is stopped', () => {
    let seed = 20261126;
    const random = (n) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      // The high bits: an LCG's low bits repeat after a few draws.
      return Math.floor(seed / 65536) % n;
    };
    const pick = (list) => list[random(list.length)];
    const STATUSES = [
      'confirmed',
      'fixed',
      'duplicate',
      'rejected',
      'accepted-limitation',
      'requires-decision',
      'deferred',
    ];
    const generate = () => {
      const n = 1 + random(7);
      const findings = [];
      const reviews = [];
      for (let r = 1; r <= n; r += 1) {
        const raised = random(4);
        for (let i = 1; i <= raised; i += 1)
          findings.push({
            id: `F-900-R${r}-0${i}`,
            severity: pick(['P1', 'P2', 'P2', 'P3', 'P3']),
            security: random(5) === 0,
            status: pick(STATUSES),
            round: String(r),
            evidence: pick(['—', 'because', 'F-320 fixes it']),
            fix: pick(['—', 'abc1234']),
            test: pick(['—', 't.test.js']),
            verified: pick(['—', '—', `R${1 + random(7)}`]),
          });
        reviews.push(review(r, random(3) === 0 ? raised + 1 : raised));
      }
      for (const r of reviews)
        if (findings.length && random(4) === 0) r.notFixed = [pick(findings).id];
      return {
        id: 'F-900',
        status: pick(['open', 'complete', 'complete', 'escalated']),
        problems: [],
        reviews,
        findings,
      };
    };
    const serious = (f) => f.severity === 'P1' || f.security;
    // What Claude can always do without another round: record every finding; set aside each one
    // that is not serious with a tracker item; and complete a serious finding's cells (its
    // evidence, its fix commit, its test). A serious finding's status and its Verified cell, which
    // only Codex's rounds can earn, are left exactly as they are. A serious duplicate names the
    // finding it repeats (F-389-R2-01): here the first other finding, or itself alone in the
    // register, which nothing can put in order (`lone`, below).
    const filled = (cell, text) => (cell === '—' ? text : cell);
    const repeats = (reg, f) => reg.findings.find((other) => other.id !== f.id);
    const lone = (reg) =>
      reg.findings.some((f) => serious(f) && f.status === 'duplicate' && !repeats(reg, f));
    const settle = (reg) => ({
      ...reg,
      reviews: reg.reviews.map((r) => ({
        ...r,
        findings: String(reg.findings.filter((f) => f.round === r.round).length),
      })),
      findings: reg.findings.map((f) =>
        serious(f)
          ? {
              ...f,
              evidence:
                f.status === 'duplicate' && repeats(reg, f)
                  ? `the same as ${repeats(reg, f).id}`
                  : filled(f.evidence, 'because'),
              fix: filled(f.fix, 'abc1234'),
              test: filled(f.test, 't.test.js'),
            }
          : { ...f, status: 'deferred', evidence: 'F-320 fixes it' },
      ),
    });
    const seen = { 'may-merge': 0, blocked: 0, owner: 0, record: 0 };
    for (let i = 0; i < 4000; i += 1) {
      const reg = generate();
      const code = reg.reviews.length;
      const before = registerOutcome(reg);
      if (code > 5) assert.equal(before.state, 'owner', JSON.stringify(reg));
      const outcome = registerOutcome(settle(reg));
      seen[outcome.state] += 1;
      if (outcome.state === 'may-merge') {
        assert.ok(code <= 5, JSON.stringify(reg));
        assert.notEqual(reg.status, 'escalated');
        assert.deepEqual(outcome.blockers, []);
      } else if (outcome.state === 'blocked') {
        // A named serious finding holds it, and a round is left in which to settle it.
        assert.ok(outcome.serious.length > 0 && code < 5, JSON.stringify(reg));
        for (const id of outcome.serious) assert.ok(serious(reg.findings.find((f) => f.id === id)));
      } else if (outcome.state === 'record') assert.ok(lone(reg), JSON.stringify(reg));
      else assert.equal(outcome.state, 'owner', JSON.stringify(reg));
      // With the owner's label the limit is lifted, and nothing else is.
      if (before.state === 'may-merge')
        assert.equal(registerOutcome(reg, { ownerApproved: true }).state, 'may-merge');
    }
    // The generator reaches each outcome, so each assertion above was exercised.
    assert.ok(
      seen['may-merge'] > 100 && seen.blocked > 100 && seen.owner > 100,
      JSON.stringify(seen),
    );
  });
});

describe('register rules', () => {
  const base = {
    id: 'F-900',
    problems: [],
    reviews: [{ round: '1', mode: 'checkpoint', base: 'a', reviewed: 'b', result: 'approve' }],
  };
  test('blocking statuses, unverified fixes and missing tests are reported', () => {
    const blockers = registerBlockers({
      ...base,
      findings: [
        { id: 'F-900-R1-01', severity: 'P1', status: 'confirmed' },
        { id: 'F-900-R1-02', severity: 'P2', status: 'requires-decision' },
        {
          id: 'F-900-R1-03',
          severity: 'P2',
          status: 'fixed',
          fix: 'abc1234',
          test: '—',
          verified: '—',
        },
        { id: 'F-900-R1-04', severity: 'P3', status: 'rejected', evidence: '—' },
        { id: 'F-900-R1-05', severity: 'P1', status: 'fixed', fix: 'abc1234', test: 't' },
      ],
    });
    assert.ok(blockers.some((b) => /F-900-R1-01 \(P1\) is confirmed/.test(b)));
    assert.ok(blockers.some((b) => /F-900-R1-02 \(P2\) is requires-decision/.test(b)));
    // F-324: a fix that is not serious needs no verdict of its own; a serious one always does.
    assert.ok(!blockers.some((b) => /R1-03 .*verified/.test(b)), blockers.join('\n'));
    assert.ok(
      blockers.some((b) => /R1-05 \(P1\) is fixed but no later Codex round verified it/.test(b)),
    );
    assert.ok(blockers.some((b) => /R1-03 \(P2\) is fixed without a regression test/.test(b)));
    assert.ok(blockers.includes('Finding F-900-R1-04 is rejected without evidence.'));
  });
  // F-149-D1-02 / R1-01: only a successful code review after the finding can verify it.
  test('a fix verified by a design review, a failed review or its own round is not verified', () => {
    const blockers = registerBlockers({
      id: 'F-900',
      problems: [],
      reviews: [
        { round: 'D1', mode: 'design', base: null, reviewed: 'a', result: 'needs-attention' },
        { round: '1', mode: 'checkpoint', base: 'a', reviewed: 'b', result: 'needs-attention' },
        { round: '2', mode: 'rereview', base: 'b', reviewed: 'c', result: 'failed' },
        { round: '2', mode: 'rereview', base: 'b', reviewed: 'd', result: 'approve' },
      ],
      findings: [
        { id: 'F-900-D1-01', severity: 'P2', status: 'fixed', fix: 'x', test: 't', verified: 'D1' },
        { id: 'F-900-R1-01', severity: 'P2', status: 'fixed', fix: 'x', test: 't', verified: 'R1' },
        { id: 'F-900-R1-02', severity: 'P2', status: 'fixed', fix: 'x', test: 't', verified: 'R2' },
        { id: 'F-900-D1-02', severity: 'P2', status: 'fixed', fix: 'x', test: 't', verified: 'R1' },
      ],
    });
    assert.ok(blockers.some((b) => /F-900-D1-01 .*verified in round D1/.test(b)));
    assert.ok(blockers.some((b) => /F-900-R1-01 .*verified in round 1/.test(b)));
    assert.ok(!blockers.some((b) => /F-900-R1-02/.test(b)), blockers.join('\n'));
    assert.ok(!blockers.some((b) => /F-900-D1-02/.test(b)), blockers.join('\n'));
  });

  // F-149-R1-02: successive checkpoints continue the chain.
  test('the next review starts where the last completed code review stopped', () => {
    assert.equal(nextReviewBase([], 'checkpoint'), null);
    const rounds = [
      { mode: 'design', status: 'completed', reviewed: 'd' },
      { mode: 'checkpoint', status: 'completed', reviewed: 'b' },
      { mode: 'checkpoint', status: 'failed', reviewed: 'c' },
    ];
    assert.equal(nextReviewBase(rounds, 'checkpoint'), 'b');
    assert.equal(nextReviewBase(rounds, 'rereview'), 'b');
  });

  // F-324, R4: three rounds for a pull request; an audit keeps five (F-324-D1-05).
  test('which rounds may run', () => {
    assert.equal(roundAllowed(3, []).allowed, true);
    assert.equal(roundAllowed(4, []).allowed, false);
    assert.equal(roundAllowed(4, [], { ownerApproved: true }).allowed, true);
    assert.equal(roundAllowed(2, [], { escalated: true }).allowed, false);
    assert.equal(roundAllowed(5, [], { limit: 5 }).allowed, true);
    assert.equal(roundAllowed(6, [], { limit: 5 }).allowed, false);
  });

  // F-389 (the owner, 2026-12-02): a fourth and a fifth round run without the owner, only when
  // needed; a sixth only with the owner's approval.
  test('a round beyond the third runs only when it is needed, and never beyond the fifth', () => {
    const span = { extendedLimit: 5 };
    const needed = { needed: 'F-900-R1-01 is serious and still open', refused: null };
    const idle = { needed: null, refused: null };
    const held = { needed: null, refused: 'the register waits for the owner' };
    for (const round of [1, 2, 3])
      assert.equal(roundAllowed(round, [], { ...span, need: idle }).allowed, true);
    for (const round of [4, 5]) {
      const yes = roundAllowed(round, [], { ...span, need: needed });
      assert.equal(yes.allowed, true);
      assert.match(yes.reason, new RegExp(`round ${round} of at most 5: F-900-R1-01 is serious`));
      const no = roundAllowed(round, [], { ...span, need: idle });
      assert.equal(no.allowed, false);
      assert.match(no.reason, /runs only when it is needed/);
      assert.equal(roundAllowed(round, [], span).allowed, false);
      const waits = roundAllowed(round, [], { ...span, need: held });
      assert.equal(waits.allowed, false);
      assert.match(waits.reason, /waits for the owner/);
      assert.equal(
        roundAllowed(round, [], { ...span, need: needed, escalated: true }).allowed,
        false,
      );
    }
    const sixth = roundAllowed(6, [], { ...span, need: needed });
    assert.equal(sixth.allowed, false);
    assert.match(sixth.reason, /5 rounds ran, the last without the owner's approval/);
    assert.equal(roundAllowed(6, [], { ...span, need: needed, ownerApproved: true }).allowed, true);
    // An audit has no such span: five rounds, then the owner.
    assert.equal(roundAllowed(6, [], { limit: 5, extendedLimit: 5, need: needed }).allowed, false);
  });

  test('when a round beyond the third is needed (F-389)', () => {
    const outcome = (state, serious = []) => ({ state, serious, blockers: [] });
    // Nothing serious open, nothing taken in: not needed.
    assert.deepEqual(extraRoundNeed({ outcome: outcome('record') }), {
      needed: null,
      refused: null,
    });
    assert.deepEqual(extraRoundNeed({ outcome: outcome('may-merge') }), {
      needed: null,
      refused: null,
    });
    // A serious finding open.
    assert.match(
      extraRoundNeed({ outcome: outcome('blocked', ['F-900-R1-01']) }).needed,
      /F-900-R1-01 is serious and still open/,
    );
    // The base branch taken in, with an own file no round has read.
    assert.match(
      extraRoundNeed({ outcome: outcome('record'), unread: ['a.ts'] }).needed,
      /the base branch was taken in and no round has read a\.ts/,
    );
    // F-389-D1-01: a register that waits for the owner gets no round, whatever else holds.
    for (const extra of [{}, { unread: ['a.ts'] }]) {
      const need = extraRoundNeed({ outcome: outcome('owner', ['F-900-R1-01']), ...extra });
      assert.equal(need.needed, null);
      assert.match(need.refused, /waits for the owner/);
    }
    // F-389-D1-02: a base change thrown away is put back first, even with something serious open.
    for (const serious of [[], ['F-900-R1-01']]) {
      const need = extraRoundNeed({
        outcome: outcome(serious.length ? 'blocked' : 'record', serious),
        unread: ['b.ts'],
        undone: ['a.ts'],
      });
      assert.equal(need.needed, null);
      assert.match(need.refused, /a\.ts.*take the base branch's change into the file first/);
    }
  });

  // F-324, R3 as the owner settled it after the design review (F-324-D1-01). Section 7, test 4.
  test('pre-existing: unchanged lines, and for a serious finding Codex saying so too', () => {
    const verdict = (unchanged, codexFlag, serious) =>
      preExistingVerdict({ unchanged, codexFlag, serious });
    // Lines that did not change, no flag from Codex: accepted for a finding that is not serious.
    assert.equal(verdict(true, false, false), true);
    // Lines that changed: never, whatever anyone says.
    assert.equal(verdict(false, true, false), false);
    assert.equal(verdict(false, true, true), false);
    // A serious finding on unchanged lines: only when Codex says the change did not cause it.
    assert.equal(verdict(true, false, true), false);
    assert.equal(verdict(true, true, true), true);
  });

  // Replaces the tests of F-251's counting and escalation (F-324, R2): a round's count is its
  // findings; only a serious finding stops the loop.
  test('a round counts its findings, says what holds the merge, and stops only on something serious', () => {
    const known = [
      { id: 'X-R1-01', severity: 'P2', status: 'fixed' },
      { id: 'X-R1-02', severity: 'P2', status: 'rejected' },
      { id: 'X-R1-03', severity: 'P2', status: 'pre-existing' },
      { id: 'X-R1-04', severity: 'P1', status: 'fixed' },
      { id: 'X-R1-05', severity: 'P2', security: true, status: 'rejected' },
    ];
    const notFixed = (id) => ({ id, status: 'not-fixed', note: '' });
    const round = (findings, verifiedFixes = [], previous = null) =>
      roundOutcome({ findings, verifiedFixes, previous, known });
    const mixed = round([
      { severity: 'P2', duplicate_of: null },
      { severity: 'P1', duplicate_of: null },
      { severity: 'P2', security_sensitive: true, duplicate_of: null },
      { severity: 'P1', pre_existing: true, duplicate_of: null },
    ]);
    assert.equal(mixed.issues, 4);
    assert.equal(mixed.blocking, 2);
    assert.equal(mixed.escalation, null);
    // A fix of a finding that does not block, found not fixed twice: reported, never a stop.
    const minor = round([], [notFixed('X-R1-01')], { notFixed: ['X-R1-01'] });
    assert.deepEqual(minor.notFixed, ['X-R1-01']);
    assert.equal(minor.escalation, null);
    // The same for a P1: the loop stops for the owner.
    assert.match(
      round([], [notFixed('X-R1-04')], { notFixed: ['X-R1-04'] }).escalation ?? '',
      /recurring: X-R1-04 found not fixed two rounds running/,
    );
    assert.equal(round([], [notFixed('X-R1-04')], { notFixed: [] }).escalation, null);
    // Codex raising again a P2 Claude rejected is no longer a stop; a serious one is.
    assert.equal(round([{ severity: 'P2', duplicate_of: 'X-R1-02' }]).escalation, null);
    assert.match(
      round([{ severity: 'P2', security_sensitive: true, duplicate_of: 'X-R1-05' }]).escalation ??
        '',
      /disagreement: Codex raises again X-R1-05 as P2/,
    );
    // F-149-R4-01: the runner's nearness match alone is never grounds to stop.
    assert.equal(
      round([{ severity: 'P1', duplicate_of: null, probable_duplicate_of: 'X-R1-05' }]).escalation,
      null,
    );
    // F-251-D2-02: a finding recorded as pre-existing that Codex now says this change causes.
    assert.deepEqual(round([{ severity: 'P2', duplicate_of: 'X-R1-03' }]).retriage, ['X-R1-03']);
    assert.deepEqual(
      round([{ severity: 'P2', duplicate_of: 'X-R1-03', pre_existing: true }]).retriage,
      [],
    );
    // F-324-R1-03: an audit keeps its rule: there a P2 raised again, or not fixed twice, stops it.
    const audit = (findings, verifiedFixes = [], previous = null) =>
      roundOutcome({ findings, verifiedFixes, previous, known, wide: true });
    assert.match(
      audit([{ severity: 'P2', duplicate_of: 'X-R1-02' }]).escalation ?? '',
      /disagreement: Codex raises again X-R1-02 as P2/,
    );
    assert.match(
      audit([], [notFixed('X-R1-01')], { notFixed: ['X-R1-01'] }).escalation ?? '',
      /recurring: X-R1-01/,
    );
    assert.equal(audit([{ severity: 'P3', duplicate_of: 'X-R1-02' }]).escalation, null);
    // A design review never stops the loop.
    assert.equal(
      roundOutcome({
        findings: [{ severity: 'P1', duplicate_of: 'X-R1-05' }],
        verifiedFixes: [],
        previous: undefined,
        known,
      }).escalation,
      null,
    );
  });

  test('malformed registers are reported', () => {
    const parsed = parseRegister('# Something else\n');
    assert.ok(parsed.problems.length >= 3);
  });
  test('risk tiers follow the paths', () => {
    assert.equal(fileTier('supabase/migrations/2026_x.sql'), 'high');
    assert.equal(fileTier('petroleum/supabase/migrations/2026_x.sql'), 'high');
    assert.equal(fileTier('petroleum/supabase/config.toml'), 'high');
    assert.equal(fileTier('apps/api/src/telnyx.ts'), 'high');
    assert.equal(fileTier('packages/domain/src/money.ts'), 'high');
    assert.equal(fileTier('docs/DECISIONS.md'), 'normal');
    assert.equal(fileTier('apps/web/src/components/MapLayers.tsx'), 'normal');
    assert.equal(fileTier('docs/FEATURES.md'), 'cosmetic');
    assert.deepEqual(changeTier(['docs/FEATURES.md', 'apps/web/src/x.tsx']).tier, 'normal');
    // F-371-3: a tracker item's own file is a record; nothing else under docs/items/ is.
    assert.equal(fileTier('docs/items/F-400.md'), 'cosmetic');
    assert.equal(cosmeticOnly(['docs/items/F-400.md', 'docs/HANDOFF.md']), true);
    assert.equal(changeTier(['docs/items/F-400.md', 'scripts/load-st37.js']).tier, 'high');
    for (const path of [
      'docs/items/README.md',
      'docs/items/more/F-1.md',
      'docs/items/F-1.md.md',
      'docs/items/F-1a.md',
      'docs/items/F-.md',
      'docs/items/f-1.md',
      'docs/items/RULES.md',
      'docs/itemsF-1.md',
    ])
      assert.equal(fileTier(path), 'normal', path);
    assert.equal(fileTier('docs/items/AGENTS.md'), 'governance');
    assert.equal(fileTier('docs/items/F-1.css'), 'normal');
  });

  // docs/PETROLEUM_SPLIT_PLAN.md §3.2: what the gate itself treats as high risk, and as at least
  // normal.
  test('the data layer is high risk; tests and token files are never cosmetic', () => {
    for (const path of [
      // The database, the whole Worker, the loaders, the domain package, files served to anyone.
      'petroleum/supabase/tests/database/wells.test.sql',
      'apps/api/src/petroleum.ts',
      'apps/api/src/production-db.ts',
      'apps/api/src/testing/helpers.ts',
      'apps/api/vitest.config.ts',
      'scripts/load-st37.js',
      'scripts/load-petrinex.js',
      'scripts/build-township-grid.js',
      'scripts/setup-hyperdrive.js',
      'packages/domain/src/royalties.ts',
      'packages/domain/src/petrinex.ts',
      'packages/domain/src/a-module-added-later.ts',
      'apps/web/public/grid/alberta-townships.json',
    ])
      assert.equal(fileTier(path), 'high', path);
    for (const path of [
      'scripts/load-st37.test.js',
      'packages/domain/src/royalties.test.ts',
      'apps/api/src/production.test.ts',
      'tests/e2e/specs/map.spec.ts',
      'apps/web/src/lib/wellRoyalty.test.ts',
      'apps/web/src/styles/tokens/palette.css',
      'apps/web/src/styles/tokens/themes.css',
      'apps/web/src/styles/tokens.test.ts',
      'apps/web/src/components/Production.tsx',
    ])
      assert.equal(fileTier(path), 'normal', path);
    // Codex's review of 342c0cd: no style sheet and no register is cosmetic; the browser's
    // calculations, membership, kept answers and map requests are high, and so are the tests and
    // configuration that hold safeguards.
    assert.equal(fileTier('apps/web/src/styles/base.css'), 'normal');
    assert.equal(fileTier('docs/reviews/F-900.md'), 'normal');
    assert.equal(cosmeticOnly(['apps/web/src/styles/base.css', 'docs/HANDOFF.md']), false);
    assert.equal(cosmeticOnly(['docs/HANDOFF.md']), true);
    assert.equal(documentsOnly(['docs/reviews/F-900.md']), false);
    for (const path of [
      'apps/web/src/lib/wellRoyalty.ts',
      'apps/web/src/lib/useMe.ts',
      'apps/web/src/lib/useApiResource.ts',
      'apps/web/src/lib/mapLayers.ts',
      'apps/web/src/components/FacilityMap.tsx',
      'apps/api/src/index.test.ts',
      'apps/api/src/members.db.test.ts',
      'tests/e2e/playwright.config.ts',
      'tests/e2e/specs/auth.setup.ts',
      'tests/e2e/specs/supabase.ts',
      'packages/domain/tsconfig.json',
      'apps/web/vite.config.ts',
      'eslint.config.js',
    ])
      assert.equal(fileTier(path), 'high', path);
  });

  // The owner's decision of 2026-11-09: the rules and machinery of merging are governance.
  test('governance covers the merge machinery and the rule documents', () => {
    for (const path of [
      '.github/workflows/ci.yml',
      '.github/workflows/merge-policy.yml',
      '.claude/hooks/guard-merge.js',
      '.claude/settings.json',
      'scripts/review-gate.js',
      'scripts/guard-merge.test.js',
      'AGENTS.md',
      'CLAUDE.md',
      'docs/reviews/ACCEPTED.md',
      // F-371-1-R1-01: the rules documents keep the owner's approval.
      'docs/AI_WORKFLOW.md',
      'docs/PETROLEUM_SPLIT_PLAN.md',
      'docs/reviews/README.md',
      // F-371-1-D1-02: a command's or a skill's header can grant permissions; the runner's prompt.
      '.claude/commands/start.md',
      '.claude/skills/codex-review/SKILL.md',
      '.claude/skills/codex-review/prompt-template.md',
      // A section's audit register, the owner-only lock, a loader's workflow (switched on or off)
      // and the documents' size check.
      'docs/reviews/AUDIT-B.md',
      'scripts/review-lock.json',
      '.github/workflows-off/load-st37.yml',
      'scripts/guard-docs.test.js',
    ])
      assert.equal(fileTier(path), 'governance', path);
    assert.equal(changeTier(['supabase/migrations/x.sql', 'AGENTS.md']).tier, 'governance');
  });

  // F-371-1: the documents that guide the work are reviewed, never cosmetic; the other platform's
  // documents, to be removed in step 2, are ordinary documents.
  test('the documents that guide the work are normal; the old ones cosmetic', () => {
    for (const path of [
      'docs/REVIEW_LOOP_FIX_PLAN.md',
      'docs/PROJECT_SETUP.md',
      'docs/SPECIFICATION.md',
      'docs/DESIGN_SYSTEM.md',
    ]) {
      assert.equal(fileTier(path), 'normal', path);
      assert.equal(documentsOnly([path]), false, path);
    }
    for (const path of [
      'MASTER_PROJECT_SPECIFICATION.md',
      'docs/TRADING_RULES.md',
      'docs/ACCEPTANCE_TESTS.md',
    ])
      assert.equal(fileTier(path), 'cosmetic', path);
  });

  // F-371-1-D1-03 (the owner chose the fix, 2026-12-02): a document under docs/ or at the top is
  // reviewed whatever its name; only the records and the history are ordinary documents.
  test('a document added under docs/ under any name is reviewed', () => {
    for (const path of [
      'docs/review-policy.md',
      'docs/rules/merging.md',
      'RULES.md',
      'docs/SETUP.md',
    ])
      assert.equal(fileTier(path), 'normal', path);
    for (const path of ['docs/HANDOFF.md', 'docs/FEATURES.md', 'docs/CHANGELOG.md', 'README.md'])
      assert.equal(fileTier(path), 'cosmetic', path);
    assert.equal(fileTier('apps/web/README.md'), 'cosmetic');
    assert.equal(documentsOnly(['docs/review-policy.md']), false);
  });

  // F-371-1-D1-03: a rules document cannot be added under a name the gate takes for an ordinary
  // document. Every document the agents' instructions name, and every one those name in turn, is
  // at least normal, apart from the records and the history listed here by name.
  test('every document the instructions name is reviewed', () => {
    // Any name ending in .md, in any case (round 1 found lowercase names missed).
    const DOCUMENT_NAME = /[A-Za-z0-9_./-]+\.md\b/g;
    assert.deepEqual(
      [...'see `docs/review-policy.md` and docs/AI_WORKFLOW.md.'.matchAll(DOCUMENT_NAME)].map(
        (m) => m[0],
      ),
      ['docs/review-policy.md', 'docs/AI_WORKFLOW.md'],
    );
    const RECORDS_AND_HISTORY = new Set([...DOCUMENTS_CAN_BE_COSMETIC, 'docs/reviews/CARRIED.md']);
    const root = join(import.meta.dirname, '..');
    const named = (text) => {
      const out = new Set();
      for (const [ref] of text.matchAll(DOCUMENT_NAME)) {
        const bare = ref.replace(/^\.?\//, '');
        for (const path of [bare, `docs/${bare}`])
          if (existsSync(join(root, path))) {
            out.add(path);
            break;
          }
      }
      return out;
    };
    const start = ['AGENTS.md', 'CLAUDE.md', '.claude/commands/start.md'];
    for (const dir of readdirSync(join(root, '.claude/skills')))
      if (existsSync(join(root, '.claude/skills', dir, 'SKILL.md')))
        start.push(`.claude/skills/${dir}/SKILL.md`);
    const seen = new Set(start);
    const queue = [...start];
    while (queue.length) {
      const file = queue.shift();
      for (const path of named(readFileSync(join(root, file), 'utf8'))) {
        if (seen.has(path) || RECORDS_AND_HISTORY.has(path)) continue;
        seen.add(path);
        assert.notEqual(
          fileTier(path),
          'cosmetic',
          `${path}, named by ${file}, is a rules document`,
        );
        queue.push(path);
      }
    }
    assert.ok(seen.has('docs/AI_WORKFLOW.md'));
  });

  // F-150-R1-03: existing authentication, routing and FX entry points are high risk.
  test('authentication, routing and FX entry points are high risk', () => {
    for (const path of [
      'apps/api/src/index.ts',
      'apps/web/src/auth/AuthGate.tsx',
      'apps/web/src/auth/MfaChallenge.tsx',
      'apps/web/src/lib/fx.ts',
      'apps/web/src/lib/orderBook.ts',
      'apps/web/src/lib/workspaceQuotes.ts',
      'apps/web/src/lib/quotes.ts',
      'apps/web/src/lib/freight.ts',
      'apps/web/src/lib/api.ts',
      'apps/web/src/lib/supabase.ts',
      // F-150-D1-03: the authenticated database user, and the domain package's exports.
      'apps/api/src/respond.ts',
      'packages/domain/src/index.ts',
      // F-150-R3-01: every API module (database access, organization scoping, admin writes), and
      // the shared validation of prices, quantities and validity, and of uploaded logos.
      'apps/api/src/map-layers-db.ts',
      'apps/api/src/counterparties.ts',
      'apps/api/src/crm-db.ts',
      'apps/api/src/geocoding.ts',
      'packages/domain/src/terms.ts',
      'packages/domain/src/png.ts',
    ])
      assert.equal(fileTier(path), 'high', path);
    // Tests of the API are still tests.
    assert.equal(fileTier('apps/api/src/crm.test.ts'), 'normal');
    // The API's database tests run as its database role: they hold the isolation denials.
    assert.equal(fileTier('apps/api/src/crm.db.test.ts'), 'high');
  });

  // F-150-D1-04: agent instructions and configuration at any depth are governance, never documents.
  test('nested agent instructions and configuration are governance', () => {
    for (const path of [
      'apps/web/CLAUDE.md',
      'apps/api/AGENTS.md',
      'packages/domain/GEMINI.md',
      'apps/web/.claude/settings.json',
      '.gemini/settings.json',
      'apps/api/.codex/config.toml',
    ])
      assert.equal(fileTier(path), 'governance', path);
    assert.equal(documentsOnly(['apps/web/CLAUDE.md']), false);
  });
});

// An audit register (docs/reviews/AUDIT-<A to H>.md, docs/AI_WORKFLOW.md §11.7), the carried record
// and the unlock check that reads all eight (§11.8).
function auditRegister({
  section = 'B',
  status = 'reviewed',
  signedOff,
  files = [],
  audits = [],
  findings = [],
  tests = [],
  reconciliation = [],
  extra = '',
}) {
  const id = `AUDIT-${section}`;
  return [
    `# Audit register: ${id} — ${AUDIT_SECTIONS[section] ?? 'test'}`,
    '',
    `- Status: ${status}`,
    `- Signed off: ${signedOff ? `${signedOff} (the owner, 2026-12-10)` : '—'}`,
    '',
    '## Files',
    '',
    '| Path | Kind | Read |',
    '|---|---|---|',
    ...files.map((f) => `| ${f.path} | ${f.kind ?? 'section'} | ${f.read ?? 'yes'} |`),
    '',
    '## Audits',
    '',
    '| Round | Commit | List | Result | Findings |',
    '|---|---|---|---|---|',
    ...audits.map(
      (a) =>
        `| ${a.round} | ${a.commit} | ${a.list ?? 'f'.repeat(16)} | ${a.result} | ${a.findings ?? 0} |`,
    ),
    '',
    '## Findings',
    '',
    '| ID | Sev | Status | Round | Commit | Where | Summary | Evidence | Fix | Test | Verified | Carried from |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|',
    ...findings.map(
      (f) =>
        `| ${f.id} | ${f.sev} | ${f.status} | ${f.round ?? 1} | ${f.commit ?? '—'} | ${f.where ?? 'a.ts:1'} | ${f.summary ?? 's'} | ${f.evidence ?? '—'} | ${f.fix ?? '—'} | ${f.test ?? '—'} | ${f.verified ?? '—'} | ${f.carried ?? '—'} |`,
    ),
    '',
    '## Tests',
    '',
    '| Commit | What ran | Result |',
    '|---|---|---|',
    ...tests.map((t) => `| ${t.commit} | ${t.ran ?? 'pnpm check'} | ${t.result ?? 'pass'} |`),
    '',
    '## Reconciliation',
    '',
    "| Run | Commit | Publisher's edition | Record | Result | Approved by |",
    '|---|---|---|---|---|---|',
    ...reconciliation.map(
      (r, i) =>
        `| ${i + 1} | ${r.commit ?? '—'} | ${r.edition ?? 'ST37 of 2026-12-01'} | ${r.record ?? 'kept by the owner'} | ${r.result ?? 'pass'} | ${r.approvedBy ?? 'the owner, 2026-12-10'} |`,
    ),
    '',
    extra,
  ].join('\n');
}

describe('audit register rules', () => {
  const sha = 'a'.repeat(40);
  const later = 'b'.repeat(40);
  const fix = 'c'.repeat(40);
  const good = {
    signedOff: later,
    files: [{ path: 'scripts/load-st37.js' }, { path: 'apps/api/src/st37.ts', kind: 'shared' }],
    audits: [
      { round: '1', commit: sha, result: 'needs-attention', findings: 1 },
      { round: '2', commit: later, result: 'approve' },
    ],
    findings: [
      {
        id: 'AUDIT-B-R1-01',
        sev: 'P2',
        status: 'fixed',
        fix,
        test: 'load-st37.test.js "…"',
        verified: 'R2',
      },
    ],
    tests: [{ commit: later }],
    reconciliation: [{ commit: later }],
  };
  const parse = (changes) => parseAuditRegister(auditRegister({ ...good, ...changes }));
  const blockersOf = (changes) => auditBlockers(parse(changes));

  test('a complete register is reviewed; it is not a pull request register', () => {
    const parsed = parse({});
    assert.deepEqual(parsed.problems, []);
    assert.equal(parsed.section, 'B');
    assert.deepEqual(auditBlockers(parsed), []);
    assert.equal(isRegisterPath('docs/reviews/AUDIT-B.md'), false);
    assert.equal(isRegisterPath('docs/reviews/CARRIED.md'), false);
    assert.equal(isRegisterPath('docs/reviews/F-900.md'), true);
  });

  test('an open register, or one with no approving audit, is not reviewed', () => {
    assert.ok(blockersOf({ status: 'open' }).some((b) => /Status is open/.test(b)));
    assert.ok(blockersOf({ audits: [] }).some((b) => /No audit round/.test(b)));
    assert.ok(
      blockersOf({ audits: [{ round: '1', commit: later, result: 'needs-attention' }] }).some((b) =>
        /did not approve/.test(b),
      ),
    );
    assert.ok(
      blockersOf({
        audits: [...good.audits, { round: '3', commit: later, result: 'failed' }],
      }).some((b) => /last audit attempt failed/.test(b)),
    );
  });

  // Codex's review of 342c0cd: ambiguous records are refused, never interpreted.
  test('rounds rise, commits are full, tables and lines are each one', () => {
    const problems = (changes) => parse(changes).problems;
    assert.ok(
      problems({
        audits: [
          { round: '2', commit: sha, result: 'approve' },
          { round: '2', commit: later, result: 'approve' },
        ],
      }).some((p) => /does not follow round 2/.test(p)),
    );
    assert.ok(
      problems({
        audits: [
          { round: '2', commit: sha, result: 'approve' },
          { round: '1', commit: later, result: 'approve' },
        ],
      }).some((p) => /does not follow/.test(p)),
    );
    // A failed attempt's number is used again by the next attempt.
    assert.deepEqual(
      problems({
        audits: [
          { round: '1', commit: sha, result: 'failed' },
          { round: '1', commit: later, result: 'approve' },
        ],
      }),
      [],
    );
    assert.ok(
      problems({ audits: [{ round: '1', commit: sha.slice(0, 7), result: 'approve' }] }).some((p) =>
        /not a full commit/.test(p),
      ),
    );
    assert.ok(
      problems({ signedOff: later.slice(0, 7) }).some((p) =>
        /neither "—" nor a full commit/.test(p),
      ),
    );
    assert.ok(
      problems({ findings: [{ ...good.findings[0], fix: fix.slice(0, 7) }] }).some((p) =>
        /Fix is not a full commit/.test(p),
      ),
    );
    assert.ok(
      problems({ audits: [{ round: '1', commit: sha, result: 'approve', list: 'abc' }] }).some(
        (p) => /is not the digest/.test(p),
      ),
    );
    const second = '## Findings\n\n| ID | Sev |\n|---|---|\n| AUDIT-B-R9-01 | P1 |\n';
    assert.ok(problems({ extra: second }).some((p) => /"## Findings" appears 2 times/.test(p)));
    const text = auditRegister(good);
    const hidden = text.replace(
      '## Tests',
      'A note.\n\n| AUDIT-B-R9-01 | P1 | confirmed | 9 | — | x | s | — | — | — | — | — |\n\n## Tests',
    );
    assert.ok(parseAuditRegister(hidden).problems.some((p) => /rows after text/.test(p)));
    const wide = text.replace(
      '| scripts/load-st37.js | section | yes |',
      '| scripts/load-st37.js | section | yes | extra |',
    );
    assert.ok(parseAuditRegister(wide).problems.some((p) => /a row has 4 cells, not 3/.test(p)));
    const twice = text.replace('- Status: reviewed', '- Status: reviewed\n- Status: open');
    assert.ok(
      parseAuditRegister(twice).problems.some((p) => /"- Status:" appears 2 times/.test(p)),
    );
    const columns = text.replace('| Path | Kind | Read |', '| Path | Read | Kind |');
    assert.ok(
      parseAuditRegister(columns).problems.some((p) =>
        /the columns must be path, kind, read/.test(p),
      ),
    );
    assert.ok(
      parseAuditRegister(text.replace('AUDIT-B —', 'AUDIT-Z —')).problems.some((p) =>
        /no review section Z/.test(p),
      ),
    );
  });

  test('a file is read, left out, or excepted at exact contents', () => {
    const marks = (read) => parse({ files: [{ path: 'scripts/load-st37.js', read }] });
    assert.ok(marks('no').problems.some((p) => /is not yes, "left out: <reason>"/.test(p)));
    assert.deepEqual(marks('left out: generated').problems, []);
    assert.deepEqual(marks(`excepted ${'d'.repeat(40)}: removed in step 2`).problems, []);
    assert.ok(marks('excepted abc: short').problems.length > 0);
    assert.ok(
      parse({ files: [{ path: '../outside.js' }] }).problems.some((p) =>
        /not one path inside/.test(p),
      ),
    );
  });

  test('every finding is closed, a fix verified by a later round, nothing deferred', () => {
    const finding = good.findings[0];
    const withFinding = (changes) => blockersOf({ findings: [{ ...finding, ...changes }] });
    assert.ok(withFinding({ status: 'confirmed' }).some((b) => /is confirmed/.test(b)));
    assert.ok(
      withFinding({ status: 'requires-decision' }).some((b) => /requires-decision/.test(b)),
    );
    assert.ok(withFinding({ verified: '—' }).some((b) => /no later audit round verified/.test(b)));
    assert.ok(withFinding({ verified: 'R1' }).some((b) => /no later audit round verified/.test(b)));
    assert.ok(withFinding({ test: '—' }).some((b) => /without a regression test/.test(b)));
    assert.ok(
      withFinding({ status: 'accepted-limitation', evidence: 'small' }).some((b) =>
        /never accepted or deferred/.test(b),
      ),
    );
    assert.deepEqual(
      withFinding({ sev: 'P3', status: 'accepted-limitation', evidence: 'wording only' }),
      [],
    );
    assert.ok(withFinding({ status: 'rejected' }).some((b) => /rejected without evidence/.test(b)));
    assert.ok(
      parse({ findings: [{ ...finding, status: 'pre-existing' }] }).problems.some((p) =>
        /status "pre-existing" is not one of/.test(p),
      ),
    );
    // F-324-D1-05: the pull request's new status and its `/S` mark are not an audit's.
    assert.ok(
      parse({ findings: [{ ...finding, status: 'deferred', evidence: 'F-950' }] }).problems.some(
        (p) => /status "deferred" is not one of/.test(p),
      ),
    );
  });

  test('the tests, the reconciliation and the sign-off belong to the audited commit, in full', () => {
    assert.ok(blockersOf({ tests: [] }).some((b) => /No test run/.test(b)));
    assert.ok(
      blockersOf({ tests: [{ commit: sha }] }).some((b) => /not the audited commit/.test(b)),
    );
    assert.ok(
      blockersOf({ tests: [{ commit: later, result: 'fail' }] }).some((b) => /says fail/.test(b)),
    );
    assert.ok(
      blockersOf({ tests: [{ commit: later, ran: '—' }] }).some((b) =>
        /does not say what ran/.test(b),
      ),
    );
    assert.ok(blockersOf({ reconciliation: [] }).some((b) => /No reconciliation/.test(b)));
    assert.ok(
      blockersOf({ reconciliation: [{ commit: later, result: 'fail' }] }).some((b) =>
        /says "fail", not pass/.test(b),
      ),
    );
    assert.ok(
      blockersOf({ reconciliation: [{ commit: later, approvedBy: '—' }] }).some((b) =>
        /names no one who approved/.test(b),
      ),
    );
    assert.ok(
      blockersOf({ reconciliation: [{ commit: later, edition: '—' }] }).some((b) =>
        /no publisher's edition/.test(b),
      ),
    );
    assert.ok(
      blockersOf({ reconciliation: [{ commit: later, record: '—' }] }).some((b) =>
        /where its plan and result are kept/.test(b),
      ),
    );
    assert.ok(
      blockersOf({ reconciliation: [{ result: 'pass' }] }).some((b) =>
        /names no full commit/.test(b),
      ),
    );
    // Only a section that holds no publisher's data may say n/a.
    const na = [{ result: 'n/a: holds no data from a publisher' }];
    assert.ok(blockersOf({ reconciliation: na }).some((b) => /cannot be "n\/a"/.test(b)));
    assert.deepEqual(
      auditBlockers(
        parseAuditRegister(
          auditRegister({ ...good, section: 'H', findings: [], reconciliation: na }),
        ),
      ),
      [],
    );
    assert.ok(blockersOf({ signedOff: null }).some((b) => /No owner's sign-off/.test(b)));
    assert.ok(blockersOf({ signedOff: sha }).some((b) => /needs a new sign-off/.test(b)));
  });

  test('a pull request register states its tier exactly, once', () => {
    const text = register({ reviews: [], tier: 'High' });
    assert.ok(
      parseRegister(text).problems.some((p) => /"- Risk tier: High" is not one of/.test(p)),
    );
    const twice = register({ reviews: [], tier: 'high' }).replace(
      '- Risk tier: high',
      '- Risk tier: high\n- Risk tier: normal',
    );
    assert.ok(parseRegister(twice).problems.some((p) => /"- Risk tier:" appears 2 times/.test(p)));
    assert.equal(parseRegister(register({ reviews: [], tier: 'high' })).tier, 'high');
  });

  test('the lock is on, off or invalid, never read as off by accident', () => {
    assert.equal(lockState('{ "ownerOnly": true }'), 'on');
    assert.equal(lockState('{ "ownerOnly": false }'), 'off');
    for (const text of [
      '',
      '{',
      '{ "ownerOnly": "false" }',
      '{ "ownerOnly": 0 }',
      '[]',
      'null',
      '{}',
    ])
      assert.equal(lockState(text), 'invalid', text);
  });

  test('the carried record names a section for each ID, once', () => {
    assert.deepEqual(parseCarried(carried('C-01', 'F-900-R1-01')).problems, []);
    assert.ok(parseCarried(carried('C-01', 'C-01')).problems.some((p) => /listed twice/.test(p)));
    assert.ok(
      parseCarried(carried('C-01').replace('| G |', '| Z |')).problems.some((p) =>
        /not one of A to H/.test(p),
      ),
    );
  });
});

describe('audit registers and the unlock check', () => {
  let main;
  let base;
  const lock = (ownerOnly) => `${JSON.stringify({ ownerOnly })}\n`;
  // One file per section, all high risk, so that every high-risk file has an owner.
  const sectionFile = (section) => `scripts/load-${section.toLowerCase()}.js`;
  const sections = Object.keys(AUDIT_SECTIONS);
  const digestAt = (at, paths) =>
    auditListDigest(paths.map((path) => ({ path, blob: git('rev-parse', `${at}:${path}`) })));
  // Section G closes the one carried finding of the fixture, C-01.
  const closes = (section) =>
    section === 'G'
      ? [
          {
            id: 'AUDIT-G-R1-01',
            sev: 'P2',
            status: 'rejected',
            evidence: 'the Worker refuses it',
            carried: 'C-01',
          },
        ]
      : [];
  const reviewed = (section, at, changes = {}) => {
    const files = changes.files ?? [{ path: sectionFile(section) }];
    const read = files.filter((f) => (f.read ?? 'yes') === 'yes').map((f) => f.path);
    return auditRegister({
      section,
      signedOff: at,
      files,
      audits: [{ round: '1', commit: at, list: digestAt(at, read), result: 'approve' }],
      tests: [{ commit: at }],
      reconciliation: [
        { commit: at, ...(section === 'H' ? { result: 'n/a: no publisher data' } : {}) },
      ],
      findings: closes(section),
      ...changes,
    });
  };
  const allReviewed = (at, changes = {}) =>
    Object.fromEntries(
      sections.map((section) => [
        `docs/reviews/AUDIT-${section}.md`,
        reviewed(section, at, changes[section]),
      ]),
    );
  before(() => {
    repo = mkdtempSync(join(tmpdir(), 'review-unlock-test-'));
    git('init', '-q', '-b', 'main');
    git('config', 'user.email', 'test@example.invalid');
    git('config', 'user.name', 'Test');
    git('config', 'commit.gpgsign', 'false');
    base = commit(
      {
        'README.md': 'hello\n',
        'scripts/review-lock.json': lock(true),
        'docs/reviews/CARRIED.md': carried('C-01'),
        ...Object.fromEntries(sections.map((s) => [sectionFile(s), `// ${s}\n`])),
      },
      'the copy',
    );
    main = base;
    process.chdir(repo);
  });
  after(() => {
    process.chdir(cwd);
    rmSync(repo, { recursive: true, force: true });
  });
  const branch = (name, from = main) => git('switch', '-q', '-c', name, from);
  /** Puts `files` on main as if a pull request had merged, and returns main's new tip. */
  function onMain(files, message) {
    git('switch', '-q', 'main');
    main = commit(files, message);
    return main;
  }

  test('an audit register alone needs no pull request review, and waits for the owner', () => {
    branch('audit-open');
    const head = commit(
      {
        'docs/reviews/AUDIT-B.md': auditRegister({
          section: 'B',
          status: 'open',
          files: [{ path: sectionFile('B') }],
          audits: [{ round: '1', commit: base, result: 'needs-attention', findings: 1 }],
          findings: [{ id: 'AUDIT-B-R1-01', sev: 'P2', status: 'confirmed' }],
        }),
        'docs/FEATURES.md': 'section B: under way\n',
        // An item's own file may ride along, as the tracker may (F-371-3).
        'docs/items/F-950.md': '# F-950: a fix\n\n- Status: To do\n- Tier: High\n',
      },
      'audit round 1',
    );
    const outcome = evaluate({ base: main, head });
    assert.deepEqual(outcome.blockers, []);
    assert.equal(outcome.evidence, 'not-needed');
    assert.equal(outcome.tier, 'governance');
    assert.equal(mergeDecision(outcome).merge, false);
    assert.equal(mergeDecision(outcome, { ownerApprovedHead: true }).merge, true);
    // Only the named companions ride along: another register is not one.
    const withRegister = commit(
      { 'docs/reviews/F-900.md': register({ reviews: [] }) },
      'and a pull request register',
    );
    assert.doesNotMatch(
      evaluate({ base: main, head: withRegister }).note ?? '',
      /Audit register only/,
    );
  });

  test('a malformed, misnamed, unknown or removed audit register is refused', () => {
    branch('audit-bad');
    const bad = commit({ 'docs/reviews/AUDIT-C.md': '# Audit register: AUDIT-C\n' }, 'bad');
    assert.ok(
      evaluate({ base: main, head: bad }).blockers.some((b) => /No "## Files" table/.test(b)),
    );
    branch('audit-unknown');
    const unknown = commit(
      { 'docs/reviews/AUDIT-Z.md': auditRegister({ section: 'Z', status: 'open' }) },
      'z',
    );
    assert.ok(
      evaluate({ base: main, head: unknown }).blockers.some((b) => /no review section Z/.test(b)),
    );
    branch('audit-misnamed');
    const misnamed = commit(
      { 'docs/reviews/AUDIT-C.md': auditRegister({ section: 'D', status: 'open' }) },
      'misnamed',
    );
    assert.ok(
      evaluate({ base: main, head: misnamed }).blockers.some((b) => /is headed AUDIT-D/.test(b)),
    );
    branch('audit-kept');
    const kept = commit(
      { 'docs/reviews/AUDIT-C.md': auditRegister({ section: 'C', status: 'open' }) },
      'c',
    );
    git('rm', '-q', 'docs/reviews/AUDIT-C.md');
    git('commit', '-q', '-m', 'removed');
    const removed = evaluate({ base: kept, head: git('rev-parse', 'HEAD') });
    assert.ok(removed.blockers.some((b) => /registers are kept/.test(b)));
  });

  test('a register that says reviewed is checked against main and the repository', () => {
    branch('audit-reviewed');
    const good = commit({ 'docs/reviews/AUDIT-B.md': reviewed('B', base) }, 'reviewed');
    assert.deepEqual(evaluate({ base: main, head: good }).blockers, []);
    // Beside code too, not only alone.
    const beside = commit(
      {
        'docs/reviews/AUDIT-B.md': reviewed('B', base, { signedOff: null }),
        'apps/web/src/x.ts': '1\n',
      },
      'beside code',
    );
    assert.ok(
      evaluate({ base: main, head: beside }).blockers.some((b) =>
        /AUDIT-B\.md: No owner's sign-off/.test(b),
      ),
    );

    // A commit that exists only on a pull request branch (a squash merge drops it) never counts.
    branch('audit-sidecommit');
    const side = commit({ [sectionFile('B')]: '// B, on a side branch\n' }, 'side');
    const sideReg = commit(
      { 'docs/reviews/AUDIT-B.md': reviewed('B', side) },
      'audited on the side',
    );
    assert.ok(
      evaluate({ base: main, head: sideReg }).blockers.some((b) =>
        /is not on main and in this history/.test(b),
      ),
    );

    // A listed file changed on main after the audit.
    const changed = onMain({ [sectionFile('B')]: '// B, fixed\n' }, 'a fix on main');
    branch('audit-stale', changed);
    const stale = commit({ 'docs/reviews/AUDIT-B.md': reviewed('B', base) }, 'reviewed too early');
    assert.ok(
      evaluate({ base: main, head: stale }).blockers.some((b) =>
        /changed since the audited commit .*load-b\.js/.test(b),
      ),
    );

    // The list the round read must be the files marked read now, at their audited contents.
    branch('audit-list', changed);
    const list = commit(
      {
        'docs/reviews/AUDIT-B.md': reviewed('B', changed, {
          files: [{ path: sectionFile('B') }, { path: sectionFile('C'), kind: 'shared' }],
          audits: [
            {
              round: '1',
              commit: changed,
              list: digestAt(changed, [sectionFile('B')]),
              result: 'approve',
            },
          ],
        }),
      },
      'a file added to the list after the round',
    );
    assert.ok(
      evaluate({ base: main, head: list }).blockers.some((b) =>
        /the list changed after it, or the round did not read them all/.test(b),
      ),
    );
  });

  test('a fix must be on main and in the round that verified it', () => {
    branch('audit-fix');
    const fixed = onMain({ [sectionFile('B')]: '// B, fix\n' }, 'the fix');
    branch('audit-fix-pr', fixed);
    const finding = (fix) => ({
      id: 'AUDIT-B-R1-01',
      sev: 'P2',
      status: 'fixed',
      fix,
      test: 'x.test.js',
      verified: 'R2',
    });
    const register2 = (fix) =>
      reviewed('B', fixed, {
        audits: [
          {
            round: '1',
            commit: base,
            list: digestAt(base, [sectionFile('B')]),
            result: 'needs-attention',
            findings: 1,
          },
          { round: '2', commit: base, list: digestAt(base, [sectionFile('B')]), result: 'approve' },
        ],
        findings: [finding(fix)],
        signedOff: base,
        tests: [{ commit: base }],
        reconciliation: [{ commit: base }],
      });
    // Round 2 read `base`, which does not contain the fix.
    const head = commit({ 'docs/reviews/AUDIT-B.md': register2(fixed) }, 'verified too early');
    assert.ok(
      evaluate({ base: main, head }).blockers.some((b) =>
        /its fix .* is not on main, or not in the commit audit round 2 read/.test(b),
      ),
    );
  });

  test('a pull request that changes an audit register or the lock must be up to date', () => {
    branch('audit-behind');
    const head = commit(
      { 'docs/reviews/AUDIT-C.md': auditRegister({ section: 'C', status: 'open' }) },
      'c',
    );
    assert.deepEqual(evaluate({ base: main, head }).blockers, []);
    const tip = onMain({ 'apps/api/src/new-route.ts': 'export {};\n' }, 'main moves on');
    assert.ok(
      evaluate({ base: tip, head }).blockers.some((b) =>
        /not up to date with the base branch/.test(b),
      ),
    );
  });

  test('leaving owner-only mode is refused until every section stands reviewed', () => {
    branch('unlock-early');
    const early = commit({ 'scripts/review-lock.json': lock(false) }, 'unlock');
    const outcome = evaluate({ base: main, head: early });
    assert.equal(outcome.unlock, true);
    for (const section of sections)
      assert.ok(
        outcome.blockers.some((b) => b.startsWith(`Unlock: Section ${section} `)),
        section,
      );
    assert.equal(mergeDecision(outcome, { ownerApprovedHead: true }).merge, false);
    // Under the light process too.
    assert.ok(
      evaluate({ base: main, head: early, process: 'light' }).blockers.some((b) =>
        /^Unlock: /.test(b),
      ),
    );
    // A lock removed or unreadable is never off: it is refused as it stands.
    branch('unlock-removed');
    git('rm', '-q', 'scripts/review-lock.json');
    git('commit', '-q', '-m', 'lock removed');
    const removed = evaluate({ base: main, head: git('rev-parse', 'HEAD') });
    assert.ok(
      removed.blockers.some((b) =>
        /must be a JSON object whose "ownerOnly" is true or false/.test(b),
      ),
    );
    // A base whose lock is invalid: restoring it is a repair; setting it off is an unlock.
    branch('lock-broken');
    const broken = commit({ 'scripts/review-lock.json': '{ ownerOnly: yes' }, 'broken');
    branch('lock-repair', broken);
    const repair = commit({ 'scripts/review-lock.json': lock(true) }, 'repair');
    assert.equal(evaluate({ base: broken, head: repair }).unlock, undefined);
    branch('lock-broken-off', broken);
    const off = commit({ 'scripts/review-lock.json': lock(false) }, 'off from broken');
    assert.equal(evaluate({ base: broken, head: off }).unlock, true);
  });

  test('with all eight sections reviewed and up to date, the unlock check passes', () => {
    // Its own line of main: the registers merged at `registers`.
    branch('unlock-main', base);
    const registers = commit(allReviewed(base), 'all reviewed');
    assert.deepEqual(unlockBlockers(registers, registers), []);
    branch('unlock-ready', registers);
    const head = commit({ 'scripts/review-lock.json': lock(false) }, 'unlock');
    const outcome = evaluate({ base: registers, head });
    assert.equal(outcome.unlock, true);
    assert.deepEqual(
      outcome.blockers.filter((b) => b.startsWith('Unlock:') || /up to date/.test(b)),
      [],
    );
    // Still a governance change: its own review, and the owner's approval of the commit.
    assert.equal(outcome.tier, 'governance');
    assert.match(outcome.blockers[0], /No review register/);
    // Main gains a high-risk file after the check passed: the stale pull request is refused.
    git('switch', '-q', 'unlock-main');
    const tip = commit({ 'apps/api/src/late-route.ts': 'export {};\n' }, 'a late route');
    assert.ok(
      evaluate({ base: tip, head }).blockers.some((b) =>
        /not up to date with the base branch/.test(b),
      ),
    );
    // Brought up to date, the check sees the new file.
    git('switch', '-q', 'unlock-ready');
    git('merge', '-q', '--no-edit', tip);
    const merged = evaluate({ base: tip, head: git('rev-parse', 'HEAD') });
    assert.ok(merged.blockers.some((b) => /^Unlock: 1 high-risk file.*late-route\.ts/.test(b)));
  });

  test('a section whose file changed after its audit is no longer reviewed', () => {
    branch('unlock-changed', base);
    const registers = commit(allReviewed(base), 'all reviewed');
    const head = commit({ [sectionFile('D')]: '// D, changed\n' }, 'a later change');
    const blockers = unlockBlockers(head, registers);
    assert.ok(
      blockers.some((b) => /^Section D .*changed since the audited commit/.test(b)),
      blockers.join('\n'),
    );
    assert.ok(blockers.some((b) => /^Section D .*changed since its reconciliation ran/.test(b)));
    git('rm', '-q', sectionFile('E'));
    git('commit', '-q', '-m', 'file removed');
    assert.ok(
      unlockBlockers(git('rev-parse', 'HEAD'), registers).some((b) =>
        /^Section E .*not a regular file now/.test(b),
      ),
    );
  });

  test('every high-risk file is read by the one section that owns it, or excepted', () => {
    branch('unlock-coverage', base);
    const added = commit({ 'apps/api/src/new-route.ts': 'export {};\n' }, 'new route');
    const unlisted = commit(allReviewed(added), 'all reviewed');
    assert.ok(
      unlockBlockers(unlisted, unlisted).some((b) => /1 high-risk file.*new-route\.ts/.test(b)),
    );
    const withFile = (read) =>
      allReviewed(added, {
        A: { files: [{ path: sectionFile('A') }, { path: 'apps/api/src/new-route.ts', read }] },
      });
    // Left out does not cover a high-risk file.
    const leftOut = commit(withFile('left out: removed in the next change'), 'left out');
    assert.ok(
      unlockBlockers(leftOut, leftOut).some((b) => /1 high-risk file.*new-route\.ts/.test(b)),
    );
    // The owner's exception covers it at exactly its contents, and lapses when it changes.
    const blob = git('rev-parse', `${added}:apps/api/src/new-route.ts`);
    const excepted = commit(withFile(`excepted ${blob}: removed in step 2`), 'excepted');
    assert.deepEqual(unlockBlockers(excepted, excepted), []);
    const edited = commit({ 'apps/api/src/new-route.ts': 'export const x = 1;\n' }, 'route edited');
    assert.ok(
      unlockBlockers(edited, excepted).some((b) => /^Section A .*the exception lapsed/.test(b)),
    );
    // One owner per file.
    branch('unlock-twoowners', base);
    const twice = commit(
      allReviewed(base, { C: { files: [{ path: sectionFile('C') }, { path: sectionFile('B') }] } }),
      'B and C both claim load-b.js',
    );
    assert.ok(
      unlockBlockers(twice, twice).some((b) =>
        /load-b\.js is listed as a section's own file by B and C/.test(b),
      ),
    );
    branch('unlock-unsigned', base);
    const unsigned = commit(allReviewed(base, { G: { signedOff: null } }), 'G not signed off');
    assert.ok(
      unlockBlockers(unsigned, unsigned).some((b) => /^Section G .*No owner's sign-off/.test(b)),
    );
  });

  test('a carried finding stays until its section closes it by name', () => {
    branch('unlock-carried', base);
    const open = commit(allReviewed(base, { G: { findings: [] } }), 'G does not close C-01');
    assert.ok(
      unlockBlockers(open, open).some((b) =>
        /Carried finding C-01 is not closed by section G/.test(b),
      ),
    );
    // Named in prose, or by another section, does not close it.
    const elsewhere = commit(
      allReviewed(base, {
        G: { findings: [], extra: 'C-01 was looked at.' },
        B: {
          findings: [
            { id: 'AUDIT-B-R1-01', sev: 'P3', status: 'rejected', evidence: 'x', carried: 'C-01' },
          ],
        },
      }),
      'C-01 named in the wrong places',
    );
    assert.ok(
      unlockBlockers(elsewhere, elsewhere).some((b) =>
        /Carried finding C-01 is not closed/.test(b),
      ),
    );
    // A pre-existing finding of a pull request must be in the carried record.
    const set = commit(
      {
        ...allReviewed(base),
        'docs/reviews/F-900.md': register({
          reviews: [{ round: '1', mode: 'checkpoint', base, reviewed: base, result: 'approve' }],
          findings: [
            { id: 'F-900-R1-01', sev: 'P2', status: 'pre-existing', evidence: 'same on main' },
          ],
        }),
      },
      'a pull request set a finding aside',
    );
    assert.ok(
      unlockBlockers(set, set).some((b) =>
        /F-900-R1-01 .* not in docs\/reviews\/CARRIED\.md/.test(b),
      ),
    );
  });

  test('a carried row, a register on main, and the Merge policy name are protected', () => {
    branch('carried-removed');
    const removed = commit({ 'docs/reviews/CARRIED.md': carried() }, 'C-01 dropped');
    assert.ok(
      evaluate({ base: main, head: removed }).blockers.some((b) =>
        /the row C-01 is changed or removed/.test(b),
      ),
    );
    branch('carried-added');
    const added = commit({ 'docs/reviews/CARRIED.md': carried('C-01', 'C-02') }, 'C-02 added');
    const addedOutcome = evaluate({ base: main, head: added });
    assert.deepEqual(addedOutcome.blockers, []);
    assert.equal(addedOutcome.evidence, 'not-needed');
    const withRegister = onMain(
      { 'docs/reviews/F-900.md': register({ reviews: [] }) },
      'a merged register',
    );
    branch('register-edited', withRegister);
    const edited = commit(
      { 'docs/reviews/F-900.md': register({ reviews: [], status: 'open' }) },
      'edited',
    );
    const outcome = evaluate({ base: withRegister, head: edited });
    assert.ok(outcome.blockers.some((b) => /F-900\.md is on the base branch and changed/.test(b)));
    assert.notEqual(outcome.evidence, 'not-needed');
    branch('fake-policy');
    const fake = commit(
      {
        '.github/workflows/x.yml':
          'on: pull_request\njobs:\n  fake:\n    name: Merge policy\n    runs-on: ubuntu-latest\n',
      },
      'a lookalike check',
    );
    assert.ok(
      evaluate({ base: main, head: fake }).blockers.some((b) =>
        /x\.yml names a job or workflow "Merge policy"/.test(b),
      ),
    );
  });
});

// Codex's review of 342c0cd: a round is recorded only from an answer that matches the whole
// output schema (the runner, .claude/skills/codex-review/run-review.js).
describe('the review output schema', () => {
  const schema = JSON.parse(
    readFileSync(
      new URL('../.claude/skills/codex-review/review-output.schema.json', import.meta.url),
      'utf8',
    ),
  );
  const finding = {
    severity: 'P2',
    category: 'correctness',
    title: 't',
    body: 'b',
    file: 'a.ts',
    line_start: 1,
    line_end: null,
    confidence: 0.8,
    recommendation: 'r',
    duplicate_of: null,
    security_sensitive: false,
    needs_owner_decision: false,
    pre_existing: false,
    caused_by: null,
  };
  const answer = {
    verdict: 'needs-attention',
    summary: 's',
    tier: 'high',
    tier_reason: 'a route',
    findings: [finding],
    verified_fixes: [{ id: 'X-R1-01', status: 'fixed', note: 'n' }],
    observations: [{ path: 'a.ts:3', note: 'n' }],
    files_not_read: [{ path: 'a.ts', reason: 'too long' }],
  };
  test('a complete answer, in any mode, matches', () => {
    assert.deepEqual(schemaErrors(schema, answer), []);
    assert.deepEqual(
      schemaErrors(schema, { ...answer, tier: null, tier_reason: '', files_not_read: [] }),
      [],
    );
  });
  test('a missing, extra or mistyped field does not', () => {
    const missing = { ...answer };
    delete missing.files_not_read;
    assert.ok(schemaErrors(schema, missing).some((e) => /files_not_read is missing/.test(e)));
    assert.ok(
      schemaErrors(schema, { ...answer, extra: 1 }).some((e) => /extra is not allowed/.test(e)),
    );
    assert.ok(
      schemaErrors(schema, { ...answer, tier: 'High' }).some((e) => /tier is not one of/.test(e)),
    );
    assert.ok(
      schemaErrors(schema, { ...answer, findings: [{ ...finding, line_start: '1' }] }).some((e) =>
        /findings\[0\]\.line_start is string/.test(e),
      ),
    );
    assert.ok(
      schemaErrors(schema, { ...answer, files_not_read: [{ path: 'a.ts' }] }).some((e) =>
        /reason is missing/.test(e),
      ),
    );
  });
});
