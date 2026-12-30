import { describe, expect, it } from 'vitest';

import { parcelValue, royaltyShare, type ValueFigures } from './parcelValue';

// Made-up, round figures. 1,000 bbl/d is 365,000 bbl the first year; half is lost in the second and
// all of it after, so the sums can be done by hand.
const figures: ValueFigures = {
  ...{ price: '100', oil: '1000', fallSecond: '50', fallAfter: '100' },
  ...{ well: '10', running: '20', royalty: '10', landPerWell: '256', road: null },
};

describe('parcelValue', () => {
  it('adds up one well by hand', () => {
    const v = parcelValue(figures, '512');
    expect(v).toMatchObject({
      barrels: '547500',
      sales: '54.75',
      royalty: '5.475',
      running: '10.95',
      left: '28.325',
      wells: '2',
    });
    // C$70 a barrel is kept: 25.55 million at half a year, 12.775 at a year and a half.
    const today = 25.55 / 1.1 ** 0.5 + 12.775 / 1.1 ** 1.5;
    expect(Number(v.today)).toBeCloseTo(today, 5);
    expect(Number(v.oneWell)).toBeCloseTo(today - 10, 5);
    expect(Number(v.most)).toBeCloseTo(2 * (today - 10), 5);
    expect(Number(v.mostPerHectare)).toBeCloseTo((2 * (today - 10) * 1e6) / 512, 0);
    expect(Number(v.paidIn)).toBeCloseTo(10 / 25.55, 5);
  });

  it('is paid in a later year by what is left to pay', () => {
    expect(Number(parcelValue({ ...figures, well: '30' }, '256').paidIn)).toBeCloseTo(
      1 + (30 - 25.55) / 12.775,
      5,
    );
  });

  it('is never paid, and worth less than nothing, when the oil does not cover the well', () => {
    const v = parcelValue({ ...figures, well: '60' }, '256');
    expect(v.paidIn).toBeNull();
    expect(Number(v.most)).toBeLessThan(0);
    const loss = parcelValue({ ...figures, price: '10' }, '256');
    expect(loss.paidIn).toBeNull();
    expect(Number(loss.today)).toBeLessThan(0);
  });

  it('takes the road off once, whatever the wells', () => {
    const without = Number(parcelValue(figures, '512').most);
    expect(Number(parcelValue({ ...figures, road: '3' }, '512').most)).toBeCloseTo(without - 3, 5);
  });

  it('counts twelve years, each less than the one before', () => {
    const level = parcelValue({ ...figures, fallSecond: '0', fallAfter: '0' }, '256');
    expect(level.barrels).toBe(String(365_000 * 12));
  });
});

describe('royaltyShare', () => {
  it('is 5% while the sales have not reached the cost of the well', () => {
    expect(royaltyShare({ ...figures, well: '60' })).toEqual({ pct: '5', after: null });
  });

  it('is the province’s rate on what is sold after it', () => {
    // C$100 a barrel is $628.98 a cubic metre: 21.17% + 0.039% x (628.98 - 409.02) = 29.74844%.
    const share = royaltyShare(figures);
    expect(share?.after).toEqual({ high: '29.74844', low: '29.74844' });
    expect(Number(share?.pct)).toBeCloseTo((10 * 5 + 44.75 * 29.74844) / 54.75, 4);
  });

  it('is lower in the years a well makes little', () => {
    const share = royaltyShare({
      ...figures,
      oil: '100',
      fallSecond: '0',
      fallAfter: '40',
      well: '1',
    });
    expect(Number(share?.after?.low)).toBeLessThan(Number(share?.after?.high));
    expect(Number(share?.after?.low)).toBeGreaterThanOrEqual(5);
  });

  it('has none to give without a price or oil', () => {
    expect(royaltyShare({ ...figures, price: '0' })).toBeNull();
    expect(royaltyShare({ ...figures, oil: '0' })).toBeNull();
  });
});
