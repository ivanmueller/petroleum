// How the backup's commands fail (F-416): a stream error, or a child that ends before taking its
// input, is a failed run the caller sees, never a crash that skips the restore check's cleanup.
// node --test 'scripts/*.test.js', which CI runs. No Docker, no database; made-up input only.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { Readable } from 'node:stream';
import { describe, test } from 'node:test';

import { run } from './backup-db.js';

const node = process.execPath;
const big = () => Readable.from([Buffer.alloc(8 * 1024 * 1024, 120)]);

describe('run() with input', () => {
  test('a child that exits at once, before taking 8 MB, is a failure, not a crash', async () => {
    const r = await run(node, ['-e', 'process.exit(0)'], { input: big() });
    assert.notEqual(r.code, 0);
    assert.match(r.stderr, /the input could not be written in full/);
  });

  test('a child that exits before a source sends anything is a failure', async () => {
    // The source stays open, sending nothing, until the child has gone: the order is fixed, with
    // no startup deadline.
    const silent = new Readable({
      read() {
        // Sends nothing until destroyed.
      },
    });
    try {
      const r = await run(node, ['-e', 'process.exit(0)'], { input: silent });
      assert.notEqual(r.code, 0);
    } finally {
      silent.destroy();
    }
  });

  test('a source that fails is a failure, and the child is ended', async () => {
    const failing = new Readable({
      read() {
        this.destroy(new Error('made-up read error'));
      },
    });
    const r = await run(node, ['-e', 'process.stdin.resume(); setTimeout(() => {}, 30000)'], {
      input: failing,
    });
    assert.notEqual(r.code, 0);
    assert.ok(!r.stderr.includes('made-up read error'));
  });

  test('input taken in full still succeeds, with its output', async () => {
    const r = await run(node, ['-e', 'process.stdin.pipe(process.stdout)'], {
      input: Readable.from(['made-up line\n']),
    });
    assert.equal(r.code, 0);
    assert.equal(r.stdout, 'made-up line\n');
  });

  test('a child given 8 MB that reads it all succeeds', async () => {
    const r = await run(
      node,
      [
        '-e',
        'let n = 0; process.stdin.on("data", (d) => (n += d.length)).on("end", () => process.stdout.write(String(n)))',
      ],
      { input: big() },
    );
    assert.equal(r.code, 0);
    assert.equal(r.stdout, String(8 * 1024 * 1024));
  });
});
