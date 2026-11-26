# AI-assisted development standards

How Claude, Codex and the owner work together in this repository, and what GitHub enforces. The short form is in `AGENTS.md`; the exact procedure for a review is the `codex-review` skill (`.claude/skills/codex-review/SKILL.md`); the register formats are in `docs/reviews/README.md`. The reasons for the shape of this process are in `docs/PETROLEUM_SPLIT_PLAN.md`, sections 3.2, 3.5, 4.1 and 4.5.

The rule numbers (F-149, F-150, F-151, F-251 and the finding IDs in the scripts' comments) are those of the repository this one was copied from; their registers came with the history (`docs/reviews/`).

# 11. Development governance

## 11.1 Where knowledge lives

Git is the source of code truth; the plan and the decision records are the source of design intent. A chat transcript is not a source of truth. `AGENTS.md` holds the central instructions and stays short; `CLAUDE.md` imports it. Detailed documents are in `docs/`.

## 11.2 Roles

- **The owner:** decides what the platform is for, who may use it and what the data's terms allow; approves every governance change at its exact commit; signs off each review section; does the few setup steps only an account holder can do.
- **Claude Code (the implementer):** plans, builds, tests and debugs each change on its own branch, runs the review loop and the audits, and keeps the records.
- **Codex (the independent reviewer),** called by Claude through the Codex CLI, read-only: reviews plans before high-risk work, committed checkpoints, whole pull requests, and each review section as it stands. It never writes to the branch under review and is never the sole approver of anything it wrote.

The model that builds a high-risk change is never its only reviewer.

## 11.3 Never done by an agent

Inventing data, prices or source terms; treating a made-up record as real; committing real records or secrets; skipping organization isolation; editing records in a hosted database by hand; bypassing CI; concealing an assumption it could not check. And the acts of §11.6's last paragraph.

## 11.4 Documents

- `AGENTS.md`: the rules every task follows. `docs/AI_WORKFLOW.md`: this process.
- `docs/PETROLEUM_SPLIT_PLAN.md`: the plan for building this platform out of the copy, with its reasons.
- `docs/DECISIONS.md`: dated decisions, the owner's and the architecture's.
- `docs/HANDOFF.md`: where things stand, the latest merges, the next exact task. `docs/FEATURES.md`: the tracker (the plan's steps, the eight review sections, findings carried to an audit, open questions). Both are kept short, by a size check in CI (`scripts/guard-docs.test.js`); their older lines move to `docs/CHANGELOG.md`, word for word.
- `docs/reviews/`: one register per pull request, one audit register per review section, and `ACCEPTED.md`.
- `docs/DESIGN_SYSTEM.md`: tokens and components.

## 11.5 Claude + Codex review loop

Claude runs this loop itself with the `codex-review` skill; the owner does not copy prompts between tools.

1. **Design review before high-risk work.** For anything in the high-risk or governance tiers (§11.6), Claude writes the plan and Codex reviews it before code is written. Findings that need a business decision go to the owner before that part is built.
2. **Checkpoint reviews in the background.** Claude commits a stable checkpoint and starts a Codex review of that commit while it keeps working. Codex works in its own detached worktree of the commit (tracked files only, never the working tree Claude is editing), in Codex's read-only sandbox, with connectors off, so it reviews exactly that commit. Codex's raw output stays in Claude's private folder outside the repository.
3. **Validation, never automatic acceptance.** Claude checks every finding against the code and records it in `docs/reviews/<ID>.md` as confirmed, rejected, duplicate, accepted-limitation, requires-decision or pre-existing, with evidence. A confirmed P1 or P2 is reproduced by a failing test wherever technically possible.
4. **Fixes.** Claude fixes confirmed findings without asking, each with its regression test, and records the fix commit and test.
5. **Targeted re-reviews.** Codex reviews only what changed since its last review and verifies each fix; a fix counts only once Codex has verified it.
6. **Deduplication.** Each review receives the register's known findings and `docs/reviews/ACCEPTED.md`; Codex marks repeats, and the runner flags probable duplicates (same file, nearby lines). Claude decides.
7. **Round limits.** Up to **5** code review rounds run; **beyond 5**, more rounds need the owner's approval (label `owner-approved-extra-review-round`, which only the owner adds). After round 5, if findings that block remain, Claude stops and brings the owner the cause and the options: fix with a cap on rounds, split the pull request, or the owner merges. For high risk and governance, when round 4 or 5 is next and fixes are waiting to be verified, it runs as the final review (which verifies them too), so the final always fits in the 5 rounds. Each round's issue count (Codex's new findings plus fixes it found not fixed, each problem counted once, problems already on the base branch left out; the register's Findings column) is recorded. The loop **stops early** when Codex approves: then the evidence check and CI decide. It **stops and escalates** to the owner, whatever the round, when the same fix is found not fixed two rounds running without the issue count falling, or when Claude and Codex disagree on a significant (P1 or P2) issue: Codex raising again what Claude rejected or accepted, or Claude rejecting a P1 or P2 in the last round. Escalation goes in the pull request in plain language (what, both positions, the decision needed); the register's Status becomes **escalated**. The runner (`roundAllowed` and `roundOutcome` in `scripts/review-register.js`) and the GitHub check apply the same rules. **Reaching a limit is never approval:** unresolved P1 and P2 findings always block merging, and so does an escalated register or a last review that did not approve (unless it raised only P3 or pre-existing findings; for high risk and governance, only pre-existing ones).
8. **Problems in code the pull request did not change.** Every code review judges each finding against the pull request's merge base with the branch it merges into. A problem that exists there unchanged, lies outside the lines the pull request changes, and is neither introduced, exposed nor worsened by it, is **pre-existing**: Claude records it with that status and adds a row naming its finding ID to the tracker (`docs/FEATURES.md`, "Carried to the audits", with its section), and it does not block that merge. Claude marks a finding pre-existing only when Codex flagged it so and the base branch has the same code; a finding Codex flags as caused by the change is never relabelled (a disagreement goes to the owner); **a security-sensitive finding is never pre-existing and never deferred**; a pre-existing P1 is also told to the owner in the pull request. Every later round re-checks the pre-existing findings against its diff: one the change now introduces, exposes or worsens goes back to confirmed. The Merge policy check verifies that each pre-existing finding was raised by a completed code review at the commit it names, lies in a file the base branch has, outside the lines the pull request changed, was not edited after it was found, and is named in the tracker; the tracker may change after the last review, like `docs/reviews/`. **It is not set aside for good:** everything in the copy counts as unreviewed, so each such finding must be taken up by its section's audit (§11.7), and owner-only mode cannot be left while one is not (§11.8).
9. **What a register may say.** No real record ever goes into a register, a prompt or Codex's output. An open security-sensitive finding is written in general terms in the register until it is fixed; its details stay outside the repository.
10. **Evidence for the exact head.** The code reviews must chain from the base branch to the last code commit, and the last one must approve (or raise only what step 7 allows); after it, only `docs/reviews/` and the tracker (`docs/FEATURES.md`) may change. `scripts/review-gate.js` checks this locally and in GitHub (§11.6).
11. **Codex usage.** Codex's plan has usage limits. The runner asks for **medium** effort on design reviews, final reviews and audits, and **low** (the model's default) on checkpoint reviews and re-reviews; the prompt sets a reading budget (no handoff, tracker or instruction files, the rules that matter stated in the prompt itself, line ranges rather than whole files, except the files an audit lists); and each round's token count is printed and kept. Before each review Claude runs its own checks (the skill's "Keep Codex usage low"), so that rounds go to what only an independent reviewer finds. **Small pull requests, one thing each:** a final review reads the whole pull request again, and a pull request that reshapes shared code makes every round read all of it.

GitHub CI (`check`) stays the authoritative automated validation; Codex's review is in addition to it, never instead.

## 11.6 Tiers, the Merge policy and safeguards

Four tiers. A path sets the **least** a change to it can be (`fileTier` in `scripts/review-register.js`); what the change does can make it more. Every Codex review names the tier it found, with its reason; when that is higher than the paths give, Claude writes `- Risk tier: <tier>` in the register and the evidence check holds the pull request to it. A register can never lower the tier its paths give.

| Tier | By path | Merge |
|---|---|---|
| **Cosmetic** | Ordinary documents; style sheets other than the token files | Once CI and the Merge policy pass; no Codex round; a look at the result on staging. |
| **Normal** | Everything not named elsewhere: screens and components, tests changed on their own (`*.test.*`, `tests/e2e/`), the token files (`apps/web/src/styles/tokens/`), `docs/DECISIONS.md`, `DATA_MODEL.md`, `API.md`, `ARCHITECTURE.md` | After a complete Codex review (no blocking finding, every fix verified, the last review approving), regression tests, CI and the Merge policy. |
| **High** | The database folders (migrations, grants, policies, pgTAP tests); the whole Worker, `apps/api/`, tests apart: every route, read-only ones too, the scheduled job, every call to another company's service; the loaders and build scripts, `scripts/`, tests apart; the domain package, `packages/domain/src/`, tests apart; files served without sign-in, `apps/web/public/`; the web app's sign-in (`apps/web/src/auth/`) and its API and Supabase clients; `wrangler.jsonc`, every `package.json`, the lockfile and workspace file, `.env.example` | After everything normal requires **and**: a Codex design review of the plan (D round) before the code; a **final** Codex review of the whole pull request from the base branch that approves, or raises only pre-existing findings, every finding it raised being pre-existing, rejected or a duplicate; no P1 or P2 left as an accepted limitation; migrations only added, never edited or removed; a new migration with pgTAP tests. |
| **Governance** | `.github/` (every workflow, switched on or off, loader workflows included); `.claude/`, `.gemini/`, `.codex/` and agent instructions (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`) at any depth; `scripts/review-*` and `scripts/guard-*` (the gate, its tests, the merge guard, the documents' size check, the lock `scripts/review-lock.json`); `docs/AI_WORKFLOW.md`, `docs/AI_CODING_SYSTEM.md`, `docs/PETROLEUM_SPLIT_PLAN.md`; `docs/reviews/README.md`, `ACCEPTED.md` and the audit registers `AUDIT-<letter>.md`; the other platform's specification and rules documents until they are removed | Everything high risk requires, **and** the owner's approval of that exact commit (below), so the process can never loosen its own safeguards unattended. An audit register changed on its own is the one exception to "everything high risk requires": it is a record, not a change to review, and waits only for the owner's approval (§11.7). |

**Never cosmetic,** whatever the file: who may see something; what a page keeps or drops after sign-out; network or data loading; routes; source names and warnings; status colours and legend thresholds; units, rounding, money; export; keyboard access; a test that loosens a safeguard; deployment and policy. The path rules cannot see these in a style sheet or a document: it is Claude's rule to ask for a review of such a change whatever its paths say, and Codex's to name the tier it finds.

**What the paths enforce and what stays a rule.** The gate itself treats as high risk the database, the whole Worker, the loaders, the domain package (the plan names its calculation modules; the whole package is taken, so a new module is never normal for want of a line in a list) and the files served to anyone; and as at least normal, tests changed on their own and the token files that carry status and legend colours. A screen's own arithmetic (adding up, converting units, treating a missing value, filtering, naming a source) is normal by path and belongs to its section's audit (§11.7).

**The Merge policy check** (`.github/workflows/merge-policy.yml`, run only by `pull_request_target`, so always `main`'s copy, which a pull request cannot change, and never by a `pull_request` run, which could create a skipped check of the same name that GitHub counts as passing; it reads git data only and never runs the pull request's code) passes when the review evidence is complete (or not needed) for cosmetic, normal and high risk, and for governance only with the owner's approval of the head commit. GitHub requires it beside `check` (CI) before any merge to `main`. The rules it runs are always **protected `main`'s current copy**: never the commit the pull request branched from and never the pull request's base branch, which may be unprotected; the base branch is used only as data, the point the pull request is measured from. It runs again when a pull request is pointed at another base.

**The database checks,** in every tier: a migration is never edited or removed once it is on the base branch, and a new migration comes with pgTAP tests in the same database's folder. (Step 2 of the plan makes the two folders one, which removes files: that needs a governance change, approved by the owner, that lists those exact files as a one-time exception, and a second one that removes the exception.)

**When the rules change** (`scripts/review-*` or the two merge workflows, `RULE_PATHS` in `scripts/review-register.js`), a pass recorded under the old rules must not merge anything. Automatic merging is withdrawn from every other open pull request into `main` (`scripts/review-withdraw-auto.sh`) twice: by the rules change's own Merge policy, at the moment it passes with the owner's approval and before it can merge, and again by `.github/workflows/policy-refresh.yml` once it is on `main`. Claude then gives each pull request a new event (an empty commit) so the Merge policy runs under the new rules, and turns automatic merging back on. While a rules change is open, the merge guard refuses to turn automatic merging on for any other pull request. Known limit: if the owner merges a rules change by the button without approving it through the label, only the second withdrawal happens, seconds after the merge.

**The owner's approval of a governance change** (`scripts/review-approval.js`): the workflow comments the exact line to copy, `approve-merge <commit>`; the owner posts that line as an ordinary comment (the message gives the exact terminal command; a line GitHub saves as a review does not count), then adds the label `owner-approved-merge`. Both are read from GitHub's own records (the pull request's comments and timeline, their author and time), never from an event's payload, a commit status or anything a workflow can write: the comment names the commit the owner looked at, and the label must come after GitHub first saw that commit. A push needs a new approval. Known limit: Claude's `gh` acts with the owner's own GitHub login, so GitHub cannot tell the owner's comment or label from Claude's; Claude never writes either (`.claude/settings.json` refuses them), and a separate GitHub identity for Claude would make that a boundary GitHub enforces.

**How Claude merges:** only `gh pr merge <n> --auto --squash`, after the evidence check passes locally; GitHub then merges once every required check passes. A Claude Code hook (`.claude/hooks/guard-merge.js`) blocks any other merge command, always blocks `--admin`, and blocks every merge until GitHub requires the `Merge policy` check.

**Nothing deploys today.** The deploy workflow, the database connection setup and every loader are switched off (`.github/workflows-off/`). Each is switched on by moving its file back in a governance change of its own, after it has been pointed at this platform: the deploy in step 3 of the plan, each loader after its section's sign-off. When the deploy is on, a merge to `main` will apply migrations to the hosted database and deploy the Worker with no person in between; the design review, the final review, the append-only and pgTAP checks and CI's database tests are what stand before it.

**Never done by an agent:** merging other than by `--auto` as above, `--admin`, approving a pull request, adding labels, writing an `approve-merge` comment, pushing to `main`, force-pushing, deploying (`wrangler deploy`), pushing migrations to a database (`supabase db push`), running workflows by hand, switching a workflow on outside a pull request, changing secrets, variables, labels, rulesets, branch protection or environments. `.claude/settings.json` and the hook block these commands for Claude Code. That is a guardrail, not a security boundary: GitHub's settings are the boundary.

**Known limit of the evidence.** GitHub can check that the registers match the commits, not that Codex really produced them, since Claude writes the registers.

## 11.7 Audits: a review section as it stands

The code in the copy was largely built without an independent review. Rather than re-create it piece by piece, the data layer is reviewed where it stands, in eight sections (`AUDIT_SECTIONS` in `scripts/review-register.js`; the plan, section 4.2 step 4):

| | Section | | Section |
|---|---|---|---|
| A | Access, the import, the deploy | E | The AER's daily lists |
| B | Wells and production | F | Geology, prices, frac, royalties |
| C | Land | G | Remote layers and the grid |
| D | Facilities, pipelines, operators | H | Ask the map |

A goes first, before any real data is hosted; B before C, D and F, which read the wells; E, G and H in the owner's order.

**An audit is a review of what stands, not of a change,** and it has its own record, `docs/reviews/AUDIT-<letter>.md` (format in `docs/reviews/README.md`):

1. **The list.** The register's Files table names every file of the section and every shared file it depends on, each marked read, or left out with its reason. It is explicit: nothing is in scope by implication.
2. **A round.** `run-review.js --id AUDIT-<letter> --mode audit --sha <commit on main>` has Codex read the listed files at that one commit. The first round reads every file whole; a later round reads what changed since the round before, what those changes affect, and verifies the fixes. Unchanged code is in scope: nothing is "pre-existing" in an audit, and the accepted limits of the other repository do not carry over.
3. **Findings** are triaged as in §11.5 step 3. **An audit never stands in for a pull request's own review:** each confirmed finding is fixed in a small pull request of its own, reviewed as a change under its tier. A P1 or P2 is fixed, rejected with evidence, or a duplicate; it is never accepted or deferred. Findings that pull requests set aside as pre-existing in the section's files are taken up here, each named by its original ID.
4. **Verified.** After the fixes are on `main`, a new round at a later commit verifies each one.
5. **Tests and reconciliation.** The register records the tests that passed at the audited commit, and the section's reconciliation: its data compared with the publisher's own files, by a plan written before the run (the plan, section 3.5), with pass or fail, the edition, and who approved. Restricted files stay out of Git. A section that holds no publisher's data says so, with its reason, for the owner to accept.
6. **The owner's sign-off.** A section is not reviewed on Codex's word alone. The register records the sign-off of the audited commit, and the register itself changes on `main` only with the owner's approval of the exact commit (it is governance), which is how the sign-off is given. A register changed on its own needs no Codex review of its own; one that says **reviewed** must pass the section's checks at that commit before the Merge policy lets it through.

**A section is reviewed** when its register says so and: the last audit round approved and read the list as it stands; every finding is closed and every fix verified by a later round; the tests and the reconciliation passed at the audited commit; the owner signed off that commit. **It stops being reviewed** when a blocking finding is open again, or when one of its listed files changed after the audited commit or after the reconciliation ran: a new round, and a new sign-off. A shared file is on the list of every section that depends on it, so a change to it reopens each of them.

**Then its loader or job is switched on,** by its own governance change.

## 11.8 Owner-only mode and the unlock check

While it is on, the platform serves the owner's account alone (the plan, section 4.1; built in step 3 and reviewed as section A). `scripts/review-lock.json` records it: `"ownerOnly": true`. The code that enforces the mode must read this same file (to build in step 3: a test and the deploy's own check hold the two together), so that the platform cannot serve other people while the lock says it does not.

**Leaving owner-only mode is a governance action:** one pull request after which the lock no longer says `true` (changed, removed or unreadable). The Merge policy refuses it unless, at that head (`unlockBlockers` in `scripts/review-gate.js`):

- every one of the eight sections has its audit register and stands reviewed (§11.7), with its audited commit in the history;
- no listed file of any section changed or was removed since its audited commit, or since its reconciliation ran;
- every high-risk file in the repository is on some section's list, read or left out with a reason;
- every finding any pull request set aside as pre-existing is named by an audit register.

And, being governance, it needs its own design and final review and the owner's approval of the exact commit that is deployed. `node scripts/review-gate.js --unlock-check` lists at any time what still stands in the way. A tick in the tracker is not the lock: the registers are.

## 11.9 Switching the protections on (the owner, once)

Claude cannot do these: they are settings of the repository. They are step 1.3 of the plan, done after Codex has reviewed the first two commits on the side branch `seed`.

1. **Make `seed` the main branch.** GitHub → the repository → the branch menu → **View all branches** → the pencil beside `seed` → rename it to `main`. Then Settings → General → Default branch: check that it says `main`.
2. **Check that nothing was inherited.** Settings → Secrets and variables → Actions: no secrets and no variables. Settings → Environments: none. Settings → Webhooks, and Settings → Integrations → GitHub Apps: nothing that deploys.
3. **Turn Actions on.** Settings → Actions → General → **Allow all actions and reusable workflows** → Save. Under "Workflow permissions" leave **Read repository contents**.
4. **Create the two labels.** Issues → Labels → New label: `owner-approved-merge`, then `owner-approved-extra-review-round`.
5. **Protect `main`.** Settings → Branches → Add branch ruleset (or "Add rule") for `main`: require a pull request before merging; require status checks to pass, and add `check` and `Merge policy` (they appear in the list after their first run, so open any small pull request first if they are missing); block force pushes; do not allow bypassing.
6. **Allow automatic merging.** Settings → General → Pull Requests → tick **Allow auto-merge**, and leave only **Allow squash merging** ticked.

Then two test pull requests show the gate refusing: one with its review evidence missing, one that deletes a migration (step 1.4).

# 12. Repository structure and engineering standards

```
AGENTS.md  CLAUDE.md
.claude/                    # settings, the merge guard hook, /start, the codex-review skill and runner
.github/workflows/          # CI, the Merge policy, the policy refresh
.github/workflows-off/      # the deploy, the connection setup and the loaders, switched off
apps/web/                   # React + Vite app: sign-in, the map page, Team
apps/api/                   # Cloudflare Worker + Hono: the API, the scheduled job
packages/domain/            # readers of the publishers' files, calculations, shared contracts
scripts/                    # loaders and build scripts; review-* and guard-* are the gate
supabase/  petroleum/supabase/   # migrations and pgTAP tests (one folder after step 2)
tests/e2e/                  # browser tests
docs/                       # see §11.4
```

One `pnpm` workspace, lockfiles in Git, strict TypeScript. Any package addition is high risk and justified in its pull request.

### Branch and merge policy

`main` is always releasable. Branches are `claude/<short-name>`; a pull request names its `F-###`. Required checks: `check` in `.github/workflows/ci.yml` (formatting, lint, typecheck, unit tests, the gate's tests, database tests, API database tests, browser tests) and `Merge policy`.
