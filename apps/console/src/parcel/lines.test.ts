import { expect, it } from 'vitest';

import type { NearPipe } from '../api/pipelines';
import { madeUpPipes } from '../test/around';
import { madeUpParcel } from '../test/landSales';
import { boxOf } from './ground';
import { lineAway, linesNear, lineSays } from './lines';

const parcel = madeUpParcel(5, '2027-01-13', 'NORTHERN', '256.0000');
const box = boxOf(parcel);
if (!box) throw new Error('no shape');
const [made] = madeUpPipes().lines;
if (!made) throw new Error('no line');
/** One running north, `off` degrees east of the parcel. */
const pipe = (id: number, off: number, extra: Partial<NearPipe> = {}): NearPipe => ({
  ...made,
  id,
  substance: 'Natural Gas',
  parts: [
    [
      [box.east + off, box.south - 0.1],
      [box.east + off, box.north + 0.1],
    ],
  ],
  ...extra,
});
const near = (...lines: NearPipe[]) => linesNear(parcel, { ...madeUpPipes(), lines })?.rows[0];

it('takes the closest in use, and counts the others within reach', () => {
  const row = near(pipe(1, 0.05), pipe(2, 0.02), pipe(3, 1));
  expect(row).toMatchObject({ name: 'Gas line', inUse: 2, nearest: { pipe: { id: 2 } } });
  expect(row?.nearest?.km).toBeGreaterThan(1);
  expect(row?.nearest?.km).toBeLessThan(1.5);
});

it('leaves out a line not in use, one of fuel gas, and one that carries products to market', () => {
  expect(
    near(
      pipe(1, 0.01, { status: 'Permitted' }),
      pipe(2, 0.01, { status: 'Discontinued' }),
      pipe(3, 0.01, { status: 'unknown' }),
      pipe(4, 0.01, { substance: 'Fuel Gas' }),
      pipe(5, 0.01, { kind: 'products' }),
    ),
  ).toMatchObject({ inUse: 0, nearest: null });
});

it('says a line in a few words, and never one so near as 0 km away', () => {
  expect(lineSays(pipe(1, 0))).toBe('Natural gas, 219 mm');
  expect(lineSays(pipe(1, 0, { substance: null, mm: null }))).toBe('Not stated, size not given');
  expect([0, 0.02, 1.26].map(lineAway)).toEqual(['On it', '0.1 km', '1.3 km']);
});
