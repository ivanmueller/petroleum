// The layers column's selection (F-502-1; the board "The layer's editor, version 2"): a click on a
// row's name picks it, in blue, and every row under it in a paler blue, as Figma's layers do. It
// does nothing else (the owner, 2026-12-08: a click only selects; the three dots edit). This page's
// memory only: never saved with the workspace, never sent anywhere.

import { createContext, useContext, type KeyboardEvent, type ReactNode } from 'react';

/**
 * Where a row stands in the column, from its layer down: `['wells']`, `['wells', 'status']`,
 * `['wells', 'status', 'suspended']`, `['wells', 'operator', <the operator's value>]`. A value is
 * held here, in the page's memory, and never written into the page as an attribute.
 */
export type SelPath = readonly (string | null)[];

/** How a row is shaded: picked, under the row picked, or neither. */
export type Tone = 'row' | 'inner' | null;

export function toneOf(selected: SelPath | null, path: SelPath): Tone {
  if (!selected || path.length < selected.length) return null;
  for (let i = 0; i < selected.length; i++) if (!Object.is(selected[i], path[i])) return null;
  return path.length === selected.length ? 'row' : 'inner';
}

/** Whether the selection is this row or under it. */
export const within = (selected: SelPath | null, path: SelPath): boolean =>
  selected !== null && toneOf(path, selected) !== null;

export interface ColumnSelection {
  selected: SelPath | null;
  select: (path: SelPath | null) => void;
}

export const SelectionContext = createContext<ColumnSelection | null>(null);

export function useSelection(): ColumnSelection | null {
  return useContext(SelectionContext);
}

/** The class a shaded row takes. */
export const toneClass = (tone: Tone): string =>
  tone === 'row' ? ' selected' : tone === 'inner' ? ' selected-inner' : '';

/**
 * A row's name: a button that picks the row. Escape on the row picked lets it go. Drawn outside the
 * column (no selection given), it is the plain name it was.
 */
export function SelectName({
  path,
  className,
  children,
}: {
  path: SelPath;
  className: string;
  children: ReactNode;
}) {
  const sel = useSelection();
  if (!sel) return <div className={className}>{children}</div>;
  const picked = toneOf(sel.selected, path) === 'row';
  return (
    <button
      type="button"
      className={`${className} select-name`}
      aria-pressed={picked}
      onClick={() => {
        sel.select(path);
      }}
      onKeyDown={(e: KeyboardEvent) => {
        if (e.key === 'Escape' && picked) {
          e.stopPropagation();
          sel.select(null);
        }
      }}
    >
      {children}
    </button>
  );
}
