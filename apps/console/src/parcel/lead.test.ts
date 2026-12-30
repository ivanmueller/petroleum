import { expect, it } from 'vitest';

import { leadOf } from './lead';

it('sets apart the answer a line opens with, and loses none of its words', () => {
  for (const [lead, rest] of [
    ['C$1.2 million', ' in the middle case'],
    ['C$400.00/ha', ', the middle of 2 parcels sold in 5 years'],
    ['C$90,000', ', from C$70,000 to C$110,000'],
    ['4 of 8 zones offered', ', Sample to Mock'],
    ['1 agreement', ' over it, of 1 company'],
    ['1 producing well', ' within 10 km'],
    ['4.7 km', ' to the nearest gas battery, Mock Battery 2'],
  ] as const)
    expect(leadOf(lead + rest)).toEqual({ lead, stops: false, rest });
});

it('no surface access is what stops a bid', () => {
  expect(leadOf('No surface access on 1 of 4 sections')).toEqual({
    lead: 'No surface access',
    stops: true,
    rest: ' on 1 of 4 sections',
  });
});

it('a line with no answer is all of one weight', () => {
  for (const text of ['…', '– could not be loaded', 'None listed', 'No wells have been loaded yet'])
    expect(leadOf(text)).toEqual({ lead: '', stops: false, rest: text });
});
