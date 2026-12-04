import { useState } from 'react';

/**
 * What a selection on the map found, kept for as long as it is chosen (F-440-2-D1-01).
 *
 * The map loads its layers for the area in view, so a narrower or moved map can load an answer
 * that leaves out the thing just clicked. The rule: a selection keeps, for each record it
 * resolved, the latest version the layers gave (F-440-2-R1-02), until the selection is cleared or
 * replaced; a key the layers no longer hold reads that version. With `merge`, a newer answer is
 * merged into what was kept rather than replacing it: a well's legs, where an answer for a
 * smaller area can hold only some of them (F-440-2-R1-01). Nothing is kept beyond the selection
 * (`id` changes with each new one), in memory only.
 */
export function useKept<V>(
  id: string | null,
  keys: readonly string[],
  lookup: (key: string) => V | null | undefined,
  merge?: (kept: V, now: V) => V,
): (key: string) => V | undefined {
  const [kept, setKept] = useState<{ id: string | null; rows: ReadonlyMap<string, V> }>({
    id: null,
    rows: new Map(),
  });
  const rows = kept.id === id ? kept.rows : new Map<string, V>();
  let next: Map<string, V> | null = kept.id === id ? null : new Map();
  for (const key of keys) {
    const now = lookup(key);
    if (now === null || now === undefined) continue;
    const before = rows.get(key);
    const value = before !== undefined && merge ? merge(before, now) : now;
    if (before === undefined || !sameShallow(before, value)) {
      next ??= new Map(rows);
      next.set(key, value);
    }
  }
  // Adjusted during render, as React advises for state that follows a prop.
  if (next !== null) setKept({ id, rows: next });
  const all = next ?? rows;
  return (key) => all.get(key) ?? lookup(key) ?? undefined;
}

/**
 * Whether two versions hold the same: the same thing, or arrays or records whose items are the
 * same things. A lookup can wrap the layer's record in a new object each time it is asked.
 */
function sameShallow(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, i) => Object.is(item, b[i]));
  }
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) return false;
  const left = Object.entries(a);
  const right = b as Record<string, unknown>;
  return (
    left.length === Object.keys(b).length &&
    left.every(([name, value]) => name in right && Object.is(value, right[name]))
  );
}

/** A licence's legs: the newer answer's, then those it left out, by their UWI. */
export function mergeLegs<L extends { uwi: string }>(kept: readonly L[], now: readonly L[]): L[] {
  const seen = new Set(now.map((leg) => leg.uwi));
  return [...now, ...kept.filter((leg) => !seen.has(leg.uwi))];
}
