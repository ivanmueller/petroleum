import { useEffect, useRef, type ReactNode, type RefObject } from 'react';

import type { Me } from '../api/me';
import { AccountMenu } from './AccountMenu';
import { Icon, Mark, PATHS } from './icons';

/** One tab of the top bar: an open workspace. */
export interface WorkspaceTab {
  id: string;
  name: string;
  active: boolean;
  saved: boolean;
}

/**
 * The top bar: the menu button and the mark (F-490), the workspace tabs, the search, "Made-up records" and Save (the board),
 * All workspaces and the account's circle beside it, at every width (F-491). The tabs,
 * New workspace and Save work on the workspaces of this page (F3; F-456-14); All workspaces says it
 * is not built yet, as the board gives it no action. The search (F8; F-456-9) is the workspace's,
 * put in its place here.
 */
export function TopBar({
  me,
  menuOpen,
  menuButton,
  onOpenMenu,
  onSignOut,
  onNotBuilt,
  search,
  tabs,
  saved,
  onSelect,
  onAdd,
  onClose,
  onSave,
}: {
  me: Me;
  /** Whether the side menu is open (F-490). */
  menuOpen: boolean;
  /** The menu button, which takes the focus back when the menu closes. */
  menuButton: RefObject<HTMLButtonElement | null>;
  onOpenMenu: () => void;
  search: ReactNode;
  tabs: readonly WorkspaceTab[];
  /** Whether the workspace in force is saved. */
  saved: boolean;
  onSignOut: () => void;
  onNotBuilt: (what: string) => void;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onClose: (id: string) => void;
  onSave: () => void;
}) {
  // After New workspace or a close, the tab in force takes the focus, so the focus is never left
  // on a button that has gone (a close) or on one the new tab follows.
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const focusActive = useRef(false);
  const activeId = tabs.find((t) => t.active)?.id ?? null;
  useEffect(() => {
    if (!focusActive.current || activeId === null) return;
    focusActive.current = false;
    buttons.current.get(activeId)?.focus();
  }, [activeId, tabs]);

  return (
    <header className="topbar">
      <div className="brand">
        <button
          ref={menuButton}
          type="button"
          className="ib menu-button"
          aria-label="Open the menu"
          title="Open the menu"
          aria-haspopup="dialog"
          aria-expanded={menuOpen}
          onClick={onOpenMenu}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <rect x="2" y="3" width="12" height="1.5" rx="0.75" />
            <rect x="2" y="7.25" width="12" height="1.5" rx="0.75" />
            <rect x="2" y="11.5" width="12" height="1.5" rx="0.75" />
          </svg>
        </button>
        <Mark label="Petroleum" />
      </div>
      <div className="tabs" role="tablist" aria-label="Workspaces">
        {tabs.map((t) => (
          <div key={t.id} className="wt" data-active={t.active ? 'true' : 'false'}>
            {t.active && <span className="wt-mark" aria-hidden="true" />}
            <button
              type="button"
              role="tab"
              aria-selected={t.active}
              className="wt-tab"
              ref={(el) => {
                if (el) buttons.current.set(t.id, el);
                else buttons.current.delete(t.id);
              }}
              onClick={() => {
                onSelect(t.id);
              }}
            >
              <Icon d={PATHS.map} size={14} box={18} />
              <span className="wt-name">{t.name}</span>
              {!t.saved && (
                <span
                  className="unsaved"
                  title="Changes not saved"
                  aria-label="changes not saved"
                />
              )}
            </button>
            <button
              type="button"
              className="ib ib-small wt-x"
              aria-label={`Close ${t.name}`}
              title={`Close ${t.name}`}
              onClick={() => {
                focusActive.current = true;
                onClose(t.id);
              }}
            >
              <Icon d={PATHS.close} size={10} box={10} />
            </button>
          </div>
        ))}
        <button
          type="button"
          className="ib addtab"
          aria-label="New workspace"
          title="New workspace"
          onClick={() => {
            focusActive.current = true;
            onAdd();
          }}
        >
          <Icon d={PATHS.plus} size={14} box={14} />
        </button>
      </div>
      {search}
      <div className="topbar-end">
        <span className="tag">Made-up records</span>
        <button
          type="button"
          className={saved ? 'button button-saved' : 'button button-main'}
          disabled={saved}
          onClick={onSave}
        >
          {saved ? 'Saved' : 'Save'}
        </button>
        <button
          type="button"
          className="ib"
          aria-label="All workspaces"
          title="All workspaces"
          onClick={() => {
            onNotBuilt('Workspaces are not built yet.');
          }}
        >
          <Icon d={PATHS.workspaces} />
        </button>
        <AccountMenu me={me} onSignOut={onSignOut} />
      </div>
    </header>
  );
}
