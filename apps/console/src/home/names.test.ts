import { describe, expect, it } from 'vitest';

import { areaText, companyName, rightsText, zoneText } from './names';

describe('names as a person reads them (F-541-2)', () => {
  it('a company without its capitals and legal ending; initials and mixed case stay', () => {
    expect(companyName('SAMPLE ENERGY LTD.')).toBe('Sample Energy');
    expect(companyName('DEMO OIL AND GAS CORP.')).toBe('Demo Oil and Gas');
    expect(companyName('XYZ RESOURCES INC.')).toBe('XYZ Resources');
    expect(companyName('deMo North Ltd.')).toBe('deMo North');
  });

  it('rights keep every word but the usual short form', () => {
    expect(
      rightsText('PETROLEUM AND NATURAL GAS BELOW THE BASE OF THE DEMO-SAMPLE FM TO BASEMENT'),
    ).toBe('P&NG below the base of the Demo-Sample Fm to basement');
    expect(rightsText('NATURAL GAS IN THE DEMO GRP')).toBe('Natural gas in the Demo Grp');
    expect(rightsText('PETROLEUM IN THE DEMO FM PETROLEUM AND NATURAL GAS BELOW THE DEMO FM')).toBe(
      'Petroleum in the Demo Fm P&NG below the Demo Fm',
    );
  });
});

describe('a parcel’s area and zone (F-542)', () => {
  it('reads the township, range and meridian from the land', () => {
    expect(areaText('00907100')).toBe('71-9 W0');
    expect(areaText('00907100 00907100NE')).toBe('71-9 W0');
    expect(areaText('00907100 01007100')).toBe('71-9 W0 +1');
    expect(areaText('W0 00 000 00 1')).toBeNull();
    expect(areaText('')).toBeNull();
  });
  const PNG = 'PETROLEUM AND NATURAL GAS ';
  it.each([
    ['FROM SURFACE TO BASEMENT', 'All depths'],
    ['FROM SURFACE TO THE BASE OF THE DEMO FM', 'Surface to Demo'],
    ['FROM SURFACE TO THE TOP OF THE DEMO GRP', 'Surface to Demo top'],
    ['BELOW THE BASE OF THE DEMO FM TO BASEMENT', 'Below Demo'],
    [
      'BELOW THE BASE OF THE DEMO FM TO THE BASE OF THE SAMPLE-MOCK LAKE FM',
      'Below Demo to Sample-Mock Lake',
    ],
    ['BELOW THE TOP OF THE DEMO SYSTEM TO BASEMENT', 'Below Demo top'],
    [`FROM SURFACE TO BASEMENT EXCEPTING ${PNG}IN THE DEMO FM`, 'All depths, with exceptions'],
    [
      `BELOW THE BASE OF THE DEMO FM TO BASEMENT EXCEPTING NATURAL GAS IN THE MOCK FM EXCEPTING PETROLEUM IN THE MOCK FM`,
      'Below Demo, with exceptions',
    ],
    [`FROM SURFACE TO BASEMENT ${PNG}BELOW THE BASE OF THE DEMO FM TO BASEMENT`, 'Varies'],
    ['IN THE DEMO FM', 'P&NG in the Demo Fm'],
  ])('%s', (rights, zone) => {
    expect(zoneText(PNG + rights)).toBe(zone);
  });
  it('leaves rights to anything else as they are worded', () => {
    expect(zoneText('NATURAL GAS IN THE DEMO FM')).toBe('Natural gas in the Demo Fm');
  });
});
