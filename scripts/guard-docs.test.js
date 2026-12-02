// The documents every session reads at its start stay short (docs/PETROLEUM_SPLIT_PLAN.md §3.6):
// node --test 'scripts/*.test.js', which CI runs. In the repository this one was copied from, the
// handoff grew to about 100 KB and single table cells to thousands of characters, and every session
// paid to read them. When a limit is reached, the oldest lines move to docs/CHANGELOG.md, word for
// word; the limit is not raised to make room. This file is governance (scripts/guard-*): changing a
// limit needs the owner's approval.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ITEMS_DIR, readItems } from './guard-items.js';

// Bytes for the whole file; characters for its longest line.
const LIMITS = {
  'AGENTS.md': { bytes: 20_000, line: 1_500 },
  'docs/HANDOFF.md': { bytes: 12_000, line: 1_500 },
  // 24,000 until the table of items left it for one file each (F-371-3).
  'docs/FEATURES.md': { bytes: 16_000, line: 1_500 },
};

describe('the documents read at the start of every session stay short', () => {
  for (const [path, limit] of Object.entries(LIMITS))
    test(path, () => {
      const file = readFileSync(new URL(`../${path}`, import.meta.url));
      const bytes = file.byteLength;
      const text = file.toString('utf8');
      assert.ok(
        bytes <= limit.bytes,
        `${path} is ${bytes} bytes; the limit is ${limit.bytes}. Move its oldest lines to docs/CHANGELOG.md.`,
      );
      const longest = Math.max(...text.split('\n').map((line) => line.length));
      assert.ok(
        longest <= limit.line,
        `${path} has a line of ${longest} characters; the limit is ${limit.line}. Split it, or move the detail to docs/CHANGELOG.md.`,
      );
    });
});

// F-371-3: one file per tracker item, each read strictly and short (scripts/guard-items.js holds
// the form and the limits); nothing else lives in that folder, so nothing else passes as a record.
describe("the tracker's items, one file each", () => {
  const items = readItems(fileURLToPath(new URL(`../${ITEMS_DIR}`, import.meta.url)));
  test('the folder holds items', () => assert.ok(items.length > 0));
  for (const item of items)
    test(`${ITEMS_DIR}/${item.name}`, () => assert.deepEqual(item.problems, []));
});
