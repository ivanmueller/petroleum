import { useEffect, useRef, type ReactNode } from 'react';

import type { Me } from '../api/me';
import { AccountMenu } from './AccountMenu';
import { Icon, PATHS } from './icons';

/** One tab of the top bar: an open workspace. */
export interface WorkspaceTab {
  id: string;
  name: string;
  active: boolean;
  saved: boolean;
}

/**
 * The top bar: the workspace tabs, the search, "Made-up records" and Save (the board). The tabs,
 * New workspace and Save work on the workspaces of this page (F3; F-456-14); All workspaces says it
 * is not built yet, as the board gives it no action. The search (F8; F-456-9) is the workspace's,
 * put in its place here.
 */
export function TopBar({
  me,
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
              className="ib wt-x"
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
        <span className="chip">Made-up records</span>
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
        <div className="phone-only">
          <AccountMenu me={me} onSignOut={onSignOut} place="top" />
        </div>
      </div>
    </header>
  );
}
