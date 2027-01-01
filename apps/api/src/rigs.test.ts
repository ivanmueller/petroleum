import { deflateRawSync } from 'node:zlib';

import { AER_LICENCE_LIST_HEADER, AER_LICENCE_LIST_URL } from '@grain/domain';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  archiveDayKey,
  archiveDayKeyOf,
  archiveDayName,
  fetchRigArchive,
  fetchZipEntries,
  licenceArchiveUrls,
  licenceDayName,
  readLicenceTargets,
  RIG_TARGETS_SCHEMA_VERSION,
  readLicenceList,
  refreshAerLists,
  rigArchiveMonths,
  rigArchiveUrl,
  RIGS_SCHEMA_VERSION,
} from './aer-lists';
import { MigratedDuringRun } from './aer-lists-db';
import type { PetroleumFactory } from './petroleum-db';
import { ENV } from './testing/helpers';
import { fakePetroleum } from './testing/petroleum';
import { readZip, ZipError } from './zip';

// Rigs on the oil and gas map (F-282): the AER's monthly rig archives and its list of every
// licence, read by the twice-daily job. Made-up files in the AER's layouts only (the AER's data is
// not under an open licence: docs/DECISIONS.md, 2026-11-19).

const bytes = (text: string) => new TextEncoder().encode(text);

/** A zip of the given files, deflated (or stored), as the AER's archives are made. */
function zipOf(files: { name: string; body: string | Uint8Array; stored?: boolean }[]): Uint8Array {
  const locals: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = bytes(file.name);
    const raw = typeof file.body === 'string' ? bytes(file.body) : file.body;
    const data = file.stored ? raw : new Uint8Array(deflateRawSync(raw));
    const local = new Uint8Array(30 + name.length + data.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(8, file.stored ? 0 : 8, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);
    local.set(data, 30 + name.length);
    const entry = new Uint8Array(46 + name.length);
    const cv = new DataView(entry.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(10, file.stored ? 0 : 8, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    entry.set(name, 46);
    locals.push(local);
    central.push(entry);
    offset += local.length;
  }
  const directorySize = central.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, directorySize, true);
  ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + directorySize + 22);
  let at = 0;
  for (const part of [...locals, ...central, end]) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** A zip of zips (or any bytes), stored as they are given. */
function zipOfBytes(files: { name: string; bytes: Uint8Array }[]): Uint8Array {
  return zipOf(files.map((f) => ({ name: f.name, body: f.bytes })));
}

function urlOf(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  return input instanceof URL ? input.href : input.url;
}

/** A body streamed in small pieces, as a large download arrives. */
function streamed(text: string, piece = 37): Response {
  const all = bytes(text);
  let at = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (at >= all.length) {
        controller.close();
        return;
      }
      controller.enqueue(all.slice(at, at + piece));
      at += piece;
    },
  });
  return new Response(body, { status: 200, headers: { 'Content-Type': 'text/csv' } });
}

const HEADER = AER_LICENCE_LIST_HEADER.join(',');
const LIST = [
  HEADER,
  'W 0500001,Example Energy Ltd.(A1XX),53.512345,-116.412345,10-12-055-05W5,280,J,Issued,03 Jan 2026,N,',
  'W 0500002,"Example, Resources Inc.(A2XX)",54.1,-117.2,01-01-060-10W5,280,J,Amended,04 Jan 2026,N,',
  'W 0500003,Example Energy Ltd.(A1XX),,,01-01-060-10W5,280,J,Issued,04 Jan 2026,N,',
].join('\r\n');

describe('the zip reader', () => {
  it('opens deflated and stored files, folders left out', async () => {
    const zip = zipOf([
      { name: 'spud2026-09/', body: '', stored: true },
      { name: 'spud2026-09/SPUD0901.txt', body: 'first day '.repeat(50) },
      { name: 'spud2026-09/SPUD0902.txt', body: 'second day', stored: true },
    ]);
    const entries = await readZip(zip, 10_000);
    expect(entries.map((e) => e.name)).toEqual([
      'spud2026-09/SPUD0901.txt',
      'spud2026-09/SPUD0902.txt',
    ]);
    expect(new TextDecoder().decode(entries[0]?.bytes)).toBe('first day '.repeat(50));
    expect(new TextDecoder().decode(entries[1]?.bytes)).toBe('second day');
  });

  it('refuses what is not a zip, a file too large and too many files', async () => {
    await expect(readZip(bytes('not a zip at all, just text'), 100)).rejects.toThrow(ZipError);
    const zip = zipOf([{ name: 'SPUD0901.txt', body: 'x'.repeat(500) }]);
    await expect(readZip(zip, 100)).rejects.toThrow('too large');
    const many = zipOf([
      { name: 'a.txt', body: 'a' },
      { name: 'b.txt', body: 'b' },
    ]);
    await expect(readZip(many, 100, 1)).rejects.toThrow('too many');
  });

  // F-330-D1-02: the files passed over are never opened, and the files opened have a total.
  it('opens only the files wanted, and refuses files too large together', async () => {
    const zip = zipOf([
      { name: 'SPUD0901.txt', body: 'a'.repeat(600) },
      { name: 'SPUD0902.txt', body: 'b'.repeat(600) },
      { name: 'SPUD0903.txt', body: 'c'.repeat(600) },
    ]);
    const asked: string[] = [];
    const some = await readZip(zip, 1_000, 100, {
      wanted: (name) => {
        asked.push(name);
        return name !== 'SPUD0902.txt';
      },
      maxTotalBytes: 1_200,
    });
    expect(asked).toEqual(['SPUD0901.txt', 'SPUD0902.txt', 'SPUD0903.txt']);
    expect(some.map((e) => e.name)).toEqual(['SPUD0901.txt', 'SPUD0903.txt']);
    await expect(readZip(zip, 1_000, 100, { maxTotalBytes: 1_200 })).rejects.toThrow(
      'too large once opened',
    );
  });
});

describe('the rig archives', () => {
  it('covers the months of the last 95 days in Alberta, this month left out', () => {
    // 23 November 2026 in Alberta: 95 days before is 20 August.
    expect(rigArchiveMonths(new Date('2026-11-23T18:00:00Z'))).toEqual([
      '2026-08',
      '2026-09',
      '2026-10',
    ]);
    // Across a new year.
    expect(rigArchiveMonths(new Date('2027-01-10T18:00:00Z'))).toEqual([
      '2026-10',
      '2026-11',
      '2026-12',
    ]);
    expect(rigArchiveUrl('2026-09')).toBe('https://static.aer.ca/prd/data/wells/spud2026-09.zip');
  });

  it('takes only the day files, by their names without folders', () => {
    expect(archiveDayName('spud2026-09/SPUD0901.txt')).toBe('SPUD0901.txt');
    expect(archiveDayName('SPUD0831.TXT')).toBe('SPUD0831.TXT');
    expect(archiveDayName('spud2026-09/readme.pdf')).toBeNull();
    expect(archiveDayName('spud2026-09/SPUD09011.txt')).toBeNull();
  });

  it('fetches a month and gives its day files, or why not', async () => {
    const zip = zipOf([
      { name: 'spud2026-09/SPUD0901.txt', body: 'day one' },
      { name: 'spud2026-09/notes.txt', body: 'not a day' },
    ]);
    const ok = await fetchRigArchive('https://x.test/a.zip', () =>
      Promise.resolve(new Response(zip, { status: 200 })),
    );
    expect(ok).toMatchObject({ kind: 'ok', files: [{ name: 'SPUD0901.txt', body: 'day one' }] });
    const missing = await fetchRigArchive('https://x.test/a.zip', () =>
      Promise.resolve(new Response('Not found', { status: 404 })),
    );
    expect(missing).toEqual({ kind: 'failed', reason: 'status 404' });
    const page = await fetchRigArchive('https://x.test/a.zip', () =>
      Promise.resolve(new Response('<html></html>', { status: 200 })),
    );
    expect(page.kind).toBe('refused');
  });

  // F-330: the days kept are passed over unopened; an archive of kept days only is still read.
  it('passes over the days already kept, and counts them', async () => {
    const zip = zipOf([
      { name: 'spud2026-09/SPUD0901.txt', body: 'day one' },
      { name: 'spud2026-09/SPUD0902.txt', body: 'day two' },
    ]);
    const answer = () => Promise.resolve(new Response(zip, { status: 200 }));
    expect(
      await fetchRigArchive('https://x.test/a.zip', answer, (name) => name === 'SPUD0901.txt'),
    ).toMatchObject({ kind: 'ok', alreadyKept: 1, files: [{ name: 'SPUD0902.txt' }] });
    expect(await fetchRigArchive('https://x.test/a.zip', answer, () => true)).toMatchObject({
      kind: 'ok',
      alreadyKept: 2,
      files: [],
    });
  });

  it('knows a kept day by its month and its name in capitals (F-330-D1-01)', () => {
    expect(
      archiveDayKeyOf('https://static.aer.ca/prd/data/wells/spud2026-09.zip#SPUD0901.txt'),
    ).toBe(archiveDayKey('2026-09', 'spud0901.TXT'));
    expect(archiveDayKey('2026-09', 'SPUD0901.txt')).not.toBe(
      archiveDayKey('2026-10', 'SPUD0901.txt'),
    );
    expect(archiveDayKeyOf('https://static.aer.ca/prd/data/wells/spud2026-09.zip')).toBeNull();
  });
});

describe('the list of every licence', () => {
  it('finds the licences wanted, read in pieces, and says when it read the whole list', async () => {
    const list = await readLicenceList(new Set(['0500001', '0500002', '0599999']), () =>
      Promise.resolve(streamed(LIST)),
    );
    expect(list).toEqual({
      kind: 'ok',
      whole: true,
      unplaced: [],
      refused: [],
      found: [
        {
          licenceNumber: '0500001',
          licensee: 'Example Energy Ltd.(A1XX)',
          latitude: 53.512345,
          longitude: -116.412345,
          surfaceLocation: '10-12-055-05W5',
          status: 'Issued',
        },
        expect.objectContaining({
          licenceNumber: '0500002',
          licensee: 'Example, Resources Inc.(A2XX)',
        }),
      ],
    });
  });

  it('reads to the end even once every licence wanted is found (F-379-6-R2-01)', async () => {
    const list = await readLicenceList(new Set(['0500001']), () => Promise.resolve(streamed(LIST)));
    expect(list).toMatchObject({ kind: 'ok', whole: true, found: [{ licenceNumber: '0500001' }] });
  });

  it('leaves out a licence with no point, and refuses a list with another header', async () => {
    const none = await readLicenceList(new Set(['0500003']), () => Promise.resolve(streamed(LIST)));
    expect(none).toEqual({
      kind: 'ok',
      whole: true,
      found: [],
      unplaced: ['0500003'],
      refused: [],
    });
    const other = await readLicenceList(new Set(['0500001']), () =>
      Promise.resolve(streamed(LIST.replace('01.Licence Number', 'Licence'))),
    );
    expect(other).toEqual({ kind: 'refused', reason: 'another header' });
  });
});

describe('the list of every licence, lines it cannot read (F-379-6)', () => {
  it("reads the same whatever the download's pieces (F-379-6-R1-02)", async () => {
    const text = [
      HEADER,
      'W 0500001,Example Energy Ltd.(A1XX),53.5,-116.4,10-12-055-05W5,280,J,Issued,03 Jan 2026,N,',
      // The same licence again, with a point that cannot be read, after the one found.
      'W 0500001,Example Energy Ltd.(A1XX),53.5123456,-116.4,10-12-055-05W5,280,J,Issued,03 Jan 2026,N,',
      '',
    ].join('\r\n');
    for (const piece of [1, 7, 37, 4096]) {
      const list = await readLicenceList(new Set(['0500001']), () =>
        Promise.resolve(streamed(text, piece)),
      );
      expect(list, String(piece)).toMatchObject({
        kind: 'ok',
        whole: true,
        refused: [{ line: 3, reason: 'point' }],
      });
    }
  });

  it('keeps a point that comes after a line with none (F-379-6-R1-03)', async () => {
    const text = [
      HEADER,
      'W 0500001,Example Energy Ltd.(A1XX),,,10-12-055-05W5,280,J,Issued,03 Jan 2026,N,',
      'W 0500001,Example Energy Ltd.(A1XX),53.5,-116.4,10-12-055-05W5,280,J,Issued,03 Jan 2026,N,',
    ].join('\r\n');
    const list = await readLicenceList(new Set(['0500001']), () => Promise.resolve(streamed(text)));
    expect(list).toMatchObject({ kind: 'ok', unplaced: [], found: [{ latitude: 53.5 }] });
  });

  it('reads every line whole, a wanted licence or not, and names each it cannot read', async () => {
    const text = [
      HEADER,
      // Not wanted, and not CSV: a quote where CSV puts none.
      'W 0500009",Example Energy Ltd.(A1XX),53.5,-116.4,10-12-055-05W5,280,J,Issued,03 Jan 2026,N,',
      'X 1,Example Energy Ltd.(A1XX),53.5,-116.4,10-12-055-05W5,280,J,Issued,03 Jan 2026,N,',
      'W 0500001,Example Energy Ltd.(A1XX),53.5123456,-116.4,10-12-055-05W5,280,J,Issued,03 Jan 2026,N,',
      '',
      'W 0500001,Example Energy Ltd.(A1XX),53.5,-116.4,10-12-055-05W5,280,J,Issued,03 Jan 2026,N,',
      'W 0500001A,Example Energy Ltd.(A1XX),53.5,-116.4,10-12-055-05W5,280,J,Issued,03 Jan 2026,N,',
      '',
    ].join('\r\n');
    const list = await readLicenceList(new Set(['0500001', '0599999']), () =>
      Promise.resolve(streamed(text, 64)),
    );
    expect(list).toMatchObject({
      kind: 'ok',
      whole: true,
      refused: [
        { line: 2, reason: 'columns' },
        { line: 3, reason: 'licence' },
        { line: 4, reason: 'point' },
        { line: 5, reason: 'columns' },
      ],
    });
  });
});

describe('the job, rigs on the map', () => {
  const env = {
    ...ENV,
    PETROLEUM_DATABASE_URL: 'postgresql://petro_api:x@db.example.test/postgres',
  };
  let petroleum = fakePetroleum();
  const open = vi.fn<PetroleumFactory>(() => petroleum);

  beforeEach(() => {
    petroleum = fakePetroleum();
    petroleum.schemaVersion.mockResolvedValue(RIGS_SCHEMA_VERSION);
    vi.useFakeTimers({ now: new Date('2026-11-23T18:00:00Z'), toFake: ['Date'] });
    for (const level of ['log', 'warn', 'error'] as const) {
      vi.spyOn(console, level).mockImplementation(() => undefined);
    }
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const kept = (month: string, name: string) => `${rigArchiveUrl(month)}#${name}`;
  /** Answers September with the zip given, and every other address 404. */
  function september(zip: Uint8Array, asked: string[] = []) {
    return vi.fn<typeof fetch>((input) => {
      const url = urlOf(input);
      asked.push(url);
      return Promise.resolve(
        url === rigArchiveUrl('2026-09')
          ? new Response(zip, { status: 200 })
          : new Response('missing', { status: 404 }),
      );
    });
  }
  const threeDays = zipOf([
    { name: 'spud2026-09/SPUD0901.txt', body: 'day one' },
    { name: 'spud2026-09/SPUD0902.txt', body: 'day two' },
    { name: 'spud2026-09/SPUD0903.txt', body: 'day three' },
  ]);
  const capturedUrls = () => petroleum.aerCapture.mock.calls.map((call) => call[1]);

  it('keeps each day of every month not kept yet, at its own address, then reads them first', async () => {
    petroleum.aerArchiveDaysKept.mockResolvedValue([
      kept('2026-08', 'SPUD0801.txt'),
      kept('2026-09', 'SPUD0901.txt'),
    ]);
    petroleum.aerCapture.mockImplementation((_report, url) =>
      Promise.resolve({ fileId: `file:${url}`, newFile: true, newEdition: true }),
    );
    const asked: string[] = [];
    expect(await refreshAerLists(env, open, september(threeDays, asked))).toEqual({
      status: 'done',
    });
    // Every month is asked for, the ones with days kept too; October is not posted yet (404).
    expect(petroleum.aerArchiveDaysKept).toHaveBeenCalledWith(['2026-08', '2026-09', '2026-10']);
    for (const month of ['2026-08', '2026-09', '2026-10']) {
      expect(asked).toContain(rigArchiveUrl(month));
    }
    const archiveUrl = rigArchiveUrl('2026-09');
    expect(capturedUrls()).toEqual([`${archiveUrl}#SPUD0902.txt`, `${archiveUrl}#SPUD0903.txt`]);
    expect(petroleum.aerCapture).toHaveBeenCalledWith(
      'st49',
      `${archiveUrl}#SPUD0902.txt`,
      'day two',
      expect.any(String),
      expect.any(Date),
    );
    expect(petroleum.aerFilesToRead).toHaveBeenCalledWith(
      expect.any(Number),
      [`file:${archiveUrl}#SPUD0902.txt`, `file:${archiveUrl}#SPUD0903.txt`],
      150,
    );
  });

  it('captures nothing from a month whose every day is kept', async () => {
    petroleum.aerArchiveDaysKept.mockResolvedValue(
      ['SPUD0901.txt', 'SPUD0902.txt', 'SPUD0903.txt'].map((n) => kept('2026-09', n)),
    );
    expect(await refreshAerLists(env, open, september(threeDays))).toEqual({ status: 'done' });
    expect(petroleum.aerCapture).not.toHaveBeenCalled();
  });

  // F-330-D1-01: a day renamed only in case is the day kept, never a new edition. Two names for
  // one day not kept before are both captured, as before (F-330-R1-02).
  it('takes a day renamed in another case for the day kept, and keeps every new name', async () => {
    petroleum.aerArchiveDaysKept.mockResolvedValue([kept('2026-09', 'SPUD0901.txt')]);
    const renamed = zipOf([
      { name: 'spud2026-09/SPUD0901.TXT', body: 'day one' },
      { name: 'spud2026-09/SPUD0902.TXT', body: 'not a list' },
      { name: 'spud2026-09/spud0902.txt', body: 'day two' },
    ]);
    expect(await refreshAerLists(env, open, september(renamed))).toEqual({ status: 'done' });
    const archiveUrl = rigArchiveUrl('2026-09');
    expect(capturedUrls()).toEqual([`${archiveUrl}#SPUD0902.TXT`, `${archiveUrl}#spud0902.txt`]);
  });

  // F-330: a run that stops part-way through an archive is completed by the next one.
  it('leaves a day the database did not keep to the next run, keeping the others', async () => {
    petroleum.aerCapture
      .mockResolvedValueOnce({ fileId: 'a', newFile: true, newEdition: true })
      .mockRejectedValueOnce(Object.assign(new Error('timeout'), { code: '57014' }))
      .mockResolvedValueOnce({ fileId: 'c', newFile: true, newEdition: true });
    expect(await refreshAerLists(env, open, september(threeDays))).toEqual({ status: 'done' });
    const archiveUrl = rigArchiveUrl('2026-09');
    expect(capturedUrls()).toEqual([
      `${archiveUrl}#SPUD0901.txt`,
      `${archiveUrl}#SPUD0902.txt`,
      `${archiveUrl}#SPUD0903.txt`,
    ]);

    petroleum = fakePetroleum();
    petroleum.schemaVersion.mockResolvedValue(RIGS_SCHEMA_VERSION);
    petroleum.aerArchiveDaysKept.mockResolvedValue([
      kept('2026-09', 'SPUD0901.txt'),
      kept('2026-09', 'SPUD0903.txt'),
    ]);
    expect(await refreshAerLists(env, open, september(threeDays))).toEqual({ status: 'done' });
    expect(capturedUrls()).toEqual([`${archiveUrl}#SPUD0902.txt`]);
  });

  it('stops at a migration in the middle of an archive; the next run keeps the rest', async () => {
    petroleum.aerCapture
      .mockResolvedValueOnce({ fileId: 'a', newFile: true, newEdition: true })
      .mockRejectedValueOnce(new MigratedDuringRun());
    expect(await refreshAerLists(env, open, september(threeDays))).toEqual({ status: 'migrated' });
    expect(petroleum.aerCapture).toHaveBeenCalledTimes(2);
    expect(petroleum.aerFilesToRead).not.toHaveBeenCalled();

    petroleum = fakePetroleum();
    petroleum.schemaVersion.mockResolvedValue(RIGS_SCHEMA_VERSION);
    petroleum.aerArchiveDaysKept.mockResolvedValue([kept('2026-09', 'SPUD0901.txt')]);
    expect(await refreshAerLists(env, open, september(threeDays))).toEqual({ status: 'done' });
    const archiveUrl = rigArchiveUrl('2026-09');
    expect(capturedUrls()).toEqual([`${archiveUrl}#SPUD0902.txt`, `${archiveUrl}#SPUD0903.txt`]);
  });

  // F-330-D1-02: an archive too large once opened is refused and the run goes on.
  it('refuses an archive too large once opened, and goes on to the reading', async () => {
    const big = zipOf(
      Array.from({ length: 12 }, (_, i) => ({
        name: `spud2026-09/SPUD09${String(i + 1).padStart(2, '0')}.txt`,
        body: 'x'.repeat(1_900_000),
      })),
    );
    expect(await refreshAerLists(env, open, september(big))).toEqual({ status: 'done' });
    expect(petroleum.aerCapture).not.toHaveBeenCalled();
    expect(petroleum.aerFilesToRead).toHaveBeenCalled();
  });

  it('reads the list of every licence only for rigs with no location, marking missing ones only after the whole list', async () => {
    const fetchImpl = vi.fn<typeof fetch>((input) =>
      Promise.resolve(
        urlOf(input) === AER_LICENCE_LIST_URL
          ? streamed(LIST, 4096)
          : new Response('missing', { status: 404 }),
      ),
    );
    // None wanted: the list is never downloaded.
    await refreshAerLists(env, open, fetchImpl);
    expect(fetchImpl.mock.calls.map(([input]) => urlOf(input))).not.toContain(AER_LICENCE_LIST_URL);
    expect(petroleum.aerLicencesToLocate).toHaveBeenCalledWith('2026-08-20', 3000);

    petroleum.aerLicencesToLocate.mockResolvedValue(['0500001', '0599999']);
    await refreshAerLists(env, open, fetchImpl);
    expect(petroleum.aerStoreLicenceLocations).toHaveBeenCalledWith(
      [expect.objectContaining({ licenceNumber: '0500001', surfaceLocation: '10-12-055-05W5' })],
      ['0599999'],
    );
  });

  it('stores nothing of a read with a line it cannot read, and names it by line only (F-379-6-D1-01)', async () => {
    const marker = 'MARKER';
    const broken = [
      HEADER,
      `W 0500001,"${marker}"(A1XX),53.5,-116.4,10-12-055-05W5,280,J,Issued,03 Jan 2026,N,`,
      'W 0500001,Example Energy Ltd.(A1XX),53.5,-116.4,10-12-055-05W5,280,J,Issued,03 Jan 2026,N,',
    ].join('\r\n');
    const fetchImpl = vi.fn<typeof fetch>((input) =>
      Promise.resolve(
        urlOf(input) === AER_LICENCE_LIST_URL
          ? streamed(broken, 4096)
          : new Response('missing', { status: 404 }),
      ),
    );
    petroleum.aerLicencesToLocate.mockResolvedValue(['0500001', '0599999']);
    await refreshAerLists(env, open, fetchImpl);
    expect(petroleum.aerStoreLicenceLocations).not.toHaveBeenCalled();
    const logged = vi
      .mocked(console.warn)
      .mock.calls.map((c) => String(c[0]))
      .find((l) => l.startsWith('AER licence list'));
    expect(logged).toBe(
      'AER licence list: 2 asked; nothing stored, 1 line(s) cannot be read (columns: 1): line 2 (columns)',
    );
  });

  it('stores a licence with no point in Alberta apart from one not in the list', async () => {
    const fetchImpl = vi.fn<typeof fetch>((input) =>
      Promise.resolve(
        urlOf(input) === AER_LICENCE_LIST_URL
          ? streamed(LIST, 4096)
          : new Response('missing', { status: 404 }),
      ),
    );
    petroleum.aerLicencesToLocate.mockResolvedValue(['0500003', '0599999']);
    await refreshAerLists(env, open, fetchImpl);
    expect(petroleum.aerStoreLicenceLocations).toHaveBeenCalledWith([], ['0500003', '0599999']);
    expect(
      vi
        .mocked(console.log)
        .mock.calls.map((c) => String(c[0]))
        .find((l) => l.startsWith('AER licence list')),
    ).toBe('AER licence list: 2 asked, 0 found, 1 with no point in Alberta, 1 not in the list');
  });

  it('skips the rig steps before the rigs migration', async () => {
    petroleum.schemaVersion.mockResolvedValue(RIGS_SCHEMA_VERSION - 1);
    const fetchImpl = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response('missing', { status: 404 })),
    );
    await refreshAerLists(env, open, fetchImpl);
    expect(petroleum.aerArchiveDaysKept).not.toHaveBeenCalled();
    expect(petroleum.aerLicencesToLocate).not.toHaveBeenCalled();
  });
});

// What each rig is drilling for (F-283): the licence's terminating zone from the AER's ST1
// archives. Made-up lists in the ST1 layout only.

function at(...cells: [number, string][]): string {
  let line = '';
  for (const [column, text] of cells) line = line.padEnd(column) + text;
  return line;
}

/** A made-up daily licence list of one licence. */
function st1(date: string, licence: string, zone: string): string {
  return [
    at([40, 'ALBERTA ENERGY REGULATOR']),
    at([35, 'WELL LICENCES ISSUED  DAILY LIST']),
    `    DATE:  ${date}`,
    '    ' + '-'.repeat(92),
    at([4, 'WELL NAME'], [28, 'LICENCE NUMBER']),
    '    ' + '-'.repeat(92),
    '',
    at([4, 'EXAMPLE HZ TESTVILLE 1-2-3-4'], [41, licence], [51, 'ALBERTA CROWN'], [72, '700.1M']),
    at(
      [4, '100/01-02-003-04W5/00'],
      [27, 'S  120.5M  W  80.0M'],
      [51, 'RED DEER'],
      [72, '2500.0M'],
    ),
    at([4, 'DEV (NC)'], [41, 'TESTFIELD'], [72, zone]),
    at([4, 'HORIZONTAL'], [41, 'NEW'], [51, 'PRODUCTION'], [72, 'CRUDE OIL']),
    at([4, 'EXAMPLE ENERGY LTD.'], [72, '10-12-095-05W4']),
    '',
    '    -------------------- END OF WELL LICENCES DAILY LIST  -------------------- ',
  ].join('\n');
}

const zipBytes = (files: { name: string; body: string }[]) => zipOf(files);
/** A year's file: a zip of monthly zips, as the AER makes them. */
function yearZip(months: { name: string; files: { name: string; body: string }[] }[]) {
  return zipOfBytes(months.map((m) => ({ name: m.name, bytes: zipBytes(m.files) })));
}

describe('the licence archives (F-283)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('are this year’s months before this one, newest first, then each year back to 2017', () => {
    const urls = licenceArchiveUrls(new Date('2026-03-10T18:00:00Z'));
    expect(urls.slice(0, 3)).toEqual([
      {
        url: 'https://static.aer.ca/prd/data/well-lic/dwll2026-02.zip',
        year: 2026,
        monthly: true,
      },
      {
        url: 'https://static.aer.ca/prd/data/well-lic/dwll2026-01.zip',
        year: 2026,
        monthly: true,
      },
      { url: 'https://static.aer.ca/prd/data/well-lic/dwll2025.zip', year: 2025, monthly: false },
    ]);
    expect(urls.at(-1)?.url).toBe('https://static.aer.ca/prd/data/well-lic/dwll2017.zip');
    expect(licenceDayName('dwll2026-09/WELLS0901.TXT')).toBe('WELLS0901.TXT');
    expect(licenceDayName('dwll2026-09/SPUD0901.txt')).toBeNull();
  });

  it('opens the zips inside a year’s file', async () => {
    const year = yearZip([
      { name: 'dwll2025-01.zip', files: [{ name: 'WELLS0102.TXT', body: 'one' }] },
      { name: 'dwll2025-02.zip', files: [{ name: 'WELLS0203.TXT', body: 'two' }] },
    ]);
    const got = await fetchZipEntries('https://x.test/y.zip', () =>
      Promise.resolve(new Response(year, { status: 200 })),
    );
    expect(got.kind === 'ok' ? got.entries.map((e) => e.name) : got).toEqual([
      'WELLS0102.TXT',
      'WELLS0203.TXT',
    ]);
  });

  it('takes each licence’s zone from its newest list, stops once all are found, and counts a month not posted as read', async () => {
    const asked: string[] = [];
    const answers: Record<string, () => Response> = {
      // February not posted yet; January has an amendment of an older licence.
      'https://static.aer.ca/prd/data/well-lic/dwll2026-01.zip': () =>
        new Response(
          zipBytes([
            { name: 'WELLS0115.TXT', body: st1('15 January 2026', '0500001', 'MONTNEY FM') },
          ]),
          { status: 200 },
        ),
      'https://static.aer.ca/prd/data/well-lic/dwll2025.zip': () =>
        new Response(
          yearZip([
            {
              name: 'dwll2025-06.zip',
              files: [
                { name: 'WELLS0602.TXT', body: st1('2 June 2025', '0500001', 'DOIG FM') },
                { name: 'WELLS0603.TXT', body: st1('3 June 2025', '0500002', 'CARDIUM FM') },
              ],
            },
          ]),
          { status: 200 },
        ),
    };
    const fetchImpl = vi.fn<typeof fetch>((input) => {
      const url = urlOf(input);
      asked.push(url);
      return Promise.resolve(answers[url]?.() ?? new Response('missing', { status: 404 }));
    });
    const result = await readLicenceTargets(
      new Set(['0500001', '0500002']),
      fetchImpl,
      new Date('2026-03-10T18:00:00Z'),
    );
    expect(result.found).toEqual(
      expect.arrayContaining([
        { licenceNumber: '0500001', terminatingZone: 'MONTNEY FM', listDate: '2026-01-15' },
        { licenceNumber: '0500002', terminatingZone: 'CARDIUM FM', listDate: '2025-06-03' },
      ]),
    );
    // Both found by 2025: 2024 and earlier are never asked for.
    expect(asked).not.toContain('https://static.aer.ca/prd/data/well-lic/dwll2024.zip');
    expect(result.whole).toBe(true);
  });

  // F-379-3: a day's list that cannot be read whole gives nothing; an older day read whole still
  // counts (the owner, 2026-12-03). A licence not found is asked again in a week, as before.
  it('takes no target from a day not read whole, and names each such day', async () => {
    const answers: Record<string, () => Response> = {
      'https://static.aer.ca/prd/data/well-lic/dwll2026-01.zip': () =>
        new Response(
          zipBytes([
            // A newer day that cannot be read at all, and one with a record that cannot be read.
            { name: 'WELLS0120.TXT', body: 'ALBERTA ENERGY REGULATOR' },
            { name: 'WELLS0115.TXT', body: st1('15 January 2026', '05X0001', 'MONTNEY FM') },
            { name: 'WELLS0116.TXT', body: st1('16 January 2026', '0500003', 'DUVERNAY FM') },
          ]),
          { status: 200 },
        ),
      'https://static.aer.ca/prd/data/well-lic/dwll2025.zip': () =>
        new Response(
          yearZip([
            {
              name: 'dwll2025-06.zip',
              files: [{ name: 'WELLS0602.TXT', body: st1('2 June 2025', '0500001', 'DOIG FM') }],
            },
          ]),
          { status: 200 },
        ),
    };
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const result = await readLicenceTargets(
      new Set(['0500001', '0500002', '0500003']),
      // Every other archive is there, and empty.
      (input) =>
        Promise.resolve(answers[urlOf(input)]?.() ?? new Response(zipBytes([]), { status: 200 })),
      new Date('2026-02-10T18:00:00Z'),
    );
    // The older day read whole counts; the newer unreadable day does not hide it.
    expect(result.found).toEqual(
      expect.arrayContaining([
        { licenceNumber: '0500001', terminatingZone: 'DOIG FM', listDate: '2025-06-02' },
        { licenceNumber: '0500003', terminatingZone: 'DUVERNAY FM', listDate: '2026-01-16' },
      ]),
    );
    expect(result.found).toHaveLength(2);
    // Every archive was fetched: the licence not found is stored as not found, asked again in a
    // week, so a day not read whole never sends the job through every archive on every run.
    expect(result.whole).toBe(true);
    expect(result.notWhole).toEqual([
      { archive: 'dwll2026-01.zip', day: 'WELLS0120.TXT', refused: [], why: 'no date' },
      {
        archive: 'dwll2026-01.zip',
        day: 'WELLS0115.TXT',
        refused: [{ line: expect.any(Number) as number, reason: 'licence' }],
        why: null,
      },
    ]);
  });

  it('says it did not read every archive when a year cannot be fetched', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const result = await readLicenceTargets(
      new Set(['0599999']),
      () => Promise.resolve(new Response('missing', { status: 404 })),
      new Date('2026-03-10T18:00:00Z'),
    );
    // The months not posted are fine; the years that 404 are failures.
    expect(result).toMatchObject({ found: [], whole: false, failed: 2025 - 2017 + 1 });
  });

  // Last year's file by Alberta's day, not by UTC's, which is a year ahead for the last hours of 31
  // December there (F-564).
  it.each([
    ['2027-01-01T00:30:00Z', 2025],
    ['2027-01-01T12:00:00Z', 2026],
  ])(
    'runs in the job only for licences with no target, marking the rest only after every archive, at %s',
    async (now, archiveYear) => {
      vi.useFakeTimers({ now: new Date(now), toFake: ['Date'] });
      const env = {
        ...ENV,
        PETROLEUM_DATABASE_URL: 'postgresql://petro_api:x@db.example.test/postgres',
      };
      const petroleum = fakePetroleum();
      petroleum.schemaVersion.mockResolvedValue(RIG_TARGETS_SCHEMA_VERSION);
      petroleum.aerTargetsToFind.mockResolvedValue(['0500002']);
      for (const level of ['log', 'warn', 'error'] as const) {
        vi.spyOn(console, level).mockImplementation(() => undefined);
      }
      const fetchImpl = vi.fn<typeof fetch>((input) =>
        Promise.resolve(
          urlOf(input).endsWith(`/dwll${String(archiveYear)}.zip`)
            ? new Response(
                yearZip([
                  {
                    name: 'dwll-06.zip',
                    files: [
                      { name: 'WELLS0603.TXT', body: st1('3 June 2025', '0500002', 'VIKING FM') },
                    ],
                  },
                ]),
                { status: 200 },
              )
            : new Response('missing', { status: 404 }),
        ),
      );
      await refreshAerLists(env, () => petroleum, fetchImpl);
      // The year asked for first: a later one answered 404 would go unseen.
      const years = fetchImpl.mock.calls.flatMap(([input]) =>
        [...urlOf(input).matchAll(/\/dwll(\d{4})\.zip$/g)].map((m) => Number(m[1])),
      );
      expect(years[0]).toBe(archiveYear);
      expect(petroleum.aerStoreTargets).toHaveBeenCalledWith(
        [{ licenceNumber: '0500002', terminatingZone: 'VIKING FM', listDate: '2025-06-03' }],
        [],
      );
    },
  );
});
