// `pnpm design [--strict] [piece ...]` (F-453): the design loop's run. It checks the names before a
// browser starts, then runs the design configuration of Playwright, which starts the fixture view
// by itself. The names travel in the environment of the child process, set here and not on the
// command line, so the command is the same on every system (F-434).
import { spawnSync } from 'node:child_process';
import console from 'node:console';
import { readFileSync } from 'node:fs';
import process from 'node:process';
import { URL } from 'node:url';

import { choosePieces } from '../../../scripts/design-lib.js';

const args = process.argv.slice(2).filter((arg) => arg !== '--');
const strict = args.includes('--strict');
const asked = args.filter((arg) => arg !== '--strict');
const flag = asked.find((arg) => arg.startsWith('-'));
if (flag) {
  console.error(`Not understood: ${flag}. Use: pnpm design [--strict] [piece ...]`);
  process.exit(2);
}
// The list's names, read from its text: this file is plain JavaScript and the list is TypeScript.
const source = readFileSync(new URL('./pieces.ts', import.meta.url), 'utf8');
const names = [...source.matchAll(/^\s{4}name: '([a-z0-9-]+)',$/gm)].map((match) => match[1]);
let pieces;
try {
  pieces = choosePieces(names, asked);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(2);
}
const result = spawnSync(
  'pnpm',
  ['exec', 'playwright', 'test', '--config', 'playwright.design.config.ts', '--trace', 'off'],
  {
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, DESIGN_PIECES: pieces.join(','), DESIGN_STRICT: strict ? '1' : '' },
  },
);
process.exit(result.status ?? 1);
