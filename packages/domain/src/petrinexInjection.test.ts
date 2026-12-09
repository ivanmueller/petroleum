import { describe, expect, it } from 'vitest';

import { PetrinexRecordError } from './petrinex';
import {
  PETRINEX_PRODUCT_UNITS,
  petrinexInjectionMonth,
  petrinexQuantity,
} from './petrinexInjection';

// Made-up lines in the shape of Petrinex's public Conventional Volumetric Data file (F-518).
const HEADER =
  'ProductionMonth,OperatorBAID,OperatorName,ReportingFacilityID,SubmissionDate,ActivityID,ProductID,FromToID,FromToIDProvinceState,FromToIDType,FromToIDIdentifier,Volume,Energy,Hours,CCICode,ProrationProduct,ProrationFactor,Heat';
const row = ({
  month = '2026-08',
  facility = 'ABIF0000001',
  activity = 'INJ',
  product = 'WATER',
  type = 'WI',
  id = '100112303027W402',
  volume = '10.5',
  energy = '',
  hours = '700',
  cci = '',
}: Partial<Record<string, string>> = {}) =>
  `${month},0001,"EXAMPLE ENERGY, LTD.",${facility},2026-10-20,${activity},${product},AB${type}${id},AB,${type},${id},${volume},${energy},${hours},${cci},,,`;
const WELL = '100112303027W402';
const UWI = '00/11-23-030-27W4/2';
const read = (...rows: string[]) => petrinexInjectionMonth([HEADER, ...rows], '2026-08');

describe('petrinexInjectionMonth', () => {
  it('keeps every injection line of a well with every column as given', () => {
    const r = read(row({ cci: 'Y' }), row({ activity: 'PROD', product: 'OIL' }));
    expect(r.lines).toHaveLength(1);
    const [l] = r.lines;
    expect(l).toMatchObject({
      line: 2,
      index: 1,
      month: '2026-08',
      identifier: WELL,
      uwi: UWI,
      product: 'WATER',
      unit: 'm3',
      unitWhy: null,
      volume: { thousandths: 10500, why: null },
      energy: { thousandths: null, why: 'blank' },
      hours: 700,
      hoursWhy: null,
    });
    expect(l?.fields).toMatchObject({
      OperatorName: 'EXAMPLE ENERGY, LTD.',
      ReportingFacilityID: 'ABIF0000001',
      SubmissionDate: '2026-10-20',
      CCICode: 'Y',
      ProrationFactor: '',
    });
    expect(Object.keys(l?.fields ?? {})).toEqual(HEADER.split(','));
    expect(r.counts).toMatchObject({ records: 2, kept: 1, otherTypes: 0 });
  });

  it('gives each unit from the Learning Aid, none for STEAM, none for a code it does not list', () => {
    const r = read(
      row({ product: 'GAS' }),
      row({ product: 'SUL' }),
      row({ product: 'STEAM' }),
      row({ product: 'XYZ1' }),
      row({ product: ' WATER' }),
    );
    expect(r.lines.map((l) => [l.product, l.unit, l.unitWhy])).toEqual([
      ['GAS', 'e3m3', null],
      ['SUL', 'tonnes', null],
      ['STEAM', null, 'none_given'],
      ['XYZ1', null, 'not_listed'],
      [' WATER', null, 'not_listed'],
    ]);
    expect(r.counts.units).toEqual({ m3: 0, e3m3: 1, tonnes: 1, none_given: 1, not_listed: 2 });
  });

  it('never makes a quantity zero: blank, withheld and unreadable are null with why', () => {
    const r = read(
      row({ volume: '', hours: '' }),
      row({ volume: '***', hours: '***' }),
      row({ volume: '1.2345', energy: '1 5', hours: '745' }),
      row({ volume: '-3.5', energy: '0', hours: '7.5' }),
    );
    expect(r.lines.map((l) => [l.volume, l.energy, l.hours, l.hoursWhy])).toEqual([
      [{ thousandths: null, why: 'blank' }, { thousandths: null, why: 'blank' }, null, 'blank'],
      [
        { thousandths: null, why: 'withheld' },
        { thousandths: null, why: 'blank' },
        null,
        'withheld',
      ],
      [
        { thousandths: null, why: 'not_a_number' },
        { thousandths: null, why: 'not_a_number' },
        null,
        'not_a_number',
      ],
      [{ thousandths: -3500, why: null }, { thousandths: 0, why: null }, null, 'not_a_number'],
    ]);
    expect(r.counts.volumeMissing).toEqual({ blank: 1, withheld: 1, not_a_number: 1 });
    expect(r.counts.hoursMissing).toEqual({ blank: 1, withheld: 1, not_a_number: 2 });
  });

  it('reads quantities exactly, up to 13 digits with 3 decimals', () => {
    expect(petrinexQuantity('9999999999.999')).toEqual({ thousandths: 9999999999999, why: null });
    expect(petrinexQuantity('12.')).toEqual({ thousandths: null, why: 'not_a_number' });
    expect(petrinexQuantity(' 12')).toEqual({ thousandths: null, why: 'not_a_number' });
    expect(petrinexQuantity('-0')).toEqual({ thousandths: 0, why: null });
  });

  it('names a well only from an identifier exactly in Petrinex’s form, keeping the identifier', () => {
    const r = read(
      row({ id: '***' }),
      row({ id: '' }),
      row({ id: '100112303027w402' }),
      row({ id: ` ${WELL}` }),
      row({ id: 'ABWI123' }),
    );
    expect(r.lines.map((l) => [l.identifier, l.uwi])).toEqual([
      ['***', null],
      ['', null],
      ['100112303027w402', null],
      [` ${WELL}`, null],
      ['ABWI123', null],
    ]);
    expect(r.counts.withoutUwi).toBe(5);
  });

  it('passes over a facility’s injection and a proration line, and counts them', () => {
    const r = read(
      row({ type: 'IF', id: '0000002' }),
      '2026-08,0001,"EXAMPLE ENERGY, LTD.",ABBT0000001,2026-10-20,,,,,,,,,,,OIL,0.98765,',
      row(),
    );
    expect(r.lines.map((l) => l.index)).toEqual([3]);
    expect(r.counts).toMatchObject({ records: 3, kept: 1, otherTypes: 1 });
  });

  it('lists lines sharing a well, month, product and facility, merging and dropping nothing', () => {
    const r = read(
      row({ volume: '1' }),
      row({ volume: '2' }),
      row({ volume: '3', facility: 'ABIF0000009' }),
      row({ volume: '4', product: 'GAS' }),
      row({ volume: '5' }),
      // A withheld identifier or a blank facility says nothing of the well (F-518-D1-01, D1-03).
      row({ id: '***' }),
      row({ id: '***' }),
      row({ facility: '' }),
      row({ facility: '' }),
    );
    expect(r.lines).toHaveLength(9);
    expect(r.shared).toEqual([
      { uwi: UWI, month: '2026-08', product: 'WATER', facility: 'ABIF0000001', indexes: [1, 2, 5] },
    ]);
  });

  it('refuses the file by line and fixed words, never a value', () => {
    const marker = '7MARKER';
    const cases: [string[], string][] = [
      [[row(), `${row()},${marker}`], "Line 3: a record without its header's fields."],
      [[row({ activity: '', id: marker })], 'Line 2: a record without its activity.'],
      [
        [row({ activity: '', product: '', type: '', id: '', volume: '', hours: '', energy: '5' })],
        'Line 2: a record without its activity.',
      ],
      [[row({ type: '', id: marker })], 'Line 2: an injection line without its type.'],
      [[row(), row({ month: '2026-07', id: marker })], 'Line 3: a record that is not of 2026-08'],
      // A file of another month with no well injection in it is refused too (F-518-D1-02).
      [
        [row({ month: '2026-07', activity: 'PROD', product: 'OIL' })],
        'Line 2: a record that is not of 2026-08',
      ],
    ];
    for (const [rows, message] of cases) {
      let caught: unknown;
      try {
        read(...rows);
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(PetrinexRecordError);
      expect(String(caught)).toContain(message);
      expect(String(caught)).not.toContain(marker);
    }
  });

  it('refuses a file without a column it needs, empty, or with its header alone', () => {
    const without = HEADER.replace(',ReportingFacilityID', '');
    expect(() => petrinexInjectionMonth([without], '2026-08')).toThrow(
      'The file has no column ReportingFacilityID.',
    );
    expect(() => petrinexInjectionMonth([], '2026-08')).toThrow('The file is empty.');
    // F-518-R1-02: a column named twice is refused, never read from one and kept from the other.
    const twice = [`${HEADER},ProductID`, `${row({ product: 'WATER' })},GAS`];
    expect(() => petrinexInjectionMonth(twice, '2026-08')).toThrow(
      'Line 1: a header with a column named twice.',
    );
    expect(() => petrinexInjectionMonth([HEADER, ''], '2026-08')).toThrow(
      'The file has its header and no lines.',
    );
  });

  it('reads a file of the month asked for with no well injection as none', () => {
    const r = read(row({ activity: 'PROD', product: 'OIL' }));
    expect(r.lines).toEqual([]);
    expect(r.counts).toMatchObject({ records: 1, kept: 0 });
  });
});

describe('PETRINEX_PRODUCT_UNITS', () => {
  it('holds the Learning Aid’s 47 codes (October 2026) and their three units, STEAM without', () => {
    const entries = Object.entries(PETRINEX_PRODUCT_UNITS);
    expect(entries).toHaveLength(47);
    expect(new Set(entries.map(([, unit]) => unit))).toEqual(
      new Set(['m3', 'e3m3', 'tonnes', null]),
    );
    expect(entries.filter(([, unit]) => unit === null).map(([code]) => code)).toEqual(['STEAM']);
    expect(entries.filter(([, unit]) => unit === 'e3m3').map(([code]) => code)).toEqual([
      'ACGAS',
      'AIR',
      'CO2',
      'ENTGAS',
      'GAS',
      'N2',
      'O2',
      'SOLV',
    ]);
  });
});
