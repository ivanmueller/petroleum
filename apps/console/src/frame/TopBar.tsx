import type { ReactNode } from 'react';

import type { Me } from '../api/me';
import { AccountMenu } from './AccountMenu';
import { Icon, PATHS } from './icons';

/**
 * The top bar: the workspace tabs, the search, "Made-up records" and Save (the board). The tabs
 * and Save are drawn here and built with the workspaces (F3; F-456-6): until then each says it is
 * not built yet. The search (F8; F-456-9) is the workspace's, put in its place here.
 */
export function TopBar({
  me,
  onSignOut,
  onNotBuilt,
  search,
}: {
  me: Me;
  search: ReactNode;
  onSignOut: () => void;
  onNotBuilt: (what: string) => void;
}) {
  return (
    <header className="topbar">
      <div className="tabs" role="tablist" aria-label="Workspaces">
        <div className="wt" data-active="true">
          <span className="wt-mark" aria-hidden="true" />
          <button type="button" role="tab" aria-selected="true" className="wt-tab">
            <Icon d={PATHS.map} size={14} box={18} />
            <span className="wt-name">Untitled workspace</span>
            <span className="unsaved" title="Changes not saved" aria-label="changes not saved" />
          </button>
        </div>
        <button
          type="button"
          className="ib addtab"
          aria-label="New workspace"
          title="New workspace"
          onClick={() => {
            onNotBuilt('Workspaces are not built yet.');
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
          className="button button-main"
          onClick={() => {
            onNotBuilt('Saving a workspace is not built yet.');
          }}
        >
          Save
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
