// Tests of the merge request (scripts/review-auto-merge.js, F-320): node --test 'scripts/*.test.js'
// GitHub, git, the gate and the clock are stand-ins; no network. Made-up pull requests only.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  ACTIONS_APP,
  EXTRA_ROUND_TIMELINE_JQ,
  FILE_LIST_LIMIT,
  gateArgs,
  disableRequest,
  enableRequest,
  isDefiniteRefusal,
  isCloud,
  cloudDisableRequest,
  cloudEnableRequest,
  nextStep,
  parseRepo,
  rulesChangesOpen,
  rulesProblem,
  run,
} from './review-auto-merge.js';

const REPO = 'owner/repo';
const SHA = 'a'.repeat(40);
const OTHER_SHA = 'b'.repeat(40);

const pullRequest = (overrides = {}) => ({
  number: 12,
  node_id: 'PR_node12',
  state: 'open',
  merged: false,
  draft: false,
  mergeable_state: 'blocked',
  auto_merge: null,
  base: { ref: 'main', repo: { full_name: REPO } },
  head: { sha: SHA, repo: { full_name: REPO } },
  ...overrides,
});

const RULES = [
  { type: 'deletion' },
  {
    type: 'required_status_checks',
    parameters: {
      strict_required_status_checks_policy: true,
      required_status_checks: [
        { context: 'check', integration_id: ACTIONS_APP },
        { context: 'Merge policy', integration_id: ACTIONS_APP },
      ],
    },
  },
];

/**
 * A world: what GitHub and git answer. `pulls` is the sequence of answers to reading #12 (the last
 * repeats); `enable` is what the request does: 'ok' (turns automatic merging on), 'refuse',
 * 'lost' (turns it on but the answer is lost), 'merge' (merges at once), or 'ignored'.
 */
function world(options = {}) {
  const state = {
    pulls: options.pulls ?? [pullRequest()],
    reads: 0,
    enabled: null,
    merged: false,
    requests: [],
    disables: [],
    merges: [],
    mergedHead: null,
    readBackFails: options.readBackFails ?? 0,
    out: [],
    err: [],
    slept: 0,
    gates: [],
    timelineReads: 0,
  };
  const currentPull = () => {
    let base = state.pulls[Math.min(state.reads, state.pulls.length - 1)];
    state.reads += 1;
    if (state.requests.length && options.pushDuring)
      base = { ...base, head: { sha: OTHER_SHA, repo: { full_name: REPO } } };
    return {
      ...base,
      ...(state.mergedHead ? { head: { sha: state.mergedHead, repo: { full_name: REPO } } } : {}),
      ...((state.requests.length || state.merges.length) && options.baseMovedDuring
        ? { base: { ref: 'side', repo: { full_name: REPO } } }
        : {}),
      merged: base.merged || state.merged,
      auto_merge: state.enabled ?? base.auto_merge,
    };
  };
  const gateResult = () => ({
    status: options.gate ?? 0,
    output: options.gate ? 'Missing: the register.' : 'ok',
  });
  const io = {
    env: options.env ?? {},
    git: (args) => {
      const key = args.join(' ');
      if (key === 'remote get-url origin')
        return options.remote ?? `https://github.com/${REPO}.git\n`;
      if (key === 'rev-parse HEAD') return `${options.head ?? SHA}\n`;
      if (key === 'status --porcelain') return options.dirty ? ' M file.js\n' : '';
      if (key === 'fetch --quiet origin main') return '';
      if (key === `merge-base --is-ancestor origin/main ${SHA}`) {
        if (options.missesMain) throw new Error('exit 1');
        return '';
      }
      throw new Error(`unexpected git ${key}`);
    },
    gh: (args) => {
      const key = args.join(' ');
      if (key === `api repos/${REPO}/pulls/12`) {
        if ((state.requests.length || state.merges.length) && state.readBackFails > 0) {
          state.readBackFails -= 1;
          throw new Error('gh: connection reset');
        }
        return JSON.stringify(currentPull());
      }
      if (key === `api repos/${REPO}/issues/12/labels --jq .[].name`) {
        if (options.labelsError) throw new Error('gh: HTTP 502');
        return (options.labels ?? []).join('\n');
      }
      if (
        key ===
        `api --paginate repos/${REPO}/issues/12/timeline?per_page=100 --jq ${EXTRA_ROUND_TIMELINE_JQ}`
      ) {
        state.timelineReads += 1;
        if (options.timelineError) throw new Error('gh: HTTP 502');
        if (typeof options.timeline === 'string') return options.timeline;
        return (options.timeline ?? []).map((event) => JSON.stringify(event)).join('\n');
      }
      if (key === `api repos/${REPO}/rules/branches/main?per_page=100`) {
        if (options.rulesError) throw new Error('gh: HTTP 500');
        return JSON.stringify(options.rules ?? RULES);
      }
      if (key.startsWith(`api --paginate repos/${REPO}/pulls?state=open`))
        return Object.keys(options.open ?? { 12: [] }).join('\n');
      const files = /^api --paginate repos\/owner\/repo\/pulls\/(\d+)\/files/.exec(key);
      if (files) return (options.open?.[files[1]] ?? []).join('\n');
      if (key.startsWith(`api -X PUT repos/${REPO}/pulls/12/merge `)) {
        state.merges.push(args);
        const merge = options.merge ?? 'ok';
        if (merge === 'refuse')
          throw new Error('gh: Required status check "check" is expected. (HTTP 405)');
        if (merge === 'stale') throw new Error('gh: Head branch was modified. (HTTP 409)');
        if (merge === 'lost-nothing') throw new Error('gh: connection reset');
        if (merge === 'ignored') return '{}';
        state.merged = true;
        if (merge === 'other-head') state.mergedHead = OTHER_SHA;
        if (merge === 'lost') throw new Error('gh: connection reset');
        return '{}';
      }
      if (key.includes('-X DELETE') || key.includes('disablePullRequestAutoMerge')) {
        state.disables.push(args);
        if (options.disableFails) throw new Error('gh: connection reset');
        if (!options.disableIgnored) state.enabled = null;
        return '{}';
      }
      if (key.includes('auto_merge') || key.startsWith('api graphql')) {
        state.requests.push(args);
        const enable = options.enable ?? 'ok';
        if (enable === 'refuse')
          throw new Error('gh: Pull request Pull request is in clean status (HTTP 422)');
        if (enable === 'refuse-owner-on') {
          state.enabled = { merge_method: 'merge' };
          throw new Error('gh: Pull request Pull request is in clean status (HTTP 422)');
        }
        if (enable === 'refuse-graphql')
          throw new Error('GraphQL: Pull request is in clean status (enablePullRequestAutoMerge)');
        if (enable === 'lost-nothing') throw new Error('gh: connection reset');
        if (enable === 'server-error') throw new Error('gh: Server Error (HTTP 502)');
        if (enable === 'merge') {
          state.merged = true;
          return '{}';
        }
        if (enable === 'ignored') return '{}';
        state.enabled = { merge_method: options.method ?? 'squash' };
        if (enable === 'lost') throw new Error('gh: connection reset');
        return '{}';
      }
      throw new Error(`unexpected gh ${key}`);
    },
    gate: (sha, flags) => {
      state.gates.push({ sha, ...flags });
      return gateResult();
    },
    sleep: async () => {
      state.slept += 1;
    },
    out: (line) => state.out.push(line),
    err: (line) => state.err.push(line),
  };
  return { io, state };
}

const ask = async (options, args = ['12']) => {
  const { io, state } = world(options);
  const code = await run(args, io);
  return { code, state, err: state.err.join('\n'), out: state.out.join('\n') };
};

describe('merge request: the pieces', () => {
  test('reads a GitHub remote, in each of its forms, and nothing else', () => {
    assert.equal(parseRepo('https://github.com/owner/repo'), REPO);
    assert.equal(parseRepo('https://github.com/owner/repo.git\n'), REPO);
    assert.equal(parseRepo('git@github.com:owner/repo.git'), REPO);
    assert.equal(parseRepo('ssh://git@github.com/owner/repo.git'), REPO);
    for (const url of [
      'https://gitlab.com/owner/repo',
      'https://github.com.evil.example/owner/repo',
      'http://github.com/owner/repo',
      'https://github.com/owner/repo/extra',
      '',
    ])
      assert.equal(parseRepo(url), null, url);
  });

  test('the rules must require both checks from GitHub Actions, up to date', () => {
    assert.equal(rulesProblem(RULES), null);
    const variant = (change) => {
      const rules = JSON.parse(JSON.stringify(RULES));
      change(rules[1].parameters);
      return rulesProblem(rules);
    };
    assert.match(rulesProblem([]), /ruleset may be off/);
    assert.match(rulesProblem(null), /could not read/);
    assert.match(
      variant((p) => (p.strict_required_status_checks_policy = false)),
      /ruleset/,
    );
    assert.match(
      variant((p) => p.required_status_checks.pop()),
      /ruleset/,
    );
    assert.match(
      variant((p) => p.required_status_checks.shift()),
      /ruleset/,
    );
    assert.match(
      variant((p) => (p.required_status_checks[1].integration_id = 1)),
      /ruleset/,
    );
    assert.match(
      variant((p) => delete p.required_status_checks[0].integration_id),
      /ruleset/,
    );
  });

  test("a rules change open elsewhere is found, and a list at GitHub's limit counts as one", () => {
    const many = Array.from({ length: FILE_LIST_LIMIT }, (_, i) => `docs/file-${i}.md`);
    assert.deepEqual(
      rulesChangesOpen(
        [
          { number: 12, files: ['scripts/review-gate.js'] },
          { number: 13, files: ['docs/a.md'] },
          { number: 14, files: ['.github/workflows/merge-policy.yml'] },
          { number: 15, files: many },
          { number: 16, files: many.slice(1) },
        ],
        12,
      ),
      [14, 15],
    );
  });

  test("GitHub's merge state decides what is asked", () => {
    assert.equal(nextStep('blocked'), 'wait');
    assert.equal(nextStep('behind'), 'behind');
    for (const state of ['clean', 'unstable', 'has_hooks']) assert.equal(nextStep(state), 'merge');
    assert.equal(nextStep('dirty'), 'dirty');
    for (const state of ['unknown', undefined, 'draft', ''])
      assert.equal(nextStep(state), 'unknown', String(state));
  });

  test("a cloud session is recognised; the request is GitHub's own, naming the commit", () => {
    assert.equal(isCloud({ CLAUDE_CODE_REMOTE: 'true' }), true);
    for (const value of [undefined, '', '0', 'false', 'FALSE'])
      assert.equal(isCloud({ CLAUDE_CODE_REMOTE: value }), false, String(value));
    const terminal = enableRequest({ nodeId: 'PR_node12', sha: SHA }).join(' ');
    assert.match(terminal, /^api graphql /);
    assert.match(terminal, /enablePullRequestAutoMerge/);
    assert.match(terminal, /expectedHeadOid: \$sha/);
    assert.match(terminal, new RegExp(`sha=${SHA}`));
    assert.doesNotMatch(terminal, /mergePullRequest|pr merge|auto_merge/);
    assert.match(disableRequest({ nodeId: 'PR_node12' }).join(' '), /disablePullRequestAutoMerge/);
    // A cloud session's own route.
    const pr = { repo: REPO, number: 12, sha: SHA };
    assert.equal(
      cloudEnableRequest(pr).join(' '),
      `api -X PUT repos/${REPO}/pulls/12/ccr/auto_merge -f merge_method=squash`,
    );
    assert.equal(
      cloudDisableRequest(pr).join(' '),
      `api -X DELETE repos/${REPO}/pulls/12/ccr/auto_merge`,
    );
  });
});

describe('merge request: the operation', () => {
  test('switches automatic merging on for a waiting pull request', async () => {
    const result = await ask({});
    assert.equal(result.code, 0, result.err);
    assert.match(result.out, /Automatic merging is on for #12 at aaaaaaa/);
    assert.equal(result.state.requests.length, 1);
    assert.equal(result.state.requests[0][1], 'graphql');
  });

  const CLOUD = { CLAUDE_CODE_REMOTE: 'true' };

  test('a cloud session switches automatic merging on by its own route, and reads it back (F-387)', async () => {
    const result = await ask({ env: CLOUD });
    assert.equal(result.code, 0, result.err);
    assert.match(result.out, /Automatic merging is on for #12 at aaaaaaa \(squash\)/);
    assert.equal(result.state.requests.length, 1);
    assert.equal(
      result.state.requests[0].join(' '),
      cloudEnableRequest({ repo: REPO, number: 12 }).join(' '),
    );
    assert.equal(result.state.merges.length, 0);
    // The route names no commit: on for a commit pushed meanwhile, or by another method, it is
    // switched off again by the same route, and read again.
    for (const options of [{ pushDuring: true }, { method: 'merge' }]) {
      const wrong = await ask({ ...options, env: CLOUD });
      assert.equal(wrong.code, 4);
      assert.match(wrong.err, /switched off again/);
      assert.equal(wrong.state.disables.length, 1);
      assert.equal(
        wrong.state.disables[0].join(' '),
        cloudDisableRequest({ repo: REPO, number: 12 }).join(' '),
      );
    }
    // F-387-D1-04: the switching off fails, or is answered and yet leaves it on: not called off.
    for (const options of [{ disableFails: true }, { disableIgnored: true }]) {
      const stuck = await ask({ ...options, pushDuring: true, env: CLOUD });
      assert.equal(stuck.code, 4);
      assert.match(stuck.err, /Switching it off could not be confirmed/);
      assert.doesNotMatch(stuck.err, /switched off again/);
    }
    // The route refuses, or is not there: nothing changed, and what to do next.
    const refused = await ask({ enable: 'refuse', env: CLOUD });
    assert.equal(refused.code, 3);
    assert.match(refused.err, /Nothing changed\. Watch the two required checks .* run this again/);
    // An answer lost: read back, and found on.
    const lost = await ask({ enable: 'lost', env: CLOUD });
    assert.equal(lost.code, 0, lost.err);
    const unknown = await ask({ enable: 'lost-nothing', env: CLOUD });
    assert.equal(unknown.code, 4);
    assert.match(unknown.err, /MAY still come on/);
  });

  test('every check still runs first, in a cloud session too', async () => {
    for (const [options, message] of [
      [{ gate: 1 }, /evidence check/],
      [{ rules: [] }, /ruleset may be off/],
      [{ open: { 12: [], 13: ['scripts/review-gate.js'] } }, /#13/],
      [
        {
          pulls: [
            pullRequest(),
            pullRequest({ head: { sha: OTHER_SHA, repo: { full_name: REPO } } }),
          ],
        },
        /gained a commit/,
      ],
      [{ pulls: [pullRequest({ mergeable_state: 'dirty' })] }, /conflicts/],
      [{ pulls: [pullRequest({ mergeable_state: 'unknown' })] }, /try again in a minute/],
    ])
      for (const env of [CLOUD, {}])
        for (const mergeable_state of ['blocked', 'clean']) {
          const pulls = options.pulls ?? [pullRequest({ mergeable_state })];
          const result = await ask({ ...options, pulls, env });
          assert.equal(result.code, 1, String(message));
          assert.match(result.err, message);
          assert.equal(result.state.requests.length, 0);
          assert.equal(result.state.merges.length, 0);
        }
  });

  // F-387-R1-01: a merge request cannot name the branch it merges into, so the script sends none.
  test('a pull request GitHub could merge now is ready: nothing is asked, the owner merges', async () => {
    for (const env of [CLOUD, {}])
      for (const mergeable_state of ['clean', 'unstable', 'has_hooks']) {
        const result = await ask({ env, pulls: [pullRequest({ mergeable_state })] });
        assert.equal(result.code, 2, result.err);
        assert.match(result.err, /GitHub could merge #12 at aaaaaaa now.*the owner merges it/);
        assert.equal(result.state.merges.length, 0);
        assert.equal(result.state.requests.length, 0);
        // It became mergeable while the rest was being checked.
        const late = await ask({ env, pulls: [pullRequest(), pullRequest({ mergeable_state })] });
        assert.equal(late.code, 2);
        assert.equal(late.state.merges.length + late.state.requests.length, 0);
      }
  });

  test('behind main: nothing is asked, with automatic merging already on too (F-387-D1-01)', async () => {
    const on = { merge_method: 'squash' };
    for (const env of [CLOUD, {}])
      for (const options of [
        { pulls: [pullRequest({ mergeable_state: 'behind' })] },
        { pulls: [pullRequest({ mergeable_state: 'behind', auto_merge: on })] },
        // It comes on, or falls behind, while the checks run.
        { pulls: [pullRequest(), pullRequest({ mergeable_state: 'behind', auto_merge: on })] },
        // GitHub says blocked or clean, but main's tip is not in the head.
        { missesMain: true },
        { missesMain: true, pulls: [pullRequest({ mergeable_state: 'clean' })] },
        { missesMain: true, pulls: [pullRequest(), pullRequest({ auto_merge: on })] },
      ]) {
        const result = await ask({ ...options, env });
        assert.equal(result.code, 1);
        assert.match(result.err, /is behind main.*bring origin\/main into the branch/);
        assert.equal(result.state.requests.length, 0);
        assert.equal(result.state.merges.length, 0);
      }
    const result = await ask({
      pulls: [pullRequest({ mergeable_state: 'behind', auto_merge: on })],
    });
    assert.match(result.err, /automatic merging is on, and cannot merge it so/);
    // F-387-R1-02: already on at the first read, and GitHub does not say "behind" (not worked out
    // yet, or a pending check blocks as well), but main's tip is not in the head.
    for (const mergeable_state of ['unknown', 'blocked', 'clean']) {
      const stale = await ask({
        missesMain: true,
        pulls: [pullRequest({ mergeable_state, auto_merge: on })],
      });
      assert.equal(stale.code, 1, mergeable_state);
      assert.match(stale.err, /is behind main/);
    }
  });

  // The cloud route names no commit and no branch: both are read back.
  test('a base changed while the request was made is never reported as done', async () => {
    // Merged by automatic merging while being confirmed, into another branch.
    const merged = await ask({ baseMovedDuring: true, enable: 'merge' });
    assert.equal(merged.code, 5);
    assert.match(merged.err, /merged, but into "side", not into main.*Tell the owner at once/);
    for (const env of [{ CLAUDE_CODE_REMOTE: 'true' }, {}]) {
      const on = await ask({ baseMovedDuring: true, env });
      assert.equal(on.code, 4);
      assert.match(on.err, /not as asked .*into "side"/);
      assert.equal(on.state.disables.length, 1);
    }
  });

  test('refuses before asking, changing nothing', async () => {
    const cases = [
      [{}, ['12', '13'], /usage/],
      [{}, ['0'], /usage/],
      [{}, ['12abc'], /usage/],
      [{}, ['-1'], /usage/],
      [{ remote: 'https://gitlab.com/owner/repo' }, ['12'], /not a GitHub repository/],
      [{ pulls: [pullRequest({ state: 'closed' })] }, ['12'], /not open/],
      [{ pulls: [pullRequest({ merged: true, state: 'closed' })] }, ['12'], /already merged/],
      [{ pulls: [pullRequest({ draft: true })] }, ['12'], /draft/],
      [
        { pulls: [pullRequest({ base: { ref: 'develop', repo: { full_name: REPO } } })] },
        ['12'],
        /not into main/,
      ],
      [
        { pulls: [pullRequest({ base: { ref: 'main', repo: { full_name: 'x/y' } } })] },
        ['12'],
        /not into owner\/repo/,
      ],
      [
        { pulls: [pullRequest({ head: { sha: SHA, repo: { full_name: 'fork/repo' } } })] },
        ['12'],
        /another repository/,
      ],
      [{ pulls: [pullRequest({ head: { sha: SHA, repo: null } })] }, ['12'], /another repository/],
      [{ pulls: [pullRequest({ number: 13 })] }, ['12'], /did not return/],
      [{ head: OTHER_SHA }, ['12'], /checked out here/],
      [{ dirty: true }, ['12'], /uncommitted/],
      [{ gate: 1 }, ['12'], /evidence check .* refuses[\s\S]*Missing/],
      [{ rules: [] }, ['12'], /ruleset may be off/],
      [{ rulesError: true }, ['12'], /could not read the rules/],
      [{ open: { 12: [], 13: ['scripts/review-gate.js'] } }, ['12'], /merge rules \(#13\) is open/],
      [{ open: { 12: [], 13: ['.github/workflows/policy-refresh.yml'] } }, ['12'], /#13/],
      [{ pulls: [pullRequest({ mergeable_state: 'unknown' })] }, ['12'], /try again/],
      [{ pulls: [pullRequest({ mergeable_state: 'dirty' })] }, ['12'], /conflicts/],
      // The last read: a commit arrived while the rest was being checked.
      [
        {
          pulls: [
            pullRequest(),
            pullRequest({ head: { sha: OTHER_SHA, repo: { full_name: REPO } } }),
          ],
        },
        ['12'],
        /gained a commit/,
      ],
      [{ pulls: [pullRequest(), pullRequest({ draft: true })] }, ['12'], /draft/],
      [{ pulls: [pullRequest(), pullRequest({ state: 'closed' })] }, ['12'], /not open/],
    ];
    for (const [options, args, message] of cases) {
      const result = await ask(options, args);
      assert.equal(result.code, 1, `${message}: ${result.err}`);
      assert.match(result.err, message);
      assert.match(result.err, /^Not switched on: /);
      assert.equal(result.state.requests.length, 0, String(message));
    }
  });

  test('a rules change open may itself be asked for', async () => {
    const result = await ask({ open: { 12: ['scripts/review-gate.js'], 13: ['docs/a.md'] } });
    assert.equal(result.code, 0, result.err);
  });

  test('a file renamed away from the rules counts as changing them', async () => {
    const result = await ask({ open: { 12: [], 13: ['docs/moved.js', 'scripts/review-gate.js'] } });
    assert.equal(result.code, 1);
    assert.match(result.err, /#13/);
  });

  test('already on: says so and changes nothing', async () => {
    for (const pulls of [
      [pullRequest({ auto_merge: { merge_method: 'squash' } })],
      [pullRequest(), pullRequest({ auto_merge: { merge_method: 'squash' } })],
    ]) {
      const result = await ask({ pulls });
      assert.equal(result.code, 0);
      assert.match(result.out, /already on/);
      assert.equal(result.state.requests.length, 0);
    }
  });

  test('GitHub refusing the request: nothing changed, the owner merges', async () => {
    const graphql = await ask({ enable: 'refuse-graphql' });
    assert.equal(graphql.code, 3);
    assert.match(graphql.err, /GitHub refused: GraphQL: Pull request is in clean status/);
    const result = await ask({ enable: 'refuse' });
    assert.equal(result.code, 3);
    assert.match(
      result.err,
      /GitHub refused: gh: Pull request Pull request is in clean status \(HTTP 422\)\. Nothing changed/,
    );
  });

  test("only GitHub's own refusal counts as nothing changed (F-320-D1-04)", async () => {
    assert.equal(isDefiniteRefusal('gh: Pull request is in clean status (HTTP 422)'), true);
    assert.equal(isDefiniteRefusal('gh: Forbidden (HTTP 403)'), true);
    assert.equal(isDefiniteRefusal('GraphQL: Pull request is in clean status (x)'), true);
    for (const message of [
      'gh: connection reset',
      'gh: Server Error (HTTP 502)',
      'gh: timeout (HTTP 408)',
      'gh: rate limited (HTTP 429)',
      'Post "https://api.github.com/graphql": EOF',
    ])
      assert.equal(isDefiniteRefusal(message), false, message);
    for (const enable of ['lost-nothing', 'server-error']) {
      const result = await ask({ enable });
      assert.equal(result.code, 4, enable);
      assert.match(result.err, /answer was lost .* MAY still come on/);
    }
  });

  test('on for a commit pushed meanwhile, or another method: switched off again at once', async () => {
    for (const [options, what] of [
      [{ pushDuring: true }, /head bbbbbbb, checked aaaaaaa/],
      [{ method: 'merge' }, /method merge/],
    ]) {
      const result = await ask(options);
      assert.equal(result.code, 4);
      assert.match(result.err, what);
      assert.match(result.err, /switched off again/);
      assert.equal(result.state.disables.length, 1);
    }
    // F-320-R2-01: refused, yet on (switched on by someone else): left alone.
    const owners = await ask({ enable: 'refuse-owner-on' });
    assert.equal(owners.code, 4);
    assert.match(owners.err, /not switched on by this request, so left as it is/);
    assert.equal(owners.state.disables.length, 0);
    const failed = await ask({ pushDuring: true, disableFails: true });
    assert.equal(failed.code, 4);
    assert.match(
      failed.err,
      /Switching it off could not be confirmed: gh pr merge 12 --disable-auto/,
    );
  });

  test('a lost answer is read back, and found on', async () => {
    const result = await ask({ enable: 'lost' });
    assert.equal(result.code, 0, result.err);
    assert.match(result.out, /is on for #12/);
  });

  test('a read-back that fails a few times is tried again, then believed', async () => {
    const result = await ask({ readBackFails: 3 });
    assert.equal(result.code, 0, result.err);
    assert.equal(result.state.slept, 3);
  });

  test('a read-back that never succeeds says automatic merging may be on, and how to turn it off', async () => {
    for (const [env, hint] of [[{}, /gh pr merge 12 --disable-auto/]]) {
      const result = await ask({ readBackFails: 99, env });
      assert.equal(result.code, 4);
      assert.match(result.err, /MAY be on/);
      assert.match(result.err, hint);
      for (const lost of [{ enable: 'lost', readBackFails: 99, env }]) {
        const again = await ask(lost);
        assert.equal(again.code, 4);
        assert.match(again.err, /answer: gh: connection reset/);
      }
    }
  });

  test('accepted but not on, or on but not as asked: looked at, never taken as done', async () => {
    const ignored = await ask({ enable: 'ignored' });
    assert.equal(ignored.code, 4);
    assert.match(ignored.err, /shows no automatic merging/);
    const wrongMethod = await ask({ method: 'merge' });
    assert.equal(wrongMethod.code, 4);
    assert.match(wrongMethod.err, /not as asked \(method merge/);
    assert.equal(wrongMethod.state.disables.length, 1);
  });

  test('merged by automatic merging while being confirmed: done at the checked commit, loud at another', async () => {
    const result = await ask({ enable: 'merge' });
    assert.equal(result.code, 0, result.err);
    assert.match(result.out, /#12 is merged at aaaaaaa/);
    const other = await ask({ enable: 'merge', pushDuring: true });
    assert.equal(other.code, 5);
    assert.match(other.err, /Tell the owner at once/);
  });
});

describe("the owner's leave for a round beyond the limit (F-396)", () => {
  const LABEL = 'owner-approved-extra-review-round';
  const added = (overrides = {}) => ({
    event: 'labeled',
    created_at: '2026-12-01T10:00:00Z',
    label: { name: LABEL },
    actor: { login: 'owner', type: 'User' },
    performed_via_github_app: null,
    ...overrides,
  });

  test('the evidence check gets the flag only when told so', () => {
    assert.deepEqual(gateArgs(SHA), [
      'scripts/review-gate.js',
      '--base',
      'origin/main',
      '--head',
      SHA,
    ]);
    assert.deepEqual(gateArgs(SHA, false), gateArgs(SHA));
    assert.deepEqual(gateArgs(SHA, 'yes'), gateArgs(SHA));
    assert.deepEqual(gateArgs(SHA, true), [...gateArgs(SHA), '--owner-approved-extra-round']);
  });

  test('the timeline is cut down by GitHub to the label, without losing a missing app field', () => {
    assert.match(EXTRA_ROUND_TIMELINE_JQ, /\.label\.name == "owner-approved-extra-review-round"/);
    assert.match(EXTRA_ROUND_TIMELINE_JQ, /has\("performed_via_github_app"\)/);
    assert.match(EXTRA_ROUND_TIMELINE_JQ, /tojson$/);
  });

  test('the label added by the owner in person: the evidence check is run with the leave', async () => {
    const result = await ask({ labels: ['bug', LABEL], timeline: [added()] });
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(result.state.gates, [{ sha: SHA, ownerApprovedExtraRound: true }]);
    assert.match(result.out, /allowed a review round beyond the limit/);
    assert.equal(result.state.requests.length, 1);
  });

  test('added and taken off on separate pages: the latest change counts', async () => {
    const result = await ask({
      labels: [LABEL],
      timeline: `${JSON.stringify(added())}\n${JSON.stringify(
        added({ event: 'unlabeled', created_at: '2026-12-01T11:00:00Z' }),
      )}\n`,
    });
    assert.deepEqual(result.state.gates, [{ sha: SHA, ownerApprovedExtraRound: false }]);
  });

  test('not the owner in person: no leave', async () => {
    for (const event of [
      added({ actor: { login: 'someone', type: 'User' } }),
      added({ actor: { login: 'owner', type: 'Bot' } }),
      added({ performed_via_github_app: { slug: 'claude' } }),
      (() => {
        const event = added();
        delete event.performed_via_github_app;
        return event;
      })(),
    ]) {
      const result = await ask({ labels: [LABEL], timeline: [event] });
      assert.deepEqual(result.state.gates, [{ sha: SHA, ownerApprovedExtraRound: false }]);
      assert.match(result.out, /not as the owner's own/);
    }
    const none = await ask({ labels: [LABEL], timeline: [] });
    assert.deepEqual(none.state.gates, [{ sha: SHA, ownerApprovedExtraRound: false }]);
  });

  test('behind main with the leave: told to push and run the script, not the evidence check by hand', async () => {
    const result = await ask({ labels: [LABEL], timeline: [added()], missesMain: true });
    assert.equal(result.code, 1);
    assert.match(result.err, /push, and run this again: its own evidence check reads the label/);
    const plain = await ask({ missesMain: true });
    assert.match(plain.err, /run the evidence check, push, and run this again/);
  });

  test('no label: the timeline is not read, and the check runs as before', async () => {
    const result = await ask({ labels: ['owner-approved-merge'] });
    assert.equal(result.code, 0, result.err);
    assert.equal(result.state.timelineReads, 0);
    assert.deepEqual(result.state.gates, [{ sha: SHA, ownerApprovedExtraRound: false }]);
  });

  test('the labels or the timeline cannot be read: refused, nothing asked', async () => {
    for (const options of [
      { labelsError: true },
      { labels: [LABEL], timelineError: true },
      { labels: [LABEL], timeline: '{"event": "labeled"\n' },
    ]) {
      const result = await ask(options);
      assert.equal(result.code, 1);
      assert.match(result.err, /could not read the (labels|timeline) of #12/);
      assert.equal(result.state.gates.length, 0);
      assert.equal(result.state.requests.length, 0);
    }
  });
});
