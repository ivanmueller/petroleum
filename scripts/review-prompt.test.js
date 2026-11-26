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
  /** Runs the runner with --dry-run; returns its exit code, what it printed and the prompt. */
  const run = (...args) => {
    const out = spawnSync('node', [RUNNER, ...args, '--dry-run'], {
      cwd: repo,
      encoding: 'utf8',
      env: { ...process.env, PETROLEUM_REVIEW_PRIVATE_DIR: privateDir },
    });
    const file = /^Prompt: (.+)$/m.exec(out.stdout)?.[1];
    return {
      code: out.status,
      text: out.stdout + out.stderr,
      prompt: file ? readFileSync(file, 'utf8') : null,
    };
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

  for (const mode of ['checkpoint', 'rereview', 'final'])
    test(`a ${mode} review reads every changed file but the pull request's own register`, () => {
      const { code, text, prompt } = run('--id', 'F-900', '--mode', mode);
      assert.equal(code, 0, text);
      const commands = diffCommands(prompt);
      // The round's own diff and the diff from the merge base that "pre-existing" is judged by.
      assert.equal(commands.length, 2, commands.join('\n'));
      // A checkpoint and a re-review start where the last round stopped; a final at the merge base.
      const from = mode === 'final' ? base : first;
      assert.equal(commands[0], `git diff ${from} ${head} -- . ':(exclude)docs/reviews/F-900.md'`);
      assert.equal(commands[1], `git diff ${base} ${head} -- . ':(exclude)docs/reviews/F-900.md'`);
      // No diff anywhere in the prompt without the exclusion, in backticks or not.
      assert.equal(prompt.split('git diff ').length - 1, 2);
      for (const command of commands) {
        const files = filesOf(command);
        assert.ok(!files.includes('docs/reviews/F-900.md'), files.join(', '));
        for (const path of ['src/a.js', 'docs/reviews/ACCEPTED.md', 'docs/reviews/README.md'])
          assert.ok(files.includes(path), `${path} missing from: ${files.join(', ')}`);
      }
      assert.match(prompt, /docs\/reviews\/F-900\.md is the author's record of this review/);
      assert.match(prompt, /the other files under docs\/reviews\/ included/);
      // The reading budget lets a changed review document be read (F-318-D1-02).
      assert.match(prompt, /a file among these that the diff under\s+review changes is part of/);
      assert.doesNotMatch(prompt, /Open no documents\./);
    });

  test('a final review approves by the same rule as the others, with a rule for grading', () => {
    const { prompt } = run('--id', 'F-900', '--mode', 'final');
    assert.doesNotMatch(prompt, /every finding you report \(any severity\)/);
    assert.match(prompt, /A P3 does not stop this merge\. Grade by consequence/);
    assert.doesNotMatch(prompt, /a final review and an audit state their own/);
    assert.match(
      prompt,
      /verdict is "approve" only when there are no P1 or P2 findings\s+with pre_existing false/,
    );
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
  });

  // F-318-D1-03: the file left out is the one the evidence check takes as the register.
  test('an ID that names another record under docs/reviews/ is refused', () => {
    for (const id of ['ACCEPTED', 'README', 'CARRIED'])
      for (const mode of ['checkpoint', 'final']) {
        const { code, text, prompt } = run('--id', id, '--mode', mode);
        assert.equal(code, 2, `${id}, ${mode}: ${text}`);
        assert.match(text, /is not a pull request's ID/);
        assert.equal(prompt, null);
      }
  });

  test('a pull request that changes another register is refused', () => {
    git('switch', '-q', '-c', 'two-registers', head);
    commit({ 'docs/reviews/F-901.md': '# Another register\n' }, 'a second register');
    try {
      for (const mode of ['checkpoint', 'rereview', 'final']) {
        const { code, text, prompt } = run('--id', 'F-900', '--mode', mode);
        assert.equal(code, 2, `${mode}: ${text}`);
        assert.match(text, /changes another register \(docs\/reviews\/F-901\.md\)/);
        assert.equal(prompt, null);
      }
    } finally {
      git('switch', '-q', 'change');
    }
  });
});
