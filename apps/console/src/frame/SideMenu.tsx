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

/**
 * The side menu, folded to icons and opening on a short hover or on keyboard focus (the board).
 * Only Map is built; the other pages say so when chosen (F2).
 */
export function SideMenu({
  me,
  onSignOut,
  onNotBuilt,
}: {
  me: Me;
  onSignOut: () => void;
  onNotBuilt: (what: string) => void;
}) {
  return (
    <nav className="rail" aria-label="Pages">
      <div className="railin">
        <div className="rail-head">
          <Mark />
          <span className="lbl rail-title">Petroleum</span>
        </div>
        <div className="rail-pages">
          {PAGES.map((page) =>
            page.name === 'Map' ? (
              <a
                key={page.name}
                className="nav nav-current"
                href="./"
                aria-current="page"
                aria-label="Map"
              >
                <Icon d={page.icon} size={18} box={18} />
                <span className="lbl">{page.name}</span>
              </a>
            ) : (
              <button
                key={page.name}
                type="button"
                className="nav"
                aria-label={page.name}
                onClick={() => {
                  onNotBuilt(`The ${page.name} page is not built yet.`);
                }}
              >
                <Icon d={page.icon} size={18} box={18} />
                <span className="lbl">{page.name}</span>
              </button>
            ),
          )}
        </div>
        <div className="rail-foot">
          <AccountMenu me={me} onSignOut={onSignOut} place="side" />
        </div>
      </div>
    </nav>
  );
}
