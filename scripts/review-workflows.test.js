// Structure of the merge workflows (F-150): node --test 'scripts/*.test.js'
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { RULE_PATHS } from './review-register.js';

const DIR = new URL('../.github/workflows/', import.meta.url);
const workflows = Object.fromEntries(
  readdirSync(DIR)
    .filter((name) => /\.ya?ml$/.test(name))
    // Line endings normalized: Windows checkouts have CRLF (F-150-R2-03).
    .map((name) => [name, readFileSync(new URL(name, DIR), 'utf8').replace(/\r\n/g, '\n')]),
);

describe('merge workflows', () => {
  // F-150-R1-01: a skipped job counts as passing for GitHub's required checks, so no workflow that
  // a pull_request event runs may carry a job named "Merge policy".
  test('only merge-policy.yml defines the Merge policy check, and only pull_request_target runs it', () => {
    const defining = Object.entries(workflows)
      .filter(([, text]) => /^\s*name:\s*['"]?Merge policy['"]?\s*$/m.test(text))
      .map(([name]) => name);
    assert.deepEqual(defining, ['merge-policy.yml']);
    const text = workflows['merge-policy.yml'];
    const on = /^on:\n((?:[ \t].*\n|\n)*)/m.exec(text)?.[1] ?? '';
    const events = [...on.matchAll(/^ {2}(\w+):/gm)].map((m) => m[1]);
    assert.deepEqual(events, ['pull_request_target']);
    // Data only: the pull request's code is checked out without credentials and never run.
    assert.doesNotMatch(text, /pnpm install|npm (ci|install)|persist-credentials: true/);
  });

  // F-151: the trusted gate is always protected main's current copy: never the pull request's fork
  // point (on #194 it predated the scripts; an older one means older, weaker rules), and never the
  // pull request's base branch, which may be an unprotected branch (F-151-D1-01).
  test('the trusted gate is checked out from the default branch, not the base commit or base branch', () => {
    const text = workflows['merge-policy.yml'];
    assert.doesNotMatch(text, /ref:[^\n]*pull_request\.base\.(sha|ref)/);
    assert.match(text, /ref:[^\n]*github\.event\.repository\.default_branch/);
  });

  test('the Merge policy runs again when a pull request is pointed at another base', () => {
    assert.match(workflows['merge-policy.yml'], /types:\s*\[[^\]]*\bedited\b[^\]]*\]/);
  });

  // F-151-D1-02, R1-01: a change of the rules withdraws automatic merging from the other open pull
  // requests before it merges (the Merge policy of the approved change), and again after it reaches
  // main (policy-refresh.yml), so a pass under the old rules cannot merge anything.
  test('a change of the merge rules turns automatic merging off on open pull requests, before and after', () => {
    const refresh = workflows['policy-refresh.yml'] ?? '';
    assert.match(refresh, /^on:\n {2}push:\n {4}branches: \[main\]/m);
    for (const path of RULE_PATHS) assert.ok(refresh.includes(`'${path}`), path);
    assert.match(refresh, /scripts\/review-withdraw-auto\.sh/);
    assert.match(workflows['merge-policy.yml'], /rulesChanged[\s\S]*review-withdraw-auto\.sh/);
  });

  // F-152: GitHub refuses to turn automatic merging off without contents: write
  // ("Resource not accessible by integration (disablePullRequestAutoMerge)"). Granted to the two
  // jobs that turn it off, never to a whole workflow.
  test('the jobs that turn automatic merging off may do so, and no workflow-wide write', () => {
    const jobPermissions = (text, job) => {
      const start = text.indexOf(`\n  ${job}:\n`);
      assert.ok(start >= 0, job);
      const rest = text.slice(start + 1);
      const end = rest.slice(1).search(/\n {2}\S/);
      const block = end < 0 ? rest : rest.slice(0, end + 2);
      const lines = /\n {4}permissions:\n((?: {6}.*\n)+)/.exec(block)?.[1] ?? '';
      return Object.fromEntries(
        [...lines.matchAll(/^ {6}([\w-]+): (\w+)/gm)].map((m) => [m[1], m[2]]),
      );
    };
    assert.deepEqual(jobPermissions(workflows['policy-refresh.yml'], 'refresh'), {
      contents: 'write',
      'pull-requests': 'write',
      issues: 'write',
    });
    const policy = jobPermissions(workflows['merge-policy.yml'], 'policy');
    assert.equal(policy.contents, 'write');
    assert.equal(policy['pull-requests'], 'write');
    for (const [name, text] of Object.entries(workflows)) {
      const top = /^permissions:\n((?: {2}.*\n)+)/m.exec(text)?.[1] ?? '';
      assert.doesNotMatch(top, /write/, `${name}: workflow-wide permissions stay read-only`);
    }
  });

  // F-152: two workflows per ordinary push (CI and Merge policy). The gate's tests run in CI, and no
  // other workflow runs on pull_request_target (which acts with the base repository's token).
  test('CI runs the merge gate tests, and only the Merge policy runs on pull_request_target', () => {
    assert.match(workflows['ci.yml'], /run: node --test 'scripts\/\*\.test\.js'/);
    const target = Object.entries(workflows)
      .filter(([, text]) => /^ {2}pull_request_target:/m.test(text))
      .map(([name]) => name);
    assert.deepEqual(target, ['merge-policy.yml']);
  });

  // F-156: GitHub saved the owner's line on #208 as a review, which does not count. The waiting
  // message gives the exact command, which always posts an ordinary comment.
  test('the waiting message gives the exact command that posts the approval line as a comment', () => {
    const text = workflows['merge-policy.yml'];
    assert.match(text, /gh pr comment \$PR --repo \$REPO --body \\"\$line\\"/);
    assert.match(text, /does not count/);
    assert.match(text, /add the label \*\*owner-approved-merge\*\*/);
  });

  // F-151-R1-02: every open pull request, not only the first page of 30.
  test('the withdrawal reads every page of open pull requests', () => {
    const script = readFileSync(new URL('review-withdraw-auto.sh', import.meta.url), 'utf8');
    assert.match(
      script,
      /gh api --paginate "repos\/\$repo\/pulls\?state=open&base=main&per_page=100"/,
    );
    assert.match(script, /auto_merge != null/);
    assert.match(script, /--disable-auto/);
  });

  // F-316: pr/ keeps no credentials (it holds a pull request's files as data), and a private
  // repository refuses a fetch without them: the check stopped there on every pull request.
  test('the Merge policy and the scripts it runs use no git command that reaches the network', () => {
    const network = /\bgit\b[^\n]*\b(fetch|pull|clone|ls-remote|push|submodule)\b/;
    const code = workflows['merge-policy.yml']
      .split('\n')
      .filter((line) => !/^\s*#/.test(line))
      .join('\n');
    assert.doesNotMatch(code, network);
    for (const name of [
      'review-gate.js',
      'review-register.js',
      'review-approval.js',
      'review-withdraw-auto.sh',
    ]) {
      const script = readFileSync(new URL(name, import.meta.url), 'utf8')
        .split('\n')
        .filter((line) => !/^\s*(\/\/|#|\*)/.test(line))
        .join('\n');
      assert.doesNotMatch(script, network, name);
      // As an argument of its own, wherever it stands in the list (git(['fetch', …])).
      assert.doesNotMatch(script, /['"](fetch|pull|clone|ls-remote|push|submodule)['"]/, name);
    }
  });

  // F-316: the base is read from what the checkout of pr/ fetched, so that checkout must fetch every
  // branch whole, and still keep no credentials.
  test("the pull request's checkout fetches every branch whole and keeps no credentials", () => {
    const text = workflows['merge-policy.yml'];
    const checkout = /- uses: actions\/checkout@v\d+\n {8}with:\n((?: {10}.*\n)+)/g;
    const pr = [...text.matchAll(checkout)]
      .map((m) => m[1])
      .filter((w) => /^ {10}path: pr$/m.test(w));
    assert.equal(pr.length, 1);
    // Whole, active lines only: a commented-out setting is no setting (F-316-R5-01).
    assert.match(pr[0], /^ {10}fetch-depth: 0$/m);
    assert.match(pr[0], /^ {10}persist-credentials: false$/m);
    assert.match(
      text,
      /^ {10}if ! base=\$\(git show-ref --verify --hash "refs\/remotes\/origin\/\$BASE_REF"\) \|\|$/m,
    );
  });

  // F-316, F-316-D1-01, D1-02: the step's own lines, run in a checkout made the way actions/checkout
  // makes pr/, with the remote out of reach. They must give the base branch's tip exactly, and fail
  // when that branch is not there, whatever else the checkout holds under a similar name.
  test('the step finds the base tip with no network, and fails closed when the branch is missing', (t) => {
    if (spawnSync('bash', ['-c', 'exit 0']).status !== 0) return t.skip('bash is not installed');
    const step =
      /- name: Decide whether this pull request may merge\n[\s\S]*?\n {8}run: \|\n((?: {10}.*\n|\n)+)/;
    const lines = (step.exec(workflows['merge-policy.yml'])?.[1] ?? '').split('\n');
    const end = lines.findIndex((line) => /^\s*echo "Rules:/.test(line));
    assert.ok(end > 0, 'the lines before the "Rules:" line');
    const script = `${lines
      .slice(0, end)
      .map((line) => line.slice(10))
      .join('\n')}\nprintf '%s' "$base"\n`;

    const root = mkdtempSync(join(tmpdir(), 'merge-policy-'));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const env = {
      ...process.env,
      GIT_CONFIG_GLOBAL: join(root, 'no-config'),
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_TERMINAL_PROMPT: '0',
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.invalid',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.invalid',
    };
    const git = (cwd, ...args) => {
      const run = spawnSync('git', args, { cwd, env, encoding: 'utf8' });
      assert.equal(run.status, 0, `git ${args.join(' ')}: ${run.stderr}`);
      return run.stdout.trim();
    };
    // A made-up remote: main, a pull request's branch one commit ahead, and a tag on the pull
    // request's head whose name looks like the remote-tracking ref of a branch that does not exist.
    const remote = join(root, 'remote');
    git(root, 'init', '--quiet', '--initial-branch=main', remote);
    git(remote, 'commit', '--quiet', '--allow-empty', '-m', 'base');
    const baseTip = git(remote, 'rev-parse', 'HEAD');
    git(remote, 'checkout', '--quiet', '-b', 'change');
    git(remote, 'commit', '--quiet', '--allow-empty', '-m', 'change');
    const head = git(remote, 'rev-parse', 'HEAD');
    assert.notEqual(head, baseTip);
    git(remote, 'tag', 'refs/remotes/origin/gone', head);
    // pr/, as actions/checkout makes it with fetch-depth: 0 (the fetch line of its log).
    const pr = join(root, 'pr');
    git(root, 'init', '--quiet', pr);
    git(pr, 'remote', 'add', 'origin', remote);
    git(
      pr,
      ...['fetch', '--quiet', '--no-tags', '--prune', '--no-recurse-submodules', 'origin'],
      ...['+refs/heads/*:refs/remotes/origin/*', '+refs/tags/*:refs/tags/*'],
    );
    git(pr, 'checkout', '--quiet', '--force', head);
    git(pr, 'remote', 'set-url', 'origin', join(root, 'out-of-reach'));

    const decide = (baseRef) =>
      spawnSync('bash', ['-e', '-c', script], {
        cwd: pr,
        env: { ...env, BASE_REF: baseRef },
        encoding: 'utf8',
      });
    const found = decide('main');
    assert.equal(found.status, 0, found.stderr);
    assert.equal(found.stdout, baseTip);
    for (const missing of ['gone', 'tags/refs/remotes/origin/gone', '']) {
      const refused = decide(missing);
      assert.notEqual(refused.status, 0, `base "${missing}" must be refused`);
      assert.doesNotMatch(refused.stdout, /[0-9a-f]{40}/, `base "${missing}" gave a commit`);
    }
  });
});
