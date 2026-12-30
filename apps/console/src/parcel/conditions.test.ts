import { expect, it } from 'vitest';

import type { Condition } from '../api/conditions';
import { madeUpParcel } from '../test/landSales';
import { conditionRows, conditionsLine, coverText, landText, sentence } from './conditions';

const [A, B] = ['51806001', '51806002'];
const parcel = madeUpParcel(5, '2027-01-13', 'NORTHERN', '256.0000', {
  land: `${A} ${B}SW ${B}SE`,
  restrictions: 'MCK000101 MCK000201 MCK000301',
});
const condition = (code: string, extra: Partial<Condition> = {}): Condition => ({
  code,
  says: 'ALL LAND(S) IS/ARE WITHIN A MADE-UP HABITAT AREA. NOTHING SHALL OCCUR BETWEEN APRIL 1ST AND MAY 30TH.',
  access: 'SURFACE ACCESS IS SUBJECT TO SPECIFIC RESTRICTIONS',
  ...{ all: false, land: [A], part: [] },
  ...extra,
});
const PARK = {
  says: 'ALL LAND(S) IS/ARE WITHIN A MADE-UP PARK',
  access: 'SURFACE ACCESS IS NOT PERMITTED',
};

it('says how much of the parcel is covered, and a portion as a part', () => {
  expect(coverText(parcel, [A, `${B}SW`, `${B}SE`], [])).toBe('All of it');
  expect(coverText(parcel, [A], [])).toBe('1 of 2 sections');
  expect(coverText(parcel, [A, `${B}SW`], [])).toBe('Part of 2 of 2 sections');
  expect(coverText(parcel, [], [A])).toBe('Part of 1 of 2 sections');
  expect(coverText({ ...parcel, land: A }, [`${A}SW`], [])).toBe('Part of it');
  expect(coverText(parcel, [], [])).toBe('– not given');
});

it('reads a section and its quarters, or its legal subdivisions, as the same land', () => {
  const quarters = ['NE', 'NW', 'SE', 'SW'].map((q) => `${A}${q}`);
  const whole = { ...parcel, land: A };
  expect(coverText(whole, quarters, [])).toBe('All of it');
  expect(coverText({ ...parcel, land: quarters.join(' ') }, [A], [])).toBe('All of it');
  expect(
    coverText(
      { ...parcel, land: `${A}SW` },
      ['03', '04', '05', '06'].map((n) => A + n),
      [],
    ),
  ).toBe('All of it');
  expect(coverText({ ...parcel, land: `${A} ${B}` }, quarters, [])).toBe('1 of 2 sections');
  expect(coverText(whole, quarters.slice(1), [])).toBe('Part of it');
  // The land is all there, but the notice says a portion of one.
  expect(coverText(whole, quarters.slice(1), quarters.slice(0, 1))).toBe('Part of it');
});

it('puts those that say the same in one row, the hardest first', () => {
  const rows = conditionRows(parcel, [
    condition('MCK000101'),
    condition('MCK000201', { land: [`${B}SW`, `${B}SE`] }),
    condition('MCK000301', PARK),
    condition('MCK000401', { says: null, access: null, land: [] }),
  ]);
  expect(rows).toMatchObject([
    { name: 'Made-up park', more: null, means: 'No surface access', covers: '1 of 2 sections' },
    {
      name: 'Made-up habitat area',
      more: 'Nothing shall occur between April 1st and May 30th.',
      means: 'Access with limits',
      codes: ['MCK000101', 'MCK000201'],
      covers: 'All of it',
    },
    { name: null, means: '– not given', covers: '– not given', codes: ['MCK000401'] },
  ]);
});

it('says them in one line, and never a line on the surface it does not know as another', () => {
  expect(conditionsLine({ ...parcel, restrictions: null }, null)).toBe('None listed');
  // Not loaded yet: the codes.
  expect(conditionsLine(parcel, null)).toBe('MCK000101 MCK000201 MCK000301');
  expect(conditionsLine(parcel, [condition('MCK000101')])).toBe('Access with limits: 1 condition');
  expect(conditionsLine(parcel, [condition('MCK000101'), condition('MCK000301', PARK)])).toBe(
    'No surface access on 1 of 2 sections',
  );
  const other = condition('MCK000101', { access: 'SURFACE ACCESS IS SOMETHING NEW' });
  expect(conditionRows(parcel, [other])[0]?.means).toBe('Surface access is something new');
  expect(conditionsLine(parcel, [other])).toBe('1 condition');
});

it('keeps an address, a regulator’s letters and words already in small letters', () => {
  expect(sentence('SEE LETTER 2099-01 AT https://example.test/IL-1 OF THE (AER) IN ALBERTA')).toBe(
    'See letter 2099-01 at https://example.test/IL-1 of the (AER) in Alberta',
  );
  expect(sentence('Contact the Example Office.')).toBe('Contact the Example Office.');
  expect(landText(condition('MCK000101', { land: [A], part: [`${B}SW`] }))).toBe(
    '1-60-18-W5, part of SW-2-60-18-W5',
  );
});
