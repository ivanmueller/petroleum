import { describe, expect, it } from 'vitest';

import { buildSt37Wells, isCommingledPool, st37FieldPools } from './st37';

// The AER's field and pool list (ST103) and a well's field code (F-256). Made-up names and codes.

const HEADER =
  'Field Name\tProduction Pool Name\tField Code\tProduction Pool Code\tGeological Pool Code\tGeological Pool Name\tConfidential';

describe('st37FieldPools', () => {
  it('reads each field once and each pool once per field', () => {
    const list = st37FieldPools(
      [
        HEADER,
        'EXAMPLE NORTH\tEXAMPLE A\t990001\t728001\t728001\tEXAMPLE A\t',
        'EXAMPLE SOUTH\tEXAMPLE A\t990002\t728001\t728001\tEXAMPLE A\t',
        'EXAMPLE SOUTH\tEXAMPLE B\t990002\t728002\t728002\tEXAMPLE B\t',
        // The same pool again, named the same: read once.
        'EXAMPLE SOUTH\tEXAMPLE  B\t990002\t728002\t\t\t',
        '',
      ].join('\r\n'),
    );
    expect([...list.fields]).toEqual([
      [990001, 'EXAMPLE NORTH'],
      [990002, 'EXAMPLE SOUTH'],
    ]);
    expect(list.pools).toEqual([
      { fieldCode: 990001, poolCode: 728001, name: 'EXAMPLE A' },
      { fieldCode: 990002, poolCode: 728001, name: 'EXAMPLE A' },
      { fieldCode: 990002, poolCode: 728002, name: 'EXAMPLE B' },
    ]);
    expect(list.refused).toEqual([]);
  });

  it('keeps a field whose line names no pool', () => {
    const list = st37FieldPools(
      [
        HEADER,
        'EXAMPLE EAST\t\t990003\t\t\t\t',
        'EXAMPLE EAST\tNot applicable\t990003\t\t\t\t',
        '',
      ].join('\n'),
    );
    expect([...list.fields]).toEqual([[990003, 'EXAMPLE EAST']]);
    expect(list.pools).toEqual([]);
    expect(list.refused).toEqual([]);
  });

  it('refuses every line it cannot read, by its line number and why (F-365-1)', () => {
    const list = st37FieldPools(
      [
        HEADER,
        'EXAMPLE NORTH\tEXAMPLE A\t990001\t728001\t728001\tEXAMPLE A\t',
        // An extra tab inside a name shifts the codes, which still look like codes (D1-01).
        'EXAMPLE NORTH\tEXAMPLE\t123\t456\t789\t728001\tEXAMPLE A\t',
        // A cell short.
        'EXAMPLE NORTH\tEXAMPLE A\t990001\t728001\t728001\tEXAMPLE A',
        // Tabs alone: a record with nothing in it, not a blank line (D1-02).
        '\t\t\t\t\t\t',
        '\tNO FIELD\t\t5\t\t\t',
        'BAD CODE\tX\tabc\t1\t\t\t',
        'Not applicable\tX\t990004\t1\t\t\t',
        // A pool code with no pool name, a pool name with no code, a pool code not a code.
        'EXAMPLE NORTH\t\t990001\t728002\t\t\t',
        'EXAMPLE NORTH\tEXAMPLE C\t990001\t\t\t\t',
        'EXAMPLE NORTH\tEXAMPLE C\t990001\t72800X\t\t\t',
        // A name over 60 characters: never cut.
        `${'L'.repeat(61)}\tEXAMPLE A\t990005\t728001\t\t\t`,
        `EXAMPLE NORTH\t${'L'.repeat(61)}\t990001\t728003\t\t\t`,
        // The field, or a pool of it, named otherwise than before (D1-04).
        'EXAMPLE NORD\tEXAMPLE A\t990001\t728001\t\t\t',
        'EXAMPLE NORTH\tEXAMPLE A AGAIN\t990001\t728001\t\t\t',
        '',
      ].join('\r\n'),
    );
    expect(list.refused).toEqual([
      { line: 3, reason: 'cells' },
      { line: 4, reason: 'cells' },
      { line: 5, reason: 'field' },
      { line: 6, reason: 'field' },
      { line: 7, reason: 'field' },
      { line: 8, reason: 'field' },
      { line: 9, reason: 'pool' },
      { line: 10, reason: 'pool' },
      { line: 11, reason: 'pool' },
      { line: 12, reason: 'long' },
      { line: 13, reason: 'long' },
      { line: 14, reason: 'differs' },
      { line: 15, reason: 'differs' },
    ]);
    expect([...list.fields]).toEqual([[990001, 'EXAMPLE NORTH']]);
    expect(list.pools).toEqual([{ fieldCode: 990001, poolCode: 728001, name: 'EXAMPLE A' }]);
  });

  it('passes over only an empty line; reads a name of 60 characters whole', () => {
    const sixty = 'S'.repeat(60);
    const list = st37FieldPools([HEADER, '', `${sixty}\t${sixty}\t1\t2\t\t\t`, '', ' '].join('\n'));
    expect(list.fields.get(1)).toBe(sixty);
    expect(list.pools).toEqual([{ fieldCode: 1, poolCode: 2, name: sixty }]);
    // A line of a space is a record of one cell, not a blank.
    expect(list.refused).toEqual([{ line: 5, reason: 'cells' }]);
  });

  it('keeps the pools a commingled pool brings together, each once (F-569)', () => {
    const list = st37FieldPools(
      [
        HEADER,
        'EXAMPLE\tCOMMINGLED POOL 001\t1\t800160\t100001\tEXAMPLE  A\t',
        'EXAMPLE\tCOMMINGLED POOL 001\t1\t800160\t100002\tEXAMPLE B\t',
        'EXAMPLE\tCOMMINGLED POOL 001\t1\t800160\t100001\tEXAMPLE A\t',
        // The same pool code in another field is another pool.
        'OTHER\tCOMMINGLED POOL 001\t2\t800160\t100003\tEXAMPLE C\t',
        'EXAMPLE\tTEMP COMMINGLED CODE\t1\t999660\t\t\t',
        // One pool under two names is not commingled.
        'EXAMPLE\tEXAMPLE D\t1\t3\t3\tEXAMPLE D\t',
        'EXAMPLE\tEXAMPLE D\t1\t3\t4\tSAMPLE D\t',
      ].join('\n'),
    );
    expect(list.refused).toEqual([]);
    expect(list.pools).toHaveLength(4);
    expect(list.members).toEqual([
      { fieldCode: 1, poolCode: 800160, name: 'EXAMPLE A' },
      { fieldCode: 1, poolCode: 800160, name: 'EXAMPLE B' },
      { fieldCode: 2, poolCode: 800160, name: 'EXAMPLE C' },
    ]);
  });

  it('refuses a line whose geological pool cannot be read (F-569)', () => {
    const list = st37FieldPools(
      [
        HEADER,
        'EXAMPLE\tCOMMINGLED POOL 001\t1\t800160\t100001\t\t',
        'EXAMPLE\tCOMMINGLED POOL 001\t1\t800160\t\tEXAMPLE A\t',
        'EXAMPLE\tCOMMINGLED POOL 001\t1\t800160\t10000X\tEXAMPLE A\t',
        'EXAMPLE\t\t1\t\t100001\tEXAMPLE A\t',
        `EXAMPLE\tCOMMINGLED POOL 001\t1\t800160\t100001\t${'L'.repeat(61)}\t`,
      ].join('\n'),
    );
    expect(list.refused).toEqual([
      { line: 2, reason: 'member' },
      { line: 3, reason: 'member' },
      { line: 4, reason: 'member' },
      { line: 5, reason: 'member' },
      { line: 6, reason: 'long' },
    ]);
    expect(list.members).toEqual([]);
  });

  it('refuses a commingled pool named with its pools on one line and without on another', () => {
    const named = 'EXAMPLE\tCOMMINGLED POOL 001\t1\t800160\t100001\tCARDIUM A\t';
    const blank = 'EXAMPLE\tCOMMINGLED POOL 001\t1\t800160\t\t\t';
    for (const lines of [
      [named, blank],
      [blank, named],
    ])
      expect(st37FieldPools([HEADER, ...lines].join('\n')).refused).toEqual([
        { line: 3, reason: 'member' },
      ]);
  });

  it('knows a commingled pool by the name the AER gives it (F-569)', () => {
    for (const name of ['COMMINGLED POOL 001', 'Commingled MFP9501', 'TEMP COMMINGLED CODE'])
      expect(isCommingledPool(name)).toBe(true);
    for (const name of ['MFP8524 CARDIUM', 'EXAMPLE A', null])
      expect(isCommingledPool(name)).toBe(false);
  });

  it('refuses a file without its columns', () => {
    expect(() => st37FieldPools('Field Name\tField Code\nX\t1')).toThrow(/no "pool" column/);
  });
});

describe("a well's field code", () => {
  const at = { type: 'Point', coordinates: [-113.6, 53.3] } as const;
  const layers = (fieldCode: unknown) => ({
    surface: [],
    paths: [],
    bottom: [
      {
        type: 'Feature' as const,
        geometry: at,
        properties: { Well_UWI: '00/11-23-030-27W4/2', Well_Licence_Number: '0505993' },
      },
    ],
    strings: [
      {
        type: 'Feature' as const,
        geometry: at,
        properties: {
          Prod_String_UWI: '00/11-23-030-27W4/2',
          Status_Mode: '11',
          Status_Fluid: 'CRUDE OIL',
          Pool_Code: 728001,
          Field_Code: fieldCode,
        },
      },
    ],
  });
  const area = { west: -120, south: 49, east: -110, north: 60 };

  it('comes from the production string its status and pool come from', () => {
    const [well] = buildSt37Wells(layers(990002), area).wells;
    expect(well).toMatchObject({ poolCode: 728001, fieldCode: 990002 });
  });

  it('is left empty when the string has none that can be read', () => {
    expect(buildSt37Wells(layers('KAYBOB'), area).wells[0]?.fieldCode).toBeNull();
    expect(buildSt37Wells(layers(-1), area).wells[0]?.fieldCode).toBeNull();
  });
});
