import { useState } from 'react';

/**
 * What a selection on the map found, kept for as long as it is chosen (F-440-2-D1-01).
 *
 * The map loads its layers for the area in view, so a narrower or moved map can load an answer
 * that leaves out the thing just clicked. The rule: a selection keeps each record it resolved
 * until the selection is cleared or replaced. Each key reads the layer's record as it is now; a
 * key the layer no longer holds reads the record it had when last found. Nothing is kept beyond
 * the selection (`id` changes with each new one), in memory only.
 */
export function useKept<V>(
  id: string | null,
  keys: readonly string[],
  lookup: (key: string) => V | null | undefined,
): (key: string) => V | undefined {
  const [kept, setKept] = useState<{ id: string | null; rows: ReadonlyMap<string, V> }>({
    id: null,
    rows: new Map(),
  });
  const rows = kept.id === id ? kept.rows : new Map<string, V>();
  let added: Map<string, V> | null = kept.id === id ? null : new Map();
  for (const key of keys) {
    const now = lookup(key);
    // Kept once, when first found: the record as it is now is always read first.
    if (now !== null && now !== undefined && !rows.has(key)) {
      added ??= new Map(rows);
      added.set(key, now);
    }
  }
  // Adjusted during render, as React advises for state that follows a prop.
  if (added !== null) setKept({ id, rows: added });
  const all = added ?? rows;
  return (key) => lookup(key) ?? all.get(key);
}
