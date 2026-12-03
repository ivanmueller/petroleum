---
name: codex-review
description: The Claude-to-Codex review loop of the oil and gas platform. Use for every pull request that is not cosmetic - a Codex design review of the plan before high-risk work (database, sign-in, the Worker, loaders, calculations), background Codex reviews of committed checkpoints while you keep working, triage of each finding into docs/reviews/<ID>.md, fixes with regression tests, one full review and at most two verifications of the fixes (three rounds, a fourth and a fifth only while something serious is open, more only with the owner's approval; only a P1 or a security finding the change introduces holds a merge), then the evidence check before the pull request. Also for the audit of a review section as it stands (AUDIT-A to AUDIT-H, run-review.js --mode audit).
---

# Codex review loop

**In force for every change** that is not cosmetic (`AGENTS.md`, "The process: strict"). Sections 0 to 8 are the loop for a pull request; section 9 is the audit of a review section as it stands.

**The loop ends** (F-324; the rules are `docs/AI_WORKFLOW.md` §11.5): one design review, one full review, at most two verifications. Only a serious finding holds a merge: a P1, or a security finding the change introduces. After round 3 the pull request merges; only while something serious is open, or its own files are unread after it took `main` in, does a fourth or a fifth round run (F-389), and after the fifth it stops for the owner.

The process and its reasons are in `docs/AI_WORKFLOW.md` §11.5 to §11.8; the register formats are in `docs/reviews/README.md`. This file is the exact procedure. The owner has authorized Claude to fix confirmed findings without asking (this replaces the Codex plugin's own "ask before fixing" guidance for this repository), and to ask for the merge with `node scripts/review-auto-merge.js <n>` only (section 8), but never to merge, approve pull requests, deploy, or change GitHub settings.

The runner is `node .claude/skills/codex-review/run-review.js`. It reviews a **committed** snapshot in its own worktree with Codex's read-only sandbox, so commit before reviewing and never point it at uncommitted work. Run it with `run_in_background: true` and keep working; you are notified when it exits. Its output (findings with probable duplicates) is what you triage; Codex's raw output stays in `~/.petroleum-reviews/<ID>/` outside the repository. No real record (a well, a company, a person, a price) ever goes into a plan, a prompt or a register.

The runner loads `scripts/review-register.js` from the working tree: do not start a review while that file (or the runner) is half-edited, or it fails before reaching Codex.

## 0. Start

- The item ID is the `F-###` of the item's file, `docs/items/F-<n>.md`, or of `docs/FEATURES.md` for a step of the plan (add a suffix for a second pull request of the same item: `F-313-2a`).
- Create `docs/reviews/<ID>.md` from the format in `docs/reviews/README.md` (Status: open).
- Risk tier: `node scripts/review-gate.js --base origin/main --head HEAD` once there is a commit. The paths give the least it can be; what the change does can make it more (`docs/AI_WORKFLOW.md` §11.6): high risk also includes anything that changes who may see something, how a publisher's file is read, a calculation, or what is sent to another company's service, whatever the paths say. Every review prints the **tier Codex found**; when the runner says **RAISE THE TIER**, write `- Risk tier: <tier>` in the register (the evidence check then holds the pull request to it), or escalate if you disagree.
- **Cosmetic changes have no Codex round,** but only spacing and purely decorative styling are cosmetic. Anything on the "never cosmetic" list of `AGENTS.md` gets a review even when its files are only style sheets or documents: ask for one whatever the paths say.

## Keep Codex usage low (the owner's decision, 2026-11-11)

Codex's usage is limited, and every round is a fresh review that reads the code again. The runner sets the reasoning effort by mode (medium for design and final, low for checkpoint and verification) and a reading budget in the prompt, and prints each round's token count. Most rounds so far were spent on Claude's own slips, so **before every review, Claude checks its own work**:

0. **Small pull requests (the owner, 2026-11-19, F-251):** split a feature so each pull request does one thing; the full review reads the whole pull request once, and the larger it is, the more it finds. Reuse shared code as it is rather than reshaping it inside a feature: the routes file, the database opener and the map page are shared by every section.
1. **Plan (the design review):** for any screen that keeps data from the server (lists, map squares, pictures, answers in memory or the browser's cache), **one stated rule** for what it keeps, when it drops it and what a refusal does, written before the first review, never patched case by case. Every edge case written down before Codex sees it: each role (viewer and analyst included), retries and lost answers, two people at once, paging ties and moved cursors, archived or removed records, missing configuration, limits and hostile input (linear time, bounded memory, Unicode cut on character boundaries for any parser). Follow the repository's existing patterns for the same thing (for example lists passed to Postgres as JSON, since the Worker's connection does not fetch types). For a loader: what it does with a malformed, missing, duplicated, revised or late row, and how a failed load leaves the last good one on show.
2. **Code (the full review and each verification):** `pnpm check`, the gate's tests (`node --test 'scripts/*.test.js'`), the database tests and, for screens, the browser tests pass locally (commands in `AGENTS.md` and `README.md`); Prettier run on every changed file; Claude has read its own whole diff against the plan's edge cases and the open findings.
3. **The full review once the change is complete,** not after each piece; fixes for all of a round's findings together before the verification.
4. After each round, compare its token count with the earlier ones; an unusually large one is a sign the prompt or the change is too broad.

## 1. One design review (required for high risk and governance, before coding)

The evidence check refuses a high-risk or governance pull request without one. Know the tier before you start: anything touching the paths of the high-risk and governance rows in `docs/AI_WORKFLOW.md` §11.6, or doing what those rows describe.

1. Write the plan to `~/.petroleum-reviews/<ID>/plan.md`: goal, files, schema and API changes, permissions, tests, risks. No real records. The plan is given to Codex as text; never write it into the register or any file of the pull request.
2. `node .claude/skills/codex-review/run-review.js --id <ID> --mode design --plan <plan file>` (background). With no `--sha` it reads the plan beside the merge base with `main`, which the evidence check accepts whatever the branch already holds.
3. Triage as in section 3. Findings get IDs `<ID>-D<n>-<nn>`; they go into the plan, and the full review verifies them.
4. **It is advisory.** A P1 stops the work: bring it to the owner before any code. So does a finding that needs the owner's decision, for the part it concerns. Nothing else in it holds the work, and there is **no second design review**.

## 2. The full review (background)

When the change is complete and `pnpm check` and the relevant tests pass locally, commit and push, then start the one full review of the whole pull request:

- high risk and governance: `node .claude/skills/codex-review/run-review.js --id <ID> --mode final`
- normal: `node .claude/skills/codex-review/run-review.js --id <ID> --mode checkpoint`

It starts at the merge base with `origin/main`. **A pull request gets one:** the runner refuses a second, and every later round is a verification (section 5). So do not start it on a half-built change, and split a large feature into several pull requests.

## 3. Triage every finding (never accept one unchecked)

Record **every** finding the round raised, each under its own ID `<ID>-R<round>-<nn>`: the round's count in the Reviews table is the number of its rows, and the evidence check refuses a mismatch. Sev is Codex's severity, with `/S` after it when the runner printed `/SECURITY` (`P2/S`). You may record a higher severity than Codex gave, never a lower one, and never drop the security mark. A **serious** finding is a P1 or a `/S` finding; only those hold the merge (`docs/AI_WORKFLOW.md` §11.5, step 4).

For each finding, read the code it names and decide:

- **confirmed**: it is real, and you will fix it here. For P1 and P2, reproduce it with a test that fails before the fix wherever technically possible; say so in Evidence. A serious finding the change introduces is always fixed here. Any other finding is fixed here only when the fix is small and inside the pull request's stated goal.
- **deferred**: real, not serious, and not fixed here: too large, or about a subject outside the pull request's goal. Evidence names the tracker item that will fix it (`F-<n>`), and that item has its file `docs/items/F-<n>.md` (add it, numbered by `node scripts/guard-items.js --next` in a standalone session, by the coordinator in a project; an item's file may change after the last review). Never for a serious finding.
- **rejected**: not a real problem. Evidence: the concrete reason (the caller checks it, the database constraint refuses it, the line does not do what Codex says). Rejecting a serious finding is a disagreement: the next round is shown your evidence, and in the last round it is the owner's (section 6).
- **duplicate**: the same as a known finding or an `A-` row in `docs/reviews/ACCEPTED.md`; Evidence names it. The runner flags probable duplicates; you still decide.
- **accepted-limitation**: a P3 that is real and accepted as it is; Evidence says why. Not for a P2 in a high-risk or governance pull request (defer it), never for a serious finding. Anything touching permissions, privacy, a publisher's terms, costs or retention is the owner's to accept: use requires-decision.
- **requires-decision**: the right answer is a business choice. Write it under "Escalated to the owner" in plain language; it waits for the owner.
- **pre-existing** (`docs/AI_WORKFLOW.md` §11.5, step 5): real, but on lines this pull request did not change, the same at the merge base. The runner tests that against git and prints `/PRE-EXISTING`; for a serious finding it prints it only when Codex also said the change neither introduces, exposes nor worsens it. Use the status only when the runner printed it; never relabel a finding it did not mark. Where: one `path:line` or `path:start-end` at the reviewed commit; Commit: that round's reviewed commit. Add a row to `docs/reviews/CARRIED.md` with the finding's own ID, its review section and what it is, in plain words (rows are only ever added), and say so in the pull request; **tell the owner at once of a serious one.** Its section's audit must close it by name (`docs/AI_WORKFLOW.md` §11.8). If a later round prints **RE-TRIAGE** for it, set it to confirmed and fix it, or stop for the owner.

If Codex marked a finding `security_sensitive` and it is not fixed yet, write the summary in general terms only ("Security finding in <area>; details withheld until fixed") and keep the detail in `~/.petroleum-reviews/<ID>/notes.md`. Add the review's row to the Reviews table: round, mode, base, reviewed commit, verdict, and as Findings the cell the runner prints ("Findings this round", with `, not fixed: <ID>` after it when it printed **NOT FIXED**).

**Observations** (a verification prints them apart) are not findings and get no row: make each an item (`docs/items/F-<n>.md`) or a line of one, or drop it with a reason in the pull request. When the runner prints **TELL THE OWNER**, do so at once, and give each a row in `docs/reviews/CARRIED.md` or a tracker item.

## 4. Fix: cut, do not widen

For each confirmed finding: write or keep the failing test, make the **smallest** change that fixes it, run the test and the affected suites, commit. Fill in Fix (the commit) and Test (file and test name, or `n/a: <reason>`), set Status to **fixed**. Leave Verified empty: only a Codex round fills it.

- If the same paragraph or function has drawn findings in two rounds, **take it out of the pull request** and give it a tracker item. Do not rewrite it a third time.
- A finding about a subject outside the pull request's stated goal is deferred, not fixed here.
- A rule that must hold under every setting or timing is not fixed by adding sentences: it becomes a script or a check with tests, in its own pull request (`docs/AI_WORKFLOW.md` §11.5, step 9).

## 5. Verification (at most two; a third and a fourth only when needed)

`node .claude/skills/codex-review/run-review.js --id <ID> --mode rereview` (background), after the fixes of a round are committed together. It is not a new review: Codex verifies the fixes, and reads what changed since the last reviewed commit. For each `verified_fixes` entry: `fixed` → set Verified to `R<this round>`; `not-fixed` → set Status back to **confirmed** with Codex's note in Evidence, then fix it again, or, if it is not serious, defer it; `cannot-tell` → explain in Evidence and decide. New findings are triaged as in section 3.

A fix that is not serious needs no verdict of its own, but a round must have read its commit: a fix made after the last round is a change no round has read. So from round 3 on, defer what is not serious instead of fixing it: the runner starts a fourth or a fifth round only while something serious is open, or after `main` was taken in with files of your own left unread, never for a small fix (F-389).

## 6. When to stop

- **First triage and record the round** (section 3), whatever comes next.
- **Nothing serious open** (the runner says so after any round): settle every finding (section 3) and go to section 7. Do not run a round to get an approval: the verdict decides nothing.
- **Something serious open, a round left:** fix it and run a verification.
- **Something serious open after round 3 or 4:** the same: record the round, fix it, record the fix, run a verification. The runner works out from the register in the working tree that the round is needed, so the round and the finding must be recorded first; it refuses (exit code 3) when nothing serious is open, when the register waits for the owner, and when a merge of `main` kept your version over a change of `main`'s (put that change back first). No label and no flag (F-389).
- **Something serious open after round 5** (the runner prints **STOPPED FOR THE OWNER**, exit code 6), or the round limit (exit code 3): stop. Never "one more round": a sixth runs only with the owner's approval (`--owner-approved`, with the label `owner-approved-extra-review-round` on the pull request, which only the owner adds).
- **Escalation** (exit code 6, "ESCALATE: …"): the same serious fix was found not fixed two rounds running, or Codex raised again a serious finding you rejected or accepted. Also stop yourself when you would reject a serious finding in the fifth round.

To stop for the owner: record the round's findings, set the register's Status to **escalated**, write under "Escalated to the owner" what is unresolved, your position, Codex's position and the decision needed, in plain language, and put the same in the pull request, with the options: fix with one more round, split the pull request, or the owner merges. An escalated register blocks merging.

## 7. Finish

1. After the last reviewed commit only this pull request's own register, rows added to `docs/reviews/CARRIED.md`, `docs/FEATURES.md` and items' files (`docs/items/F-<n>.md`) may change; a change to any other file, under `docs/reviews/` too, needs a round to read it. The runner leaves the pull request's own register out of every diff it gives Codex, and refuses an `--id` that is not the pull request's one register. A register already on `main` is never changed: a new pull request writes its own. For a pull request into a branch other than `main`, pass `--target <that branch>` to every review.
2. Every finding has its status and its evidence; every deferred finding names a tracker item that has its file. This pull request's own item file says what it did, and `Status: Done` only when the whole item is done with it (`docs/AI_WORKFLOW.md` §11.4). Set the register's Status to **complete** (or **escalated**), commit the register.
3. Run `node scripts/review-gate.js --base origin/main --head HEAD` and fix whatever it lists (for a pull request into another branch, `--base <that branch>`, the same ref as the reviews' `--target`).
4. Push and open the pull request, ready for review: template sections filled, the register linked, the rounds stated, and **what was left**: each deferred finding with its tracker item, each pre-existing one, each observation kept.

## 8. Merge (docs/AI_WORKFLOW.md §11.6)

**A pull request that adds a migration** (F-323; §11.6, "A migration and a load kept apart"): the new file begins with the two lines of `MIGRATION_HEADER` (`scripts/review-migration-lock.js`), and the evidence check holds the pull request for the owner's approval as it does a governance change, so follow step 3 below. Tell the owner what the deploy will need: the variable `PETROLEUM_LOADS` set to `locked`, or it refuses the migration and every deploy after it fails; so such a pull request is not merged before the variable is set.

1. **Every tier:** `node scripts/review-auto-merge.js <n>` (F-320, F-387), **right after the push**, while the checks are still pending, and nothing else: never `gh pr merge`, never a merge or automatic merging asked of GitHub directly (the hook refuses them where it applies). The script runs the evidence check and reads GitHub's rules itself, then switches GitHub's automatic merging on, and GitHub merges once `check` and `Merge policy` pass. It refuses a pull request that is behind `main`. In a cloud session, subscribe to the pull request's activity when you open it: GitHub wakes you when it falls behind, when a check fails and when it merges.
2. **Its exit codes.** 0: automatic merging is on (or has already merged the checked commit); go to step 4. 1: refused before asking, nothing changed; read the reason and act on it (it is never "ready": a failed evidence check is among them, F-374). **Behind `main`:** `git fetch origin main`, `git merge origin/main` (never a rebase or a force push), run the evidence check, push, run the script again at once; if the evidence check names files changed after the last review (a file both sides changed, F-373), a verification reads them (section 5), within the round limit. 2: everything is checked and GitHub could merge it now, so automatic merging cannot be switched on: say the pull request is ready, with its commit, and the owner merges with one click (running the script right after the push avoids this). 3: GitHub refused, nothing changed; watch the two required checks on that head (`gh api repos/<owner>/<repo>/commits/<sha>/check-runs`) and run the script again once they have passed. 4: not confirmed; look at the pull request and tell the owner what you see. 5: merged, but not the checked commit into `main`; tell the owner at once.
3. **Governance, or a migration:** the same command; its Merge policy waits for the owner, so the script switches automatic merging on. Tell the owner briefly what it changes; the workflow's message names the head commit, and the owner approves it by adding the label `owner-approved-merge` on github.com or in GitHub Mobile (F-337), which is the owner's only step: GitHub then merges. Never add the label yourself; do not push to the pull request while it waits (a push needs a new approval), except to bring `main` in when it is behind, and then tell the owner the new commit.
4. Watch until it merges (the pull request's events in a cloud session; otherwise `gh pr checks <n> --watch`, then `gh pr view <n> --json mergedAt,mergeCommit`). The deploy is on: a merge to `main` starts the Deploy workflow, so also watch its run for the merge commit and report how it ended: passed, failed (at which step), replaced by a later merge's run, or not found. Never report a deploy as done without having seen its run pass.
5. On success: tell the owner briefly what changed, in plain words, with the pull request. Nothing is recorded after the merge (F-371-3): the item's file went in with the pull request.
6. On failure (a check, later the deploy): read the log, tell the owner the blocker, and fix it on a new branch; never run a deploy or a migration by hand.
7. **After the merge rules change on `main`** (a governance merge touching `scripts/review-*` or the merge workflows), `Merge policy refresh` turns automatic merging off on open pull requests and says so in a comment on each. Each is then also behind `main`: wait until that workflow's run for the merge has finished, then bring `main` in as in step 2 (the push makes the Merge policy run under the new rules) and run `node scripts/review-auto-merge.js <n>` again. If automatic merging is withdrawn after you had already brought `main` in, run the script again.

## 9. Audit of a review section (docs/AI_WORKFLOW.md §11.7)

An audit reviews what stands, not a change. Its ID is `AUDIT-A` to `AUDIT-H`; its record is `docs/reviews/AUDIT-<letter>.md` (format in `docs/reviews/README.md`). The register is governance: it reaches `main` only with the owner's approval, in a pull request that holds nothing else but `docs/FEATURES.md`, `docs/HANDOFF.md`, `docs/CHANGELOG.md`, items' files or rows added to `docs/reviews/CARRIED.md`, and is up to date with `main`. Keep it on its own branch through the section's rounds. Every commit in it is written in full (40 characters) and is a commit of `main`.

1. **Write the list.** In the register's Files table: every file of the section (loaders, migrations and their tests, the Worker's routes and database code, the domain modules, the screen code that computes) as kind `section`, and every shared file they depend on as `shared`. A file has one owning section. Each is `yes`; or `left out: <reason>` for a file that is not high risk (a generated file); or, for a high-risk file the owner agrees need not be read, `excepted <its blob ID, from git rev-parse <commit>:<path>>: <reason>`, which lapses when the file changes. Every high-risk file of the repository must be owned and read (or excepted) by one section: `node scripts/review-gate.js --unlock-check` names the ones that are not.
2. **Take in what was carried.** Each row of `docs/reviews/CARRIED.md` for this section becomes a finding of the audit, with the row's ID in its "Carried from" column (several IDs separated by commas). Only that column closes a carried row.
3. **Run a round** on a commit of `main`: `node .claude/skills/codex-review/run-review.js --id AUDIT-<letter> --mode audit --sha <commit>` (background; it takes no `--target`). It asks Codex to read whole every listed file not confirmed read in an earlier round at the same contents, and lists the rest as read before.
4. **Record the round** in the Audits table: its number, the full commit, the **List** digest the runner prints, the verdict, the issue count. If the runner prints **NOT COVERED**, the round did not read the section, whatever its verdict, and the gate will refuse its List: run another round for those files.
5. **Triage every finding** as in section 3, with IDs `AUDIT-<letter>-R<round>-<nn>`. There is no pre-existing status: unchanged code is in scope. A P1 or P2 is fixed, rejected with evidence, or a duplicate.
6. **Fix each confirmed finding in its own small pull request,** reviewed as a change under its tier (sections 0 to 8). An audit never stands in for that review. Record the fix's full commit on `main` and its test in the audit register.
7. **Verify:** once the fixes are on `main`, run the next round at a later commit that contains them; set Verified to `R<round>` for each fix Codex confirms.
8. **Tests and reconciliation.** Record the tests that passed at the audited commit, and what ran. Write the reconciliation plan before the run (the plan, section 3.5): the exact input files, the publisher's edition, the day fetched, the area and filters, the loader's commit, the sample's identifiers, units, precision and any tolerance. The plan and its result are kept outside Git where they hold restricted records, and the register's row says where. Record the loader's commit, the edition and where the plan and result are kept; the owner approves the result. Only section H may record `n/a: <reason>`.
9. **Sign-off.** When Codex has approved the section at one commit, every finding is closed and verified, and the tests and the reconciliation passed at that commit: set Status to **reviewed** and `- Signed off: <that commit> (the owner, <date>)`, open the register's pull request, and tell the owner, in plain words, what was found, what was fixed, what was left out and why. The Merge policy checks the register against the repository and then waits for the owner's approval of that commit: that approval is the sign-off. Never write the approval yourself.
10. **Afterwards** a change to any listed file makes the section unreviewed again: a new round and a new sign-off before owner-only mode can be left. Say so in any pull request that touches a reviewed section's files.
