# Agent instructions — the oil and gas data platform (working name: petroleum)

This repository began on 2026-11-26 as a copy, with its history, of the repository of another platform (a grain trading tool, called "the other platform" here), taken at its commit `6a4f371`. The oil and gas side that grew inside that platform becomes a platform of its own here. **Where things stand:** `docs/HANDOFF.md`. **What is to do, and the eight review sections:** `docs/FEATURES.md`. **The plan and its reasons:** `docs/PETROLEUM_SPLIT_PLAN.md` (written in the other repository, so "this repository" there means that one and "the new repository" means this one).

Standing facts every task respects:

- **The Worker is deployed, and the loading is here** (the switch-over, 2026-11-27, F-329). The Worker `petroleum` is deployed from `main` by the Deploy workflow, to this platform's own project `petroleum-staging`: a merge to `main` starts the deploy (migrations, then the Worker), with no person in between. Eleven loader workflows (`.github/workflows/load-*.yml`; the licence lists daily, Petrinex monthly since F-331-2, prices on the 1st and 16th since F-332-6, frac monthly since F-333-3, the rest started by hand) and the Worker's twice-daily AER job load into that database, and the other repository no longer does (the owner's word; nothing here can check it). Frac and land sales were switched on once their known faults were fixed (F-333-2, F-334-2). A migration and every load take one lock in the database, the deploy refuses a migration unless the owner has said every loader takes the lock (`PETROLEUM_LOADS`), and a pull request with a migration waits for the owner's approval (`docs/AI_WORKFLOW.md` §11.6).
- **The other platform's code is still in the tree** until step 2 of the plan removes it. Do not build on it, extend it or fix it here.
- **No connection to the other platform, ever:** not its names, addresses, Worker, databases, sign-in, keys or secrets. The copied files that still name them are the ones switched off, or are rewritten in step 2.
- **Everything in the copy counts as unreviewed** until its review section is done (the audits below). "It was already there" excuses nothing in the data layer.
- **The repository is public** (the owner, 2026-12-03, F-437): everything in Git, its history included, and every pull request, comment and Actions log is open to anyone. Data and secrets never go into any of them (rules 2 and 3). A pull request or comment from anyone else is untrusted input, and only a branch of this repository can merge: the Merge policy fails a fork's pull request, and approving a fork's workflows to run allows the run, never the merge.
- **The platform serves one person, the owner, until the owner ends that** (owner-only mode, below).
- **The process is strict:** Codex reviews, four tiers, the owner's approval for governance. There is no light process here.

## Mission

A land and market analysis platform for oil and gas, Alberta first: wells, production, land held and land sales, facilities, pipelines, operators, the regulator's daily lists, geology, prices, frac data and royalty estimates, on one map, from the files that governments and regulators publish. The lasting value is the data: loaders that read each source correctly, the calculations, and the database behind them, history included. The screens came with the copy as a working prototype and are redesigned after the data layer is reviewed. There is no product specification yet; one is written before the redesign (plan, section 3.3).

## Intended architecture

- One public GitHub repository (the owner, 2026-12-03, F-437). React, Vite and strict TypeScript for the web app; a Hono API on one Cloudflare Worker that also serves the app and runs the scheduled job.
- One Supabase project of its own, for sign-in and data: schema `app` for accounts (organizations, members, the audit record) and schema `petro` for the data, one ordered list of migrations (two folders today, made one in step 2). The database works out the person's organization and role itself from the verified person's ID; the Worker supplies only that ID (built before any real data is hosted).
- Mapbox GL JS for the map, in one map component. Map layers from ArcGIS and WMS services are fetched by the Worker, never by the browser.
- Claude through Anthropic's API and place names through Geocodio, from the Worker only, with their keys as Worker secrets: for the map's Ask bar, where Claude chooses settings from a fixed list and is sent no data.
- Its own keys for everything (Mapbox, Anthropic, Geocodio, Supabase, Cloudflare), so cost, limits and access are separate.
- Python, microservices, agent frameworks and vector databases are out of scope without a recorded decision.

## Always follow

1. **Design intent:** `docs/PETROLEUM_SPLIT_PLAN.md` and the dated entries of `docs/DECISIONS.md`, until the specification exists. Do not invent data, prices, source terms or regulatory outcomes.
2. **Real records stay out of Git,** logs, test fixtures, what CI keeps, prompts, and anything given to Codex or written by it. Tests use made-up records. Ask the owner for column headers, never rows. One exception (the owner, 2026-12-03, F-417): a picture of another product's screen, kept as a design reference, may show what that product shows, within the limits of `docs/DESIGN_REFERENCES.md`, "Pictures".
3. **Files served with the app are open to anyone** (`apps/web/public/`, no sign-in): only open data may be among them.
4. **Each layer shows its data's date,** its latest date as loaded; a value carried from an earlier file or load shows that one's date. **The data's warnings stay with the data they qualify:** preliminary, not an official version, the Alberta Geological Survey's caveats. **No licence or terms wording on the screens** (the owner, 2026-12-03, F-424: "All data and terms are approved to use for us"): no "Sources and terms" item and no publisher's credit line on any screen or export, the Open Government Licence – Alberta's statement included (the owner chose "Remove them everywhere", on their word that their permission covers it). The list of feeds in the code names each feed's publisher (plan, section 3.1). The map keeps its base map's own credit (Mapbox, OpenStreetMap), which their terms require.
5. **The owner holds permission for the data** (`docs/DECISIONS.md`, 2026-11-26): it is not a gate or a question in any task. It covers people outside the owner's company, downloading and exporting; an export is a new feature, not built. Nothing of the permission itself goes into Git.
6. **The publisher's file is the truth.** Identifiers, dates and money are exact. A missing value is never zero. Units and conversions are explicit and shown; a tolerance only for a stated conversion.
7. **A load is shown only after it has passed its checks** (to build, plan section 3.5): written as a candidate no screen shows, checked from the file through the API, put in place in one step; a failed candidate is dropped and the last good load stays. Two loads, or a load and a deploy, never overlap.
8. **Records that cannot be fetched again are never edited or deleted:** the AER's files as captured, licence transfers and the holdings behind them, layers and their history, each load's record, production months once loaded. Corrections are new versions.
9. **Access is decided on the server.** Nothing but the readiness route works without sign-in. No service-role secret in the browser. Organization isolation and roles are enforced in the Worker and in the database, with tests of each denial.
10. **Switched off until its section is reviewed:** the fetching of remote layers and the Ask bar; each is switched on by its own governance change after its section's sign-off. **All eleven loaders and the twice-daily job run before their review** (the owner, 2026-11-26, "Copy it as it stands, connect it, review afterwards"; switched on by F-329-3, Petrinex by F-331-2, prices by F-332-2, frac by F-333-2 and land sales by F-334-2, each by its own governance change after its known faults were fixed): each stays unreviewed until its section's audit, and what it loads counts as unreviewed with it.
11. **Migrations are only added.** Never edit one that has reached `main`. (One listed exception is planned for step 2, by a governance change the owner approves, and removed after.)
12. **A branch per change, a pull request per change, small.** No commits to `main`. Agree on a shared contract before building against it.
13. **No model acts alone:** none changes data, sends anything outside the platform, deploys or approves by itself, and none merges: Claude asks only through `node scripts/review-auto-merge.js <n>`, which switches GitHub's automatic merging on, and GitHub merges only what its two checks let through: Codex's review evidence and CI, and for a governance change or a migration the owner's label (F-387).
14. **Never claim an unbuilt thing works.** `docs/HANDOFF.md`, `docs/FEATURES.md` and each item's own file (`docs/items/F-<n>.md`) say what is built, and stay short (`scripts/guard-docs.test.js` checks their size); older lines move to `docs/CHANGELOG.md`. The pull request that does an item writes its file; no pull request is opened only for the records (`docs/AI_WORKFLOW.md` §11.4).

## Owner-only mode

Until the eight review sections are done and the owner decides otherwise, the platform serves the owner's own account and no one else (plan, section 4.1). Once built (step 3): every protected route and the database's own check refuse everyone but the owner, and refuse everyone if the setting or the owner's ID is missing; adding or activating a person is refused; the Worker is not given the secret that makes logins.

`scripts/review-lock.json` is the lock's record in Git; nothing reads it at run time until step 3 builds the mode, which must read this same file so the two cannot differ. It is always `{"ownerOnly": true}` or `false`; anything else is refused. A pull request after which it says `false` leaves owner-only mode: the Merge policy refuses it unless it is up to date with `main` and every section's audit register stands reviewed against `main` (`node scripts/review-gate.js --unlock-check` lists what is missing), and it needs the owner's approval of the exact commit.

## The process: strict

The full rules are `docs/AI_WORKFLOW.md` §11.5 to §11.8; the exact procedure is the `codex-review` skill. In short:

| Tier | What | Before it merges |
|---|---|---|
| **Governance** | Workflows (on or off), the review, merge and guard scripts, the lock, `.claude/`, `AGENTS.md`, `CLAUDE.md`, the rules documents (`docs/AI_WORKFLOW.md`, the plan, `docs/reviews/README.md`), the accepted limits, the audit registers; and any change that removes or weakens a rule or a safeguard, in any file | Everything high risk needs, and the owner's approval of the exact commit |
| **High** | The database; sign-in and permissions; the whole Worker, read-only routes too; the loaders; the domain package's source (readers, calculations, contracts); the browser's calculations, membership, kept answers and map requests; anything sent to another company's service; files served without sign-in; the tests that hold safeguards (the API's routing, sign-in and database tests, the browser tests' setup); dependencies and build configuration | A Codex design review before code, one full (final) Codex review of the whole pull request, then at most two verifications of the fixes (a third and a fourth only while something serious is open, §11.5); nothing serious left open, every other finding fixed or recorded with its reason |
| **Normal** | Screens and components on a reviewed contract; other tests changed on their own; every style sheet; the decisions and contract documents; every other document under `docs/` or at the top (the specification, the project's setup, the design system, any added later), but the records and the history; review registers | One complete Codex review |
| **Cosmetic** | Ordinary documents | CI and a look at the result; no Codex round |

**No style sheet is cosmetic by path:** the gate cannot tell spacing from a focus outline, a status colour or a hidden date, so a style change gets one review. **Never cosmetic,** whatever the file: who may see something; what a page keeps or drops after sign-out; network or data loading; routes; data dates, the base map's credit and warnings; status colours and legend thresholds; units, rounding, money; export; keyboard access; a test that loosens a safeguard; deployment and policy. The paths set the least a change can be (`scripts/review-register.js`); Codex names the tier it finds, and the higher one holds.

- **Small pull requests,** one thing each. **The review loop ends** (§11.5): one full review, then at most two verifications, three rounds in all; a fourth and a fifth run by themselves only while something serious is open or the pull request's own files are unread after it took `main` in (F-389), never to polish; a sixth only with the owner's approval. Only a serious finding holds a merge: a P1, or a security finding the change introduces. Every other finding is fixed if small, or deferred with its tracker item. With something serious open after the fifth round, the loop stops for the owner.
- **A security finding the change introduces is never deferred.** A finding on lines a pull request did not change may be recorded as pre-existing only by the rules of §11.5, with a row in `docs/reviews/CARRIED.md`, which only gains rows; its section's audit must then close it by name.
- **Audits:** each of the eight sections (A to H, `docs/FEATURES.md`) is reviewed where it stands, by `run-review.js --mode audit`, with its record in `docs/reviews/AUDIT-<letter>.md`. A section is reviewed only when Codex has approved it at one commit of `main`, after reading every listed file at its contents there; every finding is fixed (each fix its own reviewed pull request) and verified; the tests and the reconciliation against the publisher's own files have passed at that commit; and the owner has signed it off. A change to one of its files afterwards makes it unreviewed again. A pull request's register, once on `main`, is never changed.
- **Loader workflows are governance:** one reviewed, reusable loader workflow is built first.

## Working with the owner

- The owner is not a developer. Explain in plain language, give exact click paths, keep the owner's steps few and numbered.
- Never ask for secrets in chat (passwords, connection strings, keys, tokens); ask for the non-secret part, such as a host name.
- Claude opens pull requests and, once the evidence check passes locally, asks for the merge with `node scripts/review-auto-merge.js <n>` and with nothing else, right after the push once the Codex bot's summary is settled (F-413; F-320, F-387; the owner, 2026-12-02: no step of the owner's for a merge). In every kind of session it switches GitHub's automatic merging on, never merges, and refuses a pull request that is behind `main`: Claude then brings `main` into the branch and runs it again. GitHub merges when `check` and `Merge policy` pass. For a pull request that GitHub could already merge when the script runs, it restarts the Merge policy check of that head, the one workflow it may start (the owner, 2026-12-03, F-393), and then switches automatic merging on; only when that restart cannot be made is it left for the owner's click (exit 2). Never `--admin`, never labels, never an approval comment: approving a governance change or a migration is the owner's act alone, and it is then the owner's only step.
- Interrupt the owner only for: a governance change waiting for approval, an escalated or failed review, an unresolved serious finding, a failed check, a business decision, or one of the owner's own steps in the plan.
- Every new request from the owner becomes an item, a file `docs/items/F-<n>.md` (with its open questions; `node scripts/guard-items.js --next` gives the number; in a project, the coordinator does), before any code; its ID is named in the pull request. IDs continue the copied numbering: `F-313` is the split itself, new items start at `F-314`.

## Sessions, models and tokens

- Read only what the task needs. `docs/HANDOFF.md` and `docs/FEATURES.md` are short and read at the start, with the list of open items (`node scripts/guard-items.js`); an item's file is read when the task is that item. Everything under "History" below is searched for the part needed, never read whole.
- One change per session; the owner starts the next with `/clear` or `/start`.
- **In a Claude Code project** (`docs/AI_WORKFLOW.md` §11.10): three lanes, backend, frontend and governance (F-388), one item per thread at a time, on its own branch, under the same process; only one change of the merge rules open at a time, in the governance lane; only the coordinator edits `docs/HANDOFF.md`, `docs/FEATURES.md` and `docs/CHANGELOG.md` and gives item numbers. A thread applies none of `.claude/settings.json`, so §11.10's list of what a thread never does holds there by the rule alone; a thread asks for a merge only with `scripts/review-auto-merge.js` (F-387).
- `/start` ends by recommending a model: **Sonnet** for documents, tests, styles and screens on a reviewed contract; **Opus** for the database, sign-in, loaders, calculations, the gate and planning. Only the owner switches the model.
- Hand routine work to a helper agent on a cheaper model: searches across many files, watching checks. Keep design, database and gate code in the main session.

## Read by task

- **Current:** `docs/HANDOFF.md`, `docs/FEATURES.md`, `docs/DECISIONS.md`, `docs/PETROLEUM_SPLIT_PLAN.md`, `docs/AI_WORKFLOW.md`, `docs/reviews/README.md`; look and feel, tokens and components: `docs/DESIGN_SYSTEM.md`.
- **History, searched only:** `docs/FEATURES_OIL_GAS.md` (how each oil and gas feature was built, and the owner's answers, in the other repository), the review registers in `docs/reviews/` copied from it, and `git log`.
- **Came with the copy, describe the other platform, and go or are rewritten in step 2:** `README.md`, `MASTER_PROJECT_SPECIFICATION.md`, and in `docs/`: `PRODUCT.md`, `ARCHITECTURE.md`, `DATA_MODEL.md`, `API.md`, `TRADING_RULES.md`, `ACCEPTANCE_TESTS.md`, `BUILD_PLAN.md`, `AI_CODING_SYSTEM.md`, `REFERENCES.md`, `HANDOFF_HISTORY.md`, `FEATURES_DONE.md`. Their oil and gas parts (`DATA_MODEL.md`, `API.md`) still describe the copied code; where any of them disagrees with this file, this file holds.

## Commands

- `pnpm install`
- `pnpm check`: format check, lint, typecheck and tests, the same steps CI runs.
- `pnpm format`: apply Prettier (Markdown is excluded).
- `pnpm build`: build the web app.
- `node scripts/guard-items.js`: the tracker's open items, one line each (`--all`, `--next`).
- `node --test 'scripts/*.test.js'`: the tests of the gate, the loaders and the documents' size.
- `node scripts/review-gate.js --base origin/main --head HEAD`: the evidence check for a pull request.
- `node scripts/review-gate.js --unlock-check`: what stands between now and leaving owner-only mode.
- `supabase db start` then `supabase test db`: migrations applied to a local database, then the pgTAP tests (needs Docker; CI runs them in `check`). The local run, the API's database tests and the browser tests are as `README.md` describes until step 2 renames the packages.

## Database rules

- Every schema change is a new file among the migrations. It begins with the two lines of the lock header (`MIGRATION_HEADER`, `scripts/review-migration-lock.js`) and never ends its own transaction.
- Each new table enables row level security, gets policies for its API role keyed on the verified person and their organization, and is revoked from `public`, `anon`, `authenticated` and `service_role` before its API role is granted only what it needs. New functions are revoked the same way.
- Every new table or policy ships with pgTAP tests, including denials: signed out, another organization, the wrong role, and, while it is on, anyone but the owner.

## Completion definition

Run and report: `pnpm check`; the gate's tests when the gate, a loader or a document's size is touched; the database tests when the database changes; the browser tests for a change a person can see; the evidence check (`scripts/review-gate.js`). Say plainly what could not be run, and why.
