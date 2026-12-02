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
| 1.3 | The owner protects `main` first, then makes `seed` the main branch, turns Actions on, registers the checks and allows automatic merging (`docs/AI_WORKFLOW.md` §11.9, eight numbered steps) | Done (full row: `docs/CHANGELOG.md`) |
| 1.4 | Two test pull requests shown to be blocked: one with its review evidence missing, one that deletes a migration | To do |
| — | **Approach changed (the owner, 2026-11-26):** copy as it stands, connect, review afterwards; steps 1.2 to 1.4 and the review sections wait until after the switch-over | `docs/DECISIONS.md`, the entry "Copy it as it stands, connect it, review afterwards" |
| 2.1 | Strip, the web app: the other platform's pages, components and `lib` files go; the app becomes sign-in, the map page and Team | Done (`d0e0d13`); grain's drawing in the shared map component left for later |
| 2.2 | Strip, the Worker and the domain package, and every name pointed at this platform (packages renamed, `wrangler.jsonc`, the build, the deploy's own check) | Done (`8d52f5f`, `b0d6752`), except the `@grain/…` package names and six domain modules still imported |
| 2.3 | The database folders made one: the five account migrations, `app.has_role` lifted into its own file, the 26 oil and gas files unchanged | Done (`8ef3d37`), on `seed` before it is `main`, so no exception was needed; for the existing project `petroleum-staging` |
| 3.1 | The owner sets up the home: `petroleum-staging` moved into its own organization, the deploy token, the accounts connection, the keys | Done (full row: `docs/CHANGELOG.md`) |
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
| F-316 | The `Merge policy` check made to run here. Governance | The fix done (pull request #4, `062a071`); still to do: its test F-316-R7-01 and step 1.4. Full row: `docs/CHANGELOG.md` |
| F-318 | The Claude and Codex review loop made reliable. Governance | The rules done (pull request #5, `7db3a39`); F-318-2 to do. Full row: `docs/CHANGELOG.md` |
| F-317 | The browser tests draw the map with a stand-in for Mapbox and check the map, its menu and its panels for the signed-in person's email and organization. Closes the carried rows `F-314-R2-01` and `F-314-R4-01` (section A). High (the browser tests' setup); governance too if the CI workflow must change | To do |
| F-320 | How Claude asks for a merge, made one operation that can only switch automatic merging on and never merges at once, in a terminal and in a cloud session alike; the merge guard taught to refuse anything else. Governance (a rules file), with tests. The full row: `docs/CHANGELOG.md` | Done: pull request #79 (2026-12-02), six rounds; in a cloud session the command checks everything and stops, and the owner merges |
| F-321 | `/start` begins from GitHub (the owner, 2026-11-26): a script that `/start` runs first, with a test for each case F-319-2's reviews found in the written step. Governance (`.claude/`). The full row: `docs/CHANGELOG.md` | To do; until then a session on the owner's computer is told to fetch first |
| F-322 | A browser test run refuses anything but this machine, in its setup and in the app it tests: `tests/e2e/specs/supabase.ts` deletes and inserts rows through `E2E_DATABASE_URL` and signs in through `E2E_SUPABASE_URL`, and nothing checks where they point; the Worker's own check (`scripts/require-local-auth.js`) covers only the Worker's two settings, and outside CI a Worker already running is used unchecked. The web app's own sign-in address and key are built in when it is built (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`), so an app built earlier against the hosted project sends the test account's sign-in there: the run must refuse that too, and a Worker whose oil and gas connection is not this machine's (`CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_PETROLEUM`). A wrong setting could change rows in the hosted database. From F-319-2-D1-03, F-319-2-R4-01, F-319-2-R5-01 and F-319-2-D3-02. High (the browser tests' setup), with tests | To do; until then the rule of `docs/AI_WORKFLOW.md` §11.6 ("What deploys") says what to make sure of by hand |
| F-325 | The audits of the eight review sections made to end, planned as F-324 was (`docs/REVIEW_LOOP_FIX_PLAN.md`, section 9): one read, findings to the tracker by severity, a P1 fixed before sign-off. Audits read whole sections where nothing is pre-existing, and keep the old loop's rules until then. With it, from F-324-R2-01: in an audit the runner can print that Codex approved while a serious fix it gave no verdict on is counted as not fixed. Governance | To do, before step 3.3 starts section A |
| F-326 | Evidence that a design review ran before the code. The check accepts a design review of any commit on the base branch, and git does not record when a review ran, so one run after the code passes. The same on `main` before F-324; from F-324-D1-06. Governance | To do |
| F-328 | Two small leftovers of F-323-2: the migration check's reader of SQL takes a string continued across a `--` comment as PostgreSQL does (today it refuses that sound form; F-323-2-R1-03); the ST37 loader's test counts every `begin`, bare or with options (F-323-2-R2-01). Also, from F-329-2-R2-01: in the AER job's two lock tests that start a write and wait, a failure before the write is awaited leaves its rejection unhandled when the clean-up closes the connection, so the test run can report a second error beside the real one (`apps/api/src/aer-lists.db.test.ts`; high, the API's database tests). Governance (`scripts/review-*`) | To do |
| F-364 | Parcels on an uneven section placed from the grid's own legal subdivisions, counted first. High, section C | Done: pull request #80. The row: `docs/CHANGELOG.md` |
| F-365 | **Other loaders that pass over a line they cannot read with only a count** (seen with F-363, 2026-12-01): the ST103 fields and pools list, the ST37 wells and the land holdings shapes each print "skipped as unreadable" and load the rest (`scripts/load-st37.js`, `scripts/load-land.js`). Under the standing rule of 2026-12-01 a line that cannot be read refuses the load, or, where the owner has chosen it (as for F-363), refuses only when what it holds is used. Find what each skips today, then bring each under the rule, one pull request each. High (loaders), sections B and C | To do |
| F-335 | **Which copy of a day's rig list is served,** the AER's monthly archive or that day's daily list. `petro.aer_served_reads` serves, for each list date, the usable reading whose file was seen last, from any address; so the archive's copy of a day wins over a daily list (corrected or not) whenever it is captured later, and which is later depends on when the AER posts the archive and, since F-330, on when a day missed by an earlier run is captured. Settle the rule (the archive as final, or a daily list's correction kept), from F-330-R1-01. High (the database, the job), section E | To do, with section E's audit |
| F-336 | **Fewer permission prompts** (the owner, 2026-11-27): allow rules in `.claude/settings.json` for what only reads: the GitHub tools that read (runs, jobs, logs, pull requests, files), the Supabase tools that list (projects, tables, migrations, advisors, logs), `git` reads, `pnpm check`, `pnpm install`, the test commands, `codex login status`. Not allowed without asking: running SQL on the hosted database (the same tool writes; rule 13), anything that writes to GitHub, the deny list unchanged. Governance (`.claude/`) | To do, in its own session |
| F-337 | **Approval by the label alone** (the owner, 2026-11-27): a governance pull request merges once the owner adds `owner-approved-merge` after its last commit, with no `approve-merge <commit>` comment. The Merge policy must still tie the approval to the exact commit: the label's own "labeled" event in GitHub's timeline, by the owner, after the commit was first seen; a push removes it as today. Open for the design review: the GitHub tool of a cloud session acts as the owner's account, so a label it added would look like the owner's; only the deny rules of `.claude/settings.json` and the hook stop that today, as for the comment. Governance (`scripts/review-approval.js`, the Merge policy, `docs/AI_WORKFLOW.md`, `AGENTS.md`). **The owner, 2026-12-02:** the label alone, from github.com or GitHub Mobile | Under way: reviewed (three rounds, `docs/reviews/F-337.md`; the race of a push just before the label accepted by the owner, F-337-R1-01); waits for the owner's approval. Then the trial of F-337-D1-02 (a project thread adds `trial-label` to the closed pull request #78) before threads take governance |
| F-347 | **A load's inputs read from another table before its turn** (F-344-D1-02): the geology workflow reads the held wells before it downloads and prepares the picks, so a load of the wells (ST37) committing in between leaves geology writing picks chosen for the wells as they were. Each such load checks, under its turn, that what it read is unchanged (for example the wells' load number), or refuses itself. High (every loader that reads another table), section B and F | To do |
| F-357 | **The scanned price sheets read by OCR** (the owner, 2026-11-30: "we will need the proper data from all months eventually"): 2020-12 and 2021-08 to 2021-10 are pictures. Rule 6 needs each price exact, so an OCR reading cannot be taken as it is. Open: OCR in the loader (Tesseract on the runner) with each reading checked by a person against the sheet before it shows, or the prices typed from the sheet by the owner and recorded as typed, or asking the province for a text copy; whether such a price is marked on the screen as read from a picture. High, section F | Needs owner input |
| F-366 | **A gas reference month on show that the archive no longer lists** (F-359-D1-03): a well-formed archive with its newest year left out passes the reader and the 360-month floor, and those months are only counted as kept. The load refuses itself instead; the price loader's database test, whose loads leave other months out, redesigned with it. High (a loader), section F | To do |
| F-367 | **A self-closing `<svg/>` or `<math/>` before the gas archive refuses it** (F-359-R3-01): it stays among the elements tracked as hiding, so a visible archive is refused (nothing written). Keep a foreign element's self-closing mark. None on the page today. High, section F | To do |
| F-368 | **Parallel work** (the owner, 2026-12-01): a lead session and up to two workers, tried first with Claude Code's projects (beta). Each worker has its own branch and one tracker item, through the same Codex loop; only the lead edits `HANDOFF.md`, `FEATURES.md` and `CHANGELOG.md`; one pull request with a migration open at a time; no two workers on the same loader or section; "one change per session" becomes one per worker. The owner allows a branch per worker. **Found 2026-12-01:** a project's cloud threads apply neither the deny rules nor the hook of `.claude/settings.json`; GitHub marks what a session does as done through the Claude app (`performed_via_github_app`), the owner's own label not, so the Merge policy is to refuse an approval made through any app (with F-337), and the Supabase connector made read-only (F-369), before threads take governance or database work. Cloud threads, the owner's choice. Governance (`AGENTS.md`, `docs/AI_WORKFLOW.md`, `.claude/`) | To do, after F-320 and F-336 |
| F-369 | **Database reads without a prompt** (the owner, 2026-12-01): Claude reads the hosted database through a way the database itself keeps read-only, so it can be allowed without asking; writes stay migrations and loads (rule 13). Open for the design: the Supabase connector's read-only mode or a read-only role, and where its secret is kept. Governance; high (the database) | To do, with F-336 |
| F-370 | **The front end started before the audits end** (the owner, 2026-12-01): first the short specification (plan, 3.3) with the owner; then the frame and tokens, which read no data; then each section's screens against a written contract of its routes, changed only by a reviewed pull request. Normal on a reviewed contract; high where a screen computes | Under way: the specification done (pull request #81, `docs/SPECIFICATION.md`, the owner's approval of its content); next the frame and tokens |
| F-371 | **Fewer pointless safeguards** (the owner, 2026-12-01): (1) no pull request only for the handoff: the lead records a merge in its next pull request; (2) the owner's approval only for what changes enforcement (workflows, the gate's and guard scripts, the lock, `.claude/` permissions); prose about the rules becomes normal tier; (3) the deny rule that blocks reading comments (`gh api *comments*`) narrowed to writing. Governance | To do, after F-337 |
| F-372 | **Parcels drawn from a section's subdivisions show the lines between them** (F-364-R1-02): a half or quarter on a section placed from the grid's own legal subdivisions is drawn as one polygon per subdivision, so the map draws the lines between them as parcel boundaries (dashed for an upcoming sale). Join one parcel's subdivisions into one outline, keeping gaps and separate pieces. High (a loader), section C | To do |
| F-373 | **The extra-round label read from the event, not GitHub's records** (F-337's plan): `owner-approved-extra-review-round` counts when it is among the labels of the event that started the Merge policy (`scripts/review-gate.js`), so a label added by anyone, or through any app, allows a fourth round. Read it as F-337 reads the approval: the owner's own latest change, not through any app. Governance | To do |
| F-345 | **A price month chosen with the keyboard** (F-332-4-R1-01): the Prices charts choose a month only by pointing; a keyboard way to choose one, and so reach its source links, is to build (since F-332-4 the month pointed at stays chosen when the pointer leaves). Normal (a screen on a reviewed contract), with the redesign or before | To do |
| F-346 | **A flaky API database test**: `apps/api/src/land.db.test.ts`, "reads the shapes touching the view, each kind up to its limit and one more", failed twice on the first run against a fresh local database (2026-11-30, the freehold shapes, line 117) and passed four times after, unchanged. Its query orders by id; the cause is not known (another test file writing land rows at the same time is a guess). High (the API's database tests), section C | To do |

## Next (the owner's list of 2026-11-26)

In this order; each item is its own pull request under the strict process unless it says otherwise.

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

1. **Step 1.2** above (waiting until after the switch-over, by the change of approach): Codex's re-review of the fixes.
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
