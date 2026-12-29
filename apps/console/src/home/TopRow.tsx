import type { Me } from '../api/me';
import { displayName } from '../frame/AccountMenu';
import { Icon } from '../frame/icons';
import type { MenuTheme } from '../styles/tokens';
import { Dropdown } from './Dropdown';
import { HOME_PATHS } from './icons';

const THEMES: readonly { theme: MenuTheme; name: string }[] = [
  { theme: 'white', name: 'White' },
  { theme: 'black', name: 'Black' },
];

/** The page's first row (F-541, after Stripe's): search, alerts, the account, and Save this view. */
export function TopRow({
  me,
  theme,
  menuOpen,
  canSave,
  onMenu,
  onTheme,
  onSave,
  onNotBuilt,
  onSignOut,
}: {
  me: Me;
  theme: MenuTheme;
  /** On a phone the menu opens from here. */
  menuOpen: boolean;
  canSave: boolean;
  onMenu: () => void;
  onTheme: (theme: MenuTheme) => void;
  onSave: () => void;
  onNotBuilt: (what: string) => void;
  onSignOut: () => void;
}) {
  return (
    <div className="home-top">
      <button
        type="button"
        className="home-icon home-menu-button"
        aria-label="Menu"
        aria-expanded={menuOpen}
        onClick={onMenu}
      >
        <Icon d={HOME_PATHS.menu} size={18} />
      </button>
      <form
        className="home-search"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          onNotBuilt('The search on this page is not built yet.');
        }}
      >
        <Icon d={HOME_PATHS.search} size={14} />
        <input
          type="search"
          aria-label="Search parcels, wells and companies"
          placeholder="Search"
        />
      </form>
      <button
        type="button"
        className="home-icon"
        aria-label="Alerts"
        title="Alerts"
        onClick={() => {
          onNotBuilt('The Alerts page is not built yet.');
        }}
      >
        <Icon d={HOME_PATHS.alerts} size={18} />
      </button>
      <Dropdown
        className="home-icon"
        label="Your account"
        title="Your account"
        group="Your account"
        list="home-list home-list-right home-account"
        button={<Icon d={HOME_PATHS.settings} size={18} />}
      >
        {() => (
          <>
            <span className="home-strong">{displayName(me)}</span>
            {me.email && displayName(me) !== me.email && <span className="quiet">{me.email}</span>}
            <span className="home-themes" role="group" aria-label="Menu colour">
              <span className="quiet">Menu colour</span>
              {THEMES.map((t) => (
                <button
                  key={t.theme}
                  type="button"
                  aria-pressed={t.theme === theme}
                  onClick={() => {
                    onTheme(t.theme);
                  }}
                >
                  {t.name}
                </button>
              ))}
            </span>
            <button type="button" className="home-button" onClick={onSignOut}>
              Sign out
            </button>
          </>
        )}
      </Dropdown>
      <button
        type="button"
        className="home-add"
        aria-label="Save this view"
        title="Save this view"
        disabled={!canSave}
        onClick={onSave}
      >
        <Icon d={HOME_PATHS.plus} size={14} />
      </button>
    </div>
  );
}
