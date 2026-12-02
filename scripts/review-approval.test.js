// Tests of the owner's approval of a governance pull request (F-150, F-337):
// node --test 'scripts/*.test.js'
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import {
  becameHead,
  EXTRA_ROUND_LABEL,
  ownerAllowedExtraRound,
  ownerApprovedHead,
} from './review-approval.js';
import { OWNER_APPROVAL_LABEL } from './review-register.js';

const OWNER = 'owner';
const HEAD = 'b'.repeat(40);
const OLD = 'a'.repeat(40);
const REF = 'claude/some-change';
const run = (sha, at, branch = REF) => ({ head_sha: sha, head_branch: branch, created_at: at });
const label = (at, extra = {}) => ({
  event: 'labeled',
  label: { name: 'owner-approved-merge' },
  actor: { login: OWNER, type: 'User' },
  performed_via_github_app: null,
  created_at: at,
  ...extra,
});
const unlabel = (at, login = OWNER, type = 'User') => ({
  event: 'unlabeled',
  label: { name: 'owner-approved-merge' },
  actor: { login, type },
  performed_via_github_app: null,
  created_at: at,
});
const base = {
  owner: OWNER,
  headSha: HEAD,
  headRef: REF,
  labelPresent: true,
  runs: [run(OLD, '2026-11-09T19:00:00Z'), run(HEAD, '2026-11-09T20:00:00Z')],
  timeline: [label('2026-11-09T20:10:00Z')],
};
const approved = (changes) => ownerApprovedHead({ ...base, ...changes });

describe("owner's approval of a governance pull request: the label alone (F-337)", () => {
  test("approved: the owner's own label on the web, after the commit became the head, still on", () => {
    assert.equal(approved({}), true);
  });

  test('a comment is neither needed nor enough', () => {
    const comments = [{ user: { login: OWNER }, body: `approve-merge ${HEAD.slice(0, 12)}` }];
    assert.equal(approved({ comments }), true);
    assert.equal(approved({ comments, timeline: [] }), false);
  });

  test('a label added through any GitHub App approves nothing (F-368)', () => {
    for (const app of [{ slug: 'claude' }, { slug: 'some-other-app' }, {}, 'claude', 0, false]) {
      assert.equal(
        approved({ timeline: [label('2026-11-09T20:10:00Z', { performed_via_github_app: app })] }),
        false,
        JSON.stringify(app),
      );
    }
    const missing = label('2026-11-09T20:10:00Z');
    delete missing.performed_via_github_app;
    assert.equal(approved({ timeline: [missing] }), false, 'the mark missing: fail closed');
  });

  test("someone else's label, or a bot with the owner's login, approves nothing", () => {
    for (const actor of [
      { login: 'someone', type: 'User' },
      { login: OWNER, type: 'Bot' },
      { login: OWNER },
      null,
    ]) {
      assert.equal(
        approved({ timeline: [label('2026-11-09T20:10:00Z', { actor })] }),
        false,
        JSON.stringify(actor),
      );
    }
  });

  test('a label from before the commit became the head, or at the same second, approves nothing', () => {
    assert.equal(approved({ timeline: [label('2026-11-09T19:30:00Z')] }), false);
    assert.equal(approved({ timeline: [label('2026-11-09T20:00:00Z')] }), false);
  });

  test('a label removed approves nothing: by the owner, or by the Merge policy after a push', () => {
    const owners = [label('2026-11-09T20:10:00Z'), unlabel('2026-11-09T20:20:00Z')];
    assert.equal(approved({ timeline: owners }), false);
    const workflow = [
      label('2026-11-09T20:10:00Z'),
      unlabel('2026-11-09T20:20:00Z', 'github-actions[bot]', 'Bot'),
    ];
    assert.equal(approved({ timeline: workflow }), false);
    assert.equal(approved({ labelPresent: false }), false);
    assert.equal(approved({ labelPresent: 'yes' }), false);
  });

  test('an approval the owner withdrew cannot be restored by anyone else, or through an app', () => {
    const withdrawn = [label('2026-11-09T20:10:00Z'), unlabel('2026-11-09T20:20:00Z')];
    for (const again of [
      label('2026-11-09T20:30:00Z', { actor: { login: 'someone', type: 'User' } }),
      label('2026-11-09T20:30:00Z', { performed_via_github_app: { slug: 'claude' } }),
    ]) {
      assert.equal(approved({ timeline: [...withdrawn, again] }), false);
    }
    assert.equal(approved({ timeline: [...withdrawn, label('2026-11-09T20:30:00Z')] }), true);
  });

  test('changes of the label in the same second, in either order, approve nothing', () => {
    const at = '2026-11-09T20:10:00Z';
    assert.equal(approved({ timeline: [label(at), unlabel(at)] }), false);
    assert.equal(approved({ timeline: [unlabel(at), label(at)] }), false);
    const appToo = label(at, { performed_via_github_app: { slug: 'claude' } });
    assert.equal(approved({ timeline: [label(at), appToo] }), false);
    assert.equal(approved({ timeline: [label(at), label(at)] }), true);
  });

  test("other labels' changes are ignored; the timeline is taken in time order, not page order", () => {
    const other = {
      ...unlabel('2026-11-09T20:30:00Z'),
      label: { name: 'owner-approved-extra-review-round' },
    };
    assert.equal(approved({ timeline: [other, ...base.timeline] }), true);
    const pages = [unlabel('2026-11-09T20:20:00Z'), label('2026-11-09T20:10:00Z')];
    assert.equal(approved({ timeline: pages }), false);
  });

  test('anything missing or malformed refuses', () => {
    assert.equal(approved({ owner: '' }), false);
    assert.equal(approved({ timeline: undefined }), false);
    assert.equal(approved({ timeline: [] }), false);
    assert.equal(approved({ timeline: [label('2026-11-09 20:10:00')] }), false);
    assert.equal(approved({ runs: undefined }), false);
    assert.equal(approved({ runs: [] }), false);
    assert.equal(approved({ headRef: '' }), false);
    assert.equal(approved({ headSha: HEAD.slice(0, 12) }), false);
  });
});

describe('when the head commit became the head of its branch (F-337-D1-01)', () => {
  test('the first run of the latest unbroken stretch of runs for the commit', () => {
    const runs = [
      run(HEAD, '2026-11-09T20:05:00Z'),
      run(OLD, '2026-11-09T19:00:00Z'),
      run(HEAD, '2026-11-09T20:00:00Z'),
    ];
    assert.equal(becameHead({ headSha: HEAD, headRef: REF, runs }), '2026-11-09T20:00:00Z');
  });

  test('a commit seen earlier on another branch, with a label that survived a push, approves nothing', () => {
    // Codex's case: the commit had a run on another pull request first; the owner labelled this
    // one while its head was OLD; the push to HEAD failed to remove the label.
    const runs = [
      run(HEAD, '2026-11-09T18:00:00Z', 'claude/another-change'),
      run(OLD, '2026-11-09T19:00:00Z'),
      run(OLD, '2026-11-09T19:20:00Z'),
      run(HEAD, '2026-11-09T20:00:00Z'),
    ];
    assert.equal(approved({ runs, timeline: [label('2026-11-09T19:10:00Z')] }), false);
    assert.equal(approved({ runs, timeline: [label('2026-11-09T20:10:00Z')] }), true);
  });

  test('a commit that was the head before, then another, then again: measured from its return', () => {
    const runs = [
      run(HEAD, '2026-11-09T17:00:00Z'),
      run(OLD, '2026-11-09T18:00:00Z'),
      run(HEAD, '2026-11-09T20:00:00Z'),
    ];
    assert.equal(becameHead({ headSha: HEAD, headRef: REF, runs }), '2026-11-09T20:00:00Z');
    assert.equal(approved({ runs, timeline: [label('2026-11-09T17:30:00Z')] }), false);
  });

  test('no longer the head, never run, unclear order or a malformed run: cannot be told', () => {
    const told = (runs) => becameHead({ headSha: HEAD, headRef: REF, runs });
    assert.equal(told([run(HEAD, '2026-11-09T20:00:00Z'), run(OLD, '2026-11-09T20:10:00Z')]), null);
    assert.equal(told([run(OLD, '2026-11-09T19:00:00Z')]), null);
    assert.equal(told([run(HEAD, '2026-11-09T20:00:00Z', 'claude/another-change')]), null);
    assert.equal(told([run(OLD, '2026-11-09T20:00:00Z'), run(HEAD, '2026-11-09T20:00:00Z')]), null);
    assert.equal(
      told([
        run(HEAD, '2026-11-09T20:00:00Z'),
        run(OLD, '2026-11-09T20:05:00Z'),
        run(HEAD, '2026-11-09T20:05:00Z'),
      ]),
      null,
    );
    // Another commit's run a whole second before the stretch is in a known order.
    assert.equal(
      told([run(OLD, '2026-11-09T20:00:00Z'), run(HEAD, '2026-11-09T20:00:01Z')]),
      '2026-11-09T20:00:01Z',
    );
    assert.equal(told([run(HEAD, '2026-11-09T20:00:00.5Z')]), null);
    assert.equal(told([run(HEAD, '2026-11-09T20:00:00Z'), { head_branch: REF }]), null);
    assert.equal(told([run(HEAD.slice(0, 7), '2026-11-09T20:00:00Z')]), null);
  });
});

// F-376: the label that allows a round beyond the limit is read as the approval is (who added it,
// in person, from the timeline), without the time: it allows rounds on the pull request.
describe("the owner's leave for an extra review round (F-376)", () => {
  const extra = (at, more = {}) => label(at, { label: { name: EXTRA_ROUND_LABEL }, ...more });
  const allowed = (changes) =>
    ownerAllowedExtraRound({
      owner: OWNER,
      extraRoundLabelPresent: true,
      timeline: [extra('2026-11-09T18:00:00Z')],
      ...changes,
    });

  test('the label has the name the register rules use', () => {
    assert.equal(EXTRA_ROUND_LABEL, OWNER_APPROVAL_LABEL);
  });

  test("allowed: the owner's own label, still on, whenever it was added (a push does not withdraw it)", () => {
    assert.equal(allowed({}), true);
    // Before the head commit arrived: no time condition, and the runs are not read.
    assert.equal(allowed({ headSha: HEAD, headRef: REF, runs: base.runs }), true);
  });

  test('refused: added by anyone else, by a bot, or through any GitHub App, a missing mark included', () => {
    const at = '2026-11-09T18:00:00Z';
    for (const more of [
      { actor: { login: 'someone-else', type: 'User' } },
      { actor: { login: OWNER, type: 'Bot' } },
      { actor: null },
      { performed_via_github_app: { slug: 'claude' } },
      { performed_via_github_app: {} },
      { performed_via_github_app: false },
    ])
      assert.equal(allowed({ timeline: [extra(at, more)] }), false, JSON.stringify(more));
    const missing = extra(at);
    delete missing.performed_via_github_app;
    assert.equal(allowed({ timeline: [missing] }), false);
  });

  test('refused: the label is not on the pull request, or the records are missing or unclear', () => {
    assert.equal(allowed({ extraRoundLabelPresent: false }), false);
    assert.equal(allowed({ extraRoundLabelPresent: undefined }), false);
    assert.equal(allowed({ extraRoundLabelPresent: 1 }), false);
    assert.equal(allowed({ timeline: [] }), false);
    assert.equal(allowed({ timeline: undefined }), false);
    assert.equal(allowed({ owner: '' }), false);
    assert.equal(allowed({ timeline: [extra('yesterday')] }), false);
    // One malformed change of this label refuses, wherever it stands.
    assert.equal(allowed({ timeline: [extra(undefined), extra('2026-11-09T18:00:00Z')] }), false);
  });

  test('only the latest change counts, and changes in the same second must all be the owner adding it', () => {
    const app = { performed_via_github_app: { slug: 'claude' } };
    const off = (at) => ({ ...unlabel(at), label: { name: EXTRA_ROUND_LABEL } });
    // The owner took it off; someone put it back through an app.
    assert.equal(
      allowed({
        timeline: [
          extra('2026-11-09T18:00:00Z'),
          off('2026-11-09T18:05:00Z'),
          extra('2026-11-09T18:06:00Z', app),
        ],
      }),
      false,
    );
    // An app's label first, then the owner's own: the latest decides.
    assert.equal(
      allowed({ timeline: [extra('2026-11-09T18:00:00Z', app), extra('2026-11-09T18:06:00Z')] }),
      true,
    );
    assert.equal(
      allowed({ timeline: [extra('2026-11-09T18:06:00Z'), extra('2026-11-09T18:06:00Z', app)] }),
      false,
    );
    assert.equal(
      allowed({ timeline: [extra('2026-11-09T18:06:00Z'), off('2026-11-09T18:06:00Z')] }),
      false,
    );
  });

  test('each label is read for itself: the merge approval is no leave for a round, nor the reverse', () => {
    assert.equal(allowed({ timeline: [label('2026-11-09T20:10:00Z')] }), false);
    assert.equal(
      approved({ timeline: [extra('2026-11-09T20:10:00Z')], extraRoundLabelPresent: true }),
      false,
    );
    assert.equal(ownerAllowedExtraRound({ ...base, labelPresent: true }), false);
  });
});

test('the command prints yes or no from its input file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'approval-'));
  try {
    const extraRound = {
      event: 'labeled',
      label: { name: EXTRA_ROUND_LABEL },
      actor: { login: OWNER, type: 'User' },
      performed_via_github_app: null,
      created_at: '2026-11-09T18:00:00Z',
    };
    const both = {
      ...base,
      extraRoundLabelPresent: true,
      timeline: [...base.timeline, extraRound],
    };
    for (const [input, what, expected, status] of [
      [base, [], 'yes', 0],
      [{ ...base, timeline: [] }, [], 'no', 0],
      // F-376: the extra-round label, asked for by name; the approval's answer is not its answer.
      [base, ['extra-round'], 'no', 0],
      [both, ['extra-round'], 'yes', 0],
      [{ ...both, labelPresent: false }, ['extra-round'], 'yes', 0],
      [{ ...both, labelPresent: false }, [], 'no', 0],
      [both, ['something-else'], 'no', 2],
    ]) {
      const file = join(dir, 'input.json');
      writeFileSync(file, JSON.stringify(input));
      const out = spawnSync(process.execPath, [
        new URL('review-approval.js', import.meta.url).pathname,
        file,
        ...what,
      ]);
      assert.equal(out.stdout.toString().trim(), expected, what.join(' '));
      assert.equal(out.status, status, what.join(' '));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// F-337-R1-02: the label alone approves, so every way of adding it is refused to Claude Code in
// both shells (a guardrail on the owner's computer, where GitHub cannot tell Claude from the owner).
test('both shells refuse every label command', () => {
  const deny = JSON.parse(
    readFileSync(new URL('../.claude/settings.json', import.meta.url), 'utf8'),
  ).permissions.deny;
  for (const rule of [
    'gh pr edit * --add-label*',
    'gh issue edit * --add-label*',
    'gh pr create *--label*',
    'gh pr create * -l *',
    'gh label:*',
    'gh api *labels*',
  ]) {
    for (const shell of ['Bash', 'PowerShell'])
      assert.ok(deny.includes(`${shell}(${rule})`), `${shell}(${rule})`);
  }
});

// F-371-2: comments and reviews are read freely; writing one is refused by the deny list for the two
// commands that only write, and by the hook (.claude/hooks/guard-merge.js) for `gh api`.
test('both shells refuse writing a comment, and nothing refuses reading one', () => {
  const deny = JSON.parse(
    readFileSync(new URL('../.claude/settings.json', import.meta.url), 'utf8'),
  ).permissions.deny;
  for (const rule of ['gh pr comment:*', 'gh issue comment:*', 'gh pr review:*'])
    for (const shell of ['Bash', 'PowerShell'])
      assert.ok(deny.includes(`${shell}(${rule})`), `${shell}(${rule})`);
  for (const rule of deny) assert.doesNotMatch(rule, /^\w+\(gh api [^)]*(comments|reviews)/, rule);
});
