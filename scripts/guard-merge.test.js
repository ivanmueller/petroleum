// Tests of the merge guard hook (.claude/hooks/guard-merge.js, F-150, F-320): node --test 'scripts/*.test.js'
// The hook asks GitHub nothing; each test runs it with no `gh` on the path to show that.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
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

  test('the same for the PowerShell tool', () => {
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
