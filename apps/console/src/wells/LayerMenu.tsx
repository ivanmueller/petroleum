// "More for <layer>" and its menu (the board), shared by every layer's row; and the pop-up menu
// itself, shared with a group's row and the column's plus (F-495).

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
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
/** The tallest menu: a layer's, with its three moves (F-491-2), and the line over Remove (F-551). */
const MENU_HEIGHT = 9 * 32 + 32;

/**
 * Where the menu opens, on the screen (it is fixed, so the column's scrolling box cannot cut it):
 * under its button, its right edge at the button's (the board "Layers as a column", F-491); above
 * the button where there is no room below, and kept on the screen.
 */
export function menuPlace(button: HTMLElement): { left: number; top: number } {
  const b = button.getBoundingClientRect();
  const w = window.innerWidth;
  const h = window.innerHeight;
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

/** One item of a pop-up menu. `keepFocus`: the act moves the focus itself. */
export interface MenuItem {
  name: string;
  act: () => void;
  quiet?: boolean;
  /** It removes something: in red, under a line (F-551). */
  danger?: boolean;
  keepFocus?: boolean;
  /** The menu stays open, its items as now given, the focus on the first (a confirmation, F-495-R2-02). */
  stay?: boolean;
}

/** A layer's moves in its menu (F-491-2), given by the column for the layer of this name. */
export type LayerMoves = (name: string) => readonly MenuItem[];
export const LayerMovesContext = createContext<LayerMoves | null>(null);

/**
 * Removing the layer of this name (F-496), given by the column; without it (a row drawn outside the
 * column) Remove says it is not built.
 */
export type LayerRemove = (name: string) => void;
export const LayerRemoveContext = createContext<LayerRemove | null>(null);

/**
 * A button and its pop-up menu (the board): drawn in the work area, outside the glass column, whose
 * backdrop filter would hold a fixed menu inside its own scrolling box and cut it off. Arrow keys,
 * Home and End move through it; Escape and Tab close it, the focus back on its button.
 */
export function PopMenu({
  id,
  label,
  opener,
  items,
  button,
  className = 'ib ib-small hv',
  title,
  onClose,
}: {
  /** Told whenever the menu closes. */
  onClose?: () => void;
  /** One word, so the button's aria-controls names this one element (F-456-11-D1-03). */
  id: string;
  label: string;
  opener: RefObject<HTMLButtonElement | null>;
  items: () => readonly MenuItem[];
  button: ReactNode;
  className?: string;
  title?: string;
}) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const menu = useRef<HTMLDivElement>(null);
  const buttons = () => [
    ...(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []),
  ];
  // Each item that keeps the menu open turns it over: its new first item takes the focus.
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (turn > 0) buttons()[0]?.focus();
  }, [turn]);
  const closed = useRef(onClose);
  closed.current = onClose;
  useEffect(() => {
    if (!open) closed.current?.();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    buttons()[0]?.focus();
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
    const list = buttons();
    const now = list.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close(true);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      list[(now + step + list.length) % list.length]?.focus();
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      (e.key === 'Home' ? list[0] : list.at(-1))?.focus();
    } else if (e.key === 'Tab') {
      // The menu is drawn at the end of the work area; Tab goes back to its button, not past the map.
      e.preventDefault();
      close(true);
    }
  };
  return (
    <div className="layer-menu-anchor">
      <button
        ref={opener}
        type="button"
        className={className}
        aria-label={label}
        title={title}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => {
          if (!open && opener.current) {
            setAt(menuPlace(opener.current));
            setHost(opener.current.closest<HTMLElement>('.work') ?? document.body);
          }
          setOpen((v) => !v);
        }}
      >
        {button}
      </button>
      {open &&
        host &&
        createPortal(
          <div
            id={id}
            ref={menu}
            className="menu layer-menu glass"
            style={at ?? undefined}
            role="menu"
            aria-label={label}
            onKeyDown={onKeyDown}
          >
            {items().map((item) => (
              <button
                key={item.name}
                type="button"
                role="menuitem"
                tabIndex={-1}
                className={item.danger ? 'menu-danger' : item.quiet ? 'quiet' : undefined}
                onClick={() => {
                  if (item.stay) {
                    item.act();
                    setTurn((t) => t + 1);
                    return;
                  }
                  close(!item.keepFocus);
                  item.act();
                }}
              >
                {item.name}
              </button>
            ))}
          </div>,
          host,
        )}
    </div>
  );
}

/** The three dots of More. */
export function MoreIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
      <circle cx="7" cy="2.5" r="1.3" />
      <circle cx="7" cy="7" r="1.3" />
      <circle cx="7" cy="11.5" r="1.3" />
    </svg>
  );
}

/** "More for <layer>" and its menu (the board). For Wells: Edit the layer, View the data; for
 * Formations, Edit the layer; the rest are not built yet. The layer's moves, where the column gives
 * them, follow Zoom to the layer (F-491-2). */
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
  const moves = useContext(LayerMovesContext);
  const remove = useContext(LayerRemoveContext);
  // Remove asks first, briefly (the owner, 2026-12-08, F-496), as a group's removal does.
  const [confirming, setConfirming] = useState(false);
  const items = (): MenuItem[] => {
    if (confirming && remove)
      return [
        {
          name: `Yes, remove ${name}`,
          keepFocus: true,
          act: () => {
            remove(name);
          },
        },
        { name: 'Cancel', quiet: true, act: () => undefined },
      ];
    const list: MenuItem[] = [];
    if (onEdit) list.push({ name: 'Edit the layer', act: onEdit, keepFocus: true });
    const rest = onEdit
      ? MENU_ITEMS.filter(([, note]) => note !== null || onViewData)
      : notBuiltItems(name).filter(([item]) => item !== 'Edit the layer' || !onEdit);
    for (const [item, note] of rest) {
      if (item === 'Remove' && remove) {
        list.push({
          name: 'Remove',
          danger: true,
          stay: true,
          act: () => {
            setConfirming(true);
          },
        });
        continue;
      }
      list.push({
        name: item,
        quiet: note !== null,
        act: () => {
          if (note === null) onViewData?.();
          else onNotBuilt(note);
        },
      });
      if (item === 'Zoom to the layer' && moves) list.push(...moves(name));
    }
    return list;
  };
  return (
    <PopMenu
      id={`${name.toLowerCase().replace(/\s+/g, '-')}-menu`}
      label={`More for ${name}`}
      opener={opener}
      items={items}
      button={<MoreIcon />}
      onClose={() => {
        setConfirming(false);
      }}
    />
  );
}
