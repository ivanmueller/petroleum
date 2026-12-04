import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Search } from 'lucide-react';
import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';

import { FRAME_KEYS } from '../lib/frameKeys';
import { cn } from '../lib/utils';
import { Dialog, DialogContent } from './ui/dialog';

/** One thing the search box can open: a page of the menu, or the list of keys. */
export interface SearchEntry {
  id: string;
  label: string;
  Icon: typeof Search;
  run: () => void;
}

/** A key as it is pressed, in the style of a key cap. */
export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        'inline-flex h-5 min-w-5 items-center justify-center rounded-badge border bg-card px-1 font-sans text-2xs text-muted-foreground',
        className,
      )}
    >
      {children}
    </kbd>
  );
}

/**
 * The search box (F-444, the frame's design record, question 4: "/" or Ctrl+K). Until the map's
 * search is built (F-440) it finds the pages and the list of keys: type to narrow, the arrow
 * keys to move, Enter to open. A combobox with its list, as the ARIA authoring practices give.
 */
export function FrameSearch({
  open,
  onOpenChange,
  entries,
  onCloseAutoFocus,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entries: readonly SearchEntry[];
  /** Where the keyboard goes when it closes (the caller knows what opened it). */
  onCloseAutoFocus: (event: Event) => void;
}) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listId = useId();
  const words = query.trim().toLowerCase();
  const found = entries.filter((entry) => entry.label.toLowerCase().includes(words));
  const current = Math.min(active, Math.max(0, found.length - 1));

  function close() {
    onOpenChange(false);
    setQuery('');
    setActive(0);
  }

  function choose(entry: SearchEntry) {
    close();
    entry.run();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (found.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((current + 1) % found.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((current - 1 + found.length) % found.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const entry = found[current];
      if (entry) choose(entry);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) onOpenChange(true);
        else close();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-(--z-overlay) bg-overlay" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onCloseAutoFocus={onCloseAutoFocus}
          className="fixed top-16 left-1/2 z-(--z-overlay) flex max-h-[70dvh] w-[calc(100%-2rem)] max-w-search -translate-x-1/2 flex-col overflow-y-auto rounded-dialog border bg-popover text-popover-foreground shadow-xl outline-none"
        >
          <DialogPrimitive.Title className="sr-only">Search</DialogPrimitive.Title>
          <div className="flex h-11 items-center gap-2 border-b px-3">
            <Search aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
            <input
              role="combobox"
              aria-label="Search"
              aria-expanded="true"
              aria-controls={listId}
              aria-autocomplete="list"
              {...(found[current] && { 'aria-activedescendant': `${listId}-${found[current].id}` })}
              autoComplete="off"
              spellCheck={false}
              value={query}
              placeholder="Go to a page"
              onChange={(event) => {
                setQuery(event.target.value);
                setActive(0);
              }}
              onKeyDown={onKeyDown}
              className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-faint-foreground sm:text-dense"
            />
          </div>
          <ul id={listId} role="listbox" aria-label="Pages" className="flex flex-col p-1.5">
            {found.map((entry, index) => (
              <li
                key={entry.id}
                id={`${listId}-${entry.id}`}
                role="option"
                aria-selected={index === current}
                onPointerMove={() => {
                  setActive(index);
                }}
                onClick={() => {
                  choose(entry);
                }}
                className="flex h-8 cursor-default items-center gap-2 rounded-control px-2 text-dense aria-selected:bg-accent aria-selected:text-accent-foreground"
              >
                <entry.Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                {entry.label}
              </li>
            ))}
          </ul>
          {found.length === 0 && (
            <p className="px-4 pt-1 pb-4 text-dense text-muted-foreground">
              No page is called that.
            </p>
          )}
          <p className="border-t px-4 py-2 text-xs text-muted-foreground">
            Places, wells and licences come here with the map’s search.
          </p>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </Dialog>
  );
}

/** The list of keys ("?"), from FRAME_KEYS. */
export function KeysList({
  open,
  onOpenChange,
  letters,
  onCloseAutoFocus,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Whether the single-key shortcuts are on (the profile menu's switch). */
  letters: boolean;
  onCloseAutoFocus: (event: Event) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Keys" className="max-w-sm" onCloseAutoFocus={onCloseAutoFocus}>
        <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-2 text-dense">
          {FRAME_KEYS.map(({ keys, does }) => (
            <div key={does} className="contents">
              <dt>{does}</dt>
              <dd className="flex items-center justify-end gap-1">
                {keys.map((key, index) => (
                  <span key={key} className="flex items-center gap-1">
                    {index > 0 && (
                      <span className="text-xs text-muted-foreground">
                        {keys[0] === 'G' ? 'then' : '+'}
                      </span>
                    )}
                    <Kbd>{key}</Kbd>
                  </span>
                ))}
              </dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-muted-foreground">
          {letters
            ? 'The single keys ("/", "?", G then H or M) can be turned off in your menu, under Single-key shortcuts.'
            : 'Single-key shortcuts are off; only Ctrl+K and Esc work. Turn them on in your menu.'}
        </p>
      </DialogContent>
    </Dialog>
  );
}
