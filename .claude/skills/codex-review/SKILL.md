---
name: codex-review
description: The Claude-to-Codex review loop of the oil and gas platform. Use for every pull request that is not cosmetic - a Codex design review of the plan before high-risk work (database, sign-in, the Worker, loaders, calculations), background Codex reviews of committed checkpoints while you keep working, triage of each finding into docs/reviews/<ID>.md, fixes with regression tests, targeted re-reviews (up to 5 rounds, more only with the owner's approval; escalation on recurrence or disagreement), then the evidence check before the pull request. Also for the audit of a review section as it stands (AUDIT-A to AUDIT-H, run-review.js --mode audit).
---

# Codex review loop

**In force for every change** that is not cosmetic (`AGENTS.md`, "The process: strict"). Sections 0 to 8 are the loop for a pull request; section 9 is the audit of a review section as it stands.

The process and its reasons are in `docs/AI_WORKFLOW.md` §11.5 to §11.8; the register formats are in `docs/reviews/README.md`. This file is the exact procedure. The owner has authorized Claude to fix confirmed findings without asking (this replaces the Codex plugin's own "ask before fixing" guidance for this repository), but never to merge, approve pull requests, deploy, or change GitHub settings.

The runner is `node .claude/skills/codex-review/run-review.js`. It reviews a **committed** snapshot in its own worktree with Codex's read-only sandbox, so commit before reviewing and never point it at uncommitted work. Run it with `run_in_background: true` and keep working; you are notified when it exits. Its output (findings with probable duplicates) is what you triage; Codex's raw output stays in `~/.petroleum-reviews/<ID>/` outside the repository. No real record (a well, a company, a person, a price) ever goes into a plan, a prompt or a register.

The runner loads `scripts/review-register.js` from the working tree: do not start a review while that file (or the runner) is half-edited, or it fails before reaching Codex.

## 0. Start

- The item ID is the `F-###` from `docs/FEATURES.md` (add a suffix for a second pull request of the same item: `F-313-2a`).
- Create `docs/reviews/<ID>.md` from the format in `docs/reviews/README.md` (Status: open).
- Risk tier: `node scripts/review-gate.js --base origin/main --head HEAD` once there is a commit. The paths give the least it can be; what the change does can make it more (`docs/AI_WORKFLOW.md` §11.6): high risk also includes anything that changes who may see something, how a publisher's file is read, a calculation, or what is sent to another company's service, whatever the paths say. Every review prints the **tier Codex found**; when the runner says **RAISE THE TIER**, write `- Risk tier: <tier>` in the register (the evidence check then holds the pull request to it), or escalate if you disagree.
- **Cosmetic changes have no Codex round,** but only spacing and purely decorative styling are cosmetic. Anything on the "never cosmetic" list of `AGENTS.md` gets a review even when its files are only style sheets or documents: ask for one whatever the paths say.

## Keep Codex usage low (the owner's decision, 2026-11-11)

Codex's usage is limited, and every round is a fresh review that reads the code again. The runner sets the reasoning effort by mode (medium for design and final, low for checkpoint and re-review) and a reading budget in the prompt, and prints each round's token count. Most rounds so far were spent on Claude's own slips, so **before every review, Claude checks its own work**:

0. **Small pull requests (the owner, 2026-11-19, F-251):** split a feature so each pull request does one thing; a final review re-reads the whole pull request, and the larger it is, the more it finds. Reuse shared code as it is rather than reshaping it inside a feature: the routes file, the database opener and the map page are shared by every section.
1. **Plan (design reviews):** for any screen that keeps data from the server (lists, map squares, pictures, answers in memory or the browser's cache), **one stated rule** for what it keeps, when it drops it and what a refusal does, written before the first review, never patched case by case. Every edge case written down before Codex sees it: each role (viewer and analyst included), retries and lost answers, two people at once, paging ties and moved cursors, archived or removed records, missing configuration, limits and hostile input (linear time, bounded memory, Unicode cut on character boundaries for any parser). Follow the repository's existing patterns for the same thing (for example lists passed to Postgres as JSON, since the Worker's connection does not fetch types). For a loader: what it does with a malformed, missing, duplicated, revised or late row, and how a failed load leaves the last good one on show.
2. **Code (checkpoint, re-review, final):** `pnpm check`, the gate's tests (`node --test 'scripts/*.test.js'`), the database tests and, for screens, the browser tests pass locally (commands in `AGENTS.md` and `README.md`); Prettier run on every changed file; Claude has read its own whole diff against the plan's edge cases and the open findings.
3. **One review per feature where possible:** the checkpoint review once the feature is complete, not after each piece; fixes for all of a round's findings together before the re-review.
4. After each round, compare its token count with the earlier ones; an unusually large one is a sign the prompt or the change is too broad.

## 1. Design review (required for high risk and governance, before coding)

The evidence check refuses a high-risk or governance pull request without one, and the design review must have reviewed a commit before the reviewed code. Know the tier before you start: anything touching the paths of the high-risk and governance rows in `docs/AI_WORKFLOW.md` §11.6, or doing what those rows describe.

1. Write the plan to `~/.petroleum-reviews/<ID>/plan.md`: goal, files, schema and API changes, permissions, tests, risks. No real records. The plan is given to Codex as text; never write it into the register or any file of the pull request.
2. `node .claude/skills/codex-review/run-review.js --id <ID> --mode design --plan <plan file>` (background).
3. Triage as in step 3. Findings get IDs `<ID>-D<n>-<nn>`; they are fixed by the implementation and verified by the first code review.
4. If a finding needs the owner's decision, stop and ask before building that part.

## 2. Checkpoint reviews (background)

At each stable point (a coherent piece built, `pnpm check` or the relevant tests passing locally), commit and push, then start
`node .claude/skills/codex-review/run-review.js --id <ID> --mode checkpoint` (background; the first one starts at the branch's merge base with `origin/main`). Continue with work in other files while it runs. Do not start a second code review of the same pull request while one is running: rounds form a chain.

Prefer one checkpoint review when the feature is complete over many small ones: every code review is a round (5 automatic per pull request), and a large feature should be split into several pull requests (as the build plans already do).

## 3. Triage every finding (never accept one unchecked)

For each finding, read the code it names and decide:

- **confirmed**: it is real. For P1 and P2, reproduce it with a test that fails before the fix wherever technically possible (unit, API, database or browser test); say so in Evidence. If no test is possible, say why.
- **rejected**: not a real problem. Evidence: the concrete reason (the caller checks it, the database constraint refuses it, the line does not do what Codex says).
- **duplicate**: the same as a known finding or an `A-` row in `docs/reviews/ACCEPTED.md`; Evidence names it. The runner flags probable duplicates; you still decide.
- **accepted-limitation**: real but accepted for this pull request; Evidence says why and who accepted it. A P3 raised by the final review of a high-risk or governance pull request may be left this way (F-318): list each one in the pull request's description in plain words, and give it a line in `docs/FEATURES.md` when it is to be fixed later. A finding Codex marks `security_sensitive` is never left this way, whatever its severity. Anything touching permissions, privacy, a publisher's terms, costs or retention is the owner's to accept: use requires-decision instead. A security finding is never accepted or deferred.
- **requires-decision**: the right answer is a business choice. Write it under "Escalated to the owner" in plain language.
- **pre-existing** (F-251, `docs/AI_WORKFLOW.md` §11.5 step 8): real, but in code this pull request did not change and the same on the base branch. Only when Codex set `pre_existing: true` (the runner prints `/PRE-EXISTING`) **and** you checked the merge base has the same code (`git show <merge base>:<path>`); never for a finding Codex marks security-sensitive (it follows the usual route); never relabel a finding Codex says the change caused (that is a disagreement: escalate). Where: one `path:line` or `path:start-end` at the reviewed commit; Commit: that round's reviewed commit. Add a row to `docs/reviews/CARRIED.md` with the finding's own ID, its review section and what it is, in plain words (rows are only ever added), and say so in the pull request (a pre-existing P1 in the pull request's summary for the owner). It is not set aside for good: its section's audit must close it by name, and owner-only mode cannot be left while it has not (`docs/AI_WORKFLOW.md` §11.8). If a later round prints **RE-TRIAGE** for it, set it to confirmed and fix it, or escalate.

Record each in the register's Findings table with ID `<ID>-R<round>-<nn>`. You may record a finding at a higher severity than Codex gave it, never a lower one: if a P3 should be fixed before this commit merges, record it as P2. If Codex marked it `security_sensitive` and it is not fixed yet, write the summary in general terms only ("Security finding in <area>; details withheld until fixed") and keep the detail in `~/.petroleum-reviews/<ID>/notes.md`. Add the review's row to the Reviews table (round, mode, base, reviewed commit, verdict, and the runner's "Issues this round" as Findings).

## 4. Fix confirmed findings

For each confirmed finding: write or keep the failing test, fix the code, run the test and the affected suites, commit. Fill in Fix (the commit) and Test (file and test name), set Status to **fixed**, leave Verified empty: only Codex's re-review fills it.

## 5. Targeted re-review

`node .claude/skills/codex-review/run-review.js --id <ID> --mode rereview` (background). It reviews only what changed since the last code review and asks Codex to verify every fixed-but-unverified and confirmed finding. For each `verified_fixes` entry: `fixed` → set Verified to `R<this round>`; `not-fixed` → set Status back to **confirmed** with Codex's note in Evidence; `cannot-tell` → explain in Evidence and decide (a test proving it may be enough to ask again next round). New findings are triaged as in step 3.

## 6. When to stop

- **First triage and record the round** (step 3), whatever comes next.
- **Codex approves** (the runner says "Codex approved: stop the loop"): stop. Record the round and go to step 7.
- **Only pre-existing findings** (F-251): a review whose every finding is recorded pre-existing and whose issue count is 0 also ends the loop: add their rows to `docs/reviews/CARRIED.md` and go to step 7; the evidence check accepts it, in round 5 too.
- **Limit** (the runner enforces it, exit code 3; the owner's rule of 2026-11-19, F-251): rounds 1 to 5 run; beyond 5 only with the owner's approval. If round 5 leaves findings that block (confirmed, requires-decision, or a final that neither approves nor raised only P3 or pre-existing findings), stop and bring the owner, in plain words, the cause and the options (fix with a cap on rounds, split the pull request, or the owner merges); never "one more round". Record each round's "Issues this round" in the Reviews table's Findings column.
- **High risk and governance, the final within 5:** when round 4 or 5 is next and fixes are waiting to be verified, run it as `--mode final` (it verifies them too); never spend round 5 on a re-review.
- **Escalation** (exit code 6, "ESCALATE: …"): the same fix was found not fixed two rounds running without the issue count falling, or Codex raised again a P1 or P2 you rejected or accepted. Also escalate yourself when you would reject a P1 or P2 in what should be the last round: that is a significant disagreement, never a pass.

To stop for the owner: record the round's findings, set the register's Status to **escalated**, write under "Escalated to the owner" what is unresolved, your position, Codex's position and the decision needed, in plain language, and put the same in the pull request. **Reaching a limit is never approval**: unresolved P1 and P2 findings keep blocking, and an escalated register blocks merging. Only the owner may allow more rounds (`--owner-approved`, with the label `owner-approved-extra-review-round` on the pull request, which only the owner adds).

## 7. Finish

1. The last code review must have reviewed the final code and approved (or raised only P3 or pre-existing findings): after its commit only this pull request's own register and rows added to `docs/reviews/CARRIED.md` may change; a change to any other file, under `docs/reviews/` too, needs a review. The runner leaves the pull request's own register out of every diff it gives Codex, and refuses an `--id` that is not the pull request's one register. A register already on `main` is never changed: a new pull request writes its own. For a pull request into a branch other than `main`, pass `--target <that branch>` to every review. If code changed since, run a re-review. **High risk and governance:** the last code review must be a final review of the whole pull request, `run-review.js --id <ID> --mode final` (background), after the loop has settled; it counts as a round. Triage its findings like any other; pre-existing ones get their rows in `docs/reviews/CARRIED.md`; if it raises a P1 or P2 that is not pre-existing, fix and run the final review again (within the round limits). If it leaves only P3 findings, do not run another round for them: reject each with evidence, or record it as an accepted-limitation with its reason (section 3). Fixing one in code after the final means a new final review, so fix it there only when it should not wait, and then it was a P2.
2. Set Status to **complete** (or **escalated**), commit the register.
3. Run `node scripts/review-gate.js --base origin/main --head HEAD` and fix whatever it lists (for a pull request into another branch, `--base <that branch>`, the same ref as the reviews' `--target`).
4. Push and open the pull request, ready for review (template sections filled, the register linked, rounds and any escalation stated).

## 8. Merge (docs/AI_WORKFLOW.md §11.6)

**Asking for the merge** (`docs/AI_WORKFLOW.md` §11.6, "How Claude merges"), the same for every tier. With `gh`: `gh pr merge <n> --auto --squash`; the hook makes the two checks and refuses the request while GitHub does not require the Merge policy or another pull request changes the merge rules. In a cloud session: make the two checks yourself first (GitHub's rules for `main` require `Merge policy`, read at that moment; no other open pull request into `main` changes the merge rules, by `changesRules` of `scripts/review-register.js` over each one's files), then ask through the GitHub tool for automatic merging, squash. If a check cannot be confirmed, or GitHub refuses the request because the checks have already passed, say the pull request is ready and leave the merge to the owner. **Claude never merges directly,** in any session and whoever asks; so ask as soon as the pull request is open, while its checks still run, and before asking, in either kind of session, read the pull request's state from GitHub: if every required check has already passed, do not ask (the `gh` command with `--auto` would merge at once) and leave the merge to the owner.

**Watching.** With `gh`: `gh pr checks <n> --watch`, then `gh pr view <n> --json mergedAt,mergeCommit`, then the Deploy run of that commit (`gh run list --workflow deploy.yml --commit <commit>`). In a cloud session: subscribe to the pull request's activity and read its check runs through the GitHub tool; after the merge, read the merged pull request's own merge commit from GitHub through the tool (never from a commit's subject, which the person merging can edit), then read the Deploy workflow's run for exactly that commit in the tool's list of workflow runs on `main`. If the tool does not give the merge commit, or no Deploy run names it, say that the deploy is unverified; never report it as passed.

1. **Cosmetic or normal:** ask for the merge as above. GitHub merges once `check` and `Merge policy` pass.
2. **High risk:** the same, once the evidence check passes locally with its stronger requirements; GitHub merges after `check` and `Merge policy`.
3. **Governance:** ask for the merge the same way, then tell the owner briefly what it changes; the workflow comments the exact `approve-merge <commit>` line, which the owner posts with the terminal command the message gives (a review does not count) as a comment and then adds the label `owner-approved-merge`. Never write that line or add the label yourself; do not push to the pull request while it waits (a push needs a new approval).
4. Watch until it merges, then the Deploy run for the merge commit, as above: the deploy is on, so a merge to `main` applies migrations and deploys the Worker.
5. On success: tell the owner briefly what changed, in plain words, with the pull request. Then the records (`docs/HANDOFF.md`, `docs/FEATURES.md`), in the next pull request or at the next `/start`.
6. On failure (a check, later the deploy): read the log, tell the owner the blocker, and fix it on a new branch; never run a deploy or a migration by hand.
7. **After the merge rules change on `main`** (a governance merge touching `scripts/review-*` or the merge workflows), `Merge policy refresh` turns automatic merging off on open pull requests. For each: confirm the evidence check still passes locally, push an empty commit (`git commit --allow-empty`, no files changed, so its Codex review still covers it) so the Merge policy runs under the new rules, then ask for the merge again.

## 9. Audit of a review section (docs/AI_WORKFLOW.md §11.7)

An audit reviews what stands, not a change. Its ID is `AUDIT-A` to `AUDIT-H`; its record is `docs/reviews/AUDIT-<letter>.md` (format in `docs/reviews/README.md`). The register is governance: it reaches `main` only with the owner's approval, in a pull request that holds nothing else but `docs/FEATURES.md`, `docs/HANDOFF.md`, `docs/CHANGELOG.md` or rows added to `docs/reviews/CARRIED.md`, and is up to date with `main`. Keep it on its own branch through the section's rounds. Every commit in it is written in full (40 characters) and is a commit of `main`.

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
