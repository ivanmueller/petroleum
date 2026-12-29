import { useCallback, useRef, useState, type ReactNode } from 'react';

import { useDismiss } from './useDismiss';

/**
 * A button and the small list it opens (F-541): a filter, a row's actions, the account. Escape, a
 * press outside, or a choice that calls `close` shuts it, and the focus goes back to the button.
 */
export function Dropdown({
  className,
  label,
  title,
  group,
  list = 'home-list',
  button,
  children,
}: {
  className: string;
  /** The button's name, where its own words do not say it. */
  label?: string;
  title?: string;
  /** The open list's name. */
  group: string;
  list?: string;
  button: ReactNode;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const shut = useCallback(() => {
    setOpen(false);
  }, []);
  useDismiss(open, box, opener, shut);
  return (
    <span className="home-dropdown" ref={box}>
      <button
        ref={opener}
        type="button"
        className={className}
        aria-label={label}
        title={title}
        aria-expanded={open}
        onClick={() => {
          setOpen((o) => !o);
        }}
      >
        {button}
      </button>
      {open && (
        <span className={list} role="group" aria-label={group}>
          {children(() => {
            opener.current?.focus();
            setOpen(false);
          })}
        </span>
      )}
    </span>
  );
}
