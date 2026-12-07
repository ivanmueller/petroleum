import { useEffect, useRef, type KeyboardEvent } from 'react';

import type { Me } from '../api/me';
import { AccountMenu } from './AccountMenu';
import { Icon, Mark, PATHS } from './icons';

const PAGES = [
  { name: 'Home', icon: PATHS.home },
  { name: 'Map', icon: PATHS.map },
  { name: 'Wells', icon: PATHS.wells },
  { name: 'Land', icon: PATHS.land },
  { name: 'Production', icon: PATHS.production },
  { name: 'Prices', icon: PATHS.prices },
  { name: 'Lists', icon: PATHS.lists },
] as const;

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), [tabindex="0"]';

/**
 * The side menu behind the top bar's menu button (F-490; the board "The menu behind a button,
 * slides open"): a panel over the page, the page dimmed behind it, sliding in from the left. It
 * closes on its close button, a click outside it, Escape, or a page chosen. While open, the focus
 * stays in it; it starts on the close button. Only Map is built; the other pages say so (F2).
 */
export function SideMenu({
  me,
  onSignOut,
  onNotBuilt,
  onClose,
}: {
  me: Me;
  onSignOut: () => void;
  onNotBuilt: (what: string) => void;
  onClose: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeButton.current?.focus();
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      // An open account menu takes the first Escape (its own listener); the next closes the menu.
      if (panel.current?.querySelector('.account-menu')) return;
      onClose();
      return;
    }
    // The search's "/" shortcut is for the page behind, not while the menu is open.
    if (event.key === '/') event.preventDefault();
    if (event.key !== 'Tab' || !panel.current) return;
    // Tab and Shift+Tab go round the menu's own controls (a modal panel).
    const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <>
      <div className="scrim" aria-hidden="true" onClick={onClose} />
      <div
        ref={panel}
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        onKeyDown={onKeyDown}
      >
        <div className="drawer-head">
          <Mark label="Petroleum" />
          <button
            ref={closeButton}
            type="button"
            className="ib drawer-close"
            aria-label="Close the menu"
            title="Close the menu"
            onClick={onClose}
          >
            <Icon d={PATHS.close} size={12} box={10} />
          </button>
        </div>
        <nav className="drawer-pages" aria-label="Pages">
          {PAGES.map((page) =>
            page.name === 'Map' ? (
              <a
                key={page.name}
                className="nav nav-current"
                href="./"
                aria-current="page"
                onClick={(event) => {
                  // The page in force: the menu closes, and the page is not loaded again, which
                  // would drop the workspaces kept in it (F-490-R1-01).
                  event.preventDefault();
                  onClose();
                }}
              >
                <Icon d={page.icon} size={18} box={18} />
                <span>{page.name}</span>
              </a>
            ) : (
              <button
                key={page.name}
                type="button"
                className="nav"
                onClick={() => {
                  onClose();
                  onNotBuilt(`The ${page.name} page is not built yet.`);
                }}
              >
                <Icon d={page.icon} size={18} box={18} />
                <span>{page.name}</span>
              </button>
            ),
          )}
        </nav>
        <div className="drawer-foot">
          <AccountMenu me={me} onSignOut={onSignOut} place="side" />
        </div>
      </div>
    </>
  );
}
