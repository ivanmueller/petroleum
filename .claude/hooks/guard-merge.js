// Claude Code PreToolUse hook (F-150, F-320; docs/AI_WORKFLOW.md §11.6): the only way Claude asks for
// a merge is `node scripts/review-auto-merge.js <n>`, which can only switch GitHub's automatic merging
// on and checks the rules itself. This hook refuses (exit code 2, the reason on stderr) every other way
// it can see in a command: `gh pr merge` except `--disable-auto`, `--admin` always, `gh api` asking for
// automatic merging or a merge (REST, the cloud session's route, or GraphQL). It asks GitHub nothing,
// so it never refuses for want of a network.
//
// It errs only toward refusing (F-320, rounds 2 to 4: a reader of shell quoting was fooled each round).
// It does not follow quotes: it cuts the command at every separator a shell might use, quote marks
// included, and looks at each piece, so a merge command anywhere, quoted or not, is refused, and
// a harmless mention of one in a message is refused too (reword it). The one text it leaves out is the
// body of a heredoc whose delimiter is quoted (`<<'EOF'`, which the shell passes on as it is, the way
// files are written; F-320-D1-03), and only when nothing before it could change how the shell reads it
// (no quote, backslash, `$(`, backtick or `#` before it), and only when its line is one of a few
// forms that never run what they read: `cat` or `tee` writing a file, or `git commit -F -` (F-320-R5-01;
// anything else on the line, a pipe, a shell by any name or path, an interpreter, keeps it read).
// A guardrail on the command's text, not a security boundary: a variable, an alias or another program
// can hide a call. GitHub's ruleset on main is the boundary.
//
// It also holds the owner's rule on comments (F-371-2): Claude reads comments and reviews on GitHub,
// never writes one. Refused: `gh pr comment`, `gh issue comment`, closing or reopening with a comment,
// a GraphQL comment, reaction or review mutation, and `gh api` writing to an endpoint with a
// `comments` or `reviews` segment. That last check reads the command from the first `gh api` to its
// end, quotes dropped, never cut (F-371-2-D1-01, R2-01: quoted text cuts the pieces): a method other
// than GET or HEAD, or any body flag, anywhere in a command naming such an endpoint refuses it.
//
// And the owner's label (F-337, F-411): the label `owner-approved-merge` alone approves a governance
// change or a migration, and on the owner's computer `gh` runs with the owner's own login, so GitHub
// cannot tell Claude's label from the owner's. Refused: adding or removing a label with `gh pr edit`
// or `gh issue edit` (with or without a number), a label on `gh pr create` or `gh issue create`, any
// `gh label` command, `gh api` writing to a `labels` endpoint or updating an issue (`PATCH
// issues/<n>` can replace a pull request's labels from a body this guard may not see,
// F-411-D1-01), and a GraphQL mutation that can set labels. Each command is also read with
// PowerShell's continued lines joined (a backtick at a line's end, F-411-D1-02) and with Windows
// paths kept (`C:\…\gh.exe`); those readings only add refusals.
import { readFileSync } from 'node:fs';

const SCRIPT = 'node scripts/review-auto-merge.js <n>';
const WORD = String.raw`[^\s;&|<>()'"\\$\`]+`;
/** The lines whose quoted heredoc is only data: `cd … &&`, then cat, tee or git commit -F -. */
const DATA_ONLY = new RegExp(
  String.raw`^\s*(?:cd\s+${WORD}\s*&&\s*)*(?:cat(?:\s*>>?\s*${WORD})?|tee(?:\s+-a)?\s+${WORD}|git\s+commit(?:\s+-[A-Za-z]+)*\s+-F\s+-)\s*<<-?[ \t]*(?:'[A-Za-z0-9_.-]+'|"[A-Za-z0-9_.-]+"|\\[A-Za-z0-9_.-]+)(?:\s*>>?\s*${WORD})?\s*$`,
);

/** The text without the bodies of quoted heredocs that nothing before them could have changed. */
function withoutLiteralHeredocs(text) {
  let out = '';
  let cursor = 0; // the start of what has not been copied, and the start of the clean stretch
  const operator = /<<-?[ \t]*(?:'([A-Za-z0-9_.-]+)'|"([A-Za-z0-9_.-]+)"|\\([A-Za-z0-9_.-]+))/g;
  for (;;) {
    operator.lastIndex = cursor;
    const match = operator.exec(text);
    if (!match) break;
    const before = text.slice(cursor, match.index);
    const lineStart = text.lastIndexOf('\n', match.index - 1) + 1;
    const lineEnd = text.indexOf('\n', match.index);
    if (/['"`\\#]|\$\(/.test(before) || lineEnd === -1) break;
    const line = text.slice(lineStart, lineEnd);
    if (!DATA_ONLY.test(line)) break;
    const delimiter = match[1] ?? match[2] ?? match[3];
    const stripTabs = match[0].startsWith('<<-');
    let end = lineEnd + 1;
    let closed = false;
    while (end <= text.length) {
      const next = text.indexOf('\n', end);
      const bodyLine = text.slice(end, next === -1 ? text.length : next);
      end = next === -1 ? text.length : next + 1;
      if ((stripTabs ? bodyLine.replace(/^\t+/, '') : bodyLine) === delimiter) {
        closed = true;
        break;
      }
      if (next === -1) break;
    }
    if (!closed) break;
    out += text.slice(cursor, lineEnd + 1);
    cursor = end;
  }
  return out + text.slice(cursor);
}

const PREFIX = String.raw`^\s*(?:(?:[A-Za-z_][A-Za-z0-9_]*=\S*|env|command|sudo|time|exec|nohup|builtin|xargs|eval|bash|sh|zsh|dash|ksh|pwsh|powershell|source)(?:\s+-\S+)*\s+)*(?:\S*/)?gh(?:\.exe)?\s+`;
const PR_MERGE = new RegExp(`${PREFIX}pr\\s+merge\\b(.*)$`, 'is');
const API = new RegExp(`${PREFIX}api\\b(.*)$`, 'is');
const VALUE_FLAGS = new Set([
  '-X',
  '--method',
  '-f',
  '-F',
  '--field',
  '--raw-field',
  '-H',
  '--header',
  '--input',
  '-q',
  '--jq',
  '-t',
  '--template',
  '--cache',
  '--hostname',
  '-p',
  '--preview',
]);
const BODY_FLAG = /^(-f|-F|--field|--raw-field|--input)(=|$)|^-[fF]./;

function apiProblem(rest) {
  const args = rest.split(/\s+/).filter(Boolean);
  let method = null;
  let body = false;
  const positional = [];
  for (let k = 0; k < args.length; k += 1) {
    const arg = args[k];
    if (arg === '-X' || arg === '--method') method = String(args[k + 1] ?? '').toUpperCase();
    else if (/^-X./.test(arg)) method = arg.slice(2).toUpperCase();
    else if (arg.startsWith('--method=')) method = arg.slice(9).toUpperCase();
    if (BODY_FLAG.test(arg)) body = true;
    if (VALUE_FLAGS.has(arg)) k += 1;
    else if (!arg.startsWith('-')) positional.push(arg);
  }
  method ??= body ? 'POST' : 'GET';
  const endpoint = positional[0] ?? '';
  if (endpoint === 'graphql') {
    if (/(^|\s)(-F|--field|-f|--raw-field)\s*\S*=@|--input/.test(rest))
      return 'a GraphQL query read from a file or standard input, which this guard cannot read.';
    return null;
  }
  if (method === 'GET' || method === 'HEAD') return null;
  if (/auto_merge/i.test(endpoint) && method !== 'DELETE')
    return `asking for automatic merging directly; use \`${SCRIPT}\`, which checks the rules first.`;
  if (/(^|\/)pulls\/[^/]+\/merge\b|(^|\/)merges\b|(^|\/)merge-upstream\b/i.test(endpoint))
    return 'a merge through the API; Claude never merges.';
  if (/(^|\/)labels(?![A-Za-z0-9_-])/i.test(endpoint)) return LABEL_RULE;
  // F-411-D1-01: updating an issue (a pull request is one) can replace its labels from the body.
  if (/(^|\/)issues\/[^/?#]+\/?(?:[?#]|$)/i.test(endpoint)) return LABEL_RULE;
  return null;
}

const LABEL_RULE =
  "adding or removing a label; on the owner's computer GitHub cannot tell Claude's label from the owner's approval (F-337, F-411).";
const PR_LABEL = new RegExp(`${PREFIX}(?:pr|issue)\\s+(edit|create)\\b(.*)$`, 'is');
const GH_LABEL = new RegExp(`${PREFIX}label\\b`, 'i');
const LABEL_MUTATION =
  /\b(?:addLabelsToLabelable|removeLabelsFromLabelable|clearLabelsFromLabelable|createLabel|updateLabel|deleteLabel|updateIssue|updatePullRequest)\b/i;

/** The label rule (F-411) on one piece; null when it holds. */
function labelProblem(piece) {
  if (GH_LABEL.test(piece)) return LABEL_RULE;
  const edit = PR_LABEL.exec(piece);
  if (!edit) return null;
  const flags = edit[2];
  if (edit[1].toLowerCase() === 'edit')
    return /(^|\s)--(?:add|remove)-label(?:[=\s]|$)/i.test(flags) ? LABEL_RULE : null;
  // `-l` takes a value, attached or not, so any group of short flags holding it is refused.
  return /(^|\s)(?:--label(?:[=\s]|$)|-[A-Za-z]*l)/.test(flags) ? LABEL_RULE : null;
}

const PR_OR_ISSUE = new RegExp(`${PREFIX}(?:pr|issue)\\s+(comment|close|reopen)\\b(.*)$`, 'is');

function pieceProblem(piece) {
  const talk = PR_OR_ISSUE.exec(piece);
  if (talk) {
    if (talk[1].toLowerCase() === 'comment') return COMMENT_RULE;
    // `-c` takes a value, attached or not (`-cDone.`, F-371-2-R1-03): any short group holding it.
    if (/(^|\s)(?:--comment|-[A-Za-z]*c)/.test(talk[2])) return COMMENT_RULE;
  }
  const label = labelProblem(piece);
  if (label) return label;
  const merge = PR_MERGE.exec(piece);
  if (merge) {
    const flags = merge[1];
    if (/(^|\s)(-A|--admin)\b/.test(flags))
      return '--admin bypasses the branch rules; Claude never uses it.';
    if (/(^|\s)--disable-auto\b/.test(flags)) return null;
    return `Claude asks for a merge only with \`${SCRIPT}\`, which can only switch automatic merging on (\`gh pr merge\` merges at once when GitHub could merge).`;
  }
  const api = API.exec(piece);
  return api ? apiProblem(api[1]) : null;
}

const COMMENT_RULE =
  "writing a comment or review on GitHub; the owner's rule (F-371) lets Claude read them, never write one.";
const COMMENT_MUTATION = new RegExp(
  String.raw`\b(?:addComment|updateIssueComment|deleteIssueComment|addPullRequestReviewComment|` +
    String.raw`addPullRequestReviewThread|addPullRequestReviewThreadReply|updatePullRequestReviewComment|` +
    String.raw`deletePullRequestReviewComment|minimizeComment|unminimizeComment|resolveReviewThread|` +
    String.raw`unresolveReviewThread|addDiscussionComment|updateDiscussionComment|deleteDiscussionComment|` +
    String.raw`addReaction|removeReaction|addPullRequestReview|submitPullRequestReview|` +
    String.raw`updatePullRequestReview|deletePullRequestReview|dismissPullRequestReview)\b`,
  'i',
);
const GH_API = /(?:^|[^\w.-])gh(?:\.exe)?\s+api\b/i;
// The segment ends at anything but a letter, digit or underscore (`comments>/dev/null`, F-371-2-R1-02).
const COMMENT_ENDPOINT = /\/(?:comments|reviews)(?![A-Za-z0-9_])/i;
const READ_METHODS = new Set(['GET', 'HEAD']);

/** Whether the words from the first `gh api` on ask for anything but a read. */
function writes(rest) {
  const words = rest.split(/[\s;&|<>()]+/).filter(Boolean);
  const methods = [];
  let body = false;
  for (let k = 0; k < words.length; k += 1) {
    const word = words[k];
    if (word === '--method') methods.push(String(words[k + 1] ?? ''));
    else if (word.startsWith('--method=')) methods.push(word.slice(9));
    else if (/^--(?:field|raw-field|input)(?:=|$)/.test(word)) body = true;
    else if (/^-[A-Za-z]/.test(word))
      // A group of short flags (`-if`, `-iXPOST`): a flag taking a value ends the group.
      for (let c = 1; c < word.length; c += 1) {
        const flag = word[c];
        if (flag === 'X') {
          methods.push(word.slice(c + 1) || String(words[k + 1] ?? ''));
          break;
        }
        if (flag === 'f' || flag === 'F') {
          body = true;
          break;
        }
        if ('HpqtR'.includes(flag)) break;
      }
  }
  // A body flag is a write even beside `-X GET` (F-371-2-R1-01): text after the call could hold
  // the GET, so a read of comments pages with `?per_page=` instead.
  return body || methods.some((method) => !READ_METHODS.has(method.toUpperCase()));
}

// F-411-R1-01: like the comment rule, the label rule for `gh api` reads the command from the first
// `gh api` to its end, quotes dropped, never cut, and never picks out which word is the endpoint (a
// quoted value with a space in it moved that pick). Any word that names an issue (whose update can
// replace a pull request's labels) or a `labels` endpoint, beside any write, refuses the command.
const ISSUE_OR_LABELS_WORD = /(^|\/)(?:issues\/[^/?#]+\/?(?:[?#].*)?|labels(?:[/?#].*)?)$/i;

/** The label rule (F-411) for `gh api`, on the whole command; null when it holds. */
function labelApiProblem(text) {
  const flat = text.replace(/\\\n|`[ \t]*\r?\n/g, ' ').replace(/["'\\`]/g, '');
  const first = flat.search(GH_API);
  if (first === -1) return null;
  const rest = flat.slice(first);
  const words = rest.split(/[\s;&|<>()]+/).filter(Boolean);
  return words.some((word) => ISSUE_OR_LABELS_WORD.test(word)) && writes(rest) ? LABEL_RULE : null;
}

/** The owner's comment rule (F-371-2), on the whole command; null when it holds. */
function commentProblem(text) {
  const flat = text.replace(/\\\n/g, '').replace(/["'\\`]/g, '');
  if (/graphql/i.test(flat) && COMMENT_MUTATION.test(flat)) return COMMENT_RULE;
  // Read from the first `gh api` to the end of the command, never cut (F-371-2-R2-01: quoted text
  // holding the words `gh api` would cut one call in two). Errs toward refusing: a read of comments
  // beside an unrelated write in the same command is refused too; run them as two commands.
  const first = flat.search(GH_API);
  if (first === -1) return null;
  const rest = flat.slice(first);
  return COMMENT_ENDPOINT.test(rest) && writes(rest) ? COMMENT_RULE : null;
}

/** Why this command may not run, or null. */
function problem(command) {
  const text = withoutLiteralHeredocs(command);
  // F-411-D1-02: the same command with PowerShell's continued lines joined (a backtick, then the end
  // of the line). Read beside the Bash reading, never instead of it, so it only adds refusals.
  const joined = text.replace(/`[ \t]*\r?\n/g, ' ');
  // F-411-R1-02: a quoted path to the program (`& "C:\Program Files\GitHub CLI\gh.exe" pr edit …`)
  // read as plain `gh`, so the program and its arguments stay one piece.
  const program = joined.replace(
    /["']?(?:[A-Za-z]:)?[^"'\n;&|`]*[\\/]gh(?:\.exe)?["']?(?=\s)/gi,
    'gh',
  );
  // The Codex bot on #108 (F-411): the whole-command API rules read that program reading too, since
  // dropping a quoted path's backslashes joins its last folder to `gh.exe` and hides the `gh api`.
  for (const reading of [text, program]) {
    const comment = commentProblem(reading);
    if (comment) return comment;
  }
  // A GraphQL merge or automatic merge, anywhere: refused wherever it is written.
  if (
    /graphql/i.test(text) &&
    /enablePullRequestAutoMerge|mergePullRequest|enqueuePullRequest|mergeBranch/i.test(text)
  )
    return `a GraphQL merge or automatic merge request; use \`${SCRIPT}\`.`;
  if (/graphql/i.test(text) && LABEL_MUTATION.test(text.replace(/["'\\`]/g, ''))) return LABEL_RULE;
<<<<<<< HEAD
  for (const reading of [text, program]) {
    const labelApi = labelApiProblem(reading);
    if (labelApi) return labelApi;
  }
  // Each piece, cut at shell separators, quotes removed and backslashes dropped (`g\h`, `"gh"`).
  const flat = text.replace(/\\\n/g, '');
=======
  const labelApi = labelApiProblem(text);
  if (labelApi) return labelApi;
  // Each piece, cut at shell separators, quotes removed and backslashes dropped (`g\h`, `"gh"`).
  const flat = text.replace(/\\\n/g, '');
  // F-411-D1-02: the same command with PowerShell's continued lines joined (a backtick, then the end
  // of the line). Read beside the Bash reading, never instead of it, so it only adds refusals.
  const joined = text.replace(/`[ \t]*\r?\n/g, ' ');
  // F-411-R1-02: a quoted path to the program (`& "C:\Program Files\GitHub CLI\gh.exe" pr edit …`)
  // read as plain `gh`, so the program and its arguments stay one piece.
  const program = joined.replace(
    /["']?(?:[A-Za-z]:)?[^"'\n;&|`]*[\\/]gh(?:\.exe)?["']?(?=\s)/gi,
    'gh',
  );
>>>>>>> origin/main
  const pieces = [];
  for (const source of [flat, joined, program]) {
    pieces.push(...source.split(/[;&|()\n`]|\$\(/).map((piece) => piece.replace(/["'\\]/g, '')));
    // The same, also cut at quote marks, so a command inside quotes (`bash -c "…"`) is a piece too.
    pieces.push(...source.split(/[;&|()\n`"']|\$\(/).map((piece) => piece.replace(/\\/g, '')));
    // And with backslashes as path separators (`C:\Tools\gh.exe pr edit …`), for the label rule.
    pieces.push(...source.split(/[;&|()\n`"']|\$\(/).map((piece) => piece.replace(/\\/g, '/')));
  }
  for (const piece of pieces) {
    const found = pieceProblem(piece);
    if (found) return found;
  }
  return null;
}

function main() {
  let input = {};
  try {
    input = JSON.parse(readFileSync(0, 'utf8') || '{}');
  } catch {
    process.exit(0);
  }
  const found = problem(String(input.tool_input?.command ?? ''));
  if (found) {
    process.stderr.write(`Blocked by .claude/hooks/guard-merge.js: ${found}\n`);
    process.exit(2);
  }
  process.exit(0);
}

main();
