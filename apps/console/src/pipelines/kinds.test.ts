import { describe, expect, it } from 'vitest';

import { statusText } from './LayerParts';

import {
  diameterOf,
  isPipelineKind,
  kindOf,
  PIPELINE_KINDS,
  sizeClassOf,
  sizeText,
  statusClassOf,
  STATUS_LOOK,
} from './kinds';

describe('what a pipeline is drawn by (F-515)', () => {
  it('eight kinds: the old map’s seven groups, then Not stated', () => {
    expect(PIPELINE_KINDS.map((k) => k.key)).toEqual([
      'gas',
      'sour_gas',
      'effluent',
      'crude',
      'products',
      'water',
      'other',
      'none',
    ]);
    expect(isPipelineKind('none')).toBe(true);
    expect(isPipelineKind('nothing')).toBe(false);
  });

  it('a missing or blank substance is Not stated; a word outside the groups is Other (rule 6)', () => {
    expect(kindOf(null)).toBe('none');
    expect(kindOf('')).toBe('none');
    expect(kindOf('  ')).toBe('none');
    expect(kindOf('Nitrogen')).toBe('other');
    expect(kindOf('Natural Gas')).toBe('gas');
    expect(kindOf('Sour Natural Gas')).toBe('sour_gas');
    expect(kindOf('Condensate')).toBe('products');
    expect(kindOf('Fresh Water')).toBe('water');
  });

  it('a status is one of the five only as the file words them; anything else is not given', () => {
    for (const s of ['Operating', 'Permitted', 'Discontinued', 'Abandoned', 'Removed'])
      expect(statusClassOf(s)).toBe(s);
    expect(statusClassOf(null)).toBe('unknown');
    expect(statusClassOf('operating')).toBe('unknown');
    expect(statusClassOf('Shut In')).toBe('unknown');
    // Drawn dotted, never as an abandoned line.
    expect(STATUS_LOOK.unknown).toEqual({
      strength: 0.5,
      dash: 'dotted',
      name: 'Status not given, dotted',
    });
    expect(STATUS_LOOK.Abandoned.dash).toBe('solid');
  });

  it('a size not given is the thinnest class, and the panel says so', () => {
    expect(diameterOf(0)).toBeNull();
    expect(diameterOf(-1)).toBeNull();
    expect(diameterOf(Number.NaN)).toBeNull();
    expect(diameterOf(null)).toBeNull();
    expect(diameterOf(60.3)).toBe(60.3);
    expect([508, 219.1, 114.3, 114.2, null].map(sizeClassOf)).toEqual([0, 1, 2, 3, 3]);
    expect(sizeText(null)).toBe('Size not given');
    expect(sizeText(323.9)).toBe('323.9 mm (12-inch)');
    expect(sizeText(73)).toBe('73 mm (2½-inch)');
    expect(sizeText(300)).toBe('300 mm');
  });

  it('the panel gives a status as the legend classes it, with the file’s own word (F-515-1-R1-01)', () => {
    expect(statusText('Operating')).toBe('Operating');
    expect(statusText(null)).toBe('Status not given');
    expect(statusText('  ')).toBe('Status not given');
    expect(statusText('Shut In')).toBe('Status not given (the file says “Shut In”)');
  });
});
