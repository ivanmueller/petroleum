#!/usr/bin/env node
// How Claude merges (F-320, F-387; docs/AI_WORKFLOW.md §11.6, "How Claude merges"):
//
//   node scripts/review-auto-merge.js <pull request number>
//
// The one operation Claude uses for a merge, in every kind of session (the owner's decision of
// 2026-12-02, F-387: a ready pull request merges with no step from the owner). It never merges: it
// switches GitHub's automatic merging on, and GitHub merges once `check` and `Merge policy`, required
// on `main` from GitHub Actions, up to date, have passed; a governance change or a migration also
// waits there for the owner's label. Before it asks, it checks, itself, so that it fails early and
// says why:
//   1. the pull request is open, not a draft, into `main`, from this repository;
//   2. its head is the commit checked out here, with nothing uncommitted;
//   3. the evidence check passes for that commit (scripts/review-gate.js), with the owner's leave for a
//      review round beyond the limit when GitHub's own records show it, read by the same function as
//      the Merge policy reads it (scripts/review-approval.js; F-396);
//   4. GitHub enforces `check` and `Merge policy` on `main`, from GitHub Actions, up to date (read every
//      time: the ruleset was once found switched off, 2026-12-02);
//   5. no other open pull request changes the merge rules (F-151-R2-01);
//   6. the pull request's state, read last, which decides what is asked:
//      - behind `main`: nothing is asked. Bring `origin/main` into the branch, push, run this again
//        (also when automatic merging is already on: it cannot merge a branch that is behind);
//      - waiting (a check pending or failing, or the owner's label missing): automatic merging is
//        switched on. Outside a cloud session by GitHub's GraphQL request naming the checked commit
//        (expectedHeadOid); in a cloud session, which has no GraphQL, by the session's own route,
//        which names no commit, so the answer is read back and automatic merging is kept only when
//        it is on for the checked commit, by squash, into `main`. A later push cannot merge unread
//        code by it: each new head gets its own `Merge policy` run;
//      - GitHub could merge it now: nothing is asked (exit 2), and the owner merges with one click.
//        GitHub refuses automatic merging for such a pull request, and a merge request cannot name
//        the branch it merges into, so the script does not merge (F-387-R1-01; F-393). Run right
//        after the push, while the checks are pending, this case does not arise.
// Never `gh pr merge`, never `--admin`.
//
// Exit codes: 0 automatic merging is on (or already was), or it has already merged the checked
// commit; 1 refused before asking, nothing changed; 2 everything checked and GitHub could merge it
// now: ready, the owner merges; 3 GitHub refused the request, nothing changed; 4 the request was sent
// but its result could not be confirmed, so automatic merging may be on: look; 5 the pull request is
// merged, but not the checked commit into `main`: tell the owner at once.
import { execFileSync, spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { EXTRA_ROUND_LABEL, ownerAllowedExtraRound } from './review-approval.js';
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

/**
 * The pull request's timeline, cut down by GitHub's own jq to the changes of the extra-round label,
 * each with only the fields scripts/review-approval.js reads, one JSON text per line (F-396-D1-02:
 * a whole timeline can outgrow the output buffer). `performed_via_github_app` is kept only when the
 * event has it, so a missing field stays missing and is refused there.
 */
export const EXTRA_ROUND_TIMELINE_JQ =
  '.[] | select((.event == "labeled" or .event == "unlabeled") and .label.name == ' +
  JSON.stringify(EXTRA_ROUND_LABEL) +
  ') | ({event, created_at, label: {name: .label.name}, actor: {login: .actor.login, type: .actor.type}}' +
  ' + (if has("performed_via_github_app") then {performed_via_github_app} else {} end)) | tojson';

/** The evidence check's command line for `sha`, with the owner's extra-round leave when found. */
export function gateArgs(sha, ownerApprovedExtraRound = false) {
  return [
    'scripts/review-gate.js',
    '--base',
    'origin/main',
    '--head',
    sha,
    ...(ownerApprovedExtraRound === true ? ['--owner-approved-extra-round'] : []),
  ];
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

/**
 * What GitHub's merge state calls for: 'merge' (GitHub could merge it now), 'wait' (a required check
 * is pending or failing, or the owner's label is missing: automatic merging), 'behind', 'dirty', or
 * 'unknown' (GitHub has not worked it out yet).
 */
export function nextStep(state) {
  switch (state) {
    case 'blocked':
      return 'wait';
    case 'behind':
      return 'behind';
    case 'clean':
    case 'unstable':
    case 'has_hooks':
      return 'merge';
    case 'dirty':
      return 'dirty';
    default:
      return 'unknown';
  }
}

/** A cloud session (Claude Code on the web), which has no GraphQL. */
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

/** A cloud session's own route to automatic merging; it names no commit (gh's arguments). */
const cloudRoute = ({ repo, number }) => `repos/${repo}/pulls/${number}/ccr/auto_merge`;
export const cloudEnableRequest = (pr) => [
  'api',
  '-X',
  'PUT',
  cloudRoute(pr),
  '-f',
  'merge_method=squash',
];
export const cloudDisableRequest = (pr) => ['api', '-X', 'DELETE', cloudRoute(pr)];

/**
 * GitHub's own answer refusing the request (an HTTP 4xx other than a timeout or rate limit, or a
 * GraphQL error), as opposed to a request whose fate is unknown (a lost connection, a 5xx): only the
 * first means nothing changed (F-320-D1-04).
 */
export const isDefiniteRefusal = (message) =>
  /\(HTTP 4(?!08|29)\d\d\)/.test(message) || /^GraphQL: /m.test(message);

/** The command that switches it off again, for the message after an unconfirmed request. */
const disableHint = (number) =>
  `gh pr merge ${number} --disable-auto (or, on the pull request's page on github.com, "Disable auto-merge")`;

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
  // Whether the owner allowed a round beyond the limit (step 3); the refusal as behind says so.
  let extraRound = false;
  const behind = (state) =>
    new Refusal(
      `#${number} is behind main${state.auto_merge ? ' (automatic merging is on, and cannot merge it so)' : ''}: bring origin/main into the branch (git fetch origin main, git merge origin/main; never a rebase), ${extraRound ? 'push, and run this again: its own evidence check reads the label owner-approved-extra-review-round, which the evidence check run by hand cannot (F-396-R1-01)' : 'run the evidence check, push, and run this again'}.`,
    );
  // Automatic merging already on is answered only at the end, after every check and after main was
  // fetched: GitHub may not say "behind" yet, or may say "blocked" for a pending check as well
  // (F-387-R1-02).
  const sha = pr.head.sha;

  // 2. Its head is the commit checked out here, with nothing uncommitted.
  const head = read('HEAD', () => io.git(['rev-parse', 'HEAD']).trim());
  if (head !== sha)
    throw new Refusal(
      `#${number}'s head is ${sha.slice(0, 7)}, but ${head.slice(0, 7)} is checked out here: push, or check it out.`,
    );
  if (read('the working tree', () => io.git(['status', '--porcelain']).trim()) !== '')
    throw new Refusal('the working tree has uncommitted changes.');

  // 3. The evidence check, run here, not taken on anyone's word. The owner's leave for a round
  // beyond the limit is read from GitHub's records as the Merge policy reads it: the labels' first
  // page, as the workflow does (F-396-D1-03), then the label's changes in the timeline, judged by
  // the same function. Never looser than the Merge policy, which still decides the merge.
  read('main', () => io.git(['fetch', '--quiet', 'origin', 'main']));
  const labels = ghLines(`the labels of #${number}`, [
    'api',
    `repos/${repo}/issues/${number}/labels`,
    '--jq',
    '.[].name',
  ]);
  if (labels.includes(EXTRA_ROUND_LABEL)) {
    const timeline = read(`the timeline of #${number}`, () =>
      io
        .gh([
          'api',
          '--paginate',
          `repos/${repo}/issues/${number}/timeline?per_page=100`,
          '--jq',
          EXTRA_ROUND_TIMELINE_JQ,
        ])
        .split('\n')
        .filter((line) => line.trim() !== '')
        .map((line) => JSON.parse(line)),
    );
    extraRound = ownerAllowedExtraRound({
      owner: repo.split('/')[0],
      extraRoundLabelPresent: true,
      timeline,
    });
    io.out(
      extraRound
        ? `The owner allowed a review round beyond the limit (label ${EXTRA_ROUND_LABEL}, added by the owner in person).`
        : `The label ${EXTRA_ROUND_LABEL} is on #${number}, but not as the owner's own: not counted.`,
    );
  }
  const gate = io.gate(sha, { ownerApprovedExtraRound: extraRound });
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
  const step = nextStep(last.mergeable_state);
  if (step === 'dirty') throw new Refusal('it conflicts with main.');
  // Behind, by GitHub's word or by git's (main's tip, fetched above, is not in the head): read
  // before anything else, since automatic merging cannot merge a branch that is behind (F-387-D1-01).
  let containsMain = true;
  try {
    io.git(['merge-base', '--is-ancestor', 'origin/main', sha]);
  } catch {
    containsMain = false;
  }
  if (step === 'behind' || !containsMain) throw behind(last);
  if (last.auto_merge) {
    io.out(`Automatic merging is already on for #${number}; nothing changed.`);
    return 0;
  }
  if (step === 'unknown')
    throw new Refusal(
      `GitHub has not worked out whether it can merge yet ("${last.mergeable_state}"); try again in a minute.`,
    );

  // GitHub could merge it now. It refuses automatic merging for such a pull request, and no merge
  // request can name the branch it merges into, so nothing is asked (F-387-R1-01).
  if (step === 'merge')
    throw new Refusal(
      `everything is checked and GitHub could merge #${number} at ${sha.slice(0, 7)} now, so automatic merging cannot be switched on for it: it is ready, and the owner merges it with one click (Squash and merge).`,
      2,
    );

  const cloud = isCloud(io.env);
  const target = { repo, number, sha, nodeId: last.node_id };
  const request = cloud ? cloudEnableRequest(target) : enableRequest(target);
  const switchOff = () => io.gh(cloud ? cloudDisableRequest(target) : disableRequest(target));

  // The request. From here on, a failure may have left automatic merging on
  // (F-320-D1-04, F-387-D1-04).
  let refused = null;
  let definite = false;
  try {
    io.gh(request);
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
    // Merged while being confirmed: by automatic merging once its checks passed. Only the checked
    // commit, into main, may have merged; anything else is told to the owner.
    // Still into main, of this repository: the cloud route names no commit and no branch, so a
    // base changed between the last read and the request is caught here.
    const moved = after.base?.ref !== 'main' || after.base?.repo?.full_name !== repo;
    if (after.merged) {
      if (after.head?.sha === sha && !moved) {
        io.out(`#${number} is merged at ${sha.slice(0, 7)} (squash).`);
        return 0;
      }
      throw new Refusal(
        moved
          ? `#${number} is merged, but into "${after.base?.ref}", not into main: its base was changed while this ran. Tell the owner at once.`
          : `#${number} is merged, but at ${String(after.head?.sha).slice(0, 7)}, not at the commit checked here (${sha.slice(0, 7)}). Tell the owner at once.`,
        5,
      );
    }
    if (
      after.auto_merge &&
      after.auto_merge.merge_method === 'squash' &&
      after.head?.sha === sha &&
      !moved
    ) {
      io.out(
        `Automatic merging is on for #${number} at ${sha.slice(0, 7)} (squash). GitHub merges once every required check passes.`,
      );
      return 0;
    }
    // GitHub refused this request, so whatever is on was not switched on by it (the owner, perhaps):
    // left as it is, for the owner to look at (F-320-R2-01).
    if (after.auto_merge && refused !== null && definite)
      throw new Refusal(
        `GitHub refused the request (${refused}), yet automatic merging is on for #${number} (method ${after.auto_merge.merge_method}): not switched on by this request, so left as it is. Tell the owner.`,
        4,
      );
    // On, but for another commit or another method: switched off again at once, and read again to
    // see that it is off (F-387-D1-04).
    if (after.auto_merge) {
      let off = false;
      try {
        switchOff();
        off = JSON.parse(io.gh(['api', `repos/${repo}/pulls/${number}`])).auto_merge == null;
      } catch {
        // Not known to be off; the message says how to switch it off.
      }
      throw new Refusal(
        `automatic merging came on for #${number}, but not as asked (method ${after.auto_merge.merge_method}, head ${String(after.head?.sha).slice(0, 7)}, checked ${sha.slice(0, 7)}, into "${after.base?.ref}"). ${off ? 'It was switched off again; look at the pull request, then run this again.' : `Switching it off could not be confirmed: ${disableHint(number)}`}`,
        4,
      );
    }
    if (refused !== null && definite)
      throw new Refusal(
        `GitHub refused: ${refused}. Nothing changed. Watch the two required checks on ${sha.slice(0, 7)}, and run this again once they have passed: it then says the pull request is ready.`,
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
    gate: (sha, { ownerApprovedExtraRound = false } = {}) => {
      const result = spawnSync(process.execPath, gateArgs(sha, ownerApprovedExtraRound), {
        cwd: root,
        encoding: 'utf8',
      });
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
