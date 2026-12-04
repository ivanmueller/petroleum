import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useKept } from './keptPick';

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
    rerender(kept('a', ['k1', 'k2'], new Map()));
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
