## Summary and tracker item (`F-###`)

## What it is for, and how to tell it works

## Files changed and decisions made

## Tier and Codex review (`docs/AI_WORKFLOW.md` §11.5, §11.6)
- Risk tier (from `node scripts/review-gate.js --base origin/main --head HEAD`, or the higher one Codex found):
- Register: `docs/reviews/<ID>.md` (none for a cosmetic change)
- Rounds used (one design / code: the full review and at most two verifications, three in all; a fourth and a fifth only when needed, F-389; more only with the owner's approval), and whether anything serious was left open:
- Findings: fixed / deferred (each with its tracker item) / rejected / duplicate / accepted / pre-existing (each with its row in `docs/reviews/CARRIED.md`) / open; and the observations kept:
- Last reviewed commit, and what changed after it (only this pull request's register, rows added to `docs/reviews/CARRIED.md`, `docs/FEATURES.md` and items' files `docs/items/F-<n>.md`):
- **Needs owner decision** (plain language), if anything was escalated:

## Data, access and review sections
- Sources touched, and that each screen still names its source and date:
- Who can see or change what, before and after:
- Review sections whose listed files this changes (a reviewed section becomes unreviewed again):
- Real records: none in the diff, the tests, the logs or the register

## Migrations and how to undo

## Evidence of tests (exact commands and results)
- [ ] `pnpm check`
- [ ] `node --test 'scripts/*.test.js'` if a script, the gate or a document's size is touched
- [ ] Database tests if the database changed
- [ ] Browser tests or a screenshot if a person can see the change

## Handoff
- [ ] This item's own file (`docs/items/F-<n>.md`) says what this change did, with `Status: Done` only when the whole item is done; a file added for each item left behind. `docs/HANDOFF.md` and `docs/FEATURES.md` only when a standing fact changed
- Remaining blockers and the next exact task:
