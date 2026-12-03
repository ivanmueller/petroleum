import { describe, expect, it } from 'vitest';

import {
  AER_LICENCE_LIST_HEADER,
  aerLicenceListRefusedText,
  csvFields,
  isAerLicenceListHeader,
  readAerLicenceListLine,
} from './aerLicenceList';

// The AER's list of every well licence (F-282), read for the licences rigs are on. Made-up lines
// in the list's layout only.

describe('the list of every licence', () => {
  it('knows its header, with or without a byte order mark', () => {
    const header = AER_LICENCE_LIST_HEADER.join(',');
    expect(isAerLicenceListHeader(header)).toBe(true);
    expect(isAerLicenceListHeader(`${String.fromCharCode(0xfeff)}${header}\r`)).toBe(true);
    expect(isAerLicenceListHeader(header.replace('03.Latitude', 'Latitude'))).toBe(false);
  });

  it('splits quoted fields, commas and doubled quotes included', () => {
    expect(csvFields('a,"b, c","say ""hi""",')).toEqual(['a', 'b, c', 'say "hi"', '']);
    expect(csvFields('a,"never closed')).toBeNull();
  });

  it('reads a licence with its point, as written, never rounded', () => {
    expect(
      readAerLicenceListLine(
        'W 0500001,Example Energy Ltd.(A1XX),53.512346,-116.412345,10-12-055-05W5,280,J,Issued,03 Jan 2026,N,\r',
      ),
    ).toEqual({
      kind: 'row',
      row: {
        licenceNumber: '0500001',
        licensee: 'Example Energy Ltd.(A1XX)',
        latitude: 53.512346,
        longitude: -116.412345,
        surfaceLocation: '10-12-055-05W5',
        status: 'Issued',
      },
    });
  });

  const line = (
    lat: string,
    lon: string,
    place = '10-12-055-05W5',
    company = 'Example Energy Ltd.(A1XX)',
  ) => `W 0500001,${company},${lat},${lon},${place},280,J,Issued,03 Jan 2026,N,`;

  it('has no point for a licence with none given, or outside Alberta (F-379-6-D1-03)', () => {
    expect(readAerLicenceListLine(line('', ''))).toEqual({
      kind: 'unplaced',
      licenceNumber: '0500001',
    });
    expect(readAerLicenceListLine(line('45.1', '-116.4'))).toEqual({
      kind: 'unplaced',
      licenceNumber: '0500001',
    });
    expect(readAerLicenceListLine(line('0', '0', ''))).toEqual({
      kind: 'unplaced',
      licenceNumber: '0500001',
    });
  });

  it('names why it cannot read a line (F-379-6)', () => {
    const refused = (text: string) => readAerLicenceListLine(text);
    expect(refused('W 0500001,too,few')).toEqual({ kind: 'refused', reason: 'columns' });
    expect(refused(line('53.5', '-116.4', '10-12-055-05W5', '"Example Ltd.(A1XX)"(A2XX)'))).toEqual(
      {
        kind: 'refused',
        reason: 'columns',
      },
    );
    expect(refused(line('53.5', '-116.4', '10-12-055-05W5', 'Example "Ltd.(A1XX)'))).toEqual({
      kind: 'refused',
      reason: 'columns',
    });
    expect(refused(line('53.5', '-116.4').replace('W 0500001', 'X 1'))).toEqual({
      kind: 'refused',
      reason: 'licence',
    });
    for (const [lat, lon] of [
      ['53.5123456', '-116.4'],
      ['53,5', '-116.4'],
      ['5e1', '-116.4'],
      ['53.5', 'x'],
    ]) {
      expect(refused(line(lat ?? '', lon ?? '')), `${String(lat)} ${String(lon)}`).toEqual({
        kind: 'refused',
        reason: lat === '53,5' ? 'columns' : 'point',
      });
    }
    expect(refused(line('53.5', '-116.4', '99-12-055-05W5'))).toEqual({
      kind: 'refused',
      reason: 'location',
    });
  });

  it("refuses a licence in another of the list's forms that cannot be read (F-379-6-D1-02)", () => {
    const other = (text: string) => text.replace('W 0500001', 'W 0500001A');
    expect(readAerLicenceListLine(other(line('x', '-116.4')))).toEqual({
      kind: 'refused',
      reason: 'point',
    });
    expect(readAerLicenceListLine(other(line('53.5', '-116.4', '99-12-055-05W5')))).toEqual({
      kind: 'refused',
      reason: 'location',
    });
  });

  it("passes over a licence in another of the list's forms, read whole", () => {
    for (const number of ['W 0500001A', 'WB0002835', 'W 05000011']) {
      expect(readAerLicenceListLine(line('53.5', '-116.4').replace('W 0500001', number))).toEqual({
        kind: 'other',
      });
    }
  });

  it('leaves a licensee or status longer than its column unknown, never cut', () => {
    const long = readAerLicenceListLine(line('53.5', '-116.4', '10-12-055-05W5', 'x'.repeat(201)));
    expect(long).toMatchObject({ kind: 'row', row: { licensee: null, status: 'Issued' } });
  });

  it('names at most twenty lines, and nothing of a line', () => {
    const refused = Array.from({ length: 22 }, (_, i) => ({
      line: i + 2,
      reason: 'point' as const,
    }));
    const text = aerLicenceListRefusedText(refused);
    expect(text).toMatch(/^22 line\(s\) cannot be read \(point: 22\): line 2 \(point\); /);
    expect(text).toMatch(/line 21 \(point\), and 2 more$/);
  });
});
