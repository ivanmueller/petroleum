# Carried findings

Problems known in the copied code before its audits, and every finding a pull request records as pre-existing (`docs/AI_WORKFLOW.md` §11.5 step 8). Each row names the review section whose audit must close it: a finding in that section's audit register names the row's ID in its "Carried from" column, and is closed there like any other (fixed and verified, rejected with evidence, or a duplicate). Owner-only mode cannot be left while a row is not closed (§11.8).

**Rows are only added.** The Merge policy refuses a pull request that changes or removes one; a row added on its own needs no review. Written in plain words, with no real records. IDs are the finding's own ID, or `C-<n>` for a problem known without one.

## Carried

| ID | Section | What | Source |
|---|---|---|---|
| F-247-2-R22-01 | G | With a great many picture layers on, one view can ask for more than its ceiling of 600 map squares: picture squares are counted as if they were as large as those of lines and areas | `docs/reviews/F-247-2.md`; `docs/FEATURES_OIL_GAS.md`, F-248 item 1 |
| F-247-2-R23-01 | G | The same ceiling, found again in the last round of that review | `docs/reviews/F-247-2.md` |
| F-247-2-R23-02 | G | A picture layer whose finest level is 23 is accepted when it is added but refused by the Worker above level 22 | `docs/reviews/F-247-2.md`; F-248 item 2 |
| C-01 | G | The Worker checks a layer's picture as a whole but does not decode its compressed pixel data (an accepted limit in the other repository, its `A-01`; judged again here) | the other repository's `docs/reviews/ACCEPTED.md` |
| C-02 | G | No ceiling by size on what one view loads: 600 squares of up to 8 MB each | `docs/FEATURES_OIL_GAS.md`, F-248 item 5 |
| C-03 | A | Answers the browser keeps (production, frac, well geology, prices, the 3D wells) are not tied to the person or dropped at sign-out, and a late answer can put one back | `docs/PETROLEUM_SPLIT_PLAN.md`, section 4.4 |
| C-04 | F | Files served without sign-in include formation outlines and Duvernay geology files (`apps/web/public/outlines/`, `apps/web/public/geology/`): each must be open data, or move behind sign-in | this repository's first tracker |
| C-05 | G | The township outlines are served without sign-in (`apps/web/public/grid/`): confirm they are open data, with their licence line | the plan, section 2 |
| C-06 | B | `petro.wells`, `petro.well_loads` and their job are built and switched off: a later migration drops them, and the old status route goes with them | the plan, section 2 |
| C-07 | A | The copied staging configuration (`apps/api/wrangler.jsonc`, `--env staging`) names the other platform's hosted sign-in project; the local preview and the browser tests now refuse to start without local values (`scripts/require-local-auth.js`), and step 2 repoints the configuration | Codex's review of `342c0cd` |
| C-08 | A | The browser tests still expect the other platform's pages: after sign-in, `tests/e2e/specs/auth.setup.ts` waits for a "Workspace" heading that the strip of the web app (`d0e0d13`) removed, so the setup fails and the other 15 tests do not run. Hidden on `main` until F-314, because CI stopped at the database tests before them | CI on F-314's `19ac5b2` (run 45764613581, step "Browser tests") |
| F-314-R2-01 | A | No browser test draws the map: the browser tests' build has no Mapbox token, so the signed-in home page shows the "map is not set up yet" notice in place of the map, and the check that the person's email and organization are never shown cannot reach the map's own menu and panels. To close: the browser tests draw the map with a stand-in for Mapbox and repeat the check there | Codex's final review of F-314, rounds 2 and 3 (`F-314-R2-01`, raised again as `F-314-R3-01`); accepted for F-314 by the owner, 2026-11-26 |
| F-314-R4-01 | A | The same gap as row `F-314-R2-01` above, under the ID Codex's approving round gave it: the browser tests do not check the drawn map, its menu or its panels for the signed-in person's email or organization, because their build has no Mapbox token (`apps/web/src/components/FullPageMap.tsx` returns the "map is not set up yet" notice first). One fix closes both rows | Codex's final review of F-314, round 4 (`F-314-R4-01`, pre-existing) |
