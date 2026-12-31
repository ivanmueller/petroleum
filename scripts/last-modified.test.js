// A downloaded file's own date (F-508): the last response's Last-Modified, in HTTP's one date
// form, or none; never the run's own day. node --test 'scripts/*.test.js', which CI runs.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';

import { httpDay, lastModifiedDay } from './last-modified.js';

const block = (status, ...headers) => [status, ...headers, ''].join('\r\n') + '\r\n';
const OK = 'HTTP/2 200';
const LM = 'Last-Modified: Tue, 03 Nov 2026 14:05:09 GMT';

describe('the day of a Last-Modified', () => {
  test('an HTTP date gives its UTC day', () => {
    assert.equal(lastModifiedDay(block(OK, 'Content-Type: application/zip', LM)), '2026-11-03');
    assert.equal(httpDay('Sun, 06 Nov 1994 08:49:37 GMT'), '1994-11-06');
  });

  test('no header, or an empty one, is no date', () => {
    assert.equal(lastModifiedDay(block(OK, 'Content-Type: application/zip')), null);
    assert.equal(lastModifiedDay(block(OK, 'Last-Modified:')), null);
    assert.equal(lastModifiedDay(block(OK, 'Last-Modified:   ')), null);
    assert.equal(lastModifiedDay(''), null);
  });

  test('the name in any case, spaces around the value, with or without CR', () => {
    assert.equal(
      lastModifiedDay(block(OK, 'last-modified:  Tue, 03 Nov 2026 14:05:09 GMT  ')),
      '2026-11-03',
    );
    assert.equal(
      lastModifiedDay(`${OK}\nLAST-MODIFIED: Tue, 03 Nov 2026 14:05:09 GMT\n\n`),
      '2026-11-03',
    );
  });

  test('only the last response counts: a redirect’s or a failed attempt’s date is not the file’s', () => {
    const redirect = block(
      'HTTP/1.1 301 Moved Permanently',
      'Location: /x',
      'Last-Modified: Mon, 02 Mar 2026 10:00:00 GMT',
    );
    assert.equal(lastModifiedDay(redirect + block(OK, LM)), '2026-11-03');
    assert.equal(lastModifiedDay(redirect + block(OK, 'Content-Type: application/zip')), null);
    const failed = block('HTTP/2 503', 'Last-Modified: Mon, 02 Mar 2026 10:00:00 GMT');
    assert.equal(lastModifiedDay(failed + block(OK, LM)), '2026-11-03');
  });

  test('two different dates in one response are no date; the same one twice is that day (R1-01)', () => {
    const other = 'Last-Modified: Mon, 02 Nov 2026 10:00:00 GMT';
    assert.equal(lastModifiedDay(block(OK, LM, other)), null);
    assert.equal(lastModifiedDay(block(OK, other, LM)), null);
    assert.equal(lastModifiedDay(block(OK, LM, LM)), '2026-11-03');
  });

  test('anything but a real day in the standard form is no date', () => {
    for (const value of [
      'Tue, 31 Feb 2026 10:00:00 GMT', // no such day
      'Wed, 03 Nov 2026 14:05:09 GMT', // the wrong weekday
      'Tue, 03 Nov 2026 14:05:09 UTC',
      'Tue, 03 Nov 2026 14:05:09 +0000',
      'Tuesday, 03-Nov-26 14:05:09 GMT', // the obsolete RFC 850 form
      'Tue Nov  3 14:05:09 2026', // the obsolete asctime form
      'Tue, 03 Nov 2026 25:05:09 GMT',
      'yesterday',
      '2026-11-03',
    ])
      assert.equal(lastModifiedDay(block(OK, `Last-Modified: ${value}`)), null, value);
  });
});

describe('the command the loader workflows run', () => {
  const dir = mkdtempSync(join(tmpdir(), 'last-modified-'));
  after(() => rmSync(dir, { recursive: true, force: true }));
  const run = (file) =>
    execFileSync('node', ['scripts/last-modified.js', file], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();

  test('prints the day, or - for no date: an empty file and a missing one included, never today', () => {
    const today = new Date().toISOString().slice(0, 10);
    writeFileSync(join(dir, 'dated.txt'), block(OK, LM));
    writeFileSync(join(dir, 'undated.txt'), block(OK, 'Content-Type: application/zip'));
    writeFileSync(join(dir, 'empty.txt'), '');
    assert.equal(run(join(dir, 'dated.txt')), '2026-11-03');
    for (const f of ['undated.txt', 'empty.txt', 'missing.txt']) {
      assert.equal(run(join(dir, f)), '-');
      assert.notEqual(run(join(dir, f)), today);
    }
  });
});

describe('the loader workflows read the date only through it', () => {
  const FILES = [
    'load-st37',
    'load-facilities',
    'load-pipelines',
    'load-formation-layers',
    'load-geology',
    'load-ground',
  ];
  const read = (name) => readFileSync(`.github/workflows/${name}.yml`, 'utf8');

  test('no workflow turns a header into a date with `date -d`', () => {
    for (const name of FILES) {
      assert.doesNotMatch(read(name), /date -u -d "\$modified"/, name);
      assert.doesNotMatch(read(name), /last-modified:'/i, name);
    }
  });

  test('each download is dated from the headers it wrote itself, into the name the step uses (D1-01, D1-02)', () => {
    const CALL = /^\s*(\w+)=\$\(node "\$GITHUB_WORKSPACE\/scripts\/last-modified\.js" (\S+)\)\s*$/;
    const pairs = [];
    for (const name of FILES) {
      let wrote = null;
      for (const line of read(name).split('\n')) {
        const d = / -D (\S+)/.exec(line);
        if (d) wrote = d[1];
        const c = CALL.exec(line);
        if (c) {
          pairs.push({ name, wrote, into: c[1], read: c[2] });
          wrote = null;
        }
      }
    }
    // Eight downloads are dated: ST37 and its field codes, facilities, pipelines, the formation
    // surfaces, geology's two files, and the ground's own copy of ST37; every call of the script is one of them.
    assert.equal(pairs.length, 8);
    const calls = FILES.map((n) => read(n).match(/scripts\/last-modified\.js/g)?.length ?? 0);
    assert.equal(
      calls.reduce((a, b) => a + b, 0),
      8,
    );
    for (const p of pairs) assert.equal(p.read, p.wrote, `${p.name}: reads ${p.read}`);
    // ST37's two downloads keep their two header files apart.
    assert.deepEqual(
      pairs.filter((p) => p.name === 'load-st37').map((p) => p.read),
      ['headers.txt', 'codes-headers.txt'],
    );
    // Facilities and pipelines assign `day`, which their shape check and FILE_DATE read; the
    // others `date`, which their next lines hand on.
    for (const p of pairs) {
      const want = ['load-facilities', 'load-pipelines', 'load-ground'].includes(p.name)
        ? 'day'
        : 'date';
      assert.equal(p.into, want, p.name);
      assert.match(read(p.name), new RegExp(`\\$${want}\\b|"\\$${want}"`), p.name);
    }
  });
});
