#!/usr/bin/env node
// How Claude asks for a merge (F-320; docs/AI_WORKFLOW.md §11.6, "How Claude merges"):
//
//   node scripts/review-auto-merge.js <pull request number>
//
// The one operation Claude uses to ask for a merge. It can only switch GitHub's automatic merging on;
// it never merges. GitHub then merges once every required check passes. Before it asks, it checks,
// itself, each thing the rules require:
//   1. the pull request is open, not a draft, into `main`, from this repository;
//   2. its head is the commit checked out here, with nothing uncommitted;
//   3. the evidence check passes for that commit (scripts/review-gate.js);
//   4. GitHub enforces `check` and `Merge policy` on `main`, from GitHub Actions, up to date (read every
//      time: the ruleset was once found switched off, 2026-12-02);
//   5. no other open pull request changes the merge rules (F-151-R2-01);
//   6. GitHub could not merge it now (a check pending or failing, or not up to date), read last.
// The request itself is GitHub's own GraphQL "enable auto-merge", naming the checked commit
// (expectedHeadOid), which GitHub refuses when the pull request could merge at the moment of the call,
// so it never merges at once. Never `gh pr merge --auto`: when GitHub could merge, it merges at once.
//
// In a cloud session it checks all of the above and then stops (exit 2): the pull request is ready,
// and the owner merges. A cloud session cannot reach GitHub's GraphQL, and its own route to automatic
// merging names no commit and cannot be shown to refuse at the moment a pull request becomes
// mergeable (F-320-D1-01, D1-02; the owner, 2026-12-02); GitHub also refuses it for a draft, so a draft
// cannot hold the pull request while it is asked (tried 2026-12-02).
//
// Exit codes: 0 automatic merging is on (or already was); 1 refused before asking, nothing changed;
// 2 a cloud session: everything checked, nothing asked, the owner merges;
// 3 GitHub refused the request, nothing changed; 4 the request was sent but its result could not be
// confirmed, so automatic merging may be on; 5 the pull request was merged, which this operation must
// never do (F-320's assumption is broken: tell the owner at once).
import { execFileSync, spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { changesRules } from './review-register.js';

export const REQUIRED_CHECKS = ['check', 'Merge policy'];
/** GitHub Actions, the only app whose checks count (docs/AI_WORKFLOW.md §11.9). */
export const ACTIONS_APP = 15368;
/** GitHub lists at most this many files of a pull request; one at the limit may hide a rules file. */
export const FILE_LIST_LIMIT = 3000;
const READ_BACK_TRIES = 5;
const READ_BACK_PAUSE_MS = 2000;

export class Refusal extends Error {
  constructor(message, code = 1) {
    super(message);
    this.code = code;
  }
}

/** The repository named by a GitHub remote address, or null. */
export function parseRepo(url) {
  const match =
    /^(?:https:\/\/github\.com\/|ssh:\/\/git@github\.com\/|git@github\.com:)([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/.exec(
      String(url).trim(),
    );
  return match ? `${match[1]}/${match[2]}` : null;
}

/** Why this pull request may not have automatic merging switched on, or null. */
export function pullRequestProblem(pr, repo, number) {
  if (!pr || pr.number !== number) return `GitHub did not return pull request #${number}.`;
  if (pr.merged) return `#${number} is already merged.`;
  if (pr.state !== 'open') return `#${number} is not open.`;
  if (pr.draft) return `#${number} is a draft.`;
  if (pr.base?.ref !== 'main') return `#${number} is not into main.`;
  if (pr.base?.repo?.full_name !== repo) return `#${number} is not into ${repo}.`;
  if (pr.head?.repo?.full_name !== repo) return `#${number} comes from another repository.`;
  if (!/^[0-9a-f]{40}$/.test(String(pr.head?.sha))) return `#${number} has no head commit.`;
  return null;
}

/** Why GitHub's rules for main do not enforce the Merge policy, or null (rules/branches/main). */
export function rulesProblem(rules) {
  if (!Array.isArray(rules)) return 'could not read the rules of main.';
  const enforcing = rules.some((rule) => {
    if (rule?.type !== 'required_status_checks') return false;
    const parameters = rule.parameters ?? {};
    if (parameters.strict_required_status_checks_policy !== true) return false;
    const checks = parameters.required_status_checks ?? [];
    return REQUIRED_CHECKS.every((name) =>
      checks.some((check) => check?.context === name && check?.integration_id === ACTIONS_APP),
    );
  });
  return enforcing
    ? null
    : `GitHub does not require "${REQUIRED_CHECKS.join('" and "')}" from GitHub Actions, up to date, on main: the ruleset may be off. Not switching automatic merging on; tell the owner (Settings → Rules → Rulesets → main → Active).`;
}

/** The open pull requests other than `number` that change the merge rules, failing closed. */
export function rulesChangesOpen(openPullRequests, number) {
  return openPullRequests
    .filter((pr) => pr.number !== number)
    .filter((pr) => pr.files.length >= FILE_LIST_LIMIT || changesRules(pr.files))
    .map((pr) => pr.number);
}

/** Why GitHub's merge state forbids asking now, or null. Only a waiting pull request may be asked for. */
export function mergeStateProblem(state) {
  switch (state) {
    case 'blocked':
    case 'behind':
      return null;
    case 'clean':
    case 'unstable':
    case 'has_hooks':
      return 'GitHub could merge it now, so automatic merging cannot be switched on without risking a merge at once. Say it is ready; the owner merges.';
    case 'dirty':
      return 'it conflicts with main.';
    default:
      return `GitHub has not worked out whether it can merge yet ("${state}"); try again in a minute.`;
  }
}

/** A cloud session (Claude Code on the web), which stops before asking. */
export const isCloud = (env) =>
  Boolean(env.CLAUDE_CODE_REMOTE) && !/^(0|false)$/i.test(env.CLAUDE_CODE_REMOTE);

const ENABLE_MUTATION =
  'mutation($id: ID!, $sha: GitObjectID!) { enablePullRequestAutoMerge(input: {pullRequestId: $id, mergeMethod: SQUASH, expectedHeadOid: $sha}) { clientMutationId } }';

/** The command that asks GitHub to switch automatic merging on (gh's arguments). */
export function enableRequest({ nodeId, sha }) {
  return [
    'api',
    'graphql',
    '-f',
    `query=${ENABLE_MUTATION}`,
    '-f',
    `id=${nodeId}`,
    '-f',
    `sha=${sha}`,
  ];
}

const DISABLE_MUTATION =
  'mutation($id: ID!) { disablePullRequestAutoMerge(input: {pullRequestId: $id}) { clientMutationId } }';

/** The command that switches it off again (gh's arguments). */
export function disableRequest({ nodeId }) {
  return ['api', 'graphql', '-f', `query=${DISABLE_MUTATION}`, '-f', `id=${nodeId}`];
}

/**
 * GitHub's own answer refusing the request (an HTTP 4xx other than a timeout or rate limit, or a
 * GraphQL error), as opposed to a request whose fate is unknown (a lost connection, a 5xx): only the
 * first means nothing changed (F-320-D1-04).
 */
export const isDefiniteRefusal = (message) =>
  /\(HTTP 4(?!08|29)\d\d\)/.test(message) || /^GraphQL: /m.test(message);

/** The command that switches it off again, for the message after an unconfirmed request. */
const disableHint = (number) => `gh pr merge ${number} --disable-auto`;

/**
 * Everything the operation does, with git, gh, the gate and the clock given as `io` so the tests run
 * it without a network. Returns the exit code; writes what it found to io.out and io.err.
 */
export async function run(args, io) {
  try {
    return await ask(args, io);
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    io.err(`Not switched on: ${error.message}`);
    return error.code;
  }
}

async function ask(args, io) {
  if (args.length !== 1 || !/^[1-9][0-9]{0,9}$/.test(args[0]))
    throw new Refusal('usage: node scripts/review-auto-merge.js <pull request number>');
  const number = Number(args[0]);
  const read = (what, fn) => {
    try {
      return fn();
    } catch (error) {
      throw new Refusal(`could not read ${what}: ${String(error.message).split('\n')[0]}`);
    }
  };
  const ghJson = (what, ghArgs) => read(what, () => JSON.parse(io.gh(ghArgs)));
  const ghLines = (what, ghArgs) =>
    read(what, () =>
      io
        .gh(ghArgs)
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean),
    );

  const repo = parseRepo(read('the remote', () => io.git(['remote', 'get-url', 'origin'])));
  if (!repo) throw new Refusal('the remote "origin" is not a GitHub repository.');
  const readPullRequest = () => ghJson(`#${number}`, ['api', `repos/${repo}/pulls/${number}`]);

  // 1. The pull request.
  const pr = readPullRequest();
  const problem = pullRequestProblem(pr, repo, number);
  if (problem) throw new Refusal(problem);
  if (pr.auto_merge) {
    io.out(`Automatic merging is already on for #${number}; nothing changed.`);
    return 0;
  }
  const sha = pr.head.sha;

  // 2. Its head is the commit checked out here, with nothing uncommitted.
  const head = read('HEAD', () => io.git(['rev-parse', 'HEAD']).trim());
  if (head !== sha)
    throw new Refusal(
      `#${number}'s head is ${sha.slice(0, 7)}, but ${head.slice(0, 7)} is checked out here: push, or check it out.`,
    );
  if (read('the working tree', () => io.git(['status', '--porcelain']).trim()) !== '')
    throw new Refusal('the working tree has uncommitted changes.');

  // 3. The evidence check, run here, not taken on anyone's word.
  read('main', () => io.git(['fetch', '--quiet', 'origin', 'main']));
  const gate = io.gate(sha);
  if (gate.status !== 0)
    throw new Refusal(
      `the evidence check (scripts/review-gate.js) refuses ${sha.slice(0, 7)}:\n${gate.output}`,
    );

  // 4. GitHub enforces the Merge policy on main, read now.
  const rulesWrong = rulesProblem(
    ghJson('the rules of main', ['api', `repos/${repo}/rules/branches/main?per_page=100`]),
  );
  if (rulesWrong) throw new Refusal(rulesWrong);

  // 5. No other change of the merge rules open.
  const open = ghLines('the open pull requests', [
    'api',
    '--paginate',
    `repos/${repo}/pulls?state=open&base=main&per_page=100`,
    '--jq',
    '.[].number',
  ]).map(Number);
  const withFiles = open
    .filter((other) => other !== number)
    .map((other) => ({
      number: other,
      files: ghLines(`the files of #${other}`, [
        'api',
        '--paginate',
        `repos/${repo}/pulls/${other}/files?per_page=100`,
        '--jq',
        '.[] | .filename, (.previous_filename // empty)',
      ]),
    }));
  const rulesChanges = rulesChangesOpen(withFiles, number);
  if (rulesChanges.length)
    throw new Refusal(
      `a change of the merge rules (#${rulesChanges.join(', #')}) is open: no automatic merging of other pull requests until it is merged or closed (docs/AI_WORKFLOW.md §11.6).`,
    );

  // 6. Last, just before asking: still the same pull request, at the same commit, and waiting.
  const last = readPullRequest();
  const lastProblem = pullRequestProblem(last, repo, number);
  if (lastProblem) throw new Refusal(lastProblem);
  if (last.head.sha !== sha)
    throw new Refusal(
      `#${number} gained a commit (${last.head.sha.slice(0, 7)}) while it was being checked; run this again.`,
    );
  if (last.auto_merge) {
    io.out(`Automatic merging is already on for #${number}; nothing changed.`);
    return 0;
  }
  if (last.mergeable_state === 'dirty') throw new Refusal(mergeStateProblem('dirty'));
  if (isCloud(io.env))
    throw new Refusal(
      `a cloud session does not switch automatic merging on (F-320). Everything else is checked: #${number} at ${sha.slice(0, 7)} is ready; say so, and the owner merges once \`check\` and \`Merge policy\` pass.`,
      2,
    );
  const stateWrong = mergeStateProblem(last.mergeable_state);
  if (stateWrong) throw new Refusal(stateWrong);

  // The request. From here on, a failure may have left automatic merging on (F-320-D1-04).
  let refused = null;
  let definite = false;
  try {
    io.gh(enableRequest({ nodeId: last.node_id, sha }));
  } catch (error) {
    refused = String(error.message).trim().split('\n')[0];
    definite = isDefiniteRefusal(String(error.message));
  }
  for (let attempt = 1; attempt <= READ_BACK_TRIES; attempt += 1) {
    let after;
    try {
      after = JSON.parse(io.gh(['api', `repos/${repo}/pulls/${number}`]));
    } catch {
      if (attempt < READ_BACK_TRIES) await io.sleep(READ_BACK_PAUSE_MS);
      continue;
    }
    // Merged while being confirmed: by automatic merging once its checks passed (the intended path),
    // by the owner, or at the moment of the request (which must never happen). The answer cannot tell
    // which, so it is never reported as done, and the owner looks (F-320-R1-02).
    if (after.merged)
      throw new Refusal(
        `#${number} was merged while the request was being confirmed. Through automatic merging after its checks passed, that is the intended path; if it merged at the moment of the request, this operation's safeguard failed. Tell the owner, who looks at when the checks passed and when it merged (F-320).`,
        5,
      );
    if (after.auto_merge && after.auto_merge.merge_method === 'squash' && after.head?.sha === sha) {
      io.out(
        `Automatic merging is on for #${number} at ${sha.slice(0, 7)} (squash). GitHub merges once every required check passes.`,
      );
      return 0;
    }
    // On, but for another commit or another method (GitHub's expectedHeadOid should make this
    // impossible): switched off again at once.
    // GitHub refused this request, so whatever is on was not switched on by it (the owner, perhaps):
    // left as it is, for the owner to look at (F-320-R2-01).
    if (after.auto_merge && refused !== null && definite)
      throw new Refusal(
        `GitHub refused the request (${refused}), yet automatic merging is on for #${number} (method ${after.auto_merge.merge_method}): not switched on by this request, so left as it is. Tell the owner.`,
        4,
      );
    if (after.auto_merge) {
      let off = false;
      try {
        io.gh(disableRequest({ nodeId: last.node_id }));
        off = true;
      } catch {
        // Left on; the message says how to switch it off.
      }
      throw new Refusal(
        `automatic merging came on for #${number}, but not as asked (method ${after.auto_merge.merge_method}, head ${String(after.head?.sha).slice(0, 7)}, checked ${sha.slice(0, 7)}). ${off ? 'It was switched off again; look at the pull request, then run this again.' : `Switching it off failed: ${disableHint(number)}`}`,
        4,
      );
    }
    if (refused !== null && definite)
      throw new Refusal(
        `GitHub refused: ${refused}. Nothing changed; say the pull request is ready, and the owner merges.`,
        3,
      );
    throw new Refusal(
      refused === null
        ? `GitHub accepted the request but #${number} shows no automatic merging. Look at the pull request before anything else.`
        : `the request's answer was lost (${refused}) and #${number} shows no automatic merging yet: it MAY still come on. Look at the pull request again in a minute; to turn it off: ${disableHint(number)}`,
      4,
    );
  }
  throw new Refusal(
    `the request was sent${refused === null ? '' : ` (answer: ${refused})`} but #${number} could not be read back: automatic merging MAY be on. Look at the pull request; to turn it off: ${disableHint(number)}`,
    4,
  );
}

function main() {
  const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
  const io = {
    env: process.env,
    git: (args) =>
      execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }),
    gh: (args) => {
      try {
        return execFileSync('gh', args, {
          cwd: root,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        });
      } catch (error) {
        // GitHub's own answer (gh writes it to stderr), not node's "Command failed" line.
        throw new Error(String(error.stderr || error.message).trim() || 'gh failed', {
          cause: error,
        });
      }
    },
    gate: (sha) => {
      const result = spawnSync(
        process.execPath,
        ['scripts/review-gate.js', '--base', 'origin/main', '--head', sha],
        { cwd: root, encoding: 'utf8' },
      );
      return {
        status: result.status,
        output: `${result.stdout ?? ''}${result.stderr ?? ''}`.trim(),
      };
    },
    sleep: (ms) => wait(ms),
    out: (line) => process.stdout.write(`${line}\n`),
    err: (line) => process.stderr.write(`${line}\n`),
  };
  run(process.argv.slice(2), io).then((code) => process.exit(code));
}

if (
  process.argv[1] &&
  realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
)
  main();
