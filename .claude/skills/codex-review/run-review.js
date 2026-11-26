// Runs one Codex review of a committed snapshot (docs/AI_WORKFLOW.md §11.5, §11.7). Used by the
// codex-review skill; Claude runs it as a background command and is notified when it exits.
//
//   node .claude/skills/codex-review/run-review.js --id F-320 --mode checkpoint [--sha HEAD] [--base <ref>]
//   node .claude/skills/codex-review/run-review.js --id F-320 --mode rereview   [--sha HEAD] [--base <ref>]
//   node .claude/skills/codex-review/run-review.js --id F-320 --mode design --plan <file> [--sha <ref>]
//   node .claude/skills/codex-review/run-review.js --id F-320 --mode final [--sha HEAD]   (high risk: whole PR)
//   node .claude/skills/codex-review/run-review.js --id AUDIT-B --mode audit [--sha <commit on main>]
//       (a review section as it stands: the files of docs/reviews/AUDIT-B.md's Files table)
//   options: --owner-approved (only when the owner allowed rounds beyond the limits),
//            --target <ref> (the branch the pull request merges into, default origin/main: problems
//            found are judged pre-existing against it, F-251; for an audit, the branch its commit
//            must be on),
//            --dry-run (prompt only, no Codex)
//
// What it does:
//   1. Allocates the next round under a lock, so two reviews never share a round or an output
//      folder. Design reviews are D1, D2… and do not count. Code and audit rounds 1 to 5 run;
//      beyond 5, or after an escalation, only with --owner-approved (the owner's rule of
//      2026-11-19, F-251; the rule is roundAllowed in scripts/review-register.js, shared with the
//      GitHub check).
//   2. Adds a detached git worktree of the commit in ../petroleum-review/<unique>: Codex sees
//      exactly that commit (tracked files only), never the working tree Claude keeps editing.
//   3. Runs the Codex CLI (`codex exec`, installed by the official Codex plugin) with a read-only
//      sandbox, no connectors (`--disable apps`), the JSON output schema beside this file, and the
//      prompt built from prompt-template.md, the register's known findings and, for a re-review, the
//      findings to verify; at the reasoning effort EFFORT gives for the mode. The prompt sets a
//      reading budget (no handoff or feature documents, line ranges rather than whole files; an
//      audit reads its listed files whole), and each round's token count is recorded and printed.
//   4. Keeps everything Codex wrote outside the repository, in
//      ~/.petroleum-reviews/<ID>/<round>-<sha>-<n>/ (open security findings are not committed in
//      detail, and no real record ever goes into what Codex is given or what it writes).
//   5. Removes only the worktree it created, and prints the findings with probable duplicates, the
//      tier Codex found, and for an audit the files it did not read whole.
//   6. Records the round's issue count (new findings plus fixes Codex found not fixed, one problem
//      counted once) and stops the loop for the owner when the same fix is found not fixed two
//      rounds running without the count falling, or when Codex raises again a P1 or P2 that
//      Claude rejected or accepted (a disagreement on a significant issue).
//
// An audit (--mode audit) is a review of what stands, not of a change: it reads the section's
// files, and the shared files they depend on, at one commit on main, from the explicit list in the
// section's register. Unchanged code is in scope and nothing is "pre-existing". The first round
// reads every listed file whole; a later round reads what changed since the round before, what
// those changes affect, and verifies the fixes.
//
// Exit code 0: review completed (any verdict). 2: usage. 3: round limit reached (escalate to the
// owner). 4: Codex failed or returned malformed output. 5: git error. 6: review completed, and the
// loop must stop and be escalated to the owner (recurring findings or a disagreement).
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  auditedFiles,
  auditListDigest,
  changeTier,
  flaggedPreExisting,
  higherTier,
  nextReviewBase,
  parseAuditRegister,
  roundAllowed,
  roundOutcome,
} from '../../../scripts/review-register.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCHEMA = join(HERE, 'review-output.schema.json');
const TEMPLATE = join(HERE, 'prompt-template.md');
const CODEX_TIMEOUT_MS = 45 * 60 * 1000;
// Reasoning effort by mode (the owner's decision of 2026-11-11, to cut Codex usage): medium for the
// plan and the final review of the whole pull request, low (the model's own default, as the reviews
// pasted by hand used) for checkpoint reviews and re-reviews of fixes. An audit is read like a final
// review: it is the only review its files get.
const EFFORT = {
  design: 'medium',
  final: 'medium',
  audit: 'medium',
  checkpoint: 'low',
  rereview: 'low',
};

const argv = process.argv.slice(2);
const option = (name) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const flag = (name) => argv.includes(`--${name}`);

function fail(code, message) {
  console.error(message);
  process.exit(code);
}

const repoRoot = (() => {
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
  } catch {
    return fail(5, 'Not inside a git repository.');
  }
})();
const git = (...args) =>
  execFileSync('git', args, {
    cwd: repoRoot,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  }).trim();

/** A git question whose "no" is an ordinary answer: nothing printed, false when git refuses. */
const gitSays = (...args) => {
  try {
    execFileSync('git', args, { cwd: repoRoot, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
};

const id = option('id');
const mode = option('mode');
if (
  !id ||
  !/^[A-Za-z0-9-]+$/.test(id) ||
  !['design', 'checkpoint', 'rereview', 'final', 'audit'].includes(mode)
)
  fail(
    2,
    'Usage: run-review.js --id <F-###> --mode design|checkpoint|rereview|final [--sha] [--base] [--plan]\n' +
      '       run-review.js --id AUDIT-<A to H> --mode audit [--sha <commit on main>]',
  );
if (mode === 'design' && !option('plan')) fail(2, 'A design review needs --plan <file>.');
// An audit has its own register and its own kind of round; the two never mix.
const audit = mode === 'audit';
if (audit !== /^AUDIT-[A-Z]$/.test(id))
  fail(
    2,
    audit
      ? 'An audit is of one review section: --id AUDIT-<A to H>.'
      : `${id} is a review section: use --mode audit.`,
  );

const privateRoot = resolve(
  process.env.PETROLEUM_REVIEW_PRIVATE_DIR ?? join(homedir(), '.petroleum-reviews'),
  id,
);
mkdirSync(privateRoot, { recursive: true });
const statePath = join(privateRoot, 'state.json');

function withLock(fn) {
  const lockPath = join(privateRoot, 'lock');
  for (let attempt = 0; ; attempt += 1) {
    try {
      closeSync(openSync(lockPath, 'wx'));
      break;
    } catch {
      // A lock older than 2 minutes is left from a crash: allocation takes milliseconds.
      if (existsSync(lockPath) && Date.now() - statSync(lockPath).mtimeMs > 120_000)
        rmSync(lockPath, { force: true });
      else if (attempt > 200) fail(5, `Could not take the lock ${lockPath}.`);
      else Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
  try {
    const state = existsSync(statePath)
      ? JSON.parse(readFileSync(statePath, 'utf8'))
      : { rounds: [] };
    const out = fn(state);
    writeFileSync(`${statePath}.tmp`, JSON.stringify(state, null, 2));
    renameSync(`${statePath}.tmp`, statePath);
    return out;
  } finally {
    rmSync(lockPath, { force: true });
  }
}

let sha;
try {
  sha = git('rev-parse', `${option('sha') ?? 'HEAD'}^{commit}`);
} catch {
  fail(5, `Unknown commit ${option('sha') ?? 'HEAD'}.`);
}

// Known findings and findings to verify come from the register in the working tree (Claude's latest
// triage); for an audit, so does the list of files to read.
const registerPath = join(repoRoot, 'docs', 'reviews', `${id}.md`);
const registerText = existsSync(registerPath) ? readFileSync(registerPath, 'utf8') : '';

// An audit reads an explicit list at one commit on main (docs/AI_WORKFLOW.md §11.7).
let auditFiles = [];
let auditLeftOut = [];
if (audit) {
  if (!registerText)
    fail(2, `No docs/reviews/${id}.md: write the section's register, with its Files table, first.`);
  const register = parseAuditRegister(registerText);
  const listProblems = register.problems.filter((problem) =>
    /^(Files:|No "## Files"|The first line)/.test(problem),
  );
  if (listProblems.length) fail(2, `docs/reviews/${id}.md:\n  ${listProblems.join('\n  ')}`);
  auditFiles = auditedFiles(register);
  auditLeftOut = register.files.filter((file) => file.read !== 'yes');
  if (auditFiles.length === 0) fail(2, `docs/reviews/${id}.md lists no file to read.`);
  const absent = auditFiles.filter((path) => !gitSays('cat-file', '-e', `${sha}:${path}`));
  if (absent.length)
    fail(
      2,
      `Listed in docs/reviews/${id}.md but not in the repository at ${sha.slice(0, 7)}: ${absent.join(', ')}`,
    );
  // The gate accepts an audit only of a commit in main's history (pull requests are squashed).
  const target = option('target') ?? 'origin/main';
  const onMain = (option('target') ? [target] : [target, 'main']).some((ref) =>
    gitSays('merge-base', '--is-ancestor', sha, ref),
  );
  if (!onMain && !flag('dry-run'))
    fail(2, `${sha.slice(0, 7)} is not on ${target}: an audit reads a commit on main.`);
}

// Round allocation and the round limit, under the lock.
const allocation = withLock((state) => {
  // Rounds that count: completed ones, and ones still running (started within the Codex time limit).
  // Failed runs, dry runs and runs that crashed long ago do not count; their numbers are used again.
  const counts = (r) =>
    r.status === 'completed' ||
    (r.status === 'running' && Date.now() - Date.parse(r.startedAt) < CODEX_TIMEOUT_MS + 60_000);
  const code = state.rounds.filter((r) => r.mode !== 'design' && counts(r));
  const design = state.rounds.filter((r) => r.mode === 'design');
  let allowedBecause = null;
  if (mode !== 'design') {
    const completed = code.filter((r) => r.status === 'completed');
    const verdict = roundAllowed(
      code.length + 1,
      completed.map((r) => r.issues ?? r.findings ?? 0),
      { ownerApproved: flag('owner-approved'), escalated: Boolean(completed.at(-1)?.escalation) },
    );
    if (!verdict.allowed) return { refused: `${id}: ${verdict.reason}.`, limit: true };
    allowedBecause = verdict.reason;
  }
  // Each code review starts where the last completed one stopped, so the rounds form the chain
  // the evidence check requires (F-149-R1-02); the first starts at the merge base with main.
  // A final review (high risk and governance) always reads the whole pull request from the merge base.
  // An audit's base is the commit its previous round read (null for the first), used only to
  // point Codex at what changed since.
  let base = audit
    ? nextReviewBase(state.rounds)
    : (option('base') ??
      (mode === 'design' || mode === 'final' ? null : nextReviewBase(state.rounds)));
  if (mode === 'rereview' && !base)
    return {
      refused: 'No completed code review to re-review from; run a checkpoint review first.',
    };
  // The pull request's merge base with the branch it merges into: what "pre-existing" is judged
  // against in every code review, whatever commit the review's own diff starts at (F-251-D1-02,
  // D2-01).
  let mergeBase = null;
  if (!audit)
    try {
      mergeBase = git('merge-base', option('target') ?? 'origin/main', sha);
    } catch {
      if (!option('target')) mergeBase = git('merge-base', 'main', sha);
    }
  if (mode !== 'design' && !audit && !mergeBase)
    return { refused: `No merge base of ${sha} with ${option('target') ?? 'origin/main'}.` };
  if ((mode === 'checkpoint' || mode === 'final') && !base) base = mergeBase;
  if (base) base = git('rev-parse', `${base}^{commit}`);
  // A failed round (Codex error) does not count: its number is used again by the next attempt.
  const round = mode === 'design' ? `D${design.length + 1}` : String(code.length + 1);
  const dir = join(privateRoot, `${round}-${sha.slice(0, 7)}-${randomBytes(3).toString('hex')}`);
  state.rounds.push({
    round,
    mode,
    base: base ?? null,
    reviewed: sha,
    status: 'running',
    dir,
    startedAt: new Date().toISOString(),
  });
  return { round, base, mergeBase, dir, allowedBecause };
});
if (allocation.refused) {
  console.error(`${allocation.limit ? 'ROUND LIMIT' : 'REFUSED'}: ${allocation.refused}`);
  if (allocation.limit)
    console.error(
      'Stop here. Reaching the limit is not approval: unresolved P1 and P2 findings still block. ' +
        'Escalate to the owner in the pull request (docs/AI_WORKFLOW.md §11.5, step 7).',
    );
  process.exit(allocation.limit ? 3 : 2);
}
const { round, base, mergeBase, dir, allowedBecause } = allocation;
if (allowedBecause) console.log(`Allowed: ${allowedBecause}.`);
mkdirSync(dir, { recursive: true });

function finish(status, extra = {}) {
  withLock((state) => {
    const entry = state.rounds.find((r) => r.dir === dir);
    if (entry) Object.assign(entry, { status, finishedAt: new Date().toISOString(), ...extra });
  });
}

const findingRows = registerText
  .split(/\r?\n/)
  .filter((line) => line.startsWith(`| ${id}-`))
  .map((line) =>
    line
      .slice(1, -1)
      .split('|')
      .map((cell) => cell.trim()),
  );
const accepted = existsSync(join(repoRoot, 'docs', 'reviews', 'ACCEPTED.md'))
  ? readFileSync(join(repoRoot, 'docs', 'reviews', 'ACCEPTED.md'), 'utf8')
      .split(/\r?\n/)
      .filter((line) => /^\| A-\d+/.test(line))
  : [];
const known = [
  // A finding Claude set aside carries its evidence, so Codex can weigh it rather than repeat it.
  ...findingRows.map(
    ([fid, sev, status, , , where, summary, evidence]) =>
      `- ${fid} [${sev}, ${status}] ${where}: ${summary}` +
      (['rejected', 'duplicate', 'accepted-limitation', 'pre-existing'].includes(status) && evidence
        ? ` (Claude's evidence: ${evidence})`
        : ''),
  ),
  ...accepted.map((line) => `- accepted limit ${line}`),
];
const toVerify = findingRows.filter(
  ([, , status, , , , , , , , verified]) => status === 'fixed' && (!verified || verified === '—'),
);
const reopened = findingRows.filter(([, , status]) => status === 'confirmed');

let scope;
if (audit) {
  const list = auditFiles.map((path) => `- ${path}`).join('\n');
  scope =
    `AUDIT of review section ${id} as it stands at ${sha}. This is not a review of a change: the code below was built without an independent review, and all of it is in scope, whenever it was written. Nothing is "pre-existing": set pre_existing false on every finding.\n\n` +
    `The section's files (${auditFiles.length}; the reading budget below does not limit them):\n${list}\n\n` +
    (base
      ? `An earlier audit round read these files at ${base}. Start with \`git diff ${base} ${sha} -- <the files above>\`: read whole every listed file that changed or is new on the list, read again what those changes affect, and verify the fixes listed further down. A listed file that did not change was read in that round; open it again only where a change touches what it relies on.`
      : "Read every listed file whole, then follow each path through them: from the publisher's file or the request, through the loader or route, to the database and back to what a screen is given.") +
    '\nOpen a file that is not on the list only to settle a question about one that is, and say so in the finding. Put in files_not_read every listed file you did not read whole in this audit (in a later round: every changed one), with the reason; an empty array means you read them all.\n\n' +
    "Look for: who can see or change what (every route and every query, signed out, another organization, a non-admin, the wrong role); what a loader does with a malformed, missing, duplicated, revised or late row, and whether it can leave a half-written load on show; a missing value treated as zero, a unit or conversion applied silently, a rounded identifier, date or amount; history that can be edited or lost; what is sent to another company's service and what could make the Worker fetch an address it should not; limits on size, time and cost; a source line, date or warning that a screen should carry and does not; tests that do not test what they claim." +
    (auditLeftOut.length
      ? `\n\nLeft out of this audit by its register (say so in a finding if a reason does not hold):\n${auditLeftOut.map((file) => `- ${file.path} (${file.read})`).join('\n')}`
      : '') +
    '\n\nverdict is "approve" only when you report no P1 or P2 finding and every fix you were asked to verify is fixed.';
} else if (mode === 'design') {
  scope =
    'Review this plan before it is implemented. Use file "PLAN" for findings about the plan itself. ' +
    'Open only the existing files the plan names or builds on, and only the parts it relies on.' +
    `\n\n${readFileSync(resolve(option('plan')), 'utf8')}`;
} else if (mode === 'checkpoint') {
  scope =
    `Review every change from ${base} to ${sha}: start with \`git diff ${base} ${sha}\`. ` +
    'Open a changed file beyond its diff only where the diff alone cannot settle a question.';
} else if (mode === 'final') {
  scope =
    `FINAL review of a high-risk or governance pull request, the last before it merges automatically. Review the WHOLE pull request, every change from ${base} (on the base branch) to ${sha}: start with \`git diff ${base} ${sha}\`, and read a changed file whole only where its diff leaves a question open. ` +
    'Challenge the design as well as the code: security, permissions and organization isolation, units and exact numbers, migrations and data integrity, what is sent to an outside service, failure modes, missing tests. Earlier rounds do not vouch for anything: approve only if you would merge this exact commit yourself.';
} else {
  scope =
    `Targeted re-review. Review only what changed from ${base} (already reviewed) to ${sha}: run \`git diff ${base} ${sha}\`. ` +
    'Do not re-review unchanged code except to judge a fix, and then read only the lines around it. Open no documents.';
}
// What counts as pre-existing (F-251), for every code review: judged against the pull request's
// merge base, never against the start of this review's diff.
if (mode !== 'design' && !audit) {
  const preExisting = findingRows.filter(([, , status]) => status === 'pre-existing');
  scope +=
    `\n\nThe pull request's merge base with the branch it merges into is ${mergeBase}. Set pre_existing true on a finding only when the problem exists unchanged at ${mergeBase} (check with \`git show ${mergeBase}:<path>\`), lies outside the lines the pull request changes (\`git diff ${mergeBase} ${sha}\`), and the pull request neither introduces it, nor makes it reachable, nor makes it worse. Anything else, including a problem in unchanged code that a change of this pull request causes or exposes, is pre_existing false. Never set it on a security_sensitive finding.` +
    (preExisting.length
      ? '\nThese findings were recorded as pre-existing. If this commit introduces, exposes or worsens one of them, report it again with duplicate_of set to its ID and pre_existing false:\n' +
        preExisting
          .map(([fid, sev, , , , where, summary]) => `- ${fid} [${sev}] ${where}: ${summary}`)
          .join('\n')
      : '');
  if (mode === 'final')
    scope +=
      '\nverdict is "approve" only when every finding you report (any severity) is pre_existing true.';
}
const verify =
  toVerify.length || reopened.length
    ? 'Verify each of these fixes against the code at this commit and report it in verified_fixes ' +
      '(fixed / not-fixed / cannot-tell, with a one-line note):\n' +
      [...toVerify, ...reopened]
        .map(
          ([fid, sev, , , , where, summary, , fix]) =>
            `- ${fid} [${sev}] ${where}: ${summary} (fix: ${fix || 'none yet'})`,
        )
        .join('\n')
    : 'verified_fixes must be an empty array.';
const prompt = readFileSync(TEMPLATE, 'utf8')
  .replaceAll('{{MODE}}', mode)
  .replaceAll('{{ROUND}}', round)
  .replaceAll('{{SHA}}', sha)
  .replaceAll('{{SCOPE}}', scope)
  .replaceAll('{{KNOWN}}', known.length ? known.join('\n') : '- (none yet)')
  .replaceAll('{{VERIFY}}', verify);
writeFileSync(join(dir, 'prompt.md'), prompt);

if (flag('dry-run')) {
  finish('dry-run');
  console.log(
    `DRY RUN: round ${round}, ${mode}, ${base ?? '—'}..${sha}\nPrompt: ${join(dir, 'prompt.md')}`,
  );
  process.exit(0);
}

// The snapshot: a detached worktree of the commit, beside the repository, unique to this run.
const worktree = join(
  dirname(repoRoot),
  'petroleum-review',
  `${id}-${round}-${randomBytes(3).toString('hex')}`,
);
let created = false;
let exitCode = 0;
try {
  git('worktree', 'add', '--detach', worktree, sha);
  created = true;
  const rawPath = join(dir, 'raw.json');
  const quote = (arg) => (/[\s"&|<>^]/.test(arg) ? `"${arg.replace(/"/g, '\\"')}"` : arg);
  const args = [
    'exec',
    '--sandbox',
    'read-only',
    '--ephemeral',
    '--disable',
    'apps',
    '-c',
    `model_reasoning_effort=${EFFORT[mode]}`,
    ...(process.platform === 'win32' ? ['-c', 'windows.sandbox=unelevated'] : []),
    '--cd',
    worktree,
    '--output-schema',
    SCHEMA,
    '--output-last-message',
    rawPath,
    '-',
  ];
  // On Windows `codex` is an npm .cmd shim, which Node runs only through the shell: the arguments are
  // fixed strings and paths, quoted here; no text from the repository or the prompt reaches the shell.
  const windows = process.platform === 'win32';
  const run = spawnSync(
    windows ? ['codex', ...args].map(quote).join(' ') : 'codex',
    windows ? [] : args,
    {
      input: prompt,
      encoding: 'utf8',
      timeout: CODEX_TIMEOUT_MS,
      maxBuffer: 256 * 1024 * 1024,
      shell: windows,
    },
  );
  writeFileSync(join(dir, 'log.txt'), `${run.stdout ?? ''}\n${run.stderr ?? ''}`);
  // Codex prints "tokens used" and the count on the next line; kept per round to watch usage.
  const tokenMatch = /tokens used\s*\r?\n\s*([\d,]+)/.exec(
    `${run.stdout ?? ''}\n${run.stderr ?? ''}`,
  );
  const tokens = tokenMatch ? Number(tokenMatch[1].replaceAll(',', '')) : null;
  let review;
  try {
    review = JSON.parse(readFileSync(rawPath, 'utf8'));
    if (!['approve', 'needs-attention'].includes(review.verdict) || !Array.isArray(review.findings))
      throw new Error('shape');
  } catch {
    finish('failed', {
      note: `codex exit ${run.status}${run.error ? `, ${run.error.message}` : ''}`,
    });
    console.error(
      `Codex failed or returned malformed output (exit ${run.status}). Log: ${join(dir, 'log.txt')}`,
    );
    exitCode = 4;
  }
  if (review) {
    // Probable duplicates: Codex's own duplicate_of, or the same file within 10 lines of a known finding.
    for (const finding of review.findings) {
      // Unchanged code is in scope in an audit: nothing is pre-existing, whatever Codex flags.
      if (audit) finding.pre_existing = false;
      const near = findingRows.find(([, , , , , where]) => {
        const [file, line] = (where ?? '').split(':');
        return (
          file === finding.file &&
          finding.line_start != null &&
          Math.abs(Number(line) - finding.line_start) <= 10
        );
      });
      finding.probable_duplicate_of = finding.duplicate_of ?? near?.[0] ?? null;
    }
    writeFileSync(
      join(dir, 'result.json.tmp'),
      JSON.stringify({ id, round, mode, base, reviewed: sha, ...review }, null, 2),
    );
    renameSync(join(dir, 'result.json.tmp'), join(dir, 'result.json'));

    // The round's issue count, and whether the loop must stop for the owner (roundOutcome).
    // The tier Codex found for a change, against the tier its paths give (§11.6).
    let raise = null;
    if (!audit && mode !== 'design' && review.tier && mergeBase) {
      const paths = git('diff', '--name-only', '-z', '--no-renames', mergeBase, sha)
        .split('\0')
        .filter(Boolean);
      const byPath = changeTier(paths).tier;
      if (higherTier(byPath, review.tier) !== byPath) raise = { byPath, found: review.tier };
    }
    const previous =
      mode === 'design'
        ? null
        : withLock((state) =>
            state.rounds
              .filter((r) => r.mode !== 'design' && r.status === 'completed' && r.dir !== dir)
              .at(-1),
          );
    const { issues, notFixed, retriage, escalation } = roundOutcome({
      findings: review.findings,
      verifiedFixes: review.verified_fixes,
      previous: mode === 'design' ? undefined : (previous ?? null),
      known: findingRows.map(([fid, severity, status]) => ({ id: fid, severity, status })),
    });
    finish('completed', {
      verdict: review.verdict,
      findings: review.findings.length,
      issues,
      notFixed,
      escalation,
      effort: EFFORT[mode],
      tokens,
    });
    console.log(
      `Codex review ${id} round ${round} (${mode}) of ${sha.slice(0, 7)}${base ? ` from ${base.slice(0, 7)}` : ''}: ${review.verdict}`,
    );
    console.log(review.summary);
    review.findings.forEach((f, i) => {
      console.log(
        `\n${i + 1}. [${f.severity}/${f.category}${f.security_sensitive ? '/SECURITY' : ''}${f.needs_owner_decision ? '/OWNER' : ''}${flaggedPreExisting(f) ? '/PRE-EXISTING' : ''}] ${f.title}`,
      );
      console.log(
        `   ${f.file}:${f.line_start ?? '?'}${f.probable_duplicate_of ? `  (probable duplicate of ${f.probable_duplicate_of})` : ''}`,
      );
      console.log(`   ${f.body}\n   → ${f.recommendation}`);
    });
    for (const v of review.verified_fixes)
      console.log(`\nVerified ${v.id}: ${v.status}. ${v.note}`);
    if (review.tier && !audit)
      console.log(
        `\nTier Codex found: ${review.tier}${review.tier_reason ? ` (${review.tier_reason})` : ''}.`,
      );
    if (raise)
      console.log(
        `RAISE THE TIER: the changed files give ${raise.byPath}, Codex found ${raise.found}. Write "- Risk tier: ${raise.found}" in the register: the evidence check then holds the pull request to it (docs/AI_WORKFLOW.md §11.6). If you disagree, that is a disagreement for the owner, not yours to settle.`,
      );
    if (audit) {
      const notRead = Array.isArray(review.files_not_read) ? review.files_not_read : [];
      console.log(
        `\nList read: ${auditFiles.length} files, digest ${auditListDigest(auditFiles)} (the register's List column for this round).`,
      );
      if (notRead.length)
        console.log(
          `NOT READ WHOLE (${notRead.length}): this round does not cover them. Run another round for them, or record each as "left out: <reason>" in the Files table for the owner to accept:\n` +
            notRead.map((file) => `  - ${file.path}: ${file.reason}`).join('\n'),
        );
    }
    if (retriage.length)
      console.log(
        `\nRE-TRIAGE: Codex says this change now introduces, exposes or worsens ${retriage.join(', ')}, recorded as pre-existing. Set each to confirmed and fix it, or escalate; it may not stay pre-existing (F-251).`,
      );
    console.log(`\nIssues this round: ${issues} (the register's Findings column).`);
    console.log(
      `Codex usage: ${tokens === null ? 'not reported' : `${tokens.toLocaleString('en-US')} tokens`} at ${EFFORT[mode]} effort.`,
    );
    console.log(`Full result (private, outside the repository): ${join(dir, 'result.json')}`);
    if (escalation) {
      console.log(
        `\nESCALATE: ${escalation}. Stop the loop: record the findings, set the register's Status to escalated, and explain it to the owner in the pull request (docs/AI_WORKFLOW.md §11.5, step 7).`,
      );
      exitCode = 6;
    } else if (review.verdict === 'approve' && mode !== 'design' && notFixed.length) {
      // F-251-R5-01: an approval with a fix found not fixed is not the end of the loop.
      console.log(
        `\nCodex approved, but found ${notFixed.join(', ')} not fixed: set each back to confirmed and fix it; the loop is not over.`,
      );
    } else if (review.verdict === 'approve' && audit) {
      console.log(
        `\nCodex approved the section as it stands at ${sha.slice(0, 7)}. Record the round. The section is reviewed only once its tests and its reconciliation have passed at this commit and the owner has signed it off (docs/AI_WORKFLOW.md §11.7).`,
      );
    } else if (review.verdict === 'approve' && mode !== 'design') {
      console.log(
        '\nCodex approved: stop the loop. Record the round, then run the evidence check (node scripts/review-gate.js) and let CI run.',
      );
    }
  }
} catch (error) {
  finish('failed', { note: error.message });
  console.error(`Review failed: ${error.message}`);
  exitCode = 5;
} finally {
  if (created) {
    try {
      git('worktree', 'remove', '--force', worktree);
    } catch {
      console.error(
        `Could not remove the snapshot ${worktree}; remove it with: git worktree remove --force "${worktree}"`,
      );
    }
  }
}
process.exit(exitCode);
