---
description: Start a work session on the oil and gas platform — read the handoff, record merges, say where we are and what's next
---

Continue work on the oil and gas platform.

1. GitHub is the source of truth, so start from it. Fetch every branch with the explicit form, which updates `origin/main` and the others whatever the clone's own settings and drops the ones deleted on GitHub: `git fetch --prune origin "+refs/heads/*:refs/remotes/origin/*"`. If the fetch fails, stop and say so; do not go on from what the folder last held. Then look for work that is not on GitHub: uncommitted changes (`git status --short`), and the commit that is checked out, whether on a branch or detached (`git branch -r --contains HEAD` must name at least one branch of `origin`, as just fetched). If there is either, or you cannot tell, leave the checkout exactly as it is, say what you found and ask me before anything else; never discard, reset or switch away from it. Otherwise read the documents below as they are on `origin/main` (`git show origin/main:<path>`), and start the task's branch from `origin/main`.
2. `AGENTS.md` is already loaded; do not read it again (if step 1 shows it changed on `origin/main` since this folder's copy, say so and read the new one). Read `docs/HANDOFF.md` (where things stand, the latest merges, the next exact task) and `docs/FEATURES.md` (the steps of the plan, the eight review sections, what waits for me). Do not read the documents `AGENTS.md` lists as history or as the other platform's; search them only when a task needs a past detail.
3. If pull requests were merged since the last one listed in `docs/HANDOFF.md`, add a line for each to its "Latest merges" and update their rows in `docs/FEATURES.md`, in the next pull request. If either document is near its size limit (`scripts/guard-docs.test.js`), move its oldest lines to `docs/CHANGELOG.md`, word for word.
4. Tell me in plain language where we are: which step of the plan, which review sections are done (`node scripts/review-gate.js --unlock-check` says what is still missing), what waits for me (approvals, my own steps, questions), and what is next.
5. Then do what I ask below, or, if nothing is asked, propose the next task from `docs/FEATURES.md` with the questions only I can answer. Say its tier (`AGENTS.md`, "The process: strict") and so what it needs before it can merge: for high risk, the plan and Codex's design review come before any code. Don't build anything marked "Needs owner input" until I answer.
6. End with one line recommending the model for that task: "Type `/model sonnet`" for documents, tests, styles and screens on a reviewed contract; "Stay on Opus" for the database, sign-in, loaders, calculations, the gate, or planning.

$ARGUMENTS
