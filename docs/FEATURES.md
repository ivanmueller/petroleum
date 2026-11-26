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
| 1.1b | Second commit: the rules and the review (`AGENTS.md`, `/start`, the strict process and its four tiers, the audit mode and registers, the unlock check, these fresh documents, the decisions cut to oil and gas) | Done in this commit; to be reviewed |
| 1.2 | Codex reviews those two commits against the copy | To do, on the owner's computer (Codex cannot be run from a cloud session) |
| 1.3 | The owner makes `seed` the main branch, checks nothing was inherited, turns Actions on, then the protections (`docs/AI_WORKFLOW.md` §11.9, six numbered steps) | Waits for the owner, after 1.2 |
| 1.4 | Two test pull requests shown to be blocked: one with its review evidence missing, one that deletes a migration | To do, after 1.3 |
| 2.1 | Strip, the web app: the other platform's pages, components and `lib` files go; the app becomes sign-in, the map page and Team | To do (F-313-2a, high risk) |
| 2.2 | Strip, the Worker and the domain package, and every name pointed at this platform (packages renamed, `wrangler.jsonc`, the build, the deploy's own check) | To do (F-313-2b, high risk and governance) |
| 2.3 | The database folders made one: the five account migrations, `app.has_role` lifted into its own file, the 26 oil and gas files unchanged. Before it, a governance change listing the removed files as a one-time exception; after it, one removing the exception | To do (F-313-2c; two approvals by the owner) |
| 3.1 | The owner sets up the home: the Supabase project, the empty Worker, its deploy token, the database connection, the keys | Waits for the owner, after step 2 (click paths given then) |
| 3.2 | Owner-only mode built, reading `scripts/review-lock.json` (a test and the deploy's own check hold the two together); the database checks membership itself; the first deploy, with made-up data only, no schedules, Ask and remote layers off | To do |
| 3.3 | Review section A, and the boundary tried on the real address, before any real data is hosted | To do |
| 3.4 | The data brought across by the rehearsed import, compared with the old database (counts and digests) | To do |
| 4 | Review sections B to H, each: audit, fixes, reconciliation, sign-off, then its loader or job switched on | To do |
| 5 | The data made fit for a product: all of Alberta, production months kept, the free plan's limits removed | Needs owner input (questions 6 and 7 below) |
| 6 | A short specification, then the redesign, one section's screens at a time | To do, after the transfer |
| 7 | People: leaving owner-only mode, by the governance action of `docs/AI_WORKFLOW.md` §11.8 | After step 4 at the earliest; the owner's choice |
| 8 | The old version disconnected, in the other repository, on the owner's word | Last |

## The review sections

Each has an audit register, `docs/reviews/AUDIT-<letter>.md`, written when its audit starts. A section is reviewed only by the rules of `docs/AI_WORKFLOW.md` §11.7; this table is for people to read, the gate reads the registers. `node scripts/review-gate.js --unlock-check` says what is still missing.

| | Section | What Codex reads | Status |
|---|---|---|---|
| A | Access, the import, the deploy | Sign-in, membership in SQL, owner-only mode, what the browser keeps after sign-out, the import script, the deploy | To do, in step 3, before real data |
| B | Wells and production | The ST37, fields and pools, and Petrinex loaders; their tables and routes; the production charts' numbers. Built here: a load shown only after it has passed; production months kept | To do; first of step 4 |
| C | Land | Land held and land sales: loaders, tables, routes, the reading of rights | To do, after B |
| D | Facilities, pipelines, operators | Their loaders, tables and routes; the operator search | To do, after B |
| E | The AER's daily lists | The twice-daily job, rigs, licence locations, the three licence lists and the transfer chain | To do |
| F | Geology, prices, frac, royalties | Formation files and grids, geology in wells, the wells in 3D; then the royalty estimate, after its inputs | To do, after B |
| G | Remote layers and the grid | Which addresses the layer system may fetch, its limits, tiles, what happens when access is removed; the live township squares and the shipped outlines | To do |
| H | Ask the map | What it may be given, what goes to Anthropic and Geocodio, ceilings on rate and cost | To do |

## Carried to the audits

Known before any audit starts; each becomes a finding of its section's audit. A finding a pull request records as pre-existing gets a row here, naming its ID.

| What | Section | From |
|---|---|---|
| With a great many picture layers on, one view can ask for more than its ceiling of 600 map squares (picture squares are counted too large) | G | F-247-2-R22-01, F-247-2-R23-01 (`docs/reviews/F-247-2.md`) |
| A picture layer whose finest level is 23 is accepted when added but refused by the Worker above level 22 | G | F-247-2-R23-02 |
| The Worker checks a layer's picture as a whole but does not decode its compressed pixel data (an accepted limit in the other repository; judged again here) | G | the other repository's `A-01` |
| No ceiling by size on what one view loads: 600 squares of up to 8 MB each | G | F-248 item 5 (`docs/FEATURES_OIL_GAS.md`) |
| Answers the browser keeps (production, frac, well geology, prices, the 3D wells) are not tied to the person or dropped at sign-out | A | the plan, section 4.4 |
| Files served without sign-in: besides the township outlines, `apps/web/public/` holds formation outlines and Duvernay geology files; each must be open data, or move behind sign-in | F, G | found while writing this tracker |
| `petro.wells`, `petro.well_loads` and their job: built and switched off; a later migration drops them | B | the plan, section 2 |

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

1. **Step 1.2 and 1.3** above: the Codex review of the two commits, then the six steps of `docs/AI_WORKFLOW.md` §11.9.
2. **The documents that came with the copy and describe the other platform** (`AGENTS.md`, "Read by task"): remove them with step 2.2, keeping the oil and gas parts of `DATA_MODEL.md` and `API.md`? (Recommended. Four of them are governance by path, so their removal needs the owner's approval in any case.)
3. **Still open from the plan's section 6:**
   - 3: are new oil and gas features stopped in the other repository, with fixes carried across by hand? (Recommended.)
   - 4: a paid Supabase plan in a new organization, with backups; a monthly budget for hosting, maps and Ask.
   - 5: hosting on a Worker as today (recommended), or Cloudflare Pages.
   - 6: all of Alberta, once each loader is reviewed. 7: production months kept once loaded.
   - 8: approved people added as soon as the review is done, or only after the redesign.
   - 9: the four tiers for new work too (they are in force from this commit; say if new work should differ).
   - 10 and 11 concern the other repository, at the end.
