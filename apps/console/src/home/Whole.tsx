import { useEffect, useRef } from 'react';

import { Icon } from '../frame/icons';
import { HOME_PATHS } from './icons';

/** What fills the page under the search (F-547): the map, a table, or What changed beside the map. */
export type Whole = 'map' | 'table' | 'changes';

/** The button at the corner of what fills the page, which puts the page back. */
export function Shrink({ onShrink }: { onShrink: () => void }) {
  return (
    <button
      type="button"
      className="ib ib-small home-full home-shrink"
      aria-label="Back to the page"
      title="Smaller"
      onClick={onShrink}
    >
      <Icon d={HOME_PATHS.shrink} />
    </button>
  );
}

/** The keyboard goes to the button that takes the place of the one pressed. */
export function useWholeFocus(whole: boolean) {
  const section = useRef<HTMLElement>(null);
  const before = useRef(whole);
  useEffect(() => {
    if (before.current === whole) return;
    before.current = whole;
    section.current
      ?.querySelector<HTMLElement>(whole ? '.home-shrink' : '.home-more')
      ?.focus({ preventScroll: true });
  }, [whole]);
  return section;
}
