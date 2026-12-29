import { useRef, useState, type CSSProperties, type ReactNode } from 'react';

import { Icon } from '../frame/icons';
import { HOME_PATHS } from './icons';
import { Sheet } from './Sheet';

/** How many rows a table shows on the page until all are asked for. */
export const TOP = 10;

/**
 * A table on the page with its first rows, and the whole of it on a sheet that rises from where it
 * stands to the top of the screen (F-543).
 */
export function Rising({
  name,
  all,
  more,
  children,
  note,
}: {
  name: string;
  /** The sheet's name. */
  all: string;
  /** What opens it; null when every row is on the page already. */
  more: string | null;
  children: (whole: boolean, shut: () => void) => ReactNode;
  /** The page's passing word, which the sheet would hide. */
  note: string | null;
}) {
  const [open, setOpen] = useState(false);
  const section = useRef<HTMLElement>(null);
  const [from, setFrom] = useState<CSSProperties>();
  const shut = () => {
    setOpen(false);
  };
  /** It rises from where the table stands, or from half way up when that is nearly at the top. */
  const rise = () => {
    const at = section.current?.getBoundingClientRect();
    const left = section.current?.closest('main')?.getBoundingClientRect().left ?? 0;
    const start = Math.max(at?.top ?? 0, window.innerHeight / 2);
    setFrom({
      '--sheet-left': `${String(left)}px`,
      '--sheet-from': `${String(start)}px`,
    } as CSSProperties);
    setOpen(true);
  };
  return (
    <section ref={section} className="home-rankings" aria-label={name}>
      {children(false, shut)}
      {more !== null && (
        <button type="button" className="home-link home-more" aria-haspopup="dialog" onClick={rise}>
          {more}
        </button>
      )}
      <Sheet open={open} side="foot" label={all} style={from} onClose={shut}>
        <button type="button" className="home-sheet-tab" onClick={shut}>
          <span className="home-hidden">Back to the page</span>
          <Icon d={HOME_PATHS.down} />
        </button>
        <div className="home-sheet-body">{children(true, shut)}</div>
        <p className="home-note" role="status" hidden={note === null}>
          {note}
        </p>
      </Sheet>
    </section>
  );
}
