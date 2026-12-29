import { expect, it } from 'vitest';

import { madeUpActivity, madeUpLandSales } from '../test/landSales';
import { newestOfEach } from './Changes';
import { changesNear, type Change } from './nearby';

it('a busy kind leaves room for the newest of the others', () => {
  const [one] = changesNear(madeUpLandSales().parcels, [], madeUpActivity(), '2026-12-01');
  if (!one) throw new Error('no change');
  const line = (kind: Change['kind'], n: number) => ({ ...one, kind, id: `${kind}${String(n)}` });
  const rigs = [1, 2, 3, 4, 5].map((n) => line('rig', n));
  const lines = [...rigs, line('licence', 1), line('result', 1)];
  expect([...newestOfEach(lines, 5)]).toEqual(['rig1', 'licence1', 'result1', 'rig2', 'rig3']);
  expect(newestOfEach(lines, 8).size).toBe(7);
});
