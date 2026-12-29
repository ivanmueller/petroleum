import type { ReactNode } from 'react';

import { Shrink, useWholeFocus } from './Whole';

/** How many rows a table shows on the page until all are asked for. */
export const TOP = 10;

/**
 * The rows on show: all of them when it is whole, else the first; the one picked outside the table
 * leads them, whatever its place or the filters (F-549).
 */
export function rowsShown<T>(rows: readonly T[], whole: boolean, lead: T | undefined): T[] {
  const led = lead === undefined ? [...rows] : [lead, ...rows.filter((r) => r !== lead)];
  return whole ? led : led.slice(0, TOP);
}

/**
 * A table on the page with its first rows; asked for the whole of it, it grows from where it stands
 * to fill the page under the search, as the map does (F-547).
 */
export function Rising({
  name,
  more,
  whole,
  onWhole,
  children,
}: {
  name: string;
  /** What opens it; null when every row is on the page already. */
  more: string | null;
  whole: boolean;
  onWhole: (whole: boolean) => void;
  /** `corner`: what stands at the end of its title. */
  children: (corner: ReactNode) => ReactNode;
}) {
  const section = useWholeFocus(whole);
  return (
    <section ref={section} className="home-rankings" aria-label={name}>
      {children(
        whole && (
          <Shrink
            onShrink={() => {
              onWhole(false);
            }}
          />
        ),
      )}
      {more !== null && !whole && (
        <button
          type="button"
          className="home-link home-more"
          onClick={() => {
            onWhole(true);
          }}
        >
          {more}
        </button>
      )}
    </section>
  );
}
