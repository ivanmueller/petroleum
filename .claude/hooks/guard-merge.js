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
// `comments` or `reviews` segment. That last check reads each `gh api` call from its name to the next
// one, quotes dropped, not the pieces (F-371-2-D1-01: a quoted endpoint is cut at `&` there): a method
// other than GET or HEAD, or any body flag, in a call naming such an endpoint refuses it.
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
  return null;
}

const PR_OR_ISSUE = new RegExp(`${PREFIX}(?:pr|issue)\\s+(comment|close|reopen)\\b(.*)$`, 'is');

function pieceProblem(piece) {
  const talk = PR_OR_ISSUE.exec(piece);
  if (talk) {
    if (talk[1].toLowerCase() === 'comment') return COMMENT_RULE;
    // `-c` takes a value, attached or not (`-cDone.`, F-371-2-R1-03): any short group holding it.
    if (/(^|\s)(?:--comment|-[A-Za-z]*c)/.test(talk[2])) return COMMENT_RULE;
  }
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
const GH_API = /(?:^|[^\w.-])gh(?:\.exe)?\s+api\b/gi;
// The segment ends at anything but a letter, digit or underscore (`comments>/dev/null`, F-371-2-R1-02).
const COMMENT_ENDPOINT = /\/(?:comments|reviews)(?![A-Za-z0-9_])/i;
const READ_METHODS = new Set(['GET', 'HEAD']);

/** Whether one `gh api` call's words (and whatever follows it) ask for anything but a read. */
function writes(call) {
  const words = call.split(/[\s;&|<>()]+/).filter(Boolean);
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

/** The owner's comment rule (F-371-2), on the whole command; null when it holds. */
function commentProblem(text) {
  const flat = text.replace(/\\\n/g, '').replace(/["'\\`]/g, '');
  if (/graphql/i.test(flat) && COMMENT_MUTATION.test(flat)) return COMMENT_RULE;
  // Each `gh api` call is read from its name to the next one (F-371-2-R1-01), with no quote-aware
  // cut, so nothing inside quotes can end it early; what follows it in the command only adds words.
  const starts = [...flat.matchAll(GH_API)].map((match) => match.index);
  for (let k = 0; k < starts.length; k += 1) {
    const call = flat.slice(starts[k], starts[k + 1] ?? flat.length);
    if (COMMENT_ENDPOINT.test(call) && writes(call)) return COMMENT_RULE;
  }
  return null;
}

/** Why this command may not run, or null. */
function problem(command) {
  const text = withoutLiteralHeredocs(command);
  const comment = commentProblem(text);
  if (comment) return comment;
  // A GraphQL merge or automatic merge, anywhere: refused wherever it is written.
  if (
    /graphql/i.test(text) &&
    /enablePullRequestAutoMerge|mergePullRequest|enqueuePullRequest|mergeBranch/i.test(text)
  )
    return `a GraphQL merge or automatic merge request; use \`${SCRIPT}\`.`;
  // Each piece, cut at shell separators, quotes removed and backslashes dropped (`g\h`, `"gh"`).
  const flat = text.replace(/\\\n/g, '');
  const commandPieces = flat.split(/[;&|()\n`]|\$\(/).map((piece) => piece.replace(/["'\\]/g, ''));
  // The same, also cut at quote marks, so a command inside quotes (`bash -c "…"`) is a piece too.
  const quotedPieces = flat.split(/[;&|()\n`"']|\$\(/).map((piece) => piece.replace(/\\/g, ''));
  for (const piece of [...commandPieces, ...quotedPieces]) {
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
