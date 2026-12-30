import { expect, it } from 'vitest';

import { parseConditions } from './conditions';

const one = {
  code: 'MCK000101',
  says: 'ALL LAND(S) IS/ARE WITHIN A MADE-UP AREA.',
  access: null,
  ...{ all: false, land: ['00000000SW'], part: [] },
};
const closed = {
  shape: [
    [
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 0],
      ],
    ],
  ],
  whole: true,
};

it('reads the conditions, and tells none from not loaded', () => {
  expect(parseConditions({ conditions: [one], closed })).toEqual({ conditions: [one], closed });
  expect(parseConditions({ conditions: [], closed: null })).toEqual({
    conditions: [],
    closed: null,
  });
  expect(parseConditions({ conditions: null, closed: null })?.conditions).toBeNull();
});

it.each([
  null,
  {},
  { conditions: [one] },
  { conditions: 'x', closed: null },
  { conditions: [{ ...one, all: 1 }], closed: null },
  { conditions: [{ ...one, says: '' }], closed: null },
  { conditions: [{ ...one, land: [7] }], closed: null },
  { conditions: [one], closed: { ...closed, whole: null } },
  { conditions: [one], closed: { shape: [[[[0, 'x']]]], whole: true } },
])('refuses an answer out of the contract’s shape, whole', (body) => {
  expect(parseConditions(body)).toBeNull();
});
