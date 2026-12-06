// "More for <layer>" and its menu (the board), shared by the Wells and Pipelines rows.

import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { createPortal } from 'react-dom';

/** The menu after Edit the layer, in the board's order; a note for each item not built yet. */
const MENU_ITEMS: readonly [string, string | null][] = [
  ['Rename', 'Renaming a layer is not built yet.'],
  ['Zoom to the layer', 'Zooming to a layer is not built yet.'],
  ['View the data', null],
  ['Duplicate', 'Duplicating a layer is not built yet.'],
  ['Remove', 'Removing a layer is not built yet.'],
];

const MENU_WIDTH = 204;
const MENU_HEIGHT = 6 * 32 + 8;

/**
 * Where the menu opens, on the screen (it is fixed, so the panel's scrolling box cannot cut it):
 * beside the panel at the row, as the board draws it; where that would leave the screen (a phone),
 * under the button, or above it near the bottom.
 */
export function menuPlace(button: HTMLElement): { left: number; top: number } {
  const b = button.getBoundingClientRect();
  const panel = button.closest('.layers-panel')?.getBoundingClientRect() ?? b;
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (panel.right + 8 + MENU_WIDTH <= w - 8)
    return { left: panel.right + 8, top: Math.max(8, Math.min(b.top - 4, h - MENU_HEIGHT - 8)) };
  const left = Math.max(8, Math.min(b.right - MENU_WIDTH, w - MENU_WIDTH - 8));
  const top =
    b.bottom + 4 + MENU_HEIGHT <= h - 8 ? b.bottom + 4 : Math.max(8, b.top - 4 - MENU_HEIGHT);
  return { left, top };
}

/** The items of More for a layer with no editor yet (the board): none is built yet. */
const notBuiltItems = (name: string): readonly [string, string | null][] => [
  ['Edit the layer', `Editing the ${name} layer is not built yet.`],
  ['Rename', 'Renaming a layer is not built yet.'],
  ['Zoom to the layer', 'Zooming to a layer is not built yet.'],
  ['Duplicate', 'Duplicating a layer is not built yet.'],
  ['Remove', 'Removing a layer is not built yet.'],
];

/** "More for <layer>" and its menu (the board). For Wells: Edit the layer, View the data; the rest
 * are not built yet. For Pipelines (F-456-10) and Land sales (F-456-11): the board's items, none
 * built yet. */
export function LayerMenu({
  name = 'Wells',
  opener,
  onEdit,
  onViewData,
  onNotBuilt,
}: {
  name?: 'Wells' | 'Pipelines' | 'Land sales' | 'Formations';
  opener: RefObject<HTMLButtonElement | null>;
  onEdit?: () => void;
  onViewData?: () => void;
  onNotBuilt: (text: string) => void;
}) {
  // One word, so the button's aria-controls names this one element (F-456-11-D1-03).
  const menuId = `${name.toLowerCase().replace(/\s+/g, '-')}-menu`;
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  // Drawn in the map's stage, outside the glass panel: its backdrop filter would hold a fixed
  // menu inside its own scrolling box and cut it off.
  const [host, setHost] = useState<HTMLElement | null>(null);
  const menu = useRef<HTMLDivElement>(null);
  const items = () => [
    ...(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []),
  ];
  useEffect(() => {
    if (!open) return;
    items()[0]?.focus();
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!menu.current?.contains(t) && !opener.current?.contains(t)) setOpen(false);
    };
    // Placed once on opening, so a change of the window's size closes it rather than leave it astray.
    const resized = () => {
      setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    window.addEventListener('resize', resized);
    return () => {
      document.removeEventListener('pointerdown', away);
      window.removeEventListener('resize', resized);
    };
  }, [open, opener]);
  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) opener.current?.focus();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const list = items();
    const at = list.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      close(true);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      list[(at + step + list.length) % list.length]?.focus();
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      (e.key === 'Home' ? list[0] : list.at(-1))?.focus();
    } else if (e.key === 'Tab') {
      // The menu is drawn at the end of the stage; Tab goes back to its button, not past the map.
      e.preventDefault();
      close(true);
    }
  };
  return (
    <div className="layer-menu-anchor">
      <button
        ref={opener}
        type="button"
        className="ib"
        aria-label={`More for ${name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => {
          if (!open && opener.current) {
            setAt(menuPlace(opener.current));
            setHost(opener.current.closest<HTMLElement>('.stage') ?? document.body);
          }
          setOpen((v) => !v);
        }}
      >
        <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
          <circle cx="7" cy="2.5" r="1.3" />
          <circle cx="7" cy="7" r="1.3" />
          <circle cx="7" cy="11.5" r="1.3" />
        </svg>
      </button>
      {open &&
        host &&
        createPortal(
          <div
            id={menuId}
            ref={menu}
            className="layer-menu glass"
            style={at ?? undefined}
            role="menu"
            aria-label={`More for ${name}`}
            onKeyDown={onKeyDown}
          >
            {onEdit && (
              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                onClick={() => {
                  close(false);
                  onEdit();
                }}
              >
                Edit the layer
              </button>
            )}
            {(onEdit
              ? MENU_ITEMS.filter(([, note]) => note !== null || onViewData)
              : notBuiltItems(name)
            ).map(([item, note]) => (
              <button
                key={item}
                type="button"
                role="menuitem"
                tabIndex={-1}
                className={note === null ? undefined : 'quiet'}
                onClick={() => {
                  close(true);
                  if (note === null) onViewData?.();
                  else onNotBuilt(note);
                }}
              >
                {item}
              </button>
            ))}
          </div>,
          host,
        )}
    </div>
  );
}
