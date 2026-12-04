import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { mergeLegs, useKept } from './keptPick';

/** Made-up records, by key, as a layer holds them for the view it last loaded. */
type Held = ReadonlyMap<string, string>;

function kept(id: string | null, keys: readonly string[], held: Held) {
  return { id, keys, held };
}

// F-440-2-D1-01: a narrower or moved map can load an answer without the record clicked; the
// panel keeps what was clicked while it is chosen.
describe('useKept', () => {
  const render = () =>
    renderHook(
      ({ id, keys, held }: { id: string | null; keys: readonly string[]; held: Held }) =>
        useKept(id, keys, (key) => held.get(key)),
      { initialProps: kept('a', ['k1', 'k2'], new Map([['k1', 'first']])) },
    );

  it('keeps a record clicked after the layer drops it, and takes a newer one', () => {
    const { result, rerender } = render();
    expect(result.current('k1')).toBe('first');
    expect(result.current('k2')).toBeUndefined();
    // The map narrowed: the layer no longer holds k1.
    rerender(kept('a', ['k1', 'k2'], new Map()));
    expect(result.current('k1')).toBe('first');
    // The layer holds a newer k1, and k2 arrives: both are read as they are now.
    rerender(
      kept(
        'a',
        ['k1', 'k2'],
        new Map([
          ['k1', 'newer'],
          ['k2', 'second'],
        ]),
      ),
    );
    expect(result.current('k1')).toBe('newer');
    expect(result.current('k2')).toBe('second');
    // Dropped again: the latest version stays, not the first (F-440-2-R1-02).
    rerender(kept('a', ['k1', 'k2'], new Map()));
    expect(result.current('k1')).toBe('newer');
    expect(result.current('k2')).toBe('second');
  });

  it('keeps nothing of an earlier click, or of keys not asked for', () => {
    const { result, rerender } = render();
    rerender(kept('b', ['k1'], new Map()));
    expect(result.current('k1')).toBeUndefined();
    rerender(kept(null, [], new Map([['k9', 'other']])));
    expect(result.current('k1')).toBeUndefined();
    // Read through, but not kept: k9 was never one of the click's keys.
    expect(result.current('k9')).toBe('other');
    rerender(kept(null, [], new Map()));
    expect(result.current('k9')).toBeUndefined();
  });
});

// F-440-2-R1-01: an answer for a smaller area can hold only some of a licence's legs; the well's
// panel adds them up as all its legs, so none found is ever dropped.
describe('useKept with merged legs', () => {
  interface Leg {
    uwi: string;
    version: number;
  }
  const leg = (uwi: string, version = 1): Leg => ({ uwi, version });

  it('keeps every leg found when a newer answer leaves some out', () => {
    const three = [leg('100/01'), leg('102/01'), leg('103/01')];
    const { result, rerender } = renderHook(
      ({ held }: { held: ReadonlyMap<string, Leg[]> }) =>
        useKept('well', ['L1'], (key) => held.get(key), mergeLegs),
      { initialProps: { held: new Map([['L1', three]]) } },
    );
    expect(result.current('L1')?.map((l) => l.uwi)).toEqual(['100/01', '102/01', '103/01']);
    // The map moved: two legs come, one newer, and the clicked one is left out.
    rerender({ held: new Map([['L1', [leg('102/01', 2), leg('103/01')]]]) });
    const legs = result.current('L1') ?? [];
    expect(legs.map((l) => l.uwi).sort()).toEqual(['100/01', '102/01', '103/01']);
    expect(legs.find((l) => l.uwi === '102/01')?.version).toBe(2);
    // None come: all three stay.
    rerender({ held: new Map() });
    expect(result.current('L1')).toHaveLength(3);
  });
});
