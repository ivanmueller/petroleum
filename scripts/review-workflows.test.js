// Structure of the merge workflows (F-150): node --test 'scripts/*.test.js'
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, X509Certificate } from 'node:crypto';
import { chmodSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { Buffer } from 'node:buffer';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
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

  // F-437-D1-01: the repository is public, so a fork's pull request could bring a review register of
  // its own making. The first step fails the check for any branch not in this repository, before the
  // pull request is checked out or anything of it is read.
  test('the Merge policy fails first for a pull request from another repository', (t) => {
    const text = workflows['merge-policy.yml'];
    const steps = /^ {4}steps:\n([\s\S]*)/m.exec(text)?.[1] ?? '';
    const first = /^ {6}- name: (.*)\n((?: {8}.*\n)*)/m.exec(steps);
    assert.equal(first?.[1], 'Only a branch of this repository');
    assert.doesNotMatch(first?.[2] ?? '', /^ {8}if:/m);
    const script = (first?.[2] ?? '')
      .replace(/^ {8}run: \|\n/, '')
      .split('\n')
      .map((line) => line.replace(/^ {10}/, ''))
      .join('\n');
    // The structure above is checked everywhere; the script is run where bash is (F-437-1-R1-01).
    if (spawnSync('bash', ['-c', 'exit 0']).status !== 0) return t.skip('bash is not installed');
    // F-437-R1-01: a fork's pull request is also closed, so a check its own approved run reports
    // cannot help it merge. gh is a stand-in that records its arguments.
    const bin = mkdtempSync(join(tmpdir(), 'fork-guard-'));
    const calls = join(bin, 'calls');
    writeFileSync(join(bin, 'gh'), `#!/bin/sh\necho "$*" >> "${calls}"\nexit "\${GH_EXIT:-0}"\n`);
    chmodSync(join(bin, 'gh'), 0o755);
    const run = (headRepo, ghExit = '0') => {
      writeFileSync(calls, '');
      const result = spawnSync('bash', ['-e', '-c', script], {
        env: {
          PATH: `${bin}:${process.env.PATH}`,
          REPO: 'o/r',
          PR: '7',
          HEAD_REPO: headRepo,
          GH_EXIT: ghExit,
        },
        encoding: 'utf8',
      });
      return { ...result, calls: readFileSync(calls, 'utf8') };
    };
    try {
      const fork = run('someone/r');
      assert.equal(fork.status, 1);
      assert.match(fork.stdout, /::error::.*someone\/r/);
      assert.equal(fork.calls, 'api -X PATCH repos/o/r/pulls/7 -f state=closed\n');
      const unclosable = run('someone/r', '1');
      assert.equal(unclosable.status, 1);
      assert.match(unclosable.stdout, /could not be closed/);
      const own = run('o/r');
      assert.equal(own.status, 0);
      assert.equal(own.calls, '');
      assert.equal(run('').status, 1);
    } finally {
      rmSync(bin, { recursive: true, force: true });
    }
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

  // F-337: the label alone approves. The waiting message names the commit and the label, and the
  // approval is read from this workflow's own runs on the head branch and the timeline, not comments.
  test('the waiting message names the commit and the label; no comment is read', () => {
    const text = workflows['merge-policy.yml'];
    assert.match(text, /To approve exactly commit \\`\$\{HEAD_SHA:0:12\}\\`/);
    assert.match(text, /Add the label \*\*owner-approved-merge\*\* yourself/);
    assert.match(text, /through an app \(Claude included\) or by anyone else does not count/);
    assert.doesNotMatch(text, /issues\/\$PR\/comments|approve-merge/);
    assert.match(text, /actions\/workflows\/merge-policy\.yml\/runs/);
    assert.match(text, /-f branch="\$HEAD_REF"/);
    assert.match(text, /if \[ "\$HEAD_REPO" = "\$REPO" \]; then/);
  });

  // F-337-D1-01: a label that cannot be taken off after a push fails the check.
  test('the removal of the label after a push is not ignored when it fails', () => {
    const step =
      /- name: A push withdraws the owner's approval label\n {8}if: github\.event\.action == 'synchronize'\n {8}run: \|\n((?: {10}.*\n)+)/.exec(
        workflows['merge-policy.yml'],
      )?.[1];
    assert.ok(step);
    assert.doesNotMatch(step, /\|\| true|continue-on-error/);
    assert.match(
      step,
      /gh api -X DELETE "repos\/\$REPO\/issues\/\$PR\/labels\/owner-approved-merge"/,
    );
  });

  // F-376: the label that allows a round beyond the limit is read from GitHub's records by main's
  // copy of the approval script, never from the event; the gate is told only on a yes.
  test("the extra-round label is read from GitHub's records, and no label of the event is read", () => {
    const text = workflows['merge-policy.yml'];
    const code = text
      .split('\n')
      .filter((line) => !/^\s*#/.test(line))
      .join('\n');
    assert.doesNotMatch(code, /github\.event\.pull_request\.labels|--labels|\bLABELS\b/);
    assert.match(
      code,
      /gh api "repos\/\$REPO\/issues\/\$PR\/labels" --jq '\[\.\[\] \| select\(\.name == "owner-approved-extra-review-round"\)\] \| length'/,
    );
    assert.match(code, /extraRoundLabelPresent: \(\$extra > 0\)/);
    assert.match(
      code,
      /extra=\$\(node gate\/scripts\/review-approval\.js "\$RUNNER_TEMP\/approval\.json" extra-round\)/,
    );
    assert.match(code, /^ {10}extra=no$/m);
    assert.match(code, /EXTRA_ROUND: \$\{\{ steps\.approval\.outputs\.extra_round \}\}/);
    assert.match(
      code,
      /if \[ "\$EXTRA_ROUND" = yes \]; then approval\+=\(--owner-approved-extra-round\); fi/,
    );
    // A push takes off the merge approval only: the leave for a round stays until the owner removes it.
    assert.doesNotMatch(code, /DELETE[^\n]*owner-approved-extra-review-round/);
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

// F-327: CI is two jobs side by side and `check`, the one check GitHub requires for main. GitHub
// counts a skipped required check as passing, and a job is skipped when one it needs fails, so the
// `check` job must always run and must fail unless every other job ended in exactly `success`.
describe('the CI workflow', () => {
  const ci = workflows['ci.yml'];
  const jobsText = ci.slice(ci.indexOf('\njobs:\n') + '\njobs:\n'.length);
  // Job ids are the keys indented by two spaces under `jobs:` (the last top-level key of the file).
  const ids = [...jobsText.matchAll(/^ {2}([\w-]+):[ \t]*$/gm)].map((m) => m[1]);
  const job = (id) => {
    const start = jobsText.search(new RegExp(`^ {2}${id}:[ \\t]*$`, 'm'));
    assert.ok(start >= 0, id);
    const rest = jobsText.slice(start);
    const end = rest.slice(1).search(/^ {2}[\w#-]/m);
    return end < 0 ? rest : rest.slice(0, end + 1);
  };
  const others = ids.filter((id) => id !== 'check');
  const count = (text, part) => text.split(part).length - 1;

  test('`jobs:` is the last top-level key, and the jobs are code, database and check', () => {
    assert.doesNotMatch(jobsText, /^\S/m, 'nothing but jobs after `jobs:`');
    assert.deepEqual(ids, ['code', 'database', 'check']);
  });

  test('`check` always runs, needs every other job, and keeps its name', () => {
    const check = job('check');
    assert.match(check, /^ {4}if: always\(\)$/m);
    assert.equal(count(check, '\n    if:'), 1);
    const needs = /^ {4}needs: \[([^\]]*)\]$/m.exec(check)?.[1].split(/,\s*/) ?? [];
    assert.deepEqual(needs, others);
    assert.doesNotMatch(check, /^ {4}name:/m, 'a name would rename the required check');
    assert.doesNotMatch(check, /continue-on-error|uses:/);
    assert.equal(count(check, '\n      - '), 1, 'one step');
    // F-327-R1-01: the one `if` of the job is its own `always()`; a condition on the step would
    // let the comparison be skipped and leave `check` green.
    assert.equal(count(check, 'if:'), 1, 'the step is not conditional');
    // Text cannot list every spelling YAML allows (a quoted 'if' key is the same key to GitHub), so
    // the job is also held to its exact lines, comments and blank lines aside: any other change to
    // it fails here and is looked at.
    const lines = check.split('\n').filter((line) => line.trim() && !/^\s*#/.test(line));
    assert.deepEqual(lines, [
      '  check:',
      '    if: always()',
      '    needs: [code, database]',
      '    runs-on: ubuntu-latest',
      '    timeout-minutes: 5',
      '    steps:',
      '      - name: Both jobs passed',
      '        env:',
      '          CODE: ${{ needs.code.result }}',
      '          DATABASE: ${{ needs.database.result }}',
      '        run: |',
      '          echo "code: $CODE, database: $DATABASE"',
      '          [ "$CODE" = success ] && [ "$DATABASE" = success ]',
    ]);
  });

  // The step's own script, run as GitHub runs it (bash -e), with each job's result in turn.
  test('`check` passes only when every job it needs ended in success', (t) => {
    const check = job('check');
    const envLines = /^ {8}env:\n((?: {10}.*\n)+)/m.exec(check)?.[1] ?? '';
    const env = Object.fromEntries(
      [...envLines.matchAll(/^ {10}(\w+): (.*)$/gm)].map((m) => [m[1], m[2]]),
    );
    // F-327-D1-01: each variable is bound to its own job's result, none to another's.
    assert.deepEqual(
      env,
      Object.fromEntries(others.map((id) => [id.toUpperCase(), `\${{ needs.${id}.result }}`])),
    );
    const script = /^ {8}run: \|\n((?: {10}.*\n?)+)/m.exec(check)?.[1].replace(/^ {10}/gm, '');
    assert.ok(script, 'the step has a script');
    assert.doesNotMatch(script, /\$\{\{/, 'results reach the script through env only');
    // F-327-R1-02: the structure above is checked everywhere; the script is run where bash is.
    if (spawnSync('bash', ['-c', 'exit 0']).status !== 0) return t.skip('bash is not installed');
    const run = (results) =>
      spawnSync('bash', ['-e', '-c', script], {
        env: { PATH: process.env.PATH, ...results },
        encoding: 'utf8',
      }).status;
    const all = Object.fromEntries(Object.keys(env).map((name) => [name, 'success']));
    assert.equal(run(all), 0);
    for (const name of Object.keys(env)) {
      for (const result of ['failure', 'cancelled', 'skipped', '', 'success ']) {
        assert.notEqual(run({ ...all, [name]: result }), 0, `${name}=${result}`);
      }
      const rest = Object.fromEntries(Object.entries(all).filter(([key]) => key !== name));
      assert.notEqual(run(rest), 0, `${name} unset`);
    }
  });

  test('no other job, and no other workflow, reports a check named `check`', () => {
    for (const [name, text] of Object.entries(workflows)) {
      assert.doesNotMatch(text, /^\s*name:\s*['"]?check['"]?\s*$/m, name);
      if (name !== 'ci.yml') assert.doesNotMatch(text, /^ {2}check:\s*$/m, name);
    }
    assert.equal(count(ci, '\n  check:\n'), 1);
  });

  test('every command CI ran in one job still runs, once, unconditionally', () => {
    const inJob = {
      code: [
        'run: pnpm install --frozen-lockfile\n',
        'run: pnpm format:check\n',
        'run: pnpm lint\n',
        'run: pnpm typecheck\n',
        'run: pnpm test\n',
        "run: node --test 'scripts/*.test.js'",
      ],
      database: [
        'run: sudo sysctl -w net.ipv4.ip_local_reserved_ports=54320-54329',
        'run: pnpm install --frozen-lockfile\n',
        'supabase --workdir petroleum start ',
        'run: pnpm build\n',
        'run: supabase --workdir petroleum test db\n',
        'run: node --test scripts/review-migration-lock.db-test.js\n',
        'run: node --test scripts/frac-loader.db-test.js\n',
        'run: node --test scripts/land-sales-loader.db-test.js\n',
        'alter role app_api with login',
        'run: pnpm --filter @grain/api test:db\n',
        'run: pnpm --filter @grain/e2e exec playwright install --with-deps chromium',
        'run: pnpm --filter @grain/e2e e2e\n',
      ],
    };
    // A whole line each (the "\n"), so `pnpm test` is not counted inside a longer command.
    for (const [id, commands] of Object.entries(inJob)) {
      const text = job(id);
      for (const command of commands) {
        assert.equal(count(text, command), 1, `${id}: ${command}`);
      }
      assert.doesNotMatch(text, /^\s*(- )?if:/m, `${id}: no step or job is conditional`);
      assert.doesNotMatch(text, /continue-on-error/, id);
      // In order: what must come first does (the ports before any download; the pgTAP tests before
      // the API roles get logins; the build after the app's build-time variables are set).
      const at = commands.map((command) => text.indexOf(command));
      assert.deepEqual(
        at,
        [...at].sort((a, b) => a - b),
        `${id}: order`,
      );
    }
    const database = job('database');
    assert.match(database, /^ {4}steps:\n(?: {6}#.*\n)* {6}- name: Keep Supabase's ports/m);
    assert.ok(
      database.indexOf('name: Point the app at local Supabase') <
        database.indexOf('run: pnpm build\n'),
    );
    assert.doesNotMatch(job('code'), /supabase/i);
  });
});

// F-323: a migration and a load kept apart (scripts/review-migration-lock.js).
describe('the Deploy workflow applies migrations only through the lock check', () => {
  const deploy = workflows['deploy.yml'];
  const step =
    /^ {6}- name: Apply database migrations\n((?: {8,}.*\n|\n)+)/m.exec(deploy)?.[1] ?? '';
  const script = /^ {8}run: \|\n((?: {10}.*\n|\n)+)/m.exec(step)?.[1].replace(/^ {10}/gm, '') ?? '';

  test('one `db push` in the workflow, after the check, and the variable comes from the repository', () => {
    const pushes = deploy.split('\n').filter((line) => /supabase .*db push/.test(line));
    assert.equal(pushes.length, 1);
    assert.ok(script.includes(pushes[0].trim()), 'the one push is in this step');
    const check = script.indexOf('node scripts/review-migration-lock.js deploy-check');
    assert.ok(check >= 0 && check < script.indexOf('db push'));
    assert.match(step, /^ {10}PETROLEUM_LOADS: \$\{\{ vars\.PETROLEUM_LOADS \}\}$/m);
    assert.doesNotMatch(step, /^\s*(- )?if:|continue-on-error/m);
    assert.doesNotMatch(script, /\$\{\{/, 'values reach the script through env only');
    // Every workflow here is listed: the four of the process, the seven loaders switched on at
    // the switch-over (F-329-3), Petrinex (F-331-2), prices (F-332-2), frac (F-333-2), land sales
    // (F-334-2) and roads and well pads (F-557-5), each of which takes the lock
    // (scripts/review-migration-lock.test.js holds that for every load-*.yml in this folder).
    assert.deepEqual(
      Object.keys(workflows).sort(),
      [
        'ci.yml',
        'deploy.yml',
        'load-facilities.yml',
        'load-formation-layers.yml',
        'load-frac.yml',
        'load-geology.yml',
        'load-ground.yml',
        'load-land-sales.yml',
        'load-land.yml',
        'load-licences.yml',
        'load-petrinex.yml',
        'load-pipelines.yml',
        'load-prices.yml',
        'load-st37.yml',
        'merge-policy.yml',
        'policy-refresh.yml',
      ],
      'a new workflow that writes to the database must take the lock (docs/AI_WORKFLOW.md §11.6)',
    );
  });

  // The step's own script, with stand-ins for psql and supabase, from the repository's folder.
  test('the step pushes only when the applied versions were read and the check passed', (t) => {
    if (spawnSync('bash', ['-c', 'exit 0']).status !== 0) return t.skip('bash is not installed');
    const root = fileURLToPath(new URL('..', import.meta.url));
    const versions = readdirSync(join(root, 'petroleum/supabase/migrations'))
      .filter((name) => name.endsWith('.sql'))
      .map((name) => name.split('_')[0]);
    const run = ({ psql, loads = '', url }) => {
      const bin = mkdtempSync(join(tmpdir(), 'deploy-step-'));
      try {
        const log = join(bin, 'pushed');
        writeFileSync(join(bin, 'psql'), `#!/bin/sh\n${psql}\n`);
        writeFileSync(join(bin, 'supabase'), `#!/bin/sh\necho "$@" >> "${log}"\n`);
        for (const name of ['psql', 'supabase']) chmodSync(join(bin, name), 0o755);
        const result = spawnSync('bash', ['-e', '-c', script], {
          cwd: root,
          encoding: 'utf8',
          env: {
            PATH: `${bin}:${dirname(process.execPath)}:${process.env.PATH}`,
            PETROLEUM_STAGING_DB_URL:
              url ?? 'postgresql://postgres:pw@db.ubgyatbzjctsgzcsvwgc.supabase.co:5432/postgres',
            PETROLEUM_LOADS: loads,
          },
        });
        let pushed = '';
        try {
          pushed = readFileSync(log, 'utf8');
        } catch {
          // No push was made.
        }
        return { status: result.status, out: result.stdout + result.stderr, pushed };
      } finally {
        rmSync(bin, { recursive: true, force: true });
      }
    };
    const all = `printf '%s\\n' ${versions.join(' ')}`;
    const upToDate = run({ psql: all });
    assert.equal(upToDate.status, 0, upToDate.out);
    assert.match(upToDate.out, /No migration is pending/);
    assert.match(upToDate.pushed, /db push/);
    assert.doesNotMatch(upToDate.out, /postgres:pw@/, 'the address is never printed');
    // One applied version missing: an old migration is pending, without the header.
    const behind = run({ psql: `printf '%s\\n' ${versions.slice(1).join(' ')}`, loads: 'locked' });
    assert.notEqual(behind.status, 0);
    assert.match(behind.out, /::error::Pending without the lock header/);
    assert.equal(behind.pushed, '');
    // The versions could not be read.
    const unread = run({ psql: 'echo "ERROR: no such relation" >&2; exit 1', loads: 'locked' });
    assert.notEqual(unread.status, 0);
    assert.match(unread.out, /could not be read; nothing was applied/);
    assert.equal(unread.pushed, '');
    // Another database's address.
    const other = run({
      psql: all,
      url: 'postgresql://postgres:pw@db.other.supabase.co:5432/postgres',
    });
    assert.notEqual(other.status, 0);
    assert.equal(other.pushed, '');
  });
});

// F-329: the loader workflows, switched off or on, reach this platform's own database and no
// other. They measured the other platform's database for a shared size guard; the guard each
// loader prints now measures this database alone (the size handed to it is 0).
describe('the loader workflows reach this database only', () => {
  const read = (folder) => {
    const dir = fileURLToPath(new URL(`../.github/${folder}/`, import.meta.url));
    return readdirSync(dir)
      .filter((name) => /^load-.*\.ya?ml$/.test(name))
      .map((name) => [name, readFileSync(join(dir, name), 'utf8').replace(/\r\n/g, '\n')]);
  };
  const loaders = [...read('workflows-off'), ...read('workflows')];

  test('there are twelve', () => {
    assert.equal(loaders.length, 12);
  });

  test('the only secret is this database, and no repository variable is read', () => {
    for (const [name, text] of loaders) {
      const named = [...text.matchAll(/\b(secrets|vars)\s*(\.\s*[A-Za-z0-9_-]+|\[[^\]]*\])?/g)].map(
        (match) => match[0],
      );
      assert.ok(named.length > 0, name);
      assert.deepEqual(
        [...new Set(named)],
        ['secrets.PETROLEUM_STAGING_DB_URL'],
        `${name}: ${named.join(', ')}`,
      );
    }
  });

  // F-329-3, F-331-2, F-332-2, F-333-2, F-334-2, F-557-5: all twelve loaders are switched on. What starts each loader is held
  // here: a person, from the Actions tab, and for four of them a schedule; never a push or a pull
  // request. Of the four with a schedule: prices since F-332-6, after their runs 3 and 4 were
  // reconciled (F-332-2-D1-01); frac since F-333-3, after its run 2 was checked and reconciled.
  test('each is started by hand, four also on a schedule, and by nothing else', () => {
    const SCHEDULES = {
      'load-licences.yml': ['30 13 * * *'],
      'load-petrinex.yml': ['20 16 10 * *'],
      'load-prices.yml': ['30 15 1,16 * *'],
      'load-frac.yml': ['10 6 20 * *'],
    };
    for (const [name, text] of loaders) {
      const code = text
        .split('\n')
        .filter((line) => !/^\s*#/.test(line))
        .join('\n');
      // One `on:` block, holding only keys this test knows.
      const blocks = code.match(/^on:\n((?: +.*\n|\n)+)/gm) ?? [];
      assert.equal(blocks.length, 1, name);
      assert.equal(code.split(/^on\b/m).length - 1, 1, name);
      const events = [...blocks[0].matchAll(/^ {2}([A-Za-z_]+):/gm)].map((match) => match[1]);
      const crons = [...blocks[0].matchAll(/^ {4}- cron: '([^']*)'$/gm)].map((match) => match[1]);
      const expected = SCHEDULES[name] ?? [];
      assert.deepEqual(
        events.sort(),
        expected.length ? ['schedule', 'workflow_dispatch'] : ['workflow_dispatch'],
        name,
      );
      assert.deepEqual(crons, expected, name);
      assert.equal(code.split(/\bcron\b/).length - 1, expected.length, name);
      // It may read the repository and nothing more, runs in the environment that holds the
      // secret, and a second run waits for the first instead of stopping it.
      assert.match(code, /^permissions:\n {2}contents: read\n\n/m, name);
      assert.equal(code.split(/^\s*permissions:/m).length - 1, 1, name);
      assert.equal(code.split(/^ {4}environment: staging$/m).length - 1, 1, name);
      assert.equal(code.split(/^\s*environment:/m).length - 1, 1, name);
      assert.match(
        code,
        new RegExp(
          `^concurrency:\\n {2}group: ${name.replace(/\.yml$/, '')}\\n {2}cancel-in-progress: false\\n`,
          'm',
        ),
        name,
      );
    }
  });

  // Codex's design review of F-329-3 (D1-01 to D1-03): a Petrinex load drops stored months when
  // the year turns, a price load can replace a complete set with a partial one, and a frac load
  // stores missing water as zero. Its full review (R1-01): a land sales load takes a results file
  // the site no longer has as a sale with no results. Those four stayed off until F-331, F-332,
  // F-333 and F-334 fix them; Petrinex is on since F-331-2, prices since F-332-2, frac since F-333-2
  // (after F-333 and F-333-4), on a schedule since F-333-3, land sales since F-334-2 (after F-334),
  // by hand only.
  test('all twelve are in the folder GitHub runs; none is held off', () => {
    assert.deepEqual(read('workflows-off'), []);
    assert.equal(read('workflows').length, 12);
    // So the only loaders GitHub starts by itself are the licence lists, Petrinex, prices and frac.
    const scheduled = read('workflows')
      .filter(([, text]) => /^ {2}schedule:/m.test(text))
      .map(([name]) => name);
    assert.deepEqual(scheduled, [
      'load-frac.yml',
      'load-licences.yml',
      'load-petrinex.yml',
      'load-prices.yml',
    ]);
  });

  test('nothing of the other platform is named', () => {
    for (const [name, text] of loaders) {
      assert.doesNotMatch(text, /SUPABASE_STAGING_DB_URL/, name);
      assert.doesNotMatch(text, /grain/i, name);
    }
  });

  // F-329-3-R1-02: what PostgreSQL says when it refuses a row can quote the row (DETAIL: Failing
  // row contains …; CONTEXT: COPY …, line n: "…"), and psql prints it into the Actions log. With
  // VERBOSITY=sqlstate psql prints the severity and the five-character code only, and still fails.
  // Tried against PostgreSQL 16 with made-up rows (a check constraint, a day outside its month, a
  // raised exception): nothing of the row or the message is printed, the exit status is kept.
  test('every psql call is given this database, by its one variable, and prints no error text', () => {
    for (const [name, text] of loaders) {
      const calls = text.split('\n').filter((line) => /\bpsql\b/.test(line) && !/^\s*#/.test(line));
      assert.ok(calls.length > 0, name);
      for (const line of calls) {
        assert.equal(line.split(/\bpsql\b/).length - 1, 1, `${name}: ${line.trim()}`);
        assert.match(
          line,
          /\bpsql "\$PETROLEUM_STAGING_DB_URL" -v VERBOSITY=sqlstate /,
          `${name}: ${line.trim()}`,
        );
      }
      // Set once per call, on the command line, and never changed: not by a later -v, and not by
      // a \set in the workflow.
      assert.equal(
        text.split('VERBOSITY').length - 1,
        calls.length,
        `${name}: VERBOSITY named outside a psql call`,
      );
      // The variable is set from the secret and nowhere else.
      for (const line of text.split('\n').filter((l) => /PETROLEUM_STAGING_DB_URL\s*[:=]/.test(l)))
        assert.equal(
          line.trim(),
          'PETROLEUM_STAGING_DB_URL: ${{ secrets.PETROLEUM_STAGING_DB_URL }}',
          `${name}: ${line.trim()}`,
        );
    }
  });
});

// F-361 (from F-333-2-R1-04): every workflow given the database's login verifies the server it
// reaches against Supabase's root certificate, by chain and by name, before anything connects; the
// trust file is exactly the one pinned, whole (F-361-D1-01). That both psql and the pinned supabase
// command refuse an untrusted or misnamed server under these two settings was tried before merging,
// against a local PostgreSQL with made-up certificates (docs/reviews/F-361.md).
describe('every workflow given the database login verifies the server', () => {
  const CERT_PATH = '.github/certs/supabase-root-2021.crt';
  const CERT_SHA256 = '700723581420dd1ac98fd7e9ac529f0ef210eadcaf87fc868a3ad7d114c2f3b7';
  const cert = readFileSync(new URL(`../${CERT_PATH}`, import.meta.url));
  const given = Object.entries(workflows).filter(([, text]) =>
    text.includes('secrets.PETROLEUM_STAGING_DB_URL'),
  );

  test('the trust file is one certificate, Supabase Root 2021 CA, as pinned', () => {
    assert.equal(createHash('sha256').update(cert).digest('hex'), CERT_SHA256);
    assert.equal(cert.toString('utf8').split('-----BEGIN CERTIFICATE-----').length - 1, 1);
    const x509 = new X509Certificate(cert);
    assert.equal(x509.ca, true);
    assert.match(x509.subject, /CN=Supabase Root 2021 CA/);
    assert.equal(x509.subject, x509.issuer);
    assert.ok(new Date(x509.validTo) > new Date(), 'the certificate has not expired');
  });

  test('the trust file keeps LF line endings in every checkout (F-361-R1-01)', () => {
    const attributes = readFileSync(new URL('../.gitattributes', import.meta.url), 'utf8');
    assert.match(attributes, /^\.github\/certs\/\*\.crt text eol=lf$/m);
    assert.ok(!cert.includes('\r'), 'no carriage return in the file');
  });

  test('a second certificate appended to the file would fail the pin', () => {
    const doubled = Buffer.concat([cert, cert]);
    assert.notEqual(createHash('sha256').update(doubled).digest('hex'), CERT_SHA256);
  });

  test('the deploy and every loader on are covered', () => {
    assert.deepEqual(
      given.map(([name]) => name).sort(),
      Object.keys(workflows)
        .filter((name) => name === 'deploy.yml' || name.startsWith('load-'))
        .sort(),
    );
    assert.ok(given.length >= 10);
  });

  for (const [name, text] of given) {
    test(`${name}: verify-full with the pinned file, set for the whole job, never lowered`, () => {
      const code = text
        .split('\n')
        .filter((line) => !/^\s*#/.test(line))
        .join('\n');
      assert.equal(code.split(/^jobs:\n {2}[a-z_-]+:$/m).length - 1, 1, 'one job');
      assert.match(
        code,
        new RegExp(
          `^ {4}env:\\n {6}PGSSLMODE: verify-full\\n {6}PGSSLROOTCERT: \\$\\{\\{ github\\.workspace \\}\\}/${CERT_PATH.replaceAll('.', '\\.').replaceAll('/', '\\/')}\\n {4}steps:\\n`,
          'm',
        ),
      );
      assert.equal(code.split(/PGSSLMODE/).length - 1, 1, 'PGSSLMODE set once');
      assert.equal(code.split(/PGSSLROOTCERT:/).length - 1, 1, 'PGSSLROOTCERT set once');
      // No other way to set or lower it: a connection parameter, another variable, a flag.
      assert.doesNotMatch(code, /[?&\s]sslmode|PGSSLCERT|PGSSLKEY|PGSSLNEGOTIATION|PGREQUIRESSL/i);
      assert.equal(code.split(/sslmode/i).length - 1, 1, 'only the one PGSSLMODE');
      // The certificate is checked right after checkout, before any step that connects.
      assert.match(
        code,
        new RegExp(
          `^ {6}- uses: actions/checkout@v7\\n {6}- name: Check the database's certificate\\n {8}run: \\|\\n {10}if \\[ "\\$\\(grep -c -- '-----BEGIN CERTIFICATE-----' "\\$PGSSLROOTCERT"\\)" != 1 \\] \\|\\|\\n {12}\\[ "\\$\\(sha256sum < "\\$PGSSLROOTCERT" \\| cut -d' ' -f1\\)" != ${CERT_SHA256} \\]; then\\n {12}echo "[^"\\n]+"\\n {12}exit 1\\n {10}fi\\n`,
          'm',
        ),
      );
      const before = code.slice(0, code.indexOf("- name: Check the database's certificate"));
      assert.doesNotMatch(before, /psql|db push|PETROLEUM_STAGING_DB_URL \}\}\n[^\n]*\n[^\n]*psql/);
      // The address may carry no parameter that could lower the setting: each check ends at
      // /postgres$ (a URL with ?sslmode=disable is refused there).
      for (const pattern of code.matchAll(/^ {10}(?:pooler|direct)="(\^[^"]+\$)"$/gm)) {
        assert.ok(pattern[1].endsWith('/postgres$'), pattern[1]);
      }
    });
  }
});
