import { describe, expect, it } from 'vitest';

import {
  AER_LICENCE_LIST_HEADER,
  compareHoldings,
  holdingsOf,
  LICENCE_REFUSED_NAMED,
  licenceListRequests,
  licenceRefusedText,
  readLicenceHolders,
} from './index';

// Made-up companies and licences, in the lists' own form.
const WELL_HEADER = AER_LICENCE_LIST_HEADER.join(',');
const well = (licence: string, holder: string, status = 'Issued') =>
  `${licence},${holder},52.1,-114.2,04-31-035-10W4,360,J,${status},04 Jan 2020,N,`;
const PIPELINE_HEADER =
  '01.Licence Number,02.Licensee,03.Licence Status,04.Licence Status Date,05.Energy Development Category Type,06.H2S Content,07.Non-Routine Licence (Y or N),08.Non-Routine Status';

describe('the licence lists', () => {
  it('asks for the wells a status at a time, the others whole', () => {
    const requests = licenceListRequests();
    expect(requests.filter((r) => r.kind === 'well')).toHaveLength(6);
    expect(requests[0]?.url).toBe(
      'https://www2.aer.ca/t/Production/views/COM-WellLicenceAllList/WellLicenceAllAB.csv?Licence%20Status=Issued',
    );
    expect(requests.filter((r) => r.kind !== 'well').map((r) => r.status)).toEqual([null, null]);
  });

  it('reads each licence and its holder, names with commas and brackets among them', () => {
    const text = [
      `${String.fromCharCode(0xfeff)}${WELL_HEADER}`,
      well('W 0123456', 'Test Oil Corp.(A9BY)'),
      well('W 0123456A', '"Smith, Test (Trustee)(0ND3)"'),
      well('WB0002835', 'Example Energy Ltd.(0HE9)'),
      '',
      '',
    ].join('\r\n');
    const read = readLicenceHolders(text, 'well', 'Issued');
    expect(read.holders.map((h) => [h.licence, h.baCode, h.name, h.line])).toEqual([
      ['W 0123456', 'A9BY', 'Test Oil Corp.', 2],
      ['W 0123456A', '0ND3', 'Smith, Test (Trustee)', 3],
      ['WB0002835', '0HE9', 'Example Energy Ltd.', 4],
    ]);
    // Empty lines at the very end are the file's ending.
    expect(read.refused).toEqual([]);
  });

  it('names each line it cannot read by its line and reason', () => {
    const text = [
      WELL_HEADER,
      well('W 0000001', 'Test Oil Corp.(A9BY)'),
      well('X 1', 'Test Oil Corp.(A9BY)'),
      well('W 0000002', 'No code here'),
      '',
      'W 0000003,too,few',
      well('W 0000004', '"Test Oil Corp.(A9BY)'),
      // Quotes not where CSV puts them (F-379-4-D1-01): after a closing quote, inside a field.
      well('W 0000005', '"Test Oil Corp.(A9BY)"(ZZ02)'),
      well('W 0000006', 'Test "Oil" Corp.(A9BY)'),
      well('W 0000007', 'Test Oil Corp.(A9BY)', 'Amended'),
      well('W 0000008', 'Test Oil Corp.(A9BY)'),
      // A space after a closing quote at the line's end is not CSV either (F-379-4-R1-02).
      `${well('W 0000009', 'Test Oil Corp.(A9BY)')}"Y" `,
      '',
    ].join('\n');
    const read = readLicenceHolders(text, 'well', 'Issued');
    expect(read.holders.map((h) => [h.licence, h.line])).toEqual([
      ['W 0000001', 2],
      ['W 0000008', 11],
    ]);
    expect(read.refused).toEqual([
      { line: 3, reason: 'licence' },
      { line: 4, reason: 'holder' },
      { line: 5, reason: 'blank' },
      { line: 6, reason: 'columns' },
      { line: 7, reason: 'columns' },
      { line: 8, reason: 'columns' },
      { line: 9, reason: 'columns' },
      { line: 10, reason: 'status' },
      { line: 12, reason: 'columns' },
    ]);
  });

  it('refuses a list with another header', () => {
    expect(() => readLicenceHolders(`${PIPELINE_HEADER}\n`, 'well')).toThrow(/header/);
    const pipes = readLicenceHolders(
      [PIPELINE_HEADER, 'P1,Test Pipelines Ltd.(0144),Issued,20 Feb 2002,PPL,0,N,'].join('\n'),
      'pipeline',
    );
    expect(pipes.holders).toEqual([
      { licence: 'P1', baCode: '0144', name: 'Test Pipelines Ltd.', status: 'Issued', line: 2 },
    ]);
  });

  it('names a licence listed under a second company by both lists and lines', () => {
    const h = (licence: string, baCode: string, line: number) => ({
      licence,
      baCode,
      name: 'x',
      status: 'Issued',
      line,
    });
    const { holdings, twice } = holdingsOf([
      { list: 'well list Issued', holders: [h('W 1', 'AAAA', 2), h('W 2', 'AAAA', 3)] },
      {
        list: 'well list Amended',
        holders: [
          h('W 2', 'BBBB', 2),
          h('W 3', 'CCCC', 3),
          h('W 3', 'CCCC', 4),
          h('W 2', 'AAAA', 5),
        ],
      },
    ]);
    // A repeat under the same company is the same reading.
    expect(twice).toEqual([
      { list: 'well list Amended', line: 2, firstList: 'well list Issued', firstLine: 3 },
    ]);
    expect(holdings.get('W 3')).toBe('CCCC');
  });

  it('names at most twenty, counts the rest, and nothing of a record', () => {
    const refused = Array.from({ length: 22 }, (_, i) => ({
      list: 'facility list',
      line: i + 2,
      reason: 'holder' as const,
    }));
    const text = licenceRefusedText(refused, [
      { list: 'well list Amended', line: 4, firstList: 'well list Issued', firstLine: 9 },
    ]);
    expect(LICENCE_REFUSED_NAMED).toBe(20);
    expect(text).toMatch(
      /^23 licence record\(s\) cannot be read \(holder: 22, another company: 1\): facility list line 2 \(holder\); /,
    );
    expect(text).toContain('facility list line 21 (holder), and 3 more');
    expect(text).not.toContain('line 22');
  });
});

describe('comparing with the holders last known', () => {
  it('finds the licences that changed company, adds new ones and keeps those not listed today', () => {
    const previous = new Map([
      ['W 1', 'AAAA'],
      ['W 2', 'AAAA'],
      ['W 3', 'BBBB'],
    ]);
    const today = new Map([
      ['W 2', 'CCCC'],
      ['W 3', 'BBBB'],
      ['W 4', 'DDDD'],
    ]);
    const { changes, merged, added } = compareHoldings(previous, today);
    expect(changes).toEqual([{ licence: 'W 2', fromBa: 'AAAA', toBa: 'CCCC' }]);
    expect(added).toBe(1);
    // W 1, missing from today's lists, keeps its holder: never a transfer.
    expect([...merged].sort()).toEqual([
      ['W 1', 'AAAA'],
      ['W 2', 'CCCC'],
      ['W 3', 'BBBB'],
      ['W 4', 'DDDD'],
    ]);
  });

  it('records nothing on the first day', () => {
    const { changes, added } = compareHoldings(new Map(), new Map([['W 1', 'AAAA']]));
    expect(changes).toEqual([]);
    expect(added).toBe(1);
  });
});
