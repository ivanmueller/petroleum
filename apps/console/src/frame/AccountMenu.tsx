import { useEffect, useId, useRef, useState } from 'react';

import type { Me } from '../api/me';

/** The name the account menu shows: the person's names, else their email, else a plain word. */
export function displayName(me: Me): string {
  const names = [me.firstName, me.lastName].filter((n): n is string => Boolean(n?.trim()));
  if (names.length) return names.join(' ');
  return me.email ?? 'Your account';
}

export function initials(me: Me): string {
  const first = me.firstName?.trim()[0];
  const last = me.lastName?.trim()[0];
  if (first && last) return (first + last).toUpperCase();
  const source = (me.firstName ?? me.email ?? '').trim();
  return (source.slice(0, 2) || '?').toUpperCase();
}

/**
 * The account button and its menu: who is signed in, and Sign out. Drawn in the side menu, and in
 * the top bar at phone width (F-456-4-D1-03).
 */
export function AccountMenu({
  me,
  onSignOut,
  place,
}: {
  me: Me;
  onSignOut: () => void;
  place: 'side' | 'top';
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // The focus inside the menu, which closes, goes back to its button (F-490-R1-02).
      if (box.current?.contains(document.activeElement)) button.current?.focus();
      setOpen(false);
    };
    const onPointer = (event: PointerEvent) => {
      if (box.current && !box.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  return (
    <div className={`account account-${place}`} ref={box}>
      <button
        ref={button}
        type="button"
        className={place === 'side' ? 'nav' : 'ib'}
        aria-label="Your account"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => {
          setOpen((o) => !o);
        }}
      >
        <span className="avatar" aria-hidden="true">
          {initials(me)}
        </span>
        {place === 'side' && <span>Your account</span>}
      </button>
      {open && (
        <div id={menuId} className="account-menu" role="group" aria-label="Your account">
          <p className="account-name">{displayName(me)}</p>
          {me.email && displayName(me) !== me.email && <p className="quiet">{me.email}</p>}
          <button type="button" className="button" onClick={onSignOut}>
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
