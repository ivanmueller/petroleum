// Tests of the merge guard hook (.claude/hooks/guard-merge.js, F-150, F-320): node --test 'scripts/*.test.js'
// The hook asks GitHub nothing; each test runs it with no `gh` on the path to show that.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

const HOOK = fileURLToPath(new URL('../.claude/hooks/guard-merge.js', import.meta.url));
const run = (command, tool = 'Bash') =>
  spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ tool_name: tool, tool_input: { command } }),
    encoding: 'utf8',
    env: { PATH: '' },
  });
const allowed = (command) => assert.equal(run(command).status, 0, command);
const refused = (command, message) => {
  const result = run(command);
  assert.equal(result.status, 2, command);
  assert.match(result.stderr, message, command);
};

describe('merge guard hook', () => {
  test('lets every other command through, without asking GitHub', () => {
    for (const command of [
      'git status',
      'gh pr view 194',
      'gh pr checks 194',
      'echo merge',
      'gh api repos/o/r/pulls/12',
      'gh api repos/o/r/pulls/12/merge',
      'gh api -X GET repos/o/r/pulls/12/merge',
      "gh api graphql -f query='{ viewer { login } }'",
      'gh api repos/o/r/pulls -f title=x -f body="see pulls/12/merge and auto_merge"',
      'node scripts/review-auto-merge.js 194',
      'echo ok # gh pr merge 12',
      'echo "$(echo a#b)" done',
      'git commit -m "the merge command changed"',
    ])
      allowed(command);
  });

  test('the body of a quoted heredoc is text (F-320-D1-03), when nothing before it could change that', () => {
    for (const command of [
      "cat > notes.md <<'EOF'\nClaude runs only `gh pr merge <n> --auto --squash`.\nEOF",
      // Seen on 2026-12-02: prose in a heredoc, split at a parenthesis.
      "cat > plan.md <<'EOF'\n1. A line (gh pr merge 123 --squash) of prose.\nEOF\necho done",
      "cd /x && git commit -q -F - <<'EOF'\nF-320: no more (gh pr merge 1)\nEOF",
      "cat > x <<'EOF'\nnote $(gh pr merge 194)\nEOF",
      'cat > x <<"EOF"\nnote `gh pr merge 194`\nEOF',
      'cat > x <<\\EOF\nnote $(gh pr merge 194)\nEOF',
      "cat <<-'EOF' > x\n\tExample; gh pr merge 1\n\tEOF",
      "tee -a notes.md <<'EOF'\n(gh pr merge 1)\nEOF",
      "cat >> notes.md <<'EOF'\n(gh pr merge 1)\nEOF",
      // Two in a row.
      "cat > a <<'EOF'\n(gh pr merge 1)\nEOF\ncat > b <<'EOF'\n(gh pr merge 2)\nEOF",
    ])
      allowed(command);
  });

  test('errs toward refusing: a merge command written anywhere else is refused, even in quotes', () => {
    for (const command of [
      // Mentions outside a quoted heredoc are refused too (reword them).
      'git commit -m "gh pr merge 12 --squash was the old way (gh pr merge 3)"',
      "echo 'a (gh pr merge 12) b; gh pr merge 13'",
      'printf "%s\\n" "x | gh pr merge 12"',
      // An unquoted heredoc's body is expanded by the shell, so it is read.
      'cat > plan.md <<EOF\nExample (gh pr merge 123 --squash)\nEOF',
      'cat <<-EOF > x\n\tExample; gh pr merge 1\n\tEOF',
      'cat > x <<EOF\nnote \\$(gh pr merge 194)\nEOF',
      // A quoted heredoc after anything that could change how the shell reads it.
      'echo "<<\'EOF\'"\ngh pr merge 194\nEOF',
      "echo x # <<'EOF'\ngh pr merge 194\nEOF",
      "echo \\\ncat <<'EOF'\ngh pr merge 194\nEOF",
      "echo $(true) <<'EOF'\ngh pr merge 194\nEOF",
      'echo "\ncat <<\'EOF\'\n"\ngh pr merge 194\nEOF',
      // A quoted heredoc a shell reads, or one never closed.
      "cat <<'EOF' | sh\ngh pr merge 194\nEOF",
      // F-320-R5-01: any line but cat, tee or git commit -F - keeps the body read: a shell by its
      // path, through env, an interpreter, a pipe.
      "cat <<'EOF' | /bin/bash\ngh pr merge 194\nEOF",
      "/bin/bash <<'EOF'\ngh pr merge 194\nEOF",
      "cat <<'EOF' | /usr/bin/env bash\ngh pr merge 194\nEOF",
      "python3 - <<'PY'\nimport os; os.system('gh pr merge 194')\nPY",
      "cat > x <<'EOF' && bash x\ngh pr merge 194\nEOF",
      "tee x <<'EOF' | sh\ngh pr merge 194\nEOF",
      'eval "$(cat <<\'EOF\'\ngh pr merge 194\nEOF\n)"',
      "cat <<'EOF'\ngh pr merge 194",
      "cat <<'EOF' <<'END'\nx\nEOF\ngh pr merge 194\nEND",
    ])
      refused(command, /only with `node scripts\/review-auto-merge\.js <n>`/);
  });

  test('never lets --admin through', () => {
    for (const command of [
      'gh pr merge 194 --auto --squash --admin',
      'cd x && gh pr merge 194 --admin',
      'gh pr merge 194 -A',
      'gh pr merge 194 --disable-auto --admin',
    ])
      refused(command, /--admin bypasses/);
  });

  test('refuses every gh pr merge but turning automatic merging off', () => {
    for (const command of [
      'gh pr merge 194 --squash',
      'gh pr merge 194',
      'gh pr merge 194 --auto --squash',
      'gh pr merge --auto 194',
      'gh.exe pr merge 1 -s',
      '/usr/bin/gh pr merge 1',
      '  gh pr merge 194 --squash',
      '\tgh pr merge 194',
      'GH_DEBUG=1 gh pr merge 194',
      'env GH_DEBUG=1 gh pr merge 194',
      'env -i gh pr merge 194',
      'command gh pr merge 194',
      'sudo gh pr merge 194',
      'echo ok;   gh pr merge 194',
      'echo ok\ngh pr merge 194',
      '(gh pr merge 194)',
      'x=$(gh pr merge 194)',
      'echo "$(gh pr merge 194)"',
      'echo `gh pr merge 194`',
      '"gh" pr merge 194',
      'g\\h pr merge 194',
      'gh pr merge 194 --squash; gh pr merge 195 --disable-auto',
      'gh pr merge 195 --disable-auto && gh pr merge 194',
      // Fed to a shell: a heredoc or -c script is commands.
      "bash <<'EOF'\ngh pr merge 194 --auto\nEOF",
      'bash -c "gh pr merge 194"',
      "sh -c 'cd x && gh pr merge 194'",
      "cat <<'EOF' | bash\ngh pr merge 194\nEOF",
      // F-320-R1-01: the shell runs $( ) and backticks in a heredoc whose delimiter is not quoted.
      'cat > x <<EOF\nnote $(gh pr merge 194)\nEOF',
      'cat > x <<-EOF\n\tnote `gh pr merge 194`\n\tEOF',
      'cat > x <<EOF\nnote "$(cd y && gh pr merge 194 --squash)"\nEOF',
      // F-320-R4-01: an escaped space before a literal # hides nothing.
      'echo "$(echo a\\ #b)"; gh pr merge 194',
      // F-320-R3-01: a quote in a comment inside a substitution opens nothing; the command after
      // the substitution stays visible.
      'echo "$(true # it\'s\n)"; gh pr merge 194',
      'x="$(true # a "\n)"; gh pr merge 194',
      "cat > x <<EOF\n$(true # it's\n)\nEOF\ngh pr merge 194",
      'echo "$(true # it\'s\ngh pr merge 194)"',
      // Round 2: a parenthesis in quotes inside the substitution does not end it.
      'cat > x <<EOF\nnote $(echo ")"; gh pr merge 194)\nEOF',
      "cat > x <<EOF\nnote $(echo ')'; gh pr merge 194)\nEOF",
      'cat > x <<EOF\nnote $(echo \\); gh pr merge 194)\nEOF',
      'echo "$(echo ")"; gh pr merge 194)"',
      'echo "$(echo \')\'; gh pr merge 194)"',
      "cat <<'EOF' | sh -s\ngh pr merge 194\nEOF",
      'eval gh pr merge 194',
    ])
      refused(command, /only with `node scripts\/review-auto-merge\.js <n>`/);
  });

  test('always lets automatic merging be turned off', () => {
    allowed('gh pr merge 194 --disable-auto');
    allowed('gh api -X DELETE repos/o/r/pulls/12/ccr/auto_merge');
    allowed('gh api --method DELETE repos/o/r/pulls/12/ccr/auto_merge');
  });

  test('refuses asking for automatic merging through the API', () => {
    for (const command of [
      'gh api -X PUT repos/o/r/pulls/12/ccr/auto_merge -f merge_method=squash',
      'gh api -XPUT repos/o/r/pulls/12/ccr/auto_merge',
      'gh api --method=PUT repos/o/r/pulls/12/ccr/auto_merge',
      'gh api --method put repos/o/r/pulls/12/ccr/auto_merge',
      'gh api repos/o/r/pulls/12/ccr/auto_merge -f merge_method=squash',
      'gh api repos/o/r/pulls/12/ccr/auto_merge --field merge_method=squash',
      'gh api repos/o/r/pulls/12/ccr/auto_merge -fmerge_method=squash',
      'gh api -X POST "repos/o/r/pulls/12/ccr/auto_merge"',
      'gh api -X PATCH repos/o/r/pulls/12/ccr/auto_merge',
    ])
      refused(command, /automatic merging directly/);
  });

  test('refuses a merge through the API', () => {
    for (const command of [
      'gh api -X PUT repos/o/r/pulls/12/merge',
      'gh api repos/o/r/pulls/12/merge -f merge_method=squash',
      'gh api -X POST repos/o/r/merges -f base=main -f head=x',
      'gh api -X POST repos/o/r/merge-upstream -f branch=main',
    ])
      refused(command, /merge through the API/);
  });

  test('refuses a GraphQL merge or automatic merge, and a query it cannot read', () => {
    for (const command of [
      'gh api graphql -f query=\'mutation { enablePullRequestAutoMerge(input: {pullRequestId: "x"}) { clientMutationId } }\'',
      'gh api graphql -f query="mutation { mergePullRequest(input: {pullRequestId: \\"x\\"}) { clientMutationId } }"',
      "gh api graphql -F query='mutation { enqueuePullRequest(input: {}) { clientMutationId } }'",
      "gh api graphql -f query='mutation { mergeBranch(input: {}) { clientMutationId } }'",
    ])
      refused(command, /GraphQL merge/);
    for (const command of [
      'gh api graphql -F query=@mutation.graphql',
      'gh api graphql --input body.json',
      'gh api graphql --input=body.json',
      'gh api graphql --input - <<\'EOF\'\n{"query": "mutation"}\nEOF',
    ])
      refused(command, /cannot read/);
  });

  // F-371-2: the owner's rule, comments read, never written.
  test('lets every read of comments and reviews through', () => {
    for (const command of [
      'gh api repos/o/r/issues/1/comments',
      'gh api repos/o/r/pulls/1/comments --paginate --jq ".[].body"',
      "gh api 'repos/o/r/issues/1/comments?per_page=100&page=2'",
      'gh api repos/o/r/issues/1/comments > out.json',
      'gh api repos/o/r/issues/1/comments && gh api repos/o/r/pulls/1/reviews',
      'gh api --method=get repos/o/r/issues/comments/9',
      'gh api -X HEAD repos/o/r/pulls/1/reviews',
      // F-371-2-D1-03: a review's own comments.
      'gh api repos/o/r/pulls/1/reviews/2/comments',
      'gh api repos/o/r/pulls/1/ccr/review_threads',
      'gh api https://api.github.com/repos/o/r/commits/abc/comments',
      'gh pr view 1 --comments',
      'gh api graphql -f query=\'{ repository(owner: "o", name: "r") { pullRequest(number: 1) { comments(first: 5) { nodes { body } } } } }\'',
      // A write elsewhere, with comments named only in a value.
      'gh api repos/o/r/pulls -f title=x -f body="read the comments"',
      'gh pr close 1 --delete-branch',
      'gh issue close 3 --reason completed',
      // A commit message in a quoted heredoc is text.
      "git commit -q -F - <<'EOF'\nNo more gh pr comment or gh api -X POST repos/o/r/issues/1/comments\nEOF",
    ])
      allowed(command);
  });

  test('refuses every write of a comment or review it can see', () => {
    for (const command of [
      'gh pr comment 1 --body hi',
      'gh issue comment 1 -b hi',
      'cd x && gh pr comment 1 --body-file notes.md',
      'bash -c "gh issue comment 1 -b hi"',
      'gh pr close 1 --comment "done"',
      'gh pr close 1 -c done',
      'gh issue close 1 --comment=done',
      'gh issue reopen 1 -c again',
      'gh pr reopen 1 --comment again',
      // F-371-2-R1-03: `-c` with its value attached.
      'gh issue close 1 -cDone.',
      'gh pr close 1 -dcDone.',
      'gh issue reopen 1 -c=again',
      'gh api repos/o/r/issues/1/comments -f body=hi',
      'gh api repos/o/r/issues/1/comments -F body=@notes.md',
      'gh api repos/o/r/issues/1/comments --field body=hi',
      'gh api repos/o/r/issues/1/comments --raw-field=body=hi',
      'gh api repos/o/r/issues/1/comments --input body.json',
      'gh api -X POST repos/o/r/pulls/1/comments',
      'gh api -XPATCH repos/o/r/issues/comments/9 -f body=x',
      'gh api --method=delete repos/o/r/pulls/comments/9',
      'gh api --method DELETE repos/o/r/comments/9',
      'gh api -X post repos/o/r/pulls/1/comments/9/replies -f body=x',
      'gh api -X POST repos/o/r/issues/comments/9/reactions -f content=+1',
      'gh api -X POST repos/o/r/commits/abc/comments -f body=x',
      'gh api -X POST https://api.github.com/repos/o/r/issues/1/comments',
      'gh api -X POST repos/o/r/pulls/1/ccr/comments/9/resolve',
      'gh api -X POST repos/o/r/pulls/1/ccr/comments/9/unresolve',
      'gh api -X POST gists/x/comments -f body=x',
      'gh api -X POST "repos/o/r/issues/1/comments"',
      'echo ok; gh api -X POST repos/o/r/issues/1/comments',
      'GH_DEBUG=1 gh api -X POST repos/o/r/issues/1/comments',
      'g\\h api -X POST repos/o/r/issues/1/comments',
      'gh api -X POST REPOS/O/R/ISSUES/1/COMMENTS',
      // F-371-2-D1-01: a quoted endpoint cut at `&`, and grouped short flags.
      "gh api 'repos/o/r/issues/1/comments?per_page=1&page=1' -f body=example",
      'gh api repos/o/r/issues/1/comments -if body=example',
      'gh api -iXPOST repos/o/r/issues/1/comments',
      // F-371-2-R1-01: a GET in one call does not make the next call's implied POST a read, and a
      // body flag stays a write beside -X GET (text after the call could hold the GET).
      'gh api -X GET repos/o/r/issues/1 && gh api repos/o/r/issues/1/comments -f body=example',
      'gh api -X GET repos/o/r/pulls/1/comments -f per_page=100',
      'gh api -f body=x repos/o/r/issues/1/comments; echo -X GET',
      // F-371-2-R2-01: quoted text holding `gh api` before the endpoint does not cut the call, and
      // so (erring toward refusing) a read beside an unrelated write in one command is refused.
      'gh api -f body="see gh api docs" repos/o/r/issues/1/comments',
      "gh api -X POST -f 'body=a; gh api b' repos/o/r/pulls/1/reviews",
      'gh api repos/o/r/issues/1/comments && gh api -X POST repos/o/r/issues -f title=x',
      // F-371-2-R1-02: a redirection attached to the endpoint.
      'gh api -f body=example repos/o/r/issues/1/comments>/dev/null',
      'gh api -f event=APPROVE repos/o/r/pulls/1/reviews>>log 2>&1',
      'gh api -X POST repos/o/r/issues/1/comments<body.json',
      'gh api -X GET repos/o/r/issues/1/comments && gh api -X POST repos/o/r/issues/2/comments',
      // Reviews: a review approves or comments (F-371-2-D1-03).
      'gh api -X POST repos/o/r/pulls/1/reviews -f event=APPROVE',
      'gh api repos/o/r/pulls/1/reviews -f event=COMMENT -f body=x',
      'gh api -X PUT repos/o/r/pulls/1/reviews/2/dismissals -f message=x',
      'gh api -X POST repos/o/r/pulls/1/reviews/2/events -f event=APPROVE',
      // GraphQL: every comment, reaction or review mutation (F-371-2-D1-02).
      'gh api graphql -f query=\'mutation { addComment(input: {subjectId: "x", body: "y"}) { clientMutationId } }\'',
      'gh api graphql -f query=\'mutation { addPullRequestReview(input: {pullRequestId: "x", comments: [{path: "a", position: 1, body: "y"}]}) { clientMutationId } }\'',
      "gh api graphql -f query='mutation { submitPullRequestReview(input: {event: APPROVE}) { clientMutationId } }'",
      'gh api graphql -f query=\'mutation { resolveReviewThread(input: {threadId: "x"}) { clientMutationId } }\'',
      'gh api graphql -f query=\'mutation { minimizeComment(input: {subjectId: "x", classifier: OUTDATED}) { clientMutationId } }\'',
      'gh api graphql -f query=\'mutation { addReaction(input: {subjectId: "x", content: THUMBS_UP}) { clientMutationId } }\'',
      // A heredoc a shell reads is commands.
      "bash <<'EOF'\ngh pr comment 1 -b hi\nEOF",
    ])
      refused(command, /writing a comment or review on GitHub/);
  });

  test('the same for the PowerShell tool', () => {
    assert.equal(run('gh pr comment 1 --body hi', 'PowerShell').status, 2);
    assert.equal(run('gh api repos/o/r/issues/1/comments', 'PowerShell').status, 0);
    const result = run('gh pr merge 194 --squash', 'PowerShell');
    assert.equal(result.status, 2);
    assert.equal(run('gh pr view 194', 'PowerShell').status, 0);
  });

  test('input it cannot read is let through, as before', () => {
    const result = spawnSync(process.execPath, [HOOK], {
      input: 'not json',
      encoding: 'utf8',
      env: { PATH: '' },
    });
    assert.equal(result.status, 0);
  });
});

// F-411: the owner's label alone approves a governance change or a migration (F-337), and on the
// owner's computer `gh` runs with the owner's login, so every way of changing a label is refused.
// Commands are built from parts so that this file's own text names no label command whole.
const LABEL = /adding or removing a label/;
const ADD = ['--add', 'label'].join('-');
const REMOVE = ['--remove', 'label'].join('-');
const LABEL_COMMANDS = [
  `gh pr edit ${ADD} owner-approved-merge`,
  `gh pr edit 12 ${ADD} owner-approved-merge`,
  `gh pr edit ${ADD}=owner-approved-merge`,
  `gh pr edit -R o/r ${ADD} x 12`,
  `gh pr edit ${REMOVE} owner-approved-merge`,
  `gh issue edit 12 ${ADD} x`,
  `gh issue edit ${ADD} x 12`,
  'gh pr create --title t --label x',
  'gh pr create --label=x',
  'gh pr create -l x',
  'gh pr create --title t -l x',
  'gh pr create -dl x',
  'gh issue create -t t -l x',
  'gh label create x',
  'gh label list',
  'gh api repos/o/r/issues/12/labels -f labels[]=x',
  'gh api -X POST repos/o/r/issues/12/labels --input body.json',
  'gh api -X DELETE repos/o/r/issues/12/labels/x',
  'gh api -X PUT /repos/o/r/issues/12/labels --input -',
  'gh api -X POST repos/o/r/labels -f name=x',
];

describe('the label guard (F-411)', () => {
  test('every way of changing a label is refused, with or without a number', () => {
    for (const command of LABEL_COMMANDS) refused(command, LABEL);
  });

  test('wherever the command sits', () => {
    for (const command of [
      `git push && gh pr edit ${ADD} x`,
      `bash -c "gh pr edit ${ADD} x"`,
      `env GH_REPO=o/r gh pr edit ${ADD} x`,
      `GH_REPO=o/r gh pr edit ${ADD} x`,
      `gh.exe pr edit ${ADD} x`,
      `/usr/local/bin/gh pr edit ${ADD} x`,
      `C:\\Tools\\gh.exe pr edit ${ADD} x`,
      `gh pr edit \\\n  ${ADD} x`,
      `echo $(gh pr edit ${ADD} x)`,
    ])
      refused(command, LABEL);
  });

  // F-411-D1-01: updating an issue can replace a pull request's labels from a body the guard may
  // not see, so every write to an issue is refused, whatever the body says.
  test('an update of an issue is refused, its body read or not', () => {
    for (const command of [
      'gh api -X PATCH repos/o/r/issues/12 --input body.json',
      'gh api -X PATCH repos/o/r/issues/12 --input -',
      'gh api --method PATCH repos/o/r/issues/12 -f title=x',
      'gh api -XPATCH repos/o/r/issues/12?x=1 --input body.json',
      'gh api repos/o/r/issues/12 -F state=closed',
      'gh api -X PATCH https://api.github.com/repos/o/r/issues/12 --input body.json',
      // F-411-R1-01: a quoted value with a space in it, before the endpoint.
      'gh api -X PATCH --input "example folder/body.json" repos/o/r/issues/12',
      "gh api --method PATCH --input 'a b/c.json' repos/o/r/issues/12",
      'gh api -H "Accept: application/json" -X POST repos/o/r/issues/12/labels --input b.json',
    ])
      refused(command, LABEL);
  });

  // F-411-R1-02: PowerShell calling the program by a quoted path with spaces.
  test('a quoted path to the program is read as the program', () => {
    for (const command of [
      `& "C:\\Program Files\\GitHub CLI\\gh.exe" pr edit ${ADD} owner-approved-merge`,
      `& 'C:\\Program Files\\GitHub CLI\\gh.exe' pr edit 12 ${ADD} x`,
      `& "C:\\Program Files\\GitHub CLI\\gh.exe" label create x`,
      // The Codex bot on #108: the same path, and a quoted input path with a space, on an issue update.
      '& "C:\\Program Files\\GitHub CLI\\gh.exe" api -X PATCH --input "example folder/body.json" repos/o/r/issues/12',
      "& 'C:\\Program Files\\GitHub CLI\\gh.exe' api --method PATCH --input 'a b/c.json' repos/o/r/issues/12",
    ]) {
      const result = run(command, 'PowerShell');
      assert.equal(result.status, 2, command);
      assert.match(result.stderr, LABEL, command);
    }
  });

  // The Codex bot on #108: the comment rule reads a quoted path to the program the same way.
  test('a comment written through a quoted path to the program is refused', () => {
    const command =
      '& "C:\\Program Files\\GitHub CLI\\gh.exe" api -X POST --input "a b/c.json" repos/o/r/issues/12/comments';
    const result = run(command, 'PowerShell');
    assert.equal(result.status, 2, command);
    assert.match(result.stderr, /writing a comment or review on GitHub/, command);
  });

  test('a GraphQL mutation that can set labels is refused', () => {
    for (const mutation of [
      'addLabelsToLabelable',
      'removeLabelsFromLabelable',
      'clearLabelsFromLabelable',
      'createLabel',
      'updateIssue',
      'updatePullRequest',
    ])
      refused(
        `gh api graphql -f query='mutation { ${mutation}(input: {labelIds: ["x"]}) { clientMutationId } }'`,
        LABEL,
      );
  });

  // F-411-D1-02: PowerShell continues a command on the next line after a backtick.
  test("PowerShell's continued lines are read as one command", () => {
    for (const command of [
      `gh pr edit \`\n  ${ADD} owner-approved-merge`,
      `gh.exe pr edit 12 \`\r\n  ${ADD} x`,
      `gh pr create --title t \`\n  -l x`,
      `gh api -X PATCH repos/o/r/issues/12 \`\n  --input body.json`,
    ]) {
      const result = run(command, 'PowerShell');
      assert.equal(result.status, 2, command);
      assert.match(result.stderr, LABEL, command);
    }
  });

  test('reading labels and other edits pass', () => {
    for (const command of [
      'gh pr view 12 --json labels',
      'gh pr edit 12 --title x',
      'gh pr edit --body-file b.md',
      'gh pr create --title t --body b',
      'gh pr create --fill',
      'gh api repos/o/r/issues/12/labels',
      'gh api repos/o/r/issues/12',
      'gh api -X GET repos/o/r/issues/12/timeline',
      `cat > notes.md <<'EOF'\nnever run gh pr edit ${ADD} x\nEOF`,
    ])
      allowed(command);
  });
});

// The deny list, tested by matching commands, not by its rule strings (the Codex bot's P1 on #83):
// a small reading of Claude Code's documented rule form, where `*` is any run of characters (none
// included) and a rule ending in `:*` is a prefix ending at a word.
const DENY = JSON.parse(readFileSync(new URL('../.claude/settings.json', import.meta.url), 'utf8'))
  .permissions.deny;
const matches = (rule, command) => {
  const prefix = rule.endsWith(':*');
  const body = prefix ? rule.slice(0, -2) : rule;
  const pattern = body
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp(prefix ? `^${pattern}(?:\\s.*)?$` : `^${pattern}$`, 's').test(command);
};
const denied = (shell, command) =>
  DENY.some((rule) => {
    const open = `${shell}(`;
    return (
      rule.startsWith(open) && rule.endsWith(')') && matches(rule.slice(open.length, -1), command)
    );
  });

describe('the deny list refuses label commands in both shells (F-411)', () => {
  test('every label command but the API ones the hook alone reads', () => {
    for (const shell of ['Bash', 'PowerShell'])
      for (const command of [
        `gh pr edit ${ADD} owner-approved-merge`,
        `gh pr edit 12 ${ADD} owner-approved-merge`,
        `gh pr edit ${REMOVE} x`,
        `gh issue edit 12 ${ADD} x`,
        `gh issue edit ${ADD} x 12`,
        'gh pr create --label x',
        'gh pr create -l x',
        'gh pr create --title t -l x',
        'gh label create x',
        'gh api repos/o/r/issues/12/labels -f labels[]=x',
      ])
        assert.ok(denied(shell, command), `${shell}: ${command}`);
  });

  test('and leaves ordinary commands alone', () => {
    for (const shell of ['Bash', 'PowerShell'])
      for (const command of ['gh pr view 12', 'gh pr edit 12 --title t', 'gh pr create --fill'])
        assert.ok(!denied(shell, command), `${shell}: ${command}`);
  });
});
