import { expect, it } from 'vitest';

import { madeUpPrices } from '../test/around';
import { JAN_13, madeUpParcel } from '../test/landSales';
import type { FirstYear } from './firstYear';
import {
  hectareText,
  millions,
  mostText,
  mostTenths,
  ownOf,
  tenths,
  readFigure,
  startsOf,
  workOut,
  type Typed,
} from './figures';

const parcel = madeUpParcel(5, JAN_13, null, '512.0000');
const duvernay = { ...parcel, zone: 'PETROLEUM AND NATURAL GAS IN THE DUVERNAY FM(D9)' };
const first: FirstYear = {
  ...{ started: false, read: 4, failed: 0, wells: [], middle: 400, low: 300, high: 500 },
  second: { pct: 50.2, of: 3 },
  after: { pct: 24.6, of: 3 },
};
const starts: Typed = {
  ...{ price: '80', oil: '400', fallSecond: '50', fallAfter: '25' },
  ...{ well: '10', running: '10', landPerWell: '256' },
};

it('reads a figure as typed, and refuses what it cannot be', () => {
  expect(readFigure('price', ' 1,250.50 ')).toBe('1250.50');
  expect(readFigure('price', '.5')).toBe('0.5');
  expect(readFigure('running', '0')).toBe('0');
  expect(readFigure('fallAfter', '100')).toBe('100');
  for (const bad of ['', ' ', '-4', '84,5', '1e3', 'abc', '.', '5.', '0', '12345678'])
    expect(readFigure('price', bad), bad).toBeNull();
  expect(readFigure('royalty', '101')).toBeNull();
  expect(readFigure('landPerWell', '0.00')).toBeNull();
});

it('starts from the newest price and the nearby wells, and from the companies’ only for the Duvernay', () => {
  expect(startsOf(parcel, first, madeUpPrices())).toEqual({
    ...{ price: '80.00', oil: '400', fallSecond: '50', fallAfter: '25' },
  });
  expect(startsOf(parcel, null, null)).toEqual({});
  expect(Object.keys(startsOf(duvernay, null, null)).sort()).toEqual([
    'landPerWell',
    'running',
    'well',
  ]);
});

it('works out three cases, by the nearby wells’ own spread', () => {
  const worked = workOut(parcel, first, starts, {});
  expect(worked.missing).toEqual([]);
  expect([worked.oil.low, worked.oil.high].map(Number)).toEqual([300, 500]);
  const [low, middle, high] = [worked.low, worked.middle, worked.high].map((v) => Number(v?.most));
  expect(low).toBeLessThan(middle ?? 0);
  expect(high).toBeGreaterThan(middle ?? 0);
  expect(worked.middle?.wells).toBe('2');
  expect(worked.shown.royalty).toMatch(/^\d+\.\d$/);
  // The spread goes with a figure typed over the middle.
  expect(Number(workOut(parcel, first, starts, { oil: '800' }).oil.low)).toBe(600);
});

it('has the royalty follow the other figures until it is typed', () => {
  const dear = workOut(parcel, first, starts, { price: '120' });
  expect(Number(dear.shown.royalty)).toBeGreaterThan(
    Number(workOut(parcel, first, starts, {}).shown.royalty),
  );
  const typed = workOut(parcel, first, starts, { price: '120', royalty: '12' });
  expect(typed.shown.royalty).toBe('12');
  expect(typed.royalty).toBeNull();
  expect(typed.used?.royalty).toBe('12');
});

it('works nothing out with a figure missing or wrong, and names it', () => {
  const empty = workOut(parcel, first, starts, { well: '' });
  expect(empty).toMatchObject({
    middle: null,
    low: null,
    moves: [],
    missing: ['Cost of one well'],
  });
  expect(empty.oil.middle).toBe('400');
  expect(empty.wrong.size).toBe(0);
  const wrong = workOut(parcel, first, starts, { price: 'abc' });
  expect([...wrong.wrong]).toEqual(['price']);
  expect(workOut(parcel, first, starts, { royalty: '' }).missing).toEqual(['Royalty']);
  // No road is no cost given; a road that is not a number holds the answer.
  expect(workOut(parcel, first, starts, { road: '' }).middle).not.toBeNull();
  expect(workOut(parcel, first, starts, { road: 'x' }).missing).toEqual(['Extra costs']);
  expect(workOut({ ...parcel, hectares: null }, first, starts, {}).middle).toBeNull();
});

it('has a middle alone when no nearby well gives a spread', () => {
  const worked = workOut(parcel, null, starts, {});
  expect(worked.middle).not.toBeNull();
  expect([worked.low, worked.high]).toEqual([null, null]);
});

it.each<Typed>([{}, { royalty: '15' }])(
  'says how much a figure moves the answer, as when it is typed (%o)',
  (own) => {
    const worked = workOut(parcel, first, starts, own);
    const by = (typed: Typed) =>
      Number(workOut(parcel, first, starts, { ...own, ...typed }).middle?.most) -
      Number(worked.middle?.most);
    const [price, oil, well, running] = worked.moves;
    expect(price?.worse).toBeCloseTo(by({ price: '64' }), 4);
    expect(price?.better).toBeCloseTo(by({ price: '96' }), 4);
    expect(oil?.worse).toBeCloseTo(by({ oil: '320' }), 4);
    expect(oil?.better).toBeCloseTo(by({ oil: '480' }), 4);
    expect(well?.worse).toBeCloseTo(by({ well: '12' }), 4);
    expect(well?.better).toBeCloseTo(by({ well: '8' }), 4);
    expect(running?.worse).toBeCloseTo(by({ running: '12' }), 4);
    expect(running?.better).toBeCloseTo(by({ running: '8' }), 4);
  },
);

it('has a typed royalty stay as it is while the figures move', () => {
  const [price, , well] = workOut(parcel, first, starts, { royalty: '15' }).moves;
  expect(price?.better).toBeCloseTo(-(price?.worse ?? 0), 4);
  // A well costs 10: 20% of it for each of the two that fit.
  expect(well?.better).toBeCloseTo(4, 4);
  // Left to follow, the royalty takes part of a better price.
  const [follows] = workOut(parcel, first, starts, {}).moves;
  expect(follows?.better).toBeLessThan(-(follows?.worse ?? 0));
});

it('says money, and nothing for what is not worth paying for', () => {
  expect(millions('1234.56')).toBe('C$1,234.6 million');
  expect(millions('-0.44')).toBe('–C$0.4 million');
  expect(millions('-0.01')).toBe('C$0.0 million');
  const worked = workOut(parcel, first, starts, { well: '90' }).middle;
  if (!worked) throw new Error('worked out');
  expect(mostText(worked)).toBe('Nothing');
  expect(hectareText(worked)).toBe('–');
  expect([tenths(1234.56), tenths(-0.44), tenths(-0.01)]).toEqual(['1,234.6', '–0.4', '0.0']);
  expect([mostTenths(-3), mostTenths(0.04), mostTenths(0.05)]).toEqual([
    'Nothing',
    'Nothing',
    '0.1',
  ]);
});

it('counts a figure as the person’s own only when it differs from the standard one (F-557-7)', () => {
  const standard = { price: '80.00', well: '11.5' };
  expect(ownOf({ price: '80', well: ' ', road: '' }, standard)).toEqual({});
  expect(ownOf({ price: '60 ', royalty: '10' }, standard)).toEqual({ price: '60', royalty: '10' });
  // What is not a number stays, to be put right.
  expect(ownOf({ price: 'x' }, standard)).toEqual({ price: 'x' });
});
