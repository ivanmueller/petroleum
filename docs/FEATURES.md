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
| 1.3 | The owner protects `main` first, then makes `seed` the main branch, turns Actions on, registers the checks and allows automatic merging (`docs/AI_WORKFLOW.md` §11.9, eight numbered steps) | Waits for the owner, after 1.2 approves |
| 1.4 | Two test pull requests shown to be blocked: one with its review evidence missing, one that deletes a migration | To do, after 1.3 |
| — | **Approach changed (the owner, 2026-11-26):** copy as it stands, connect, review afterwards; steps 1.2 to 1.4 and the review sections wait until after the switch-over | `docs/DECISIONS.md`, last entry |
| 2.1 | Strip, the web app: the other platform's pages, components and `lib` files go; the app becomes sign-in, the map page and Team | Done (`d0e0d13`); grain's drawing in the shared map component left for later |
| 2.2 | Strip, the Worker and the domain package, and every name pointed at this platform (packages renamed, `wrangler.jsonc`, the build, the deploy's own check) | Done (`8d52f5f`, `b0d6752`), except the `@grain/…` package names and six domain modules still imported |
| 2.3 | The database folders made one: the five account migrations, `app.has_role` lifted into its own file, the 26 oil and gas files unchanged | Done (`8ef3d37`), on `seed` before it is `main`, so no exception was needed; for the existing project `petroleum-staging` |
| 3.1 | The owner sets up the home: `petroleum-staging` moved into its own organization, the deploy token, the accounts connection, the keys | Waits for the owner: `docs/SETUP.md` |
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
| F-314 | Close Supabase's default access to new objects in the `public` schema for its API roles (anon, authenticated, service_role); CI's one failing database test, `petro_schema` test 14. Also, after Codex's final review round 1 (F-314-R1-01): the browser tests brought up to the map home page (`C-08`) | Under way: `docs/reviews/F-314.md`; D1 and final round 1 done (five fixes verified, one P2); the browser tests being fixed in CI |

## Next session (the owner, 2026-11-26)

In this order; each item is its own pull request under the strict process unless it says otherwise.

1. **Finish F-314.** CI fully green, the browser tests included; Codex's final review round 2 (the prompt names the head commit and fetches it itself); the owner merges; the deploy applies the migration; the owner runs the read-only hosted check again and its result is recorded (the three `postgres in public` defaults gone, nothing else changed).
2. **The merge procedure, recorded** (governance; from F-314-D1-01): `main` has no branch protection (GitHub does not enforce it on a private repository on the free plan); Codex's final review and green CI are the safeguard, and the owner merges by hand. A dated entry in `docs/DECISIONS.md` and the matching lines of `docs/AI_WORKFLOW.md`.
3. **The Claude Code and Codex loop made reliable** (governance). Lessons of 2026-11-26:
   - The review prompt the runner builds (`.claude/skills/codex-review/run-review.js`, `prompt-template.md`) gains what versions 3 to 5 of F-314's prompt added by hand: it says it is a review of the pull request, not of the brief; Codex fetches the branch and checks out the exact head; it verifies the head, a clean tree, the merge base and `origin/main`; evidence is read from the pinned commit (`git show`, `git grep`), not the working tree; earlier findings not verified fixed block approval; a `blocked` answer when the snapshot is wrong.
   - The owner's steps for a Codex round written down once, short: which environment, any branch, paste the prompt as the message (not as an attachment).
   - Codex's saved cloud environment, set up on 2026-11-26, checked by the owner for keys and kept.
   - Claude's own environment able to run the browser tests and the local Supabase before pushing, so CI is not the first place they run.
4. **What remains of the other platform removed** (step 2's leftovers):
   - the grain drawing in `FacilityMap`, and `ArcgisMapImport`;
   - the six domain modules still imported;
   - the `@grain/…` package names, `@grain/e2e` included;
   - the Demo badge's wording ("sellers, buyers and prices");
   - the old documents that describe the other platform (`AGENTS.md`, "Read by task"; four are governance by path and need the owner's approval).
5. **The findings of Codex's rounds 1 and 2 of F-313**, for the in-depth review, and the owner's open questions below (the public files rule, F-313-1-R1-13, first).
6. **F-315, a version tracker on GitHub** (the owner, 2026-11-26): each change that reaches `main` gets a version, so any past state can be found, compared and returned to. Proposed: a version tag (`v0.1.0`, `v0.2.0`, …) and a GitHub Release with short notes in plain words for each merge, from the pull request's tracker ID and title. To settle before any code:
   - Numbering: one step per merged pull request, or bigger steps only for features (and small ones for fixes)?
   - Made automatically by a workflow on each merge (governance: a new workflow), or by Claude when the owner says so?
   - Should the site show its version (for example in the profile menu), so it is clear which version is live?
7. **Small:** the CI step `supabase/setup-cli@v1` runs on the deprecated Node 20.
8. **Later, on a day the owner chooses:** the switch-over: the loaders and the AER's twice-daily job moved here and switched off in GSS the same day; `map.torvenco.com` pointed here.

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

1. **Step 1.2 and 1.3** above: Codex's re-review of the fixes, then the eight steps of `docs/AI_WORKFLOW.md` §11.9.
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
