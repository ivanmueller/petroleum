import { expect, it } from 'vitest';

import { parseOilPrices } from './prices';

const url = 'https://training.energy.gov.ab.ca/made-up.pdf';
const answer = (light: unknown) => ({
  load: null,
  sources: ['https://example.test/other', url],
  series: [{ key: 'oil_heavy_par', unit: '$/m3', points: [['2026-11', '1.00', 0]] }, light],
});
const light = (points: unknown, unit = '$/m3') => ({ key: 'oil_light_par', unit, points });

it('reads the light oil price of each month, the oldest first, as it is written', () => {
  expect(
    parseOilPrices(
      answer(
        light([
          ['2026-11', '503.1800', 1, '2026-12-01T00:00:00Z'],
          ['2026-10', '471.74', 1],
        ]),
      ),
    ),
  ).toEqual({
    months: [
      { month: '2026-10', price: '471.74', source: url },
      // Kept from an earlier load: the day it was last read, in Alberta.
      { month: '2026-11', price: '503.1800', source: url, keptFrom: '2026-11-30' },
    ],
  });
});

it('says none when no light oil price is loaded', () => {
  expect(parseOilPrices({ load: null, sources: [], series: [] })).toBe('none');
  expect(parseOilPrices(answer(light([])))).toBe('none');
});

it('refuses an answer out of shape whole', () => {
  for (const bad of [
    null,
    {},
    answer(light([['2026-11', '503.18', 1]], '$/bbl')),
    answer(light([['2026-13', '503.18', 1]])),
    answer(light([['2026-11', 503.18, 1]])),
    answer(light([['2026-11', '-3', 1]])),
    answer(light([['2026-11', '503.18', 7]])),
    answer(light(['2026-11'])),
    answer(light([['2026-11', '503.18', 1, null]])),
    answer(light([['2026-11', '503.18', 1, 'made up']])),
  ])
    expect(parseOilPrices(bad)).toBeNull();
});
