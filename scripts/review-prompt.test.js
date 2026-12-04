// The prompt the review runner builds (.claude/skills/codex-review/run-review.js --dry-run), in a
// throwaway repository with made-up files: what a code review is told to read, what it is told to
// leave closed, and which IDs the runner refuses (F-318). No Codex is run.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const RUNNER = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '.claude',
  'skills',
  'codex-review',
  'run-review.js',
);

describe('the review prompt', () => {
  let root;
  let repo;
  let privateDir;
  let base;
  let first;
  let head;
  const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();
  const commit = (files, message) => {
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(repo, path)), { recursive: true });
      writeFileSync(join(repo, path), text);
    }
    git('add', '-A');
    git('commit', '-q', '-m', message);
    return git('rev-parse', 'HEAD');
  };
  /**
   * Runs the runner with --dry-run; returns its exit code, what it printed and the prompt. The
   * runner's private state is `privateDir`, where a full review is already recorded, unless `fresh`
   * names another folder (a pull request with no round yet).
   */
  let freshCount = 0;
  const fresh = () => join(root, `fresh-${(freshCount += 1)}`);
  const runIn = (dir, ...args) => {
    const out = spawnSync('node', [RUNNER, ...args, '--dry-run'], {
      cwd: repo,
      encoding: 'utf8',
      env: { ...process.env, PETROLEUM_REVIEW_PRIVATE_DIR: dir },
    });
    const file = /^Prompt: (.+)$/m.exec(out.stdout)?.[1];
    return {
      code: out.status,
      text: out.stdout + out.stderr,
      prompt: file ? readFileSync(file, 'utf8') : null,
    };
  };
  const run = (...args) => runIn(privateDir, ...args);
  /** A private state with `n` completed code rounds, the first a full review. */
  const stateWith = (n) => {
    const dir = fresh();
    mkdirSync(join(dir, 'F-900'), { recursive: true });
    writeFileSync(
      join(dir, 'F-900', 'state.json'),
      JSON.stringify({
        rounds: Array.from({ length: n }, (_, i) => ({
          round: String(i + 1),
          mode: i === 0 ? 'final' : 'rereview',
          base,
          reviewed: first,
          status: 'completed',
          issues: 0,
        })),
      }),
    );
    return dir;
  };
  /** Every `git diff …` command the prompt gives, as written between backticks. */
  const diffCommands = (prompt) => [...prompt.matchAll(/`(git diff [^`]+)`/g)].map((m) => m[1]);
  /** The files a diff command of the prompt lists, run as written in the throwaway repository. */
  const filesOf = (command) =>
    execFileSync('sh', ['-c', command.replace('git diff ', 'git diff --name-only ')], {
      cwd: repo,
      encoding: 'utf8',
    })
      .trim()
      .split('\n');

  before(() => {
    root = mkdtempSync(join(tmpdir(), 'review-prompt-'));
    repo = join(root, 'repo');
    privateDir = join(root, 'private');
    mkdirSync(repo);
    git('init', '-q', '-b', 'main');
    git('config', 'user.email', 'test@example.invalid');
    git('config', 'user.name', 'Test');
    base = commit(
      { 'src/a.js': 'export const a = 1;\n', 'docs/reviews/ACCEPTED.md': '# Accepted\n' },
      'base',
    );
    git('switch', '-q', '-c', 'change');
    first = commit(
      { 'src/a.js': 'export const a = 2;\n', 'docs/reviews/F-900.md': '# Review register\n' },
      'change',
    );
    head = commit(
      {
        'src/a.js': 'export const a = 3;\n',
        'docs/reviews/F-900.md': '# Review register\n\nround 1\n',
        'docs/reviews/ACCEPTED.md': '# Accepted\n\nA-1\n',
        'docs/reviews/README.md': '# Guide\n',
      },
      'more',
    );
    // A completed first round, as the runner records one, so that a re-review has a start.
    mkdirSync(join(privateDir, 'F-900'), { recursive: true });
    writeFileSync(
      join(privateDir, 'F-900', 'state.json'),
      JSON.stringify({
        rounds: [
          { round: '1', mode: 'checkpoint', base, reviewed: first, status: 'completed', issues: 0 },
        ],
      }),
    );
  });
  after(() => rmSync(root, { recursive: true, force: true }));

  // F-324, R1: a full review reads the whole change from the merge base; the only diff command in
  // its prompt is that one. (Before F-324 a second, from the merge base, defined "pre-existing".)
  for (const mode of ['checkpoint', 'final'])
    test(`a full review (${mode}) reads every changed file but the pull request's own register`, () => {
      const { code, text, prompt } = runIn(fresh(), '--id', 'F-900', '--mode', mode);
      assert.equal(code, 0, text);
      const commands = diffCommands(prompt);
      assert.deepEqual(commands, [
        `git diff ${base} ${head} -- . ':(exclude)docs/reviews/F-900.md'`,
      ]);
      // No diff anywhere in the prompt without the exclusion, in backticks or not.
      assert.equal(prompt.split('git diff ').length - 1, 1);
      const files = filesOf(commands[0]);
      assert.ok(!files.includes('docs/reviews/F-900.md'), files.join(', '));
      for (const path of ['src/a.js', 'docs/reviews/ACCEPTED.md', 'docs/reviews/README.md'])
        assert.ok(files.includes(path), `${path} missing from: ${files.join(', ')}`);
      assert.match(prompt, /FULL review of this pull request, the only one it gets/);
      assert.match(prompt, /docs\/reviews\/F-900\.md is the author's record of this review/);
      assert.match(prompt, /the other files under docs\/reviews\/ included/);
      // The reading budget lets a changed review document be read (F-318-D1-02).
      assert.match(prompt, /a file among these that the diff under\s+review changes is part of/);
      assert.doesNotMatch(prompt, /Open no documents\./);
    });

  // Section 7, test 7: the verification prompt, built whole.
  test('a verification reads the fixes and the lines changed since the last round, not the pull request', () => {
    const { code, text, prompt } = run('--id', 'F-900', '--mode', 'rereview');
    assert.equal(code, 0, text);
    assert.match(prompt, /VERIFICATION, not a new review\./);
    assert.match(prompt, /do not review it again/);
    // The one diff is from the last reviewed commit; the full diff from the base is not there.
    assert.deepEqual(diffCommands(prompt), [
      `git diff ${first} ${head} -- . ':(exclude)docs/reviews/F-900.md'`,
    ]);
    assert.equal(prompt.split('git diff ').length - 1, 1);
    assert.ok(!prompt.includes(`git diff ${base}`));
    // The changed line ranges, file by file, the register left out.
    assert.match(prompt, /^- src\/a\.js: 1$/m);
    assert.match(
      prompt,
      /^- docs\/reviews\/ACCEPTED\.md: lines deleted after line 1|^- docs\/reviews\/ACCEPTED\.md: 2-3$/m,
    );
    assert.match(prompt, /^- docs\/reviews\/README\.md: added, deleted or binary/m);
    assert.doesNotMatch(prompt, /^- docs\/reviews\/F-900\.md:/m);
    // What it may raise, and where the rest goes.
    assert.match(prompt, /Report a finding only for a problem this diff causes/);
    assert.match(prompt, /In caused_by, name the changed place/);
    assert.match(prompt, /put it in observations/);
    assert.match(prompt, /docs\/reviews\/F-900\.md is the author's record of this review/);
  });

  // The fixes to verify: those not yet verified, and every fix of a serious finding again, so that
  // a later change that undoes one is seen (F-324-D1-02).
  test('a verification is asked to verify new fixes, and serious fixes again', () => {
    const row = (id, sev, status, verified) =>
      `| ${id} | ${sev} | ${status} | 1 | — | src/a.js:1 | summary of ${id} | e | abc1234 | t | ${verified} |`;
    const text = [
      '# Review register: F-900 — test',
      '',
      row('F-900-R1-01', 'P2', 'fixed', '—'),
      row('F-900-R1-02', 'P2', 'fixed', 'R2'),
      row('F-900-R1-03', 'P1', 'fixed', 'R2'),
      row('F-900-R1-04', 'P2/S', 'fixed', 'R2'),
      row('F-900-R1-05', 'P3', 'deferred', '—'),
      '',
    ].join('\n');
    writeFileSync(join(repo, 'docs/reviews/F-900.md'), text);
    try {
      const { prompt } = run('--id', 'F-900', '--mode', 'rereview');
      const asked = prompt.slice(prompt.indexOf('Verify each of these fixes'));
      for (const id of ['F-900-R1-01', 'F-900-R1-03', 'F-900-R1-04'])
        assert.ok(asked.includes(`- ${id} `), id);
      for (const id of ['F-900-R1-02', 'F-900-R1-05']) assert.ok(!asked.includes(`- ${id} `), id);
      assert.match(asked, /say not-fixed if a later change undid it/);
    } finally {
      git('checkout', '-q', '--', 'docs/reviews/F-900.md');
    }
  });

  // Section 7, test 6.
  test('a second full review of the same pull request is refused', () => {
    // A final after a checkpoint is the one exception, for a raised tier (F-445, the next test).
    for (const mode of ['checkpoint']) {
      const { code, text, prompt } = run('--id', 'F-900', '--mode', mode);
      assert.equal(code, 2, text);
      assert.match(text, /REFUSED: F-900 already has its full review \(round 1, checkpoint\)/);
      assert.equal(prompt, null);
    }
  });

  // F-445: a final review after a checkpoint, once, when the tier has risen to high or governance.
  test('a final review after a checkpoint runs when the tier is high or governance, once', () => {
    const withState = (rounds) => {
      const dir = fresh();
      mkdirSync(join(dir, 'F-900'), { recursive: true });
      writeFileSync(
        join(dir, 'F-900', 'state.json'),
        JSON.stringify({
          rounds: rounds.map((mode, i) => ({
            round: String(i + 1),
            mode,
            base: i === 0 ? base : first,
            reviewed: first,
            status: 'completed',
            issues: 0,
          })),
        }),
      );
      return dir;
    };
    const stated = (tier) =>
      writeFileSync(
        join(repo, 'docs/reviews/F-900.md'),
        `# Review register: F-900 — test\n\n- Risk tier: ${tier}\n- Status: open\n`,
      );
    try {
      // The register states governance: allowed, as the next round, from the merge base.
      stated('governance');
      const after = runIn(
        withState(['checkpoint', 'rereview']),
        '--id',
        'F-900',
        '--mode',
        'final',
      );
      assert.equal(after.code, 0, after.text);
      assert.match(after.text, /DRY RUN: round 3, final/);
      assert.match(after.text, /the tier is now governance \(F-445\)/);
      assert.deepEqual(diffCommands(after.prompt), [
        `git diff ${base} ${head} -- . ':(exclude)docs/reviews/F-900.md'`,
      ]);
      // Once: a final already ran.
      const twice = runIn(withState(['checkpoint', 'final']), '--id', 'F-900', '--mode', 'final');
      assert.equal(twice.code, 2, twice.text);
      assert.match(twice.text, /already has its full review \(round 2, final\)/);
      // A second checkpoint is still refused, whatever the tier.
      const checkpoint = runIn(withState(['checkpoint']), '--id', 'F-900', '--mode', 'checkpoint');
      assert.equal(checkpoint.code, 2, checkpoint.text);
      // Normal by its paths and its register: refused, saying why.
      git('checkout', '-q', '--', 'docs/reviews/F-900.md');
      git('switch', '-q', '-c', 'normal-tier', base);
      commit(
        {
          'src/a.js': 'export const a = 4;\n',
          'docs/reviews/F-900.md':
            '# Review register: F-900 — test\n\n- Risk tier: normal\n- Status: open\n',
        },
        'normal',
      );
      try {
        const normal = runIn(withState(['checkpoint']), '--id', 'F-900', '--mode', 'final');
        assert.equal(normal.code, 2, normal.text);
        assert.match(
          normal.text,
          /runs only when the pull request's tier is high or governance .* it is normal/,
        );
        // The same paths with the register alone raised to governance: allowed (F-445-R1-02).
        stated('governance');
        const raised = runIn(withState(['checkpoint']), '--id', 'F-900', '--mode', 'final');
        assert.equal(raised.code, 0, raised.text);
        assert.match(raised.text, /the tier is now governance \(F-445\)/);
      } finally {
        git('checkout', '-q', '--', 'docs/reviews/F-900.md');
        git('switch', '-q', 'change');
      }
      // High by its paths, though the register states less; an accented path, which Git quotes
      // unless asked for NUL-separated names (F-445-R1-01).
      git('switch', '-q', '-c', 'raised-by-paths', base);
      commit(
        {
          'apps/api/src/café.ts': 'export const load = 1;\n',
          'docs/reviews/F-900.md':
            '# Review register: F-900 — test\n\n- Risk tier: normal\n- Status: open\n',
        },
        'a loader',
      );
      try {
        const paths = runIn(withState(['checkpoint']), '--id', 'F-900', '--mode', 'final');
        assert.equal(paths.code, 0, paths.text);
        assert.match(paths.text, /the tier is now high \(F-445\)/);
      } finally {
        git('checkout', '-q', '--', '.');
        git('switch', '-q', 'change');
      }
    } finally {
      git('checkout', '-q', '--', 'docs/reviews/F-900.md');
    }
  });

  // Section 7, test 5 (the runner's half).
  test('a fourth code review does not start without --owner-approved', () => {
    assert.equal(runIn(stateWith(2), '--id', 'F-900', '--mode', 'rereview').code, 0);
    const dir = stateWith(3);
    const refused = runIn(dir, '--id', 'F-900', '--mode', 'rereview');
    assert.equal(refused.code, 3, refused.text);
    assert.match(refused.text, /ROUND LIMIT: F-900: 3 rounds ran/);
    assert.equal(refused.prompt, null);
    const allowed = runIn(dir, '--id', 'F-900', '--mode', 'rereview', '--owner-approved');
    assert.equal(allowed.code, 0, allowed.text);
    assert.match(allowed.text, /Allowed: the owner approved more rounds\./);
  });

  // F-324, R6: what the reviewer is asked for, and what its verdict means.
  test('a review of a change looks for real harm, and grades by what can happen here', () => {
    for (const [dir, mode] of [
      [fresh(), 'final'],
      [privateDir, 'rereview'],
    ]) {
      const { prompt } = runIn(dir, '--id', 'F-900', '--mode', mode);
      assert.match(prompt, /Find what would cause real harm if this change merged/);
      assert.doesNotMatch(prompt, /Try to prove it wrong/);
      assert.match(
        prompt,
        /as it is\s+actually run \(CI, a cloud session, the owner's computer, the deployed Worker\)/,
      );
      assert.match(prompt, /nobody has set up is P3/);
      assert.match(
        prompt,
        /verdict is "approve" only when you report no P1 finding and no security_sensitive finding with\s+pre_existing false/,
      );
      assert.doesNotMatch(prompt, /no P1 or P2 findings/);
      assert.doesNotMatch(prompt, /\{\{[A-Z_]+\}\}/);
    }
  });

  test('a design review is told the plan is not a file in the repository', () => {
    writeFileSync(join(root, 'plan.md'), 'A made-up plan.\n');
    const { code, text, prompt } = run(
      '--id',
      'F-900',
      '--mode',
      'design',
      '--plan',
      join(root, 'plan.md'),
    );
    assert.equal(code, 0, text);
    assert.match(prompt, /The plan is the text below, not a file in the repository\./);
    assert.match(prompt, /A made-up plan\./);
    assert.match(prompt, /This review is advisory/);
    // Section 7, test 8 (the runner's half): with --sha omitted it reads the merge base with the
    // target branch, although the branch already holds changes (F-324, R5).
    assert.match(text, new RegExp(`DRY RUN: round D1, design, —\\.\\.${base}`));
    assert.notEqual(base, head);
    const named = run(
      '--id',
      'F-900',
      '--mode',
      'design',
      '--plan',
      join(root, 'plan.md'),
      '--sha',
      head,
    );
    assert.match(named.text, new RegExp(`DRY RUN: round D2, design, —\\.\\.${head}`));
  });

  // F-439: the design record a screen's pull request names, read from the register at the
  // reviewed commit, never from the working tree.
  test("a screen's design record, or its fix, reaches a code review from the reviewed commit", () => {
    const registerWith = (line) =>
      [
        '# Review register: F-900 — test',
        '',
        `- Design record: ${line}`,
        '- Status: open',
        '',
      ].join('\n');
    git('switch', '-q', '-c', 'screen', head);
    try {
      commit(
        {
          'apps/web/src/components/Layers.tsx': 'export const Layers = 1;\n',
          'apps/web/src/components/Layers.test.tsx': '// a test\n',
          'docs/reviews/F-900.md': registerWith('docs/design/screens/map.md (finishes the screen)'),
        },
        'a screen',
      );
      // The working tree says otherwise: the prompt keeps to the commit.
      writeFileSync(
        join(repo, 'docs/reviews/F-900.md'),
        registerWith('none, a fix: something else'),
      );
      for (const [dir, mode] of [
        [fresh(), 'final'],
        [privateDir, 'rereview'],
      ]) {
        const { code, text, prompt } = runIn(dir, '--id', 'F-900', '--mode', mode);
        assert.equal(code, 0, text);
        assert.match(prompt, /SCREEN\. The register at [0-9a-f]{40} names the design record/);
        assert.match(prompt, /^- docs\/design\/screens\/map\.md \(finishes the screen\)$/m);
        assert.match(prompt, /part 5 \(the direction the owner chose/);
        assert.doesNotMatch(prompt, /something else/);
        if (mode === 'rereview') {
          assert.match(prompt, /where the code this diff changed departs/);
          assert.match(prompt, /a component this diff adds or changes that part 6 does not list/);
        } else assert.match(prompt, /a named record unrelated to what changed/);
      }
      git('checkout', '-q', '--', 'docs/reviews/F-900.md');
      commit({ 'docs/reviews/F-900.md': registerWith('none, a fix: a "wrong" label') }, 'a fix');
      const fix = runIn(fresh(), '--id', 'F-900', '--mode', 'checkpoint');
      assert.match(fix.prompt, /SCREEN FIX\. .*"a \\"wrong\\" label"/);
      assert.match(fix.prompt, /that is a redesign, with its design record/);
      commit(
        { 'docs/reviews/F-900.md': '# Review register: F-900 — test\n\n- Status: open\n' },
        'no line',
      );
      const none = runIn(fresh(), '--id', 'F-900', '--mode', 'checkpoint');
      assert.match(
        none.prompt,
        /changes apps\/web\/src\/components\/Layers\.tsx and its register at [0-9a-f]{40} names no design record/,
      );
      assert.doesNotMatch(none.prompt, /Layers\.test\.tsx and/);
      writeFileSync(join(root, 'plan.md'), 'A made-up plan.\n');
      const plan = run('--id', 'F-900', '--mode', 'design', '--plan', join(root, 'plan.md'));
      assert.doesNotMatch(plan.prompt, /SCREEN/);
    } finally {
      git('checkout', '-q', '--', '.');
      git('switch', '-q', 'change');
    }
  });

  // F-455-2: the new app's screen names its item; a verification after the item's "build it"
  // changed reads the screen code again, though the diff does not change it (D1-01).
  test("a screen's item reaches a code review, and a changed record sends a verification back to the code", () => {
    const registerWith = (line) =>
      [
        '# Review register: F-900 — test',
        '',
        `- Design record: ${line}`,
        '- Status: open',
        '',
      ].join('\n');
    const item = (scope) =>
      [
        '# F-901: A made-up screen',
        '',
        '- Status: Under way',
        '- Tier: High',
        '',
        '## Design record',
        '',
        '- Mock-up: https://claude.ai/artifact/AbC, version 1-2 (approved by the owner, 2026-12-04)',
        `- Build it: "Build it." (the owner, 2026-12-04; scope: ${scope})`,
        '',
      ].join('\n');
    git('switch', '-q', '-c', 'console-screen', head);
    try {
      const c1 = commit(
        {
          'apps/console/src/screens/Workspace.tsx': 'export const W = 1;\n',
          'docs/items/F-901.md': item('the workspace'),
          'docs/reviews/F-900.md': registerWith('docs/items/F-901.md (in part)'),
        },
        'a screen of the new app',
      );
      const full = runIn(fresh(), '--id', 'F-900', '--mode', 'final');
      assert.equal(full.code, 0, full.text);
      assert.match(
        full.prompt,
        /SCREEN OF THE NEW APP\. The register at [0-9a-f]{40} names the screen's item/,
      );
      assert.match(full.prompt, /^- docs\/items\/F-901\.md \(in part\)$/m);
      assert.match(full.prompt, /a named item unrelated to what changed/);
      assert.match(full.prompt, /"in part" when the whole scope of the "build it" is built/);
      assert.doesNotMatch(full.prompt, /part 5 \(the direction/);
      assert.doesNotMatch(full.prompt, /THE DESIGN RECORD CHANGED/);
      // A full review at c1, then only the item's scope changes.
      const dir = fresh();
      mkdirSync(join(dir, 'F-900'), { recursive: true });
      writeFileSync(
        join(dir, 'F-900', 'state.json'),
        JSON.stringify({
          rounds: [
            { round: '1', mode: 'final', base, reviewed: c1, status: 'completed', issues: 0 },
          ],
        }),
      );
      const same = runIn(dir, '--id', 'F-900', '--mode', 'rereview');
      assert.doesNotMatch(same.prompt, /THE DESIGN RECORD CHANGED/);
      commit({ 'docs/items/F-901.md': item('the workspace, without Save') }, 'scope narrowed');
      const moved = runIn(dir, '--id', 'F-900', '--mode', 'rereview');
      assert.equal(moved.code, 0, moved.text);
      assert.match(moved.prompt, /THE DESIGN RECORD CHANGED since [0-9a-f]{40}/);
      assert.match(moved.prompt, /^- apps\/console\/src\/screens\/Workspace\.tsx$/m);
      assert.match(moved.prompt, /"in part" when the whole scope is built/);
      assert.match(moved.prompt, /left unbuilt that no tracker item names, or "in part"/);
    } finally {
      git('checkout', '-q', '--', '.');
      git('switch', '-q', 'change');
    }
  });

  // The full review of a pull request that touches no screen says nothing of one.
  test('a pull request with no screen gets no screen scope', () => {
    const { prompt } = runIn(fresh(), '--id', 'F-900', '--mode', 'final');
    assert.doesNotMatch(prompt, /SCREEN/);
  });

  // F-318-D1-03: the file left out is the one the evidence check takes as the register.
  test('an ID that names another record under docs/reviews/ is refused', () => {
    for (const id of ['ACCEPTED', 'README', 'CARRIED'])
      for (const mode of ['checkpoint', 'final']) {
        const { code, text, prompt } = runIn(fresh(), '--id', id, '--mode', mode);
        assert.equal(code, 2, `${id}, ${mode}: ${text}`);
        assert.match(text, /is not a pull request's ID/);
        assert.equal(prompt, null);
      }
  });

  test('a pull request that changes another register is refused', () => {
    git('switch', '-q', '-c', 'two-registers', head);
    commit({ 'docs/reviews/F-901.md': '# Another register\n' }, 'a second register');
    try {
      for (const [dir, mode] of [
        [fresh(), 'checkpoint'],
        [privateDir, 'rereview'],
        [fresh(), 'final'],
      ]) {
        const { code, text, prompt } = runIn(dir, '--id', 'F-900', '--mode', mode);
        assert.equal(code, 2, `${mode}: ${text}`);
        assert.match(text, /changes another register \(docs\/reviews\/F-901\.md\)/);
        assert.equal(prompt, null);
      }
    } finally {
      git('switch', '-q', 'change');
    }
  });
});
