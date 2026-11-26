# Plan: a review loop that ends (F-324)

Written on 2026-11-26 at the owner's request, after a day in which one documents-only change went through
fourteen Codex runs in two pull requests and did not merge. This is the brief for the session that builds
the fix. It is a plan, not a rule: the rules are `docs/AI_WORKFLOW.md` §11.5 to §11.8 until F-324 changes
them.

**Changed after Codex's design review (2026-11-26, the owner's choices; `docs/DECISIONS.md`, "A review loop
that ends"):** R3, for a P1 or a security finding, needs Codex's own word as well as unchanged lines. R1's
verification may raise a finding on anything its diff causes, a deleted line included, and verifies again
each earlier fix of a serious finding. A finding of the last round is deferred, not fixed. Audits keep their
statuses and their five rounds. The rules as built are `docs/AI_WORKFLOW.md` §11.5; where this file differs,
that one holds.

## 1. The problem, in one sentence

**The loop has no way to finish:** every round is a new, complete, adversarial inspection, every fix adds
text that the next round inspects, and one finding of middling severity anywhere is enough to refuse the
merge, so the loop ends only when a fresh full read finds nothing at all, which almost never happens.

## 2. The evidence

| Pull request | What it was | Codex runs | Outcome |
|---|---|---|---|
| F-316 (#4) | A twelve-line fix to one workflow | 1 design, 7 final | No round approved; the owner merged by hand |
| F-318 (#5) | Two rule changes | 1 design, 1 final | Approved with 2 small findings: the only one that ended by itself |
| F-319 (#10) | Rule documents brought up to date | 1 design, 5 final | Stopped at the limit; closed unmerged |
| F-319-2 (#11) | The same, smaller | 2 design, 6 final | Stopped after the extra round the owner approved |

F-319 and F-319-2 together: findings per round ran 5, 2, 1, 1, 1, 2, then 5, 1, 2, 2, 1, 1, 4, 1. Never zero.
About 970,000 Codex tokens on 2026-11-26. Almost every fix was verified by the next round; each round
still found something new, somewhere else.

What the findings were about:

- **Behaviour that already exists on `main`,** which the change only described: that `gh pr merge --auto`
  merges at once when checks are green; that the browser tests' setup can reach a hosted database; that a
  deploy and a load can overlap. Real, and none of them made worse by the pull request.
- **Remote cases of Git configuration** in a step of written instructions: a local branch named like a
  remote one, tag pruning, a custom fetch mapping, hidden untracked files.
- **The text of the previous fix.** Each fix was a few new sentences, and the next round inspected them.

## 3. Root causes, each with where it lives

1. **Every code review is a full, fresh inspection.** `--mode final` gives Codex the whole diff from the
   base branch each time (`run-review.js`, the scopes built around line 400 to 440), and a governance or
   high-risk pull request must end on a final review (`registerBlockers` in `scripts/review-register.js`,
   the governance blockers in `evaluate` in `scripts/review-gate.js`). So a one-line fix after a final
   review buys another complete inspection.
2. **The prompt asks for problems, without limit.** `prompt-template.md` opens "Try to prove it wrong",
   and says approve "only when there are no P1 or P2 findings". A reviewer told to find problems in a
   fresh read finds one. Nothing tells it that a later round is a check of fixes, not a new hunt.
3. **P2 blocks like P1.** `BLOCKING_STATUSES` and the final-review rules treat a "should fix" exactly as a
   "must fix": the gate never passes a high-risk or governance change with a P2 that is not fixed and
   verified, rejected, duplicate or pre-existing. P2's definition ("real bug in a realistic case") has no
   test of realism, so a setting nobody uses qualifies.
4. **Only Codex can call a finding pre-existing.** `flaggedPreExisting` and the skill's section 3 forbid
   Claude from recording a finding as pre-existing unless Codex set `pre_existing`. Codex does not set it
   when the change's own text mentions the old behaviour, so old problems block new work.
5. **A fix cannot be smaller than a review.** After the last review only the register may change, so
   every fix, however small, needs a round, and every round can raise something.
6. **The limit does not pass anything.** `AUTO_ROUNDS = 5` stops the loop for the owner, but reaching it
   is "never approval": the pull request stays unmergeable. The owner's only ways out are more rounds, or
   switching the ruleset off. The limit bounds cost, not outcome.
7. **Design reviews have the same shape and a trap.** A design review of a plan is also a full
   inspection, with its own findings; and the gate counts it only if it read a commit with nothing but
   documents changed since the base (`evaluate`, "the design review must come before the code"). A pull
   request restarted on a branch that already holds text cannot satisfy that (F-319-2, D1).
8. **Written rules were asked to do the work of code.** Three subjects produced most of the findings: how
   a merge is asked for, how `/start` fetches, how a migration and a load are kept apart. A paragraph
   cannot be exact under every setting and every timing; a script with tests can. Each is now its own
   item: F-320, F-321, F-323 (and F-322).
9. **Claude widened the change to answer each finding** instead of cutting it. Rewriting a paragraph that
   has drawn two findings draws a third. The skill does not say to cut; it says to fix.

Causes 1 to 6 are in the gate, the runner and the prompt: they make the loop unable to end. Causes 7 to 9
make it worse. All nine are to be closed.

## 4. The new rules

Four rules the owner was shown on 2026-11-26, made exact, and five that support them. **R1 to R4 are the
owner's; the session confirms the numbers in R4 and the security line in R2 with the owner before it
builds, in one message, then builds without further questions.**

- **R1. One full review per pull request.** The first code review (`final` for high risk and governance,
  `checkpoint` for normal) reads the whole change. Every later round is a **verification** (`rereview`,
  reused and narrowed): its scope is the fixes to verify and the lines changed since the last reviewed
  commit, nothing else. In a verification Codex may raise a new finding only on a line that changed since
  the last reviewed commit; anything else it notices goes in a separate, non-blocking list
  (`observations`) that the runner prints and Claude copies to the tracker. No rule requires a pull
  request to end on a full review.
- **R2. Only serious findings block.** Blocking: an open **P1**; and an open finding Codex marks
  `security_sensitive` **that the change itself introduces** (not pre-existing by R3), at any severity,
  which keeps the owner's rule that a security finding is never deferred. Not blocking: every other P2 and
  P3. Each of those is fixed in the same round if the fix is small, or else recorded **deferred** with the
  tracker ID that will fix it. A deferred finding without a tracker ID blocks; with one it does not.
- **R3. What is already on `main` never blocks.** A finding is pre-existing when the code or text it
  points at (`Where`) is the same at the merge base, whoever says so: Codex's flag is no longer required.
  The gate checks it mechanically with the comparison it already has (`changedRanges`): the named lines
  are unchanged between the merge base and the reviewed commit. A finding whose `Where` is in a changed
  line is not pre-existing, whatever anyone says. A pre-existing finding gets its row in
  `docs/reviews/CARRIED.md` as today, and a P1 among them is told to the owner at once, but it does not
  hold the pull request.
- **R4. A hard stop that decides.** At most **three** code review rounds per pull request: the full
  review and two verifications. `AUTO_ROUNDS = 3`. After the third, or earlier when a round leaves nothing
  blocking, the pull request may merge if nothing blocking by R2 is open; what is left is listed in the
  pull request and in the tracker. If something blocking is still open after round 3, the loop stops for
  the owner as today. No fourth round exists without the owner's label.
- **R5. One design review, advisory.** For high risk and governance, one design review of the plan, read
  against the merge base with `origin/main` (the runner's default `--sha` for `--mode design` becomes
  that commit, so the trap of cause 7 cannot happen). Its findings go into the plan and the first code
  review verifies them. A second design review is never required. A P1 in a design review stops the work
  for the owner before code is written; nothing else in it blocks.
- **R6. Severity means what it says.** In the prompt: P1 unchanged. P2 only for a case that can happen in
  this repository as it is actually run (CI, a cloud session, the owner's computer, the deployed Worker),
  with the trigger named. A case that needs a setting, a state or a sequence nobody has set up is P3. The
  opening line changes from "Try to prove it wrong" to finding what would cause real harm if this change
  merged. A verification round's prompt says plainly that it is not a new review.
- **R7. Rules in words record facts; rules that must be exact are code.** In the skill and
  `docs/AI_WORKFLOW.md`: a rule document says what is so and what is decided. A procedure that must hold
  under every setting or timing is a script or a check with tests, in its own pull request. A pull request
  that changes only rule documents is still governance and still needs the owner's approval, and gets R1
  to R4 like any other.
- **R8. Cut, do not widen.** In the skill: Claude answers a finding with the smallest change. If the same
  paragraph or function draws findings in two rounds, Claude takes it out of the pull request and gives
  it a tracker item; it does not rewrite it a third time. A finding about a subject outside the pull
  request's stated goal is deferred by R2, not fixed there.
- **R9. The owner can always end it.** Kept as today: the owner may merge with the ruleset off, with the
  reason in `docs/DECISIONS.md`. With R1 to R4 this should not be needed; if it is needed twice, that is a
  defect in these rules and gets its own item.

What does **not** change: CI must pass; the owner approves every governance change at its exact commit;
migrations are only added; pgTAP and API tests; nothing Codex says is accepted unchecked; no real records;
the round counts and the register are still checked by the `Merge policy` on GitHub; audits of the eight
review sections (§11.7), where nothing is pre-existing by design. Audits will meet the same problem of
never ending; that is a separate item to plan after this one is seen working (section 9).

## 5. Why this is sound

- **It ends.** Rounds are bounded at three, and the third decides. No state of the register can ask for a
  fourth round on its own.
- **It cannot merge real harm unseen.** A P1, and a security finding the change introduces, block at
  every round and at the stop. The first round is still a complete, independent, adversarial read.
- **A fix is checked without reopening everything.** Verification reads what changed and what was to be
  fixed. New text is still read once, by the round after it.
- **Old problems are neither hidden nor in the way.** They are recorded (`CARRIED.md`, the tracker) by a
  mechanical test, not by whether the reviewer chose to flag them.
- **Nothing is waved through by wording.** "Deferred" needs a tracker ID, "pre-existing" needs unchanged
  lines, and both are checked by the gate, not by Claude's say-so.

Checked against today: F-319's round 1 raised two P2 (not security-marked) on changed lines; under R2 each
is fixed or deferred, round 2 verifies, and the pull request merges at round 2 with the merge-procedure
subject deferred to F-320. F-319-2's round 1 raised one P2 on `/start`; fixed, verified at round 2, merged,
with the remaining `/start` cases under F-321. The two findings marked security that day (a cloud session
skipping the hook's checks; the stale-check exception) were introduced by the change and would still have
blocked until fixed, which each was, in one round.

## 6. What to build

One pull request, **F-324**. Governance (it changes `scripts/review-*`, the runner, the prompt, the skill
and the rules documents).

| File | Change |
|---|---|
| `scripts/review-register.js` | `AUTO_ROUNDS = 3`. A new status `deferred` in `STATUSES`, not in `BLOCKING_STATUSES`, requiring a tracker ID in Evidence (a pattern such as `F-\d+` or a `CARRIED.md` row). `registerBlockers`: block on open P1, and on an open `security_sensitive` finding that is not pre-existing; stop blocking on P2 that is `deferred`; drop the requirement that the last review be a final review that approves; keep "every fixed finding is verified by a later round" for P1 and security, and allow a fix made in the last allowed round to stand verified by its test alone when it is not P1 or security. `flaggedPreExisting` and `preExistingProblems`: pre-existing is decided by unchanged lines, not by Codex's flag. `roundOutcome` and `roundAllowed`: remove the "not fixed two rounds running" escalation for findings that do not block; keep it for P1. A register needs a way to mark a finding security-sensitive: a `Sec` column or a marker in Sev (`P2/S`); the gate must be able to read it, since today it cannot (§11.6, "Known limit of the evidence"). |
| `scripts/review-gate.js` | `evaluate`: the governance and high-risk blockers rewritten for R1 to R4 (no "final must approve", no "P2 raised by the final blocks"); the pre-existing check of R3 through `changedRanges` at the merge base; the design-review check accepts a design review whose reviewed commit is the merge base or holds only documents (as now), and never requires more than one. `mergeDecision` unchanged. |
| `.claude/skills/codex-review/run-review.js` | Default `--sha` for `--mode design` is the merge base with `origin/main`. `rereview` scope narrowed to R1 (fixes to verify, and the diff since the last reviewed commit, with the changed line ranges listed so "a new finding only on a changed line" can be checked). The round limit from `AUTO_ROUNDS`. Print `observations` separately. Refuse `--mode final` after a full review exists for the pull request. |
| `.claude/skills/codex-review/prompt-template.md` and the output schema beside it | R6's wording. A verification section that states the round is not a new review. An `observations` array in the schema: non-blocking notes, each with a path and one line. |
| `.claude/skills/codex-review/SKILL.md` | Sections 1 to 7 rewritten to R1 to R8: one design review; the full review; up to two verifications; triage with `deferred`; pre-existing by unchanged lines; "cut, do not widen"; when to stop. |
| `docs/AI_WORKFLOW.md` §11.5, §11.6; `docs/reviews/README.md`; `AGENTS.md` ("The process: strict") | The same rules, stated once in §11.5 and referred to elsewhere. `AGENTS.md`: "Five review rounds" becomes three, and the tier table's "final Codex review … that approves" becomes R2's wording. |
| `docs/DECISIONS.md` | One dated entry: the problem (section 1), the evidence (section 2), the nine rules, the owner's approval. |
| `scripts/review-gate.test.js`, `scripts/review-prompt.test.js` | The tests of section 7. Many existing tests assert the old rules and change with them; each changed test says which rule replaced it. |

Not in F-324: F-320, F-321, F-322, F-323. They are the first pull requests to run under the new rules.

## 7. Tests that prove it (written before the code they test)

1. A register with one full review and an open P2 recorded `deferred` with a tracker ID: **may merge**.
   The same without a tracker ID: **blocked**, and the message says why.
2. An open P1 after rounds 1, 2 and 3: **blocked** each time; after round 3 the outcome is "stopped for the
   owner", never "may merge".
3. A security-marked P2 on a changed line, open: **blocked**. The same finding on lines unchanged since
   the merge base: **not blocking**, and requires its `CARRIED.md` row.
4. A finding recorded pre-existing whose `Where` lines changed since the merge base: **refused**. One whose
   lines did not change, with no flag from Codex: **accepted**.
5. A fourth code review: the runner **refuses** to start it without `--owner-approved`, and the gate
   refuses a register that records one without the owner's label.
6. A second full review of the same pull request: the runner **refuses** it.
7. The verification prompt, built whole: contains the fixes to verify and the changed line ranges; does
   **not** contain the full diff from the base; says it is not a new review.
8. A design review with `--sha` omitted reads the merge base; the gate accepts it for a branch that
   already holds changes (the F-319-2 case), and never asks for a second one.
9. **Replays of 2026-11-26,** as fixtures with made-up finding text but the real shape (severity, changed
   or unchanged lines, security mark, round): F-319 merges at round 2; F-319-2 merges at round 2; F-316's
   shape (rounds of one or two P3 on the register's own wording) merges at round 1. Each replay asserts
   the round at which "may merge" first becomes true, and that it is 3 or less.
10. A property test over generated registers: for any register the gate accepts as a possible state,
    either it may merge, or it is blocked by a named P1 or introduced security finding, or it is stopped
    for the owner; and no accepted register has more than three code rounds without the owner's label.
    This is the test that the loop cannot run on by itself.

## 8. How F-324 itself gets in

It changes the rules that would judge it, and `main`'s copy of the `Merge policy` runs the old rules, which
would send it through the old loop. So:

1. One design review of this plan, then the code, then one full review and at most two verifications,
   **run by the new rules** (the branch's own runner and gate): the change is the first to be held to
   them.
2. `main`'s `Merge policy` will be red on it, as it was on F-318. The owner merges it with the ruleset
   off for that one merge, the reason recorded in `docs/DECISIONS.md` (R9). This is expected and is the
   last time it should be needed.
3. After the merge, `Merge policy refresh` withdraws automatic merging from other open pull requests;
   none should be open. Pull request #11 (F-319-2) is merged or closed by the owner before F-324 starts.

## 9. After it

- **Watch three pull requests.** F-323 first (high priority, the owner), then F-320, F-321, F-322. For
  each, record in `docs/HANDOFF.md` the number of rounds and the tokens. The target: no pull request over
  three rounds, and a median of two.
- **If one stops for the owner at round 3 with a P1 open,** that is the rules working. If one needs the
  ruleset switched off, that is a defect: open an item, do not add a round.
- **Audits (§11.7)** read whole sections where nothing is pre-existing, and will not end either under
  their present rules. Plan them the same way before step 3.3 starts section A: one read, findings to the
  tracker by severity, P1 fixed before sign-off.

## 10. For the session that builds this

1. Start in a cloud session on the environment "Petroleum" with `/start`. Sign Codex in with the one-time
   code when asked (`codex login --device-auth`).
2. Read this file, then only: `scripts/review-register.js`, `scripts/review-gate.js` (`evaluate`),
   `.claude/skills/codex-review/run-review.js`, `prompt-template.md`, and the tests of the functions named
   in section 6. Do not read the day's registers; section 2 has what matters.
3. Ask the owner one message: R4's numbers (three rounds: one full, two verifications) and R2's security
   line, yes or change. Then build.
4. Write the tests of section 7 first; see each fail against the code as it is; then change the code.
5. Keep F-324 to section 6. If a finding in its own review concerns anything else, defer it (R2, R8).
6. One change, one session: stop after F-324 is ready for the owner, and say what the owner does (section
   8, step 2).
