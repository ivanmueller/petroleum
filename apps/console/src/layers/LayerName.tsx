// A layer's name in the column (F-503; the board "The column, names only"): its icon and its name on
// one line, nothing under them. Its date, its "made up" mark and its waiting notes are in the legend
// under the layer and in its editor (the owner, 2026-12-08). A layer that could not be loaded still
// says so here, with a warning sign; one its group's eye hides says so to a screen reader, its name
// drawn quieter by the column.

import type { ReactNode } from 'react';

import { SelectName, type SelPath } from './selection';

export function LayerName({
  path,
  swatch,
  name,
  failed = false,
  groupHidden = false,
}: {
  path: SelPath;
  swatch: ReactNode;
  name: string;
  /** Its data could not be loaded. */
  failed?: boolean;
  /** Its group's eye hides it, its own eye apart (F-495). */
  groupHidden?: boolean;
}) {
  return (
    <SelectName path={path} className="layer-name">
      {/* Every icon in a box of one width, so the names start in one line down the column. */}
      <span className="layer-icon">{swatch}</span>
      <span className="layer-title">{name}</span>
      {/* A space, so a screen reader hears the name and what follows it apart. */}{' '}
      {failed && (
        <span className="layer-problem" title="Could not be loaded">
          <svg
            width="14"
            height="14"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
            aria-hidden="true"
            focusable="false"
          >
            <path d="M8 2 14.5 13.5h-13z" />
            <path d="M8 6.5v3.5M8 11.6v.4" strokeLinecap="round" />
          </svg>
          <span className="visually-hidden">Could not be loaded</span>
        </span>
      )}
      {groupHidden && <span className="visually-hidden">Hidden with its group</span>}
    </SelectName>
  );
}
