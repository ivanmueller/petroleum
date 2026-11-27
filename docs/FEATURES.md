# Tracker

What is to do, in the order of the plan (`docs/PETROLEUM_SPLIT_PLAN.md`, section 4.2), the eight review sections, what was carried to them, and what waits for the owner. Kept short (`scripts/guard-docs.test.js`): a finished step keeps one line here and its detail moves to `docs/CHANGELOG.md`. How each oil and gas feature was built before the copy is history: `docs/FEATURES_OIL_GAS.md`, searched, not read whole.

Every new request from the owner is added here, with its open questions, before any code. IDs continue the copied numbering: **F-313** is the split itself (its pull requests are `F-313-<step>`); new items start at **F-314**.

**Status words:** Done · Under way · To do · Waits for the owner · Needs owner input.

## The steps (F-313)

| Step | What | Status |
|---|---|---|
| 0 | The owner: a working name, an empty private repository with Actions off | Done: `ivanmueller/petroleum` |
| 1.1 | The copy pushed as the side branch `seed`, at the other repository's `6a4f371`, with its history | Done |
| 1.1a | First commit: every workflow that deploys, loads data or sets up a connection switched off; Dependabot paused | Done (`9f3ccb9`) |
| 1.1b | Second commit: the rules and the review (`AGENTS.md`, `/start`, the strict process and its four tiers, the audit mode and registers, the unlock check, these fresh documents, the decisions cut to oil and gas) | Done (`342c0cd`) |
| 1.2 | Codex reviews those commits against the copy | Round 1 done by the owner, 2026-11-26: not sound, 13 findings (`docs/reviews/F-313-1.md`); 12 fixed on `seed`, one for the owner. Next: Codex's re-review of the fixes, on the owner's computer |
| 1.3 | The owner protects `main` first, then makes `seed` the main branch, turns Actions on, registers the checks and allows automatic merging (`docs/AI_WORKFLOW.md` §11.9, eight numbered steps) | Done by the owner on 2026-11-26, as adapted to a `main` that already existed (F-319-2; `docs/DECISIONS.md`, the entry "`main` protected, automatic merging, the deploy on, and where the work is done") |
| 1.4 | Two test pull requests shown to be blocked: one with its review evidence missing, one that deletes a migration | To do |
| — | **Approach changed (the owner, 2026-11-26):** copy as it stands, connect, review afterwards; steps 1.2 to 1.4 and the review sections wait until after the switch-over | `docs/DECISIONS.md`, the entry "Copy it as it stands, connect it, review afterwards" |
| 2.1 | Strip, the web app: the other platform's pages, components and `lib` files go; the app becomes sign-in, the map page and Team | Done (`d0e0d13`); grain's drawing in the shared map component left for later |
| 2.2 | Strip, the Worker and the domain package, and every name pointed at this platform (packages renamed, `wrangler.jsonc`, the build, the deploy's own check) | Done (`8d52f5f`, `b0d6752`), except the `@grain/…` package names and six domain modules still imported |
| 2.3 | The database folders made one: the five account migrations, `app.has_role` lifted into its own file, the 26 oil and gas files unchanged | Done (`8ef3d37`), on `seed` before it is `main`, so no exception was needed; for the existing project `petroleum-staging` |
| 3.1 | The owner sets up the home: `petroleum-staging` moved into its own organization, the deploy token, the accounts connection, the keys | Done by the owner, 2026-11-26, as far as the repository and the site show: `main` exists, the deploy is on and green at `d344123`, the owner signs in and the Team page lists the owner. The owner, 2026-11-27: the project is in its own Supabase organization, `petroleum`. Not checked by Claude: that move and the Worker's own keys (`docs/SETUP.md`, parts 1 and 5) |
| 3.2 | Owner-only mode built, reading `scripts/review-lock.json` (a test and the deploy's own check hold the two together); the database checks membership itself; the first deploy, with made-up data only, no schedules, Ask and remote layers off | To do |
| 3.3 | Review section A, and the boundary tried on the real address, before any real data is hosted | To do |
| 3.4 | The data brought across by the rehearsed import, compared with the old database (counts and digests) | To do |
| 4 | Review sections B to H, each: audit, fixes, reconciliation, sign-off, then its loader or job switched on | To do |
| 5 | The data made fit for a product: all of Alberta, production months kept, the free plan's limits removed | Needs owner input (questions 6 and 7 below) |
| 6 | A short specification, then the redesign, one section's screens at a time | To do, after the transfer |
| 7 | People: leaving owner-only mode, by the governance action of `docs/AI_WORKFLOW.md` §11.8 | After step 4 at the earliest; the owner's choice |
| 8 | The old version disconnected, in the other repository, on the owner's word | Last |

## Changes (strict review)

| ID | What | Status |
|---|---|---|
| F-314 | Supabase's default access to new objects in the `public` schema closed for its API roles; the browser tests brought up to the map home page | Done: pull request #2, `d344123`, 2026-11-26 (`docs/reviews/F-314.md`). The full row is in `docs/CHANGELOG.md` |
| F-316 | The `Merge policy` check made to run here (its fetch of `main` without credentials fixed). Governance | The fix is done: pull request #4, `062a071`, 2026-11-26 (`docs/reviews/F-316.md`). Still to do: the test its one open finding asks for, F-316-R7-01 (the lookup given a ref that is not a commit); the check seen refusing on test pull requests (step 1.4). The full row is in `docs/CHANGELOG.md` |
| F-318 | The Claude and Codex review loop made reliable (the owner, 2026-11-26). Governance. Two pull requests: the rules first, then F-318-2 (the prompt's lessons, the two small findings owed from #5, the runner's first real run) | Under way: the rules are done, pull request #5, `7db3a39`, 2026-11-26 (`docs/reviews/F-318.md`). F-318-2: to do. The full row is in `docs/CHANGELOG.md` |
| F-317 | The browser tests draw the map with a stand-in for Mapbox and check the map, its menu and its panels for the signed-in person's email and organization. Closes the carried rows `F-314-R2-01` and `F-314-R4-01` (section A). High (the browser tests' setup); governance too if the CI workflow must change | To do |
| F-319 | The rules brought in line with 2026-11-26: the deploy is on; `main` protected and automatic merging allowed; where the work is done. Governance | Done as **F-319-2**: pull request #11, `8075c71`, 2026-11-26 (`docs/reviews/F-319-2.md`); its one open finding, F-319-2-R6-01, is F-323's. The full row is in `docs/CHANGELOG.md` |
| F-320 | How Claude asks for a merge, made one operation that can only switch automatic merging on and never merges at once, in a terminal and in a cloud session alike; the merge guard (`.claude/hooks/guard-merge.js`) taught to refuse anything else and to cover the request a cloud session makes, with its two safeguards. From F-319's four final reviews (F-319-D1-01, F-319-D1-03, F-319-R1-02, F-319-R2-01, F-319-R3-01): `gh pr merge --auto` merges at once when the checks have already passed, or pass while the guard is still asking GitHub its questions; a cloud session's GitHub tool is not seen by the guard. Governance (a rules file), with tests | To do, after F-319 |
| F-321 | `/start` begins from GitHub (the owner, 2026-11-26: "I just want to make sure we fix this potential error"): a script that `/start` runs first, with a test for each case F-319-2's reviews found in the written step. It fetches GitHub's branches into `refs/remotes/origin/*` only, whatever the clone's fetch mappings (`--refmap=`), touching no tag (`--no-tags --no-prune-tags`) and dropping branches deleted on GitHub; pins the commit of `refs/remotes/origin/main` by its full name and uses that one commit for every read, for the unlock check and for the new branch; stops if the fetch fails or gives no commit; and stops and asks, changing nothing, when there are uncommitted or untracked files (`git status --porcelain=v1 --untracked-files=all`) or the checked-out commit, on a branch or detached, is on no branch of GitHub. From F-319-2-D1-01, -R1-01, -R2-01, -R2-02, -R3-01, -R3-02. Governance (`.claude/`) | To do, after F-319-2; until then a session on the owner's computer is told to fetch first |
| F-322 | A browser test run refuses anything but this machine, in its setup and in the app it tests: `tests/e2e/specs/supabase.ts` deletes and inserts rows through `E2E_DATABASE_URL` and signs in through `E2E_SUPABASE_URL`, and nothing checks where they point; the Worker's own check (`scripts/require-local-auth.js`) covers only the Worker's two settings, and outside CI a Worker already running is used unchecked. The web app's own sign-in address and key are built in when it is built (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`), so an app built earlier against the hosted project sends the test account's sign-in there: the run must refuse that too, and a Worker whose oil and gas connection is not this machine's (`CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_PETROLEUM`). A wrong setting could change rows in the hosted database. From F-319-2-D1-03, F-319-2-R4-01, F-319-2-R5-01 and F-319-2-D3-02. High (the browser tests' setup), with tests | To do; until then the rule of `docs/AI_WORKFLOW.md` §11.6 ("What deploys") says what to make sure of by hand |
| F-323 | A migration and a load never overlap: one lock in the database that every new migration and every loader here takes; the deploy refuses a pending migration unless `PETROLEUM_LOADS` is `locked`; a pull request with a migration waits for the owner (`docs/AI_WORKFLOW.md` §11.6). Governance | Done: pull requests #16 (`41f2470`) and #17 (`1270729`, F-323-2), 2026-11-27; `docs/reviews/F-323.md`, `docs/reviews/F-323-2.md`. The other repository's loaders were not changed: F-329 replaces that step. Full rows: `docs/CHANGELOG.md` |
| F-324 | A review loop that ends: one full review per pull request, then checks of the fixes only; only serious findings block; a hard stop at three rounds (`docs/REVIEW_LOOP_FIX_PLAN.md`). Governance | Done: pull request #12, `fcc2e0a`, 2026-11-26 (`docs/reviews/F-324.md`). Deferred: F-325, F-326. The full row is in `docs/CHANGELOG.md` |
| F-325 | The audits of the eight review sections made to end, planned as F-324 was (`docs/REVIEW_LOOP_FIX_PLAN.md`, section 9): one read, findings to the tracker by severity, a P1 fixed before sign-off. Audits read whole sections where nothing is pre-existing, and keep the old loop's rules until then. With it, from F-324-R2-01: in an audit the runner can print that Codex approved while a serious fix it gave no verdict on is counted as not fixed. Governance | To do, before step 3.3 starts section A |
| F-326 | Evidence that a design review ran before the code. The check accepts a design review of any commit on the base branch, and git does not record when a review ran, so one run after the code passes. The same on `main` before F-324; from F-324-D1-06. Governance | To do |
| F-327 | CI made faster without dropping a check: two jobs side by side (`code`, `database`) and `check` after them. Governance | Done: pull request #14, `0c8a81d`, 2026-11-27 (`docs/reviews/F-327.md`). Not built: skipping the database and browser steps for documents only (its own item if the owner wants it). The full row is in `docs/CHANGELOG.md` |
| F-328 | Two small leftovers of F-323-2: the migration check's reader of SQL takes a string continued across a `--` comment as PostgreSQL does (today it refuses that sound form; F-323-2-R1-03); the ST37 loader's test counts every `begin`, bare or with options (F-323-2-R2-01). Also, from F-329-2-R2-01: in the AER job's two lock tests that start a write and wait, a failure before the write is awaited leaves its rejection unhandled when the clean-up closes the connection, so the test run can report a second error beside the real one (`apps/api/src/aer-lists.db.test.ts`; high, the API's database tests). Governance (`scripts/review-*`) | To do |
| F-329 | **The switch-over (the owner, 2026-11-27: now).** The loading moves here and the other repository stops writing to the database. The owner's answers: the loaders run before their review sections, as the decision of 2026-11-26 says (each loader stays unreviewed until its audit); owner-only mode waits; the old repository's own changes are made by the owner in a session of that repository; the secret `PETROLEUM_STAGING_DB_URL` is in this repository's environment `staging`. Governance, three pull requests: (1) the loader workflows, still off, measure this database only; (2) **F-329-2**, the Worker's twice-daily AER job takes the load lock: its login `petro_api` cannot read the migration history, so a migration adds `petro.migrations_applied()`, which answers the fingerprint, granted to it; (3) **F-329-3**, everything switched on in one pull request: the job's schedule, the eleven loader workflows (three scheduled: licences, prices, frac), and `AGENTS.md` rule 10 changed to say so (F-329-D1-04). The owner's steps on the day: "Waiting for the owner", item 5 | Under way. (1) done: pull request #19, `adb7815`, 2026-11-27 (`docs/reviews/F-329.md`). (2) is this pull request (`docs/reviews/F-329-2.md`): it has a migration, so it is approved only after steps (a) and (b) of the day. **`PETROLEUM_LOADS` is not set** (the owner removed it on 2026-11-27): the deploy refuses any pending migration |
| F-330 | A monthly rig archive counts as kept once one of its day files is stored (`aerArchiveMonthsKept`), so a run that stops part-way through an archive (a database error, or, since F-329-2, a migration landing in the middle) never fetches the rest of that month. The month should count only when every day file was kept, or the rest be fetched again. From F-329-2-D1-01. With it, an observation of F-329-2's round 2: the write that marks a reading unreadable ignores every refusal (`aer-lists.ts`, `.catch(() => undefined)`), so a migration first noticed there ends the run only at the job's next transaction. High (the Worker), section E | To do, with section E's audit at the latest |

## Next (the owner's list of 2026-11-26)

In this order; each item is its own pull request under the strict process unless it says otherwise.

1. **F-314: done** (the table above).
2. **The merge procedure, recorded: done** as F-319-2 (the table above); how the question stood is in `docs/CHANGELOG.md`.
3. **F-318, the Claude Code and Codex loop made reliable** (governance): the rules are done (pull request #5); **F-318-2** is to do. Its lessons of 2026-11-26, which F-318-2 builds from, are in `docs/CHANGELOG.md` (the entry "From `docs/FEATURES.md`, \"Next\", item 3").
4. **What remains of the other platform removed** (step 2's leftovers):
   - the grain drawing in `FacilityMap`, and `ArcgisMapImport`;
   - the six domain modules still imported;
   - the `@grain/…` package names, `@grain/e2e` included;
   - the Demo badge's wording ("sellers, buyers and prices");
   - the Team page's roles and their descriptions (Trader, Operations; "counterparties", "trade scenarios", "bids and offers"), seen on the deployed site on 2026-11-26;
   - the loaders' size argument (`<grain-bytes>`, handed 0 since F-329) and their refusal's wording, which still names two databases (`scripts/load-*.js`, eleven; high risk);
   - the old documents that describe the other platform (`AGENTS.md`, "Read by task"; four are governance by path and need the owner's approval).
5. **The findings of Codex's rounds 1 and 2 of F-313**, for the in-depth review, and the owner's open questions below (the public files rule, F-313-1-R1-13, first).
6. **F-315, a version tracker on GitHub** (the owner, 2026-11-26): each change that reaches `main` gets a version, so any past state can be found, compared and returned to. Proposed: a version tag (`v0.1.0`, `v0.2.0`, …) and a GitHub Release with short notes in plain words for each merge, from the pull request's tracker ID and title. To settle before any code:
   - Numbering: one step per merged pull request, or bigger steps only for features (and small ones for fixes)?
   - Made automatically by a workflow on each merge (governance: a new workflow), or by Claude when the owner says so?
   - Should the site show its version (for example in the profile menu), so it is clear which version is live?
7. **Small:** the CI step `supabase/setup-cli@v1` runs on the deprecated Node 20. `petroleum/supabase/.branches/`, which the Supabase command creates while the local database runs, is not in `.gitignore`. The cloud environment ships a Chromium build older than the one the pinned Playwright expects, so the browser tests run there only with a link made by hand.
8. **The switch-over: F-329** (the table above), now.

## The review sections

Each has an audit register, `docs/reviews/AUDIT-<letter>.md`, written when its audit starts. A section is reviewed only by the rules of `docs/AI_WORKFLOW.md` §11.7; this table is for people to read, the gate reads the registers. `node scripts/review-gate.js --unlock-check` says what is still missing.

| | Section | What Codex reads | Status |
|---|---|---|---|
| A | Access, the import, the deploy | Sign-in, membership in SQL, owner-only mode, what the browser keeps after sign-out, the import script, the deploy | To do, in step 3, before real data |
| B | Wells and production | The ST37, fields and pools, and Petrinex loaders; their tables and routes; the production charts' numbers. Built here: a load shown only after it has passed; production months kept | To do; first of step 4 |
| C | Land | Land held and land sales: loaders, tables, routes, the reading of rights | To do, after B |
| D | Facilities, pipelines, operators | Their loaders, tables and routes; the operator search | To do, after B |
| E | The AER's daily lists | The twice-daily job, rigs, licence locations, the three licence lists and the transfer chain; the job takes the load lock before it is switched on (F-323, `docs/AI_WORKFLOW.md` §11.6) | To do |
| F | Geology, prices, frac, royalties | Formation files and grids, geology in wells, the wells in 3D; then the royalty estimate, after its inputs | To do, after B |
| G | Remote layers and the grid | Which addresses the layer system may fetch, its limits, tiles, what happens when access is removed; the live township squares and the shipped outlines | To do |
| H | Ask the map | What it may be given, what goes to Anthropic and Geocodio, ceilings on rate and cost | To do |

## Carried to the audits

Known problems, and every finding a pull request records as pre-existing, are in `docs/reviews/CARRIED.md`, each with the section whose audit must close it. That record only gains rows; it was seeded with ten on 2026-11-26.

## To build, named by the plan

| What | Where it belongs |
|---|---|
| One reviewed, reusable loader workflow, so each loader needs no new workflow file | Before section B's loader is switched on (governance) |
| A load written as a candidate, checked, then put in place in one step; loads and deploys never overlapping | Section B, then every loader |
| One list of feeds in the code: each feed's publisher and source line | With section B |
| The size guard measuring this platform's own project only | Step 3 |
| An export for approved people | A new feature, after the move |
| A short product specification | Before step 6 |

## Waiting for the owner

1. **Step 1.2** above (waiting until after the switch-over, by the change of approach): Codex's re-review of the fixes. **The ruleset on `main`:** the owner's word that it is Active again after the merge of #12 (Claude cannot see it).
2. **From Codex's review (F-313-1):**
   - **Files served without sign-in** (F-313-1-R1-13): the plan allows only the open township outlines there; `AGENTS.md` says open data in general, and `apps/web/public/` also holds formation outlines and a Duvernay depth grid. Keep the plan's narrower rule (recommended: anything else moves behind sign-in), or allow any open data, each with its licence line?
   - **Exceptions at unlock:** a high-risk file can count as covered without being read if you except it at its exact contents, in the audit register you approve. Keep that possibility (recommended, for files about to be removed), or require every high-risk file to be read?
   - **Reconciliation:** only section H (Ask the map) may say "n/a"; section A's reconciliation is the import's comparison with the old database. Agreed?
3. **The documents that came with the copy and describe the other platform** (`AGENTS.md`, "Read by task"): remove them with step 2.2, keeping the oil and gas parts of `DATA_MODEL.md` and `API.md`? (Recommended. Four of them are governance by path, so their removal needs the owner's approval in any case.)
4. **Still open from the plan's section 6:**
   - 3: are new oil and gas features stopped in the other repository, with fixes carried across by hand? (Recommended.)
   - 4: a paid Supabase plan in a new organization, with backups; a monthly budget for hosting, maps and Ask.
   - 5: hosting on a Worker as today (recommended), or Cloudflare Pages.
   - 6: all of Alberta, once each loader is reviewed. 7: production months kept once loaded.
   - 8: approved people added as soon as the review is done, or only after the redesign.
   - 9: the four tiers for new work too (they are in force from this commit; say if new work should differ).
   - 10 and 11 concern the other repository, at the end.
5. **The switch-over day (F-329): the owner's steps, in this order.**
   - (a) **The other repository stops writing** (F-329-D1-01): every loader workflow there disabled (a schedule switched off still leaves "Run workflow"), and the old Worker's twice-daily AER job taken out and that Worker deployed (Cloudflare → the old Worker → Settings: no schedule listed). **Then wait:** that job starts at 14:15 and 22:15 UTC and nothing in GitHub shows whether a run of it is still going, so step (b) comes no sooner than one hour after its last start, and only when the other repository's Actions tab shows no load running or queued. Nothing there is started by hand afterwards.
   - (b) **Only after (a):** in this repository, the variable `PETROLEUM_LOADS` set to `locked` (Settings → Secrets and variables → Actions → Variables → New repository variable). It is not set today (the owner removed it on 2026-11-27).
   - (c) `map.torvenco.com` pointed at this Worker.
   - (d) **The old platform loses its way into this database, and the passwords change** (F-329-D1-02, F-329-R1-02). Two logins are involved. The old Worker reads this database as `petro_api`, through the same Cloudflare connection (Hyperdrive) this Worker uses, so changing only the `postgres` password would leave the old map and its routes working at the old Worker's own address, under the other platform's sign-in. So, in this order: the old Worker's oil and gas routes and its connection to this database are removed in the other repository and that Worker is deployed (the database half of step 8, done this day); the password of `petro_api` is changed and put into that Cloudflare connection, which only this Worker now uses; the password of `postgres` is changed and at once put into this repository's secret `PETROLEUM_STAGING_DB_URL` (environment `staging`; `docs/SETUP.md`), which the deploy and every loader sign in with. Then checked: the old Worker's own address no longer shows the map or its data, this site still does, and the next deploy passes.
   - **Answered (the owner, 2026-11-27; F-329-D1-03):** `petroleum-staging` is in its own Supabase organization, `petroleum`, which the owner moved it to, so its size limit is its own and the loaders' 450 MB cap on this database alone stands. Claude cannot see the organization.
