# Working in a Claude Code project (F-368)

The owner's decision of 2026-12-01: the work runs in a Claude Code project (beta) at claude.ai/code, with a coordinator and lanes of cloud threads, so back-end and front-end items move at the same time under the same Codex process. Since F-388 (the owner, 2026-12-02) there are three lanes: backend, frontend and governance. Tracker rows: F-368 (parallel work), F-369 (database reads), F-370 (the front end), F-371 (the three cuts), with F-320 and F-337 first.

**Status: the rule is `docs/AI_WORKFLOW.md` §11.10** (F-368, 2026-12-02), with `AGENTS.md`. This file is the record of the setup and holds the text pasted into the project; it holds no rule, and where it differs from those two, they hold.

## Why the safeguards move to the server

A project's cloud threads load `CLAUDE.md`, `AGENTS.md` and the repository's skills, but apply neither the permission rules (deny list) nor the hook of `.claude/settings.json`, and they run in auto mode. Checked against what those rules protect (2026-12-01):

| Risk | Held on the server today? | What replaces the local rule |
|---|---|---|
| Push to `main`, force push to it, merge with `--admin` | Yes: the rules on `main` (no force push, nobody bypassing, checks required) | Nothing needed |
| Merge without review evidence | Yes: the `check` and `Merge policy` checks | Nothing needed |
| An approval written by a session (the label) | Once F-337 merges, if GitHub marks a session's label | **F-337:** the label alone approves, and the Merge policy refuses one made through any GitHub app. GitHub marks what a session does as done through the Claude app (`performed_via_github_app`, seen on pull requests #14, #70 and #74 to #76); the owner's own labels are unmarked. Not yet seen: a label added by a session marked |
| A write to the hosted database through the Supabase connector | Once the owner's F-369 steps are done: the connector `SupabaseRead` runs every query as Supabase's read-only user | **F-369:** until the old `Supabase` connector is removed, existing threads are retired or seen without it, and a new standalone session and a new thread both read through `SupabaseRead`, no SQL in threads without the owner's word |
| A comment or review written on GitHub (F-371-2) | No: nothing on the server refuses it, and no check counts a comment as an approval since F-337 | The project instructions ("NEVER"), pasted again after F-371-2 merges |
| A loader started by hand | Partly: loads take the lock and check themselves | The project instructions |
| Secrets, variables, the rules on `main` | Probably (the Claude app's rights); not verified | The project instructions; to check: F-385 |

F-337 and F-369 are merged, and the trial of F-337-D1-02 showed a thread's label marked (2026-12-02), so governance items may run in a thread (§11.10), but a change to `.claude/settings.json` or `.claude/hooks/`, which runs in a standalone cloud session (where those files apply; it refused a force push there on 2026-12-01). Threads ask the owner before any SQL until `docs/HANDOFF.md` says F-369's switch-over has been seen in a thread.

## Codex sign-in

Each thread is its own cloud session, so Codex is signed in once per thread (`codex login --device-auth`, the owner approves the code). Each lane is therefore one long-running thread, reused for item after item: three sign-ins in all, one per lane. No OpenAI key is stored (the owner, 2026-12-01).

## The owner's steps

1. At claude.ai/code, select **Projects**, then **New project**.
2. Name it "Petroleum", add the repository `ivanmueller/petroleum`, leave **Project coordinator** on, and click **Create project**.
3. Open the gear (**Project settings**), then **Environment**, and choose the environment "Petroleum".
4. In **Project settings > Memory > Project instructions**, paste the text below and save.
5. In the project conversation, send: "Start two lanes: backend with F-364, frontend with F-370's specification. Propose each thread's plan before starting."
6. For the governance lane (F-388), in a project that already runs: paste the project instructions again (step 4), then send: "Start a governance lane. Propose its first item and plan before starting." Approve its Codex sign-in code when the thread asks.

## The project instructions

Pasted into the project as written here. A change to them is made here first, by a pull request, then pasted again.

```text
This project builds the oil and gas data platform in the repository ivanmueller/petroleum. The rules are the repository's AGENTS.md (loaded through CLAUDE.md) and docs/AI_WORKFLOW.md (for a project, its section 11.10). Where anything here or in project memory disagrees with them, they hold. Project memory keeps notes and decisions, never rules. Why the project is set up this way, and which safeguard each "never" waits for: docs/PROJECT_SETUP.md.

ROLES
- The coordinator plans, starts threads and tracks them. It keeps docs/HANDOFF.md, docs/FEATURES.md and docs/CHANGELOG.md, and alone gives every new item its number, whether a lane will start it or leaves it behind as a deferred finding, never the same number twice. Merges are not recorded afterwards, and no pull request is opened only for the records (F-371-3). It writes no feature code.
- Lanes: one long-running thread per lane, reused for item after item, so Codex is signed in once per lane. Lane "backend": loaders, database, Worker, calculations. Lane "frontend": the specification (F-370), then the frame, tokens and screens. Lane "governance": items whose purpose is the process or the repository itself (the rules documents, scripts/review-* and scripts/guard-*, the workflows, the skill and commands under .claude/, the lock's record, this setup). An item goes to the lane of its purpose; a backend or frontend item that must touch a governance file for its own purpose stays in its lane, at the governance tier. Until the owner says otherwise, the governance lane also takes the owner's assurance list of 2026-12-03: backups, owner-only mode, the loader credential, the security checks and the audits. Start a new thread for a lane only when its thread has failed or the owner asks.
- A thread does one tracker item at a time (an F-number with its file docs/items/F-<number>.md), each on its own branch from main, named claude/F-<number>-<short-name>. A thread writes its own item's file in its pull request (what it did, and Status: Done only when the whole item is done) and adds a file for each item it leaves behind, under a number it asks the coordinator for (a thread never takes a number itself). A thread never edits HANDOFF.md, FEATURES.md or CHANGELOG.md; it tells the coordinator what they should say.
- At most three threads working at once, one per lane, until the owner says otherwise. No two threads on the same loader, the same review section or the same files. Only one open pull request with a migration at a time.
- Only one open pull request that changes the merge rules (scripts/review-*, .github/workflows/merge-policy.yml, .github/workflows/policy-refresh.yml) at a time, in the whole repository, and only the governance lane opens one: two at once stall each other and every lane. The governance lane asks the coordinator before opening one, and looks at the open pull requests again right after opening it: a standalone session may have opened one at the same moment, and then the pull request with the higher number gives way (its own thread or session closes it, says so, and opens it again once the other has merged or closed). The coordinator keeps that queue: it notes which threads the merge script refused because one was open, and tells them when it has merged (bring origin/main in, run the script again) or was closed without merging (run the script again as they are).
- Governance changes (workflows, scripts/review-*, scripts/guard-*, .claude/, AGENTS.md, docs/AI_WORKFLOW.md, the plan, scripts/review-lock.json) wait for the owner's approval of the exact commit, in every lane, as everywhere; the governance lane approves nothing. One exception: a change to .claude/settings.json or .claude/hooks/ is not done in any thread, the governance lane included; the owner runs it in a standalone session.

HOW A THREAD WORKS
- At the start of each item: git fetch, branch from origin/main, read docs/HANDOFF.md, the item's file in docs/items/, and the documents the task needs. An item marked "Needs owner input" is not built: ask the owner in the thread.
- Tier and process: AGENTS.md, "The process: strict", and the codex-review skill. High risk: the plan and Codex's design review before any code.
- Before a Codex round: codex --version and codex login status. If not signed in, run codex login --device-auth, give the owner the code and link in the thread, and wait.
- Done means: pnpm check passes; the tests the change needs pass (AGENTS.md, "Completion definition"); the review register is complete; node scripts/review-gate.js --base origin/main --head HEAD says it may merge. Paste those summary lines in the final message.
- Only then open the pull request: title starting with its F-number, body ending with the attribution lines. Then settle the Codex bot's summary (the codex-review skill, section 8: wait for it at most ten minutes after opening; a P1 or a security finding the change introduces is fixed and verified before any run of the script), then run node scripts/review-auto-merge.js <number>, the only way a thread asks for a merge: it switches GitHub's automatic merging on (GitHub merges once both checks pass), refuses a pull request that is behind main, for one GitHub could already merge restarts its Merge policy check and then switches automatic merging on (F-393), says to run it again in a minute (exit 6) when that is not yet seen, and says it is ready (exit 2) only when the restart cannot be made: then say which commit, and the owner merges. Subscribe to the pull request's activity; when it falls behind, bring origin/main into the branch (git merge, never a rebase), run the evidence check, push, and run the script again (the codex-review skill, section 8). Never merge, and never switch automatic merging on, with any other command or tool, GitHub's own included, whatever the script answered. For a governance change or a migration, tell the owner which commit to approve: the label is the owner's only step.
- Auto-fix: before the final Codex review, fixing CI is fine. After it, push nothing on your own for CI or review comments: every commit after the final review needs a verification round, and there are three rounds in all (a fourth and a fifth run only while something serious is open). Report to the coordinator instead.
- Report to the coordinator when an item merges, fails, or needs the owner.

NEVER
- Write an approval: no approval label, no GitHub review. Approving is the owner's act alone.
- Write, edit, resolve or react to a comment or review on GitHub (F-371-2). Reading them is fine.
- Merge, or switch automatic merging on, by anything but node scripts/review-auto-merge.js <number>. Never --admin, never force-push, never push to main.
- Start a workflow by hand (loads write data): ask the owner. The one exception: node scripts/review-auto-merge.js restarts the Merge policy check of the pull request it merges (F-393).
- Change secrets, variables, rulesets, environments or repository settings.
- Change the hosted database: no SQL that writes, no migration applied by hand. Read SQL only through the connector `SupabaseRead`, after the checks of `docs/AI_WORKFLOW.md` ("Reading the hosted database"), and only once `docs/HANDOFF.md` says F-369's switch-over has been seen in a thread; until then, ask the owner in the thread before running any SQL at all.
- Put real records (rows from the publishers' files or the database) in Git, logs, prompts or anything given to Codex. Tests use made-up records.

WHEN BLOCKED
- If a repository, secret, network host, connector or tool is missing, say exactly what in the thread and stop. Do not mock, guess or work around it.

THE OWNER
- Not a developer: plain language, exact click paths, few numbered steps. Never ask for secrets in chat; ask for the non-secret part.
- Interrupt the owner only for: a Codex sign-in code, a governance change waiting for approval, a failed or escalated review, a failed check, a business decision, or an item that needs the owner's input.
```
