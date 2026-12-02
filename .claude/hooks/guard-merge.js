// Claude Code PreToolUse hook (F-150, F-320; docs/AI_WORKFLOW.md §11.6): the only way Claude asks for
// a merge is `node scripts/review-auto-merge.js <n>`, which can only switch GitHub's automatic merging
// on and checks the rules itself. This hook refuses (exit code 2, the reason on stderr) every other way
// it can see in a command: `gh pr merge` except `--disable-auto`, `--admin` always, `gh api` asking for
// automatic merging or a merge (REST, the cloud session's route, or GraphQL). It asks GitHub nothing,
// so it never refuses for want of a network.
//
// It reads the command roughly as the shell does (F-320-D1-03): heredoc bodies are not commands
// (unless fed to a shell), a separator inside quotes starts no command, and a quoted argument stays
// part of its command. A guardrail on the command's text, not a security boundary: a variable, an
// alias or another program can hide a call. GitHub's ruleset on main is the boundary.
import { readFileSync } from 'node:fs';

const SCRIPT = 'node scripts/review-auto-merge.js <n>';
const SHELLS = new Set([
  'bash',
  'sh',
  'zsh',
  'dash',
  'ksh',
  'pwsh',
  'powershell',
  'eval',
  'source',
  '.',
]);
const PREFIXES = new Set(['env', 'command', 'sudo', 'time', 'exec', 'nohup', 'builtin', 'xargs']);

/**
 * Where a `$( … )` that starts at `start` (just after its parenthesis) ends. A parenthesis inside
 * quotes, a backtick substitution or after a backslash does not count, as in the shell
 * (F-320-R1-01, round 2); nor does anything in a comment, which runs from a `#` that starts a word
 * to the end of its line (F-320-R3-01). Unclosed: the end of the text, so everything after is read.
 */
function substitutionEnd(text, start) {
  let depth = 1;
  for (let i = start; i < text.length; i += 1) {
    const c = text[i];
    if (c === '\\') i += 1;
    else if (c === '#' && (i === start || /[\s;&|()]/.test(text[i - 1]))) {
      const end = text.indexOf('\n', i);
      if (end === -1) return text.length;
      i = end;
    } else if (c === "'" || c === '`') {
      const end = text.indexOf(c, i + 1);
      if (end === -1) return text.length;
      i = end;
    } else if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === '\\' ? 2 : 1;
      if (j >= text.length) return text.length;
      i = j;
    } else if (c === '(') depth += 1;
    else if (c === ')' && --depth === 0) return i;
  }
  return text.length;
}

/**
 * The commands in a piece of shell text, each a list of words with quotes removed. Heredoc bodies
 * are returned apart, with the command they feed.
 */
function parseCommands(text) {
  const commands = [];
  let words = [];
  let word = null;
  const heredocs = []; // pending: { delimiter, stripTabs, owner }
  const endWord = () => {
    if (word !== null) words.push(word);
    word = null;
  };
  const endCommand = () => {
    endWord();
    if (words.length) commands.push({ words, bodies: [] });
    words = [];
  };
  const add = (chars) => {
    word = (word ?? '') + chars;
  };
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '\\' && i + 1 < text.length) {
      if (text[i + 1] !== '\n') add(text[i + 1]);
      i += 2;
    } else if (c === "'") {
      const end = text.indexOf("'", i + 1);
      add(text.slice(i + 1, end === -1 ? text.length : end));
      i = end === -1 ? text.length : end + 1;
    } else if (c === '"') {
      let j = i + 1;
      let value = '';
      while (j < text.length && text[j] !== '"') {
        if (text[j] === '\\' && j + 1 < text.length) {
          value += text[j + 1];
          j += 2;
        } else if (text[j] === '$' && text[j + 1] === '(') {
          const end = substitutionEnd(text, j + 2);
          commands.push(...parseCommands(text.slice(j + 2, end)));
          value += text.slice(j, end + 1);
          j = end + 1;
        } else if (text[j] === '`') {
          const end = text.indexOf('`', j + 1);
          const stop = end === -1 ? text.length : end;
          commands.push(...parseCommands(text.slice(j + 1, stop)));
          value += text.slice(j, stop + 1);
          j = stop + 1;
        } else {
          value += text[j];
          j += 1;
        }
      }
      add(value);
      i = j + 1;
    } else if (c === '#' && word === null) {
      while (i < text.length && text[i] !== '\n') i += 1;
    } else if (c === '<' && text.startsWith('<<', i) && !text.startsWith('<<<', i)) {
      endWord();
      let j = i + 2;
      const stripTabs = text[j] === '-';
      if (stripTabs) j += 1;
      while (text[j] === ' ' || text[j] === '\t') j += 1;
      const match = /^(?:'([^']*)'|"([^"]*)"|\\?([A-Za-z0-9_.-]+))/.exec(text.slice(j));
      if (match) {
        heredocs.push({
          delimiter: match[1] ?? match[2] ?? match[3],
          stripTabs,
          owner: words,
          // With an unquoted delimiter the shell runs $( ) and backticks in the body (F-320-R1-01).
          quoted: match[3] === undefined || match[0].startsWith('\\'),
        });
        j += match[0].length;
      }
      i = j;
    } else if (c === '<' && text.startsWith('<<<', i)) {
      endWord();
      i += 3;
    } else if (c === '\n') {
      const owners = heredocs.splice(0);
      endCommand();
      i += 1;
      for (const heredoc of owners) {
        const body = [];
        while (i < text.length) {
          const end = text.indexOf('\n', i);
          const line = text.slice(i, end === -1 ? text.length : end);
          i = end === -1 ? text.length : end + 1;
          if ((heredoc.stripTabs ? line.replace(/^\t+/, '') : line) === heredoc.delimiter) break;
          body.push(line);
        }
        const owner = commands.find((command) => command.words === heredoc.owner);
        if (owner) owner.bodies.push({ text: body.join('\n'), quoted: heredoc.quoted });
      }
    } else if (c === ' ' || c === '\t') {
      endWord();
      i += 1;
    } else if (';&|()`'.includes(c) || (c === '$' && text[i + 1] === '(')) {
      endCommand();
      i += c === '$' ? 2 : 1;
    } else {
      add(c);
      i += 1;
    }
  }
  endCommand();
  return commands;
}

const base = (word) =>
  word
    .replace(/^.*[\\/]/, '')
    .replace(/\.exe$/i, '')
    .toLowerCase();

/** The command's words after VAR=value assignments and prefixes such as env, sudo or time. */
function program(words) {
  let k = 0;
  while (k < words.length) {
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(words[k])) k += 1;
    else if (PREFIXES.has(base(words[k]))) {
      k += 1;
      while (k < words.length && words[k].startsWith('-')) k += 1;
    } else break;
  }
  return words.slice(k);
}

// `gh api` flags that take a value in the next word.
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

function apiProblem(args) {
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
    const text = args.join(' ');
    if (/enablePullRequestAutoMerge|mergePullRequest|enqueuePullRequest|mergeBranch/i.test(text))
      return `a GraphQL merge or automatic merge request; use \`${SCRIPT}\`.`;
    if (
      /(^|\s)(query|q)=@/.test(text) ||
      args.includes('--input') ||
      args.some((arg) => arg.startsWith('--input='))
    )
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

/** The commands the shell runs inside text it expands: each $( ) and backtick substitution. */
function substitutions(text) {
  const found = [];
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '\\') i += 1;
    else if (text[i] === '$' && text[i + 1] === '(') {
      const end = substitutionEnd(text, i + 2);
      found.push(text.slice(i + 2, end));
      i = end;
    } else if (text[i] === '`') {
      const end = text.indexOf('`', i + 1);
      const stop = end === -1 ? text.length : end;
      found.push(text.slice(i + 1, stop));
      i = stop;
    }
  }
  return found;
}

/** Why this command may not run, or null. */
function problem(command) {
  const commands = parseCommands(command);
  for (const { bodies } of commands)
    for (const body of bodies)
      if (!body.quoted)
        for (const inner of substitutions(body.text)) {
          const found = problem(inner);
          if (found) return found;
        }
  // A shell reading its standard input (`cat <<EOF | bash`) runs whatever heredoc reaches it, so then
  // every heredoc body in the command is read as commands.
  const shellReadsInput = commands.some(({ words }) => {
    const run = program(words);
    return (
      run.length > 0 &&
      SHELLS.has(base(run[0])) &&
      !['eval', 'source', '.'].includes(base(run[0])) &&
      run.slice(1).every((arg) => arg.startsWith('-') && arg !== '-c')
    );
  });
  if (shellReadsInput)
    for (const { bodies } of commands)
      for (const body of bodies) {
        const inner = problem(body.text);
        if (inner) return inner;
      }
  for (const { words, bodies } of commands) {
    const run = program(words);
    if (!run.length) continue;
    const name = base(run[0]);
    if (SHELLS.has(name)) {
      for (const body of bodies) {
        const inner = problem(body.text);
        if (inner) return inner;
      }
      const c = run.indexOf('-c');
      const script = c > 0 ? run[c + 1] : name === 'eval' ? run.slice(1).join(' ') : null;
      if (script) {
        const inner = problem(script);
        if (inner) return inner;
      }
      continue;
    }
    if (name !== 'gh') continue;
    const [sub, action, ...rest] = run.slice(1);
    if (sub === 'pr' && action === 'merge') {
      if (rest.some((arg) => arg === '-A' || arg.startsWith('--admin')))
        return '--admin bypasses the branch rules; Claude never uses it.';
      if (rest.includes('--disable-auto')) continue;
      return `Claude asks for a merge only with \`${SCRIPT}\`, which can only switch automatic merging on (\`gh pr merge\` merges at once when GitHub could merge).`;
    }
    if (sub === 'api') {
      const found = apiProblem(run.slice(2));
      if (found) return found;
    }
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
