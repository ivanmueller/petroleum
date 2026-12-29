import { describe, expect, it } from 'vitest';

import { companyName, rightsText } from './names';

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
