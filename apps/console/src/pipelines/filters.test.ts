// The Pipelines layer's filters (F-515-2). Made-up lines only.

import { describe, expect, it } from 'vitest';

import {
  passes,
  passesLicensee,
  passesSize,
  passesStatus,
  sameFilters,
  START_FILTERS,
  withStatus,
  type PipelineFilters,
} from './filters';
import type { PipelineLine } from './lines';

const line = (over: Partial<PipelineLine> = {}): PipelineLine => ({
  id: 1,
  line: 'X10001-1',
  parts: [
    [
      [-114, 53],
      [-113.9, 53.1],
    ],
  ],
  status: 'Operating',
  substance: 'Natural Gas',
  licensee: { code: 'X0A1', name: 'Made-up Midstream Ltd.' },
  diameterMm: 219.1,
  ...over,
});
const f = (over: Partial<PipelineFilters> = {}): PipelineFilters => ({ ...START_FILTERS, ...over });

describe('the pipelines’ filters (F-515-2)', () => {
  it('starts with operating lines only, any size, any licensee', () => {
    expect(START_FILTERS).toEqual({ statuses: ['Operating'], minSize: 0, licensee: '' });
    expect(passes(line(), START_FILTERS)).toBe(true);
    expect(passes(line({ status: 'Permitted' }), START_FILTERS)).toBe(false);
  });

  it('a status not given is its own class, shown only when ticked (rule 6)', () => {
    for (const status of [null, '', 'Shut In']) {
      expect(passesStatus(line({ status }), f())).toBe(false);
      expect(passesStatus(line({ status }), f({ statuses: ['unknown'] }))).toBe(true);
    }
    expect(passesStatus(line({ status: 'Abandoned' }), f({ statuses: ['unknown'] }))).toBe(false);
  });

  it('any size passes every line, those with no size included; a floor leaves them out', () => {
    expect(passesSize(line({ diameterMm: null }), f())).toBe(true);
    expect(passesSize(line({ diameterMm: null }), f({ minSize: 114.3 }))).toBe(false);
    expect(passesSize(line({ diameterMm: 0 }), f({ minSize: 114.3 }))).toBe(false);
    expect(passesSize(line({ diameterMm: 114.3 }), f({ minSize: 114.3 }))).toBe(true);
    expect(passesSize(line({ diameterMm: 114.2 }), f({ minSize: 114.3 }))).toBe(false);
    expect(passesSize(line({ diameterMm: 610 }), f({ minSize: 508 }))).toBe(true);
  });

  it('a licensee’s name or code, any case, trimmed; no licensee fails a search', () => {
    expect(passesLicensee(line(), f({ licensee: '  midstream ' }))).toBe(true);
    expect(passesLicensee(line(), f({ licensee: 'x0a' }))).toBe(true);
    expect(passesLicensee(line(), f({ licensee: 'Example' }))).toBe(false);
    expect(passesLicensee(line({ licensee: null }), f({ licensee: 'made' }))).toBe(false);
    expect(passesLicensee(line({ licensee: null }), f({ licensee: '   ' }))).toBe(true);
    expect(
      passesLicensee(line({ licensee: { code: 'X0A1', name: null } }), f({ licensee: 'x0a1' })),
    ).toBe(true);
  });

  it('a status switched keeps the legend’s order, so one set is one setting', () => {
    const a = withStatus(withStatus(['Operating'], 'unknown', true), 'Permitted', true);
    const b = withStatus(withStatus(['Operating'], 'Permitted', true), 'unknown', true);
    expect(a).toEqual(['Operating', 'Permitted', 'unknown']);
    expect(sameFilters(f({ statuses: a }), f({ statuses: b }))).toBe(true);
    expect(withStatus(a, 'Operating', false)).toEqual(['Permitted', 'unknown']);
    expect(sameFilters(f(), f({ licensee: 'x' }))).toBe(false);
    expect(sameFilters(f(), f({ minSize: 508 }))).toBe(false);
  });
});
