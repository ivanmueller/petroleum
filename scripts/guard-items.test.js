// The tracker's items, one file each (F-371-3): the form of a file, the listing, a new item's
// number. node --test 'scripts/*.test.js', which CI runs. Made-up items only.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { ITEM_LIMITS, STATUSES, listing, nextNumber, parseItem, readItems } from './guard-items.js';
import { isItemPath } from './review-register.js';

const item = ({
  id = 'F-900',
  title = 'a thing',
  status = 'To do',
  tier = 'High',
  rest = '',
} = {}) => `# ${id}: ${title}\n\n- Status: ${status}\n- Tier: ${tier}\n${rest}`;

describe("an item's file is read strictly", () => {
  test('a good file, with each status', () => {
    for (const status of STATUSES)
      assert.deepEqual(parseItem('F-900.md', item({ status, rest: '\nWhat it is.\n' })), {
        id: 'F-900',
        title: 'a thing',
        status,
        problems: [],
      });
  });

  // F-371-3-R1-02: a checkout on Windows may end its lines with CRLF.
  test('a file with CRLF line endings reads the same', () => {
    const text = item({ status: 'Under way', rest: '\nWhat it is.\n' }).replace(/\n/g, '\r\n');
    assert.deepEqual(parseItem('F-900.md', text), {
      id: 'F-900',
      title: 'a thing',
      status: 'Under way',
      problems: [],
    });
  });

  test('each fault is a problem, never interpreted', () => {
    const faults = {
      'a name that is not an item': ['F-900a.md', item()],
      'a heading that names another item': ['F-900.md', item({ id: 'F-901' })],
      'no heading': ['F-900.md', 'F-900: a thing\n\n- Status: To do\n- Tier: High\n'],
      'an empty title': ['F-900.md', '# F-900: \n\n- Status: To do\n- Tier: High\n'],
      'a title too long': ['F-900.md', item({ title: 'x'.repeat(ITEM_LIMITS.title + 1) })],
      'no empty second line': ['F-900.md', '# F-900: a thing\n- Status: To do\n- Tier: High\n'],
      'an unknown status': ['F-900.md', item({ status: 'Built' })],
      'a status with more after it': ['F-900.md', item({ status: 'Done, mostly' })],
      'a status in other letters': ['F-900.md', item({ status: 'done' })],
      'no status': ['F-900.md', '# F-900: a thing\n\n- Tier: High\n'],
      'two status lines': ['F-900.md', item({ status: 'Done', rest: '\n- Status: To do\n' })],
      'no tier': ['F-900.md', '# F-900: a thing\n\n- Status: To do\n\ntext\n'],
      'two tier lines': ['F-900.md', item({ rest: '\n- Tier: Normal\n' })],
      'text straight after the tier': ['F-900.md', item({ rest: 'text\n' })],
      'too many bytes': ['F-900.md', item({ rest: `\n${'x'.repeat(100)}\n`.repeat(40) })],
      'a line too long': ['F-900.md', item({ rest: `\n${'x'.repeat(ITEM_LIMITS.line + 1)}\n` })],
    };
    for (const [what, [name, text]] of Object.entries(faults))
      assert.notDeepEqual(parseItem(name, text).problems, [], what);
    // Bytes, not characters: a file of two-byte letters under the count of characters is too long.
    assert.notDeepEqual(
      parseItem('F-900.md', item({ rest: `\n${'é'.repeat(1_000)}\n${'é'.repeat(1_000)}\n` }))
        .problems,
      [],
    );
  });

  test("the name's pattern is the gate's", () => {
    for (const name of [
      'F-1.md',
      'F-900.md',
      'F-900a.md',
      'F-.md',
      'f-1.md',
      'F-1.md.md',
      'README.md',
    ])
      assert.equal(
        parseItem(name, item({ id: name.replace(/\.md$/, '') })).id !== undefined,
        isItemPath(`docs/items/${name}`),
        name,
      );
  });
});

describe('the listing and the next number', () => {
  const dir = mkdtempSync(join(tmpdir(), 'items-'));
  after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'F-10.md'), item({ id: 'F-10', title: 'ten', status: 'Done' }));
  writeFileSync(join(dir, 'F-9.md'), item({ id: 'F-9', title: 'nine' }));
  // A part done and the rest open: the item stays on the list (F-371-3-D1-04).
  writeFileSync(
    join(dir, 'F-11.md'),
    item({ id: 'F-11', title: 'eleven', status: 'Under way', rest: '\n-1 done; -2 to do.\n' }),
  );

  test('the open items in the order of their numbers; every item with --all', () => {
    assert.deepEqual(listing(dir), {
      lines: ['F-9 | To do | nine', 'F-11 | Under way | eleven'],
      code: 0,
    });
    assert.deepEqual(listing(dir, { all: true }).lines, [
      'F-9 | To do | nine',
      'F-10 | Done | ten',
      'F-11 | Under way | eleven',
    ]);
  });

  test('the next number is past every file and every item the tracker names', () => {
    assert.equal(nextNumber(readItems(dir), ''), 12);
    assert.equal(nextNumber(readItems(dir), '| F-313 | the split |\nF-40-2 and F-7'), 314);
    assert.equal(nextNumber([], ''), 1);
    // A done item still holds its number: files are never removed (scripts/review-gate.js).
    assert.equal(
      nextNumber(
        readItems(dir).filter((i) => i.status === 'Done'),
        '',
      ),
      11,
    );
  });

  test('a missing folder has no items', () => {
    assert.deepEqual(readItems(join(dir, 'none')), []);
  });

  test('anything else in the folder, and a file that does not parse, fail the listing', () => {
    const bad = mkdtempSync(join(tmpdir(), 'items-bad-'));
    after(() => rmSync(bad, { recursive: true, force: true }));
    writeFileSync(join(bad, 'F-1.md'), item({ id: 'F-1' }));
    writeFileSync(join(bad, 'README.md'), 'rules\n');
    mkdirSync(join(bad, 'F-3.md'));
    writeFileSync(join(bad, 'F-2.md'), item({ id: 'F-2', status: 'Soon' }));
    const { lines, code } = listing(bad);
    assert.equal(code, 1);
    assert.equal(lines[0], 'F-1 | To do | a thing');
    assert.equal(lines.length, 4);
    for (const name of ['README.md', 'F-3.md', 'F-2.md'])
      assert.ok(
        lines.some((line) => line.startsWith(`${bad}/${name}: `)),
        name,
      );
  });
});
