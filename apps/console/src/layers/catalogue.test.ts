import { describe, expect, it } from 'vitest';

import { CATALOGUE, findLayers, SEARCH_MAX } from './catalogue';

const names = (q: string) => findLayers(q).map((f) => f.entry.name);

describe('the layers Add a layer offers (F-481-1)', () => {
  it('lists the four layers the console draws first, then the rest, none twice', () => {
    expect(CATALOGUE.slice(0, 4).map((e) => e.key)).toEqual(['forms', 'sales', 'pipes', 'wells']);
    expect(CATALOGUE.slice(4).every((e) => e.key === null)).toBe(true);
    expect(new Set(CATALOGUE.map((e) => e.name)).size).toBe(CATALOGUE.length);
  });

  it('an empty or blank search finds every layer, in order, with no field named', () => {
    for (const q of ['', '   ']) {
      const found = findLayers(q);
      expect(found.map((f) => f.entry)).toEqual(CATALOGUE);
      expect(found.every((f) => f.fieldHits.length === 0)).toBe(true);
    }
  });

  it('finds by name or kind, whatever the case, without naming fields', () => {
    expect(names('PIPE')).toEqual(['Pipelines']);
    expect(names('daily lists')).toEqual(['Drilling rigs', 'Licence transfers', 'Licences issued']);
    expect(findLayers('land').every((f) => f.fieldHits.length === 0)).toBe(true);
  });

  it('finds by a field, and names the fields found', () => {
    const found = findLayers(' operator ');
    expect(found.map((f) => [f.entry.name, f.fieldHits])).toEqual([
      ['Wells', ['Operator']],
      ['Facilities', ['Operator']],
    ]);
  });

  it('finds nothing for words nothing holds, and reads no more than its limit', () => {
    expect(findLayers('no such data')).toEqual([]);
    expect(findLayers('x'.repeat(SEARCH_MAX) + 'wells')).toEqual([]);
    expect(names('w'.repeat(1) + 'ells')).toEqual(['Wells']);
  });
});
