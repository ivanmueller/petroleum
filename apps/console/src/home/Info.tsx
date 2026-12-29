import { useCallback, useId, useRef, useState, type ReactNode } from 'react';

import { Icon } from '../frame/icons';
import { HOME_PATHS } from './icons';
import { useDismiss } from './useDismiss';

/**
 * An "i" beside a title that explains it while the pointer or the keyboard is on it (F-541-2); a
 * press shows it on a phone. Escape or a press elsewhere shuts it, and the pointer can go onto the text.
 */
export function Info({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  const show = () => {
    setOpen(true);
  };
  const shut = useCallback(() => {
    setOpen(false);
  }, []);
  useDismiss(open, box, button, shut);
  return (
    <span
      ref={box}
      className="home-info"
      onPointerEnter={(event) => {
        if (event.pointerType !== 'touch') show();
      }}
      onPointerLeave={(event) => {
        if (event.pointerType !== 'touch') shut();
      }}
    >
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-describedby={open ? id : undefined}
        onFocus={show}
        onBlur={shut}
        onClick={show}
      >
        <Icon d={HOME_PATHS.info} size={14} />
      </button>
      {open && (
        <span id={id} role="tooltip" className="home-info-text">
          {children}
        </span>
      )}
    </span>
  );
}
