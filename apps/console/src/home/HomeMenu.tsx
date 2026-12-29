import { useRef, useState, type ReactNode, type Ref } from 'react';

import type { SaleParcel } from '../api/landSales';
import type { Me } from '../api/me';
import { Icon } from '../frame/icons';
import { menuProperties, type MenuTheme } from '../styles/tokens';
import { DataDates, type Dates } from './DataDates';
import { Dropdown } from './Dropdown';
import { HOME_PATHS } from './icons';
import { regionName, shortDay, type Region, type View } from './model';
import { addFolder, nextFolder, type Saved } from './saved';
import { Fold, SavedViews } from './SavedViews';

const PAGES = [
  { name: 'Home', icon: HOME_PATHS.home },
  { name: 'Find land', icon: HOME_PATHS.find },
  { name: 'Map', icon: HOME_PATHS.map },
  { name: 'Coming up', icon: HOME_PATHS.coming },
  { name: 'Companies', icon: HOME_PATHS.company },
  { name: 'My land', icon: HOME_PATHS.land },
  { name: 'My list', icon: HOME_PATHS.list },
] as const;
const SAVED = 'Saved views';

/** A part of the menu that folds away under its heading. */
function Part({
  name,
  open,
  heading,
  action,
  onFold,
  children,
}: {
  name: string;
  open: boolean;
  heading?: Ref<HTMLButtonElement>;
  action?: ReactNode;
  onFold: () => void;
  children: ReactNode;
}) {
  return (
    <section className="home-part" aria-label={name}>
      <div className="home-part-head">
        <h2>
          <button ref={heading} type="button" aria-expanded={open} onClick={onFold}>
            {name}
            <Fold open={open} />
          </button>
        </h2>
        {action}
      </div>
      {open && children}
    </section>
  );
}

function Small({ label, icon, onClick }: { label: string; icon: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className="home-remove"
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <Icon d={icon} size={14} />
    </button>
  );
}

/**
 * The home page's side menu (F-546; docs/design/console/sidebar-1798567470-845f.dc.html): Linear's
 * menu, whose parts fold, with four things from Macro's. Always open beside the page, or closed to its
 * icons; on a phone it opens under the top row. Only Home and Map are built; the rest say so.
 */
export function HomeMenu({
  me,
  parcels,
  regions,
  dates,
  view,
  saved,
  inRegion,
  recent,
  closed,
  open,
  theme,
  onClosed,
  onRegion,
  onView,
  onSaved,
  onSave,
  onOpenParcel,
  onClearRecent,
  onHome,
  onNotBuilt,
}: {
  me: Me;
  /** Every parcel the page can open, the last sale's among them. */
  parcels: readonly SaleParcel[];
  regions: readonly Region[];
  /** Null until the sale notices have been read. */
  dates: Dates | null;
  /** What the page shows; null while no sale is. */
  view: View | null;
  saved: Saved;
  /** How many parcels the coming sales offer in each region; null when not all are known. */
  inRegion: ReadonlyMap<Region, number> | null;
  recent: readonly string[];
  /** Folded to its icons, on a screen wide enough to keep it. */
  closed: boolean;
  /** Opened on a phone. */
  open: boolean;
  theme: MenuTheme;
  onClosed: (closed: boolean) => void;
  onRegion: (region: Region | null) => void;
  onView: (view: View) => void;
  onSaved: (saved: Saved) => void;
  /** Saves what the page shows. */
  onSave: () => void;
  onOpenParcel: (id: string) => void;
  onClearRecent: () => void;
  /** Home pressed while the home page is open. */
  onHome: () => void;
  onNotBuilt: (what: string) => void;
}) {
  const organization = me.organizations[0]?.name ?? 'Your organization';
  // One opened before may have left the answer since.
  const opened = recent.flatMap((id) => parcels.find((p) => p.id === id) ?? []);
  const collapseLabel = closed ? 'Open the menu' : 'Collapse the menu';
  const [folded, setFolded] = useState<readonly string[]>([]);
  const [datesOpen, setDatesOpen] = useState(false);
  const [naming, setNaming] = useState<number | null>(null);
  const savedHeading = useRef<HTMLButtonElement>(null);
  const part = (name: string) => ({
    name,
    open: !folded.includes(name),
    onFold: () => {
      setFolded(folded.includes(name) ? folded.filter((f) => f !== name) : [...folded, name]);
    },
  });
  /** What was just made is in sight. */
  const showSaved = () => {
    onClosed(false);
    setFolded(folded.filter((f) => f !== SAVED));
  };
  const save = () => {
    showSaved();
    onSave();
  };
  return (
    <aside
      className={`home-menu${closed ? ' home-menu-closed' : ''}${open ? ' home-menu-open' : ''}`}
      aria-label="Menu"
      style={menuProperties(theme)}
    >
      <div className="home-org">
        <span className="home-org-mark" aria-hidden="true">
          <Icon d={HOME_PATHS.land} size={14} />
        </span>
        <span className="home-label" title={organization}>
          {organization}
        </span>
        <Dropdown
          className="home-add"
          label="Create"
          title="Create"
          group="Create"
          list="home-list home-list-create"
          button={<Icon d={HOME_PATHS.plus} size={14} />}
        >
          {(close) => (
            <>
              <button
                type="button"
                disabled={view === null}
                onClick={() => {
                  close();
                  save();
                }}
              >
                <Icon d={HOME_PATHS.save} />
                Save this view
              </button>
              <button
                type="button"
                onClick={() => {
                  close();
                  showSaved();
                  setNaming(nextFolder(saved));
                  onSaved(addFolder(saved));
                }}
              >
                <Icon d={HOME_PATHS.folder} />
                New folder
              </button>
            </>
          )}
        </Dropdown>
      </div>
      <nav aria-label="Pages">
        {PAGES.map((page) => {
          const inside = (
            <>
              <Icon d={page.icon} />
              <span className="home-label">{page.name}</span>
            </>
          );
          const named = { className: 'home-item', title: page.name, 'aria-label': page.name };
          if (page.name === 'Home' || page.name === 'Map')
            return (
              <a
                key={page.name}
                {...named}
                href={page.name === 'Home' ? '#home' : '#map'}
                aria-current={page.name === 'Home' ? 'page' : undefined}
                onClick={page.name === 'Home' ? onHome : undefined}
              >
                {inside}
              </a>
            );
          return (
            <button
              key={page.name}
              type="button"
              {...named}
              onClick={() => {
                onNotBuilt(`The ${page.name} page is not built yet.`);
              }}
            >
              {inside}
            </button>
          );
        })}
      </nav>
      {!closed && (
        <div className="home-parts">
          <Part
            {...part(SAVED)}
            heading={savedHeading}
            action={
              view !== null && (
                <Small label="Save this view" icon={HOME_PATHS.plus} onClick={save} />
              )
            }
          >
            {saved.views.length + saved.folders.length === 0 ? (
              <div className="home-none">
                <p>Keep a sale and region here to come back to.</p>
                {view !== null && (
                  <button type="button" className="home-button home-button-small" onClick={save}>
                    <Icon d={HOME_PATHS.plus} size={14} />
                    Save this view
                  </button>
                )}
              </div>
            ) : (
              <SavedViews
                saved={saved}
                view={view}
                naming={naming}
                heading={savedHeading}
                onNaming={setNaming}
                onSaved={onSaved}
                onView={onView}
              />
            )}
          </Part>
          {regions.length > 0 && (
            <Part {...part('Regions')}>
              {regions.map((r) => (
                <button
                  key={r}
                  type="button"
                  className="home-item"
                  aria-pressed={view?.region === r}
                  onClick={() => {
                    onRegion(view?.region === r ? null : r);
                  }}
                >
                  <Icon d={HOME_PATHS.pin} />
                  <span className="home-label">{regionName(r)}</span>
                  {inRegion && (
                    <span className="home-tail" title="Parcels in the coming sales">
                      {inRegion.get(r) ?? 0}
                      <span className="home-hidden"> in the coming sales</span>
                    </span>
                  )}
                </button>
              ))}
            </Part>
          )}
          <Part
            {...part('Recent')}
            action={
              opened.length > 0 && (
                <Small label="Clear recent" icon={HOME_PATHS.close} onClick={onClearRecent} />
              )
            }
          >
            {opened.map((parcel) => (
              <button
                key={parcel.id}
                type="button"
                className="home-item"
                onClick={() => {
                  onOpenParcel(parcel.id);
                }}
              >
                <Icon d={HOME_PATHS.land} />
                <span className="home-label">{parcel.contractNo}</span>
                <span className="home-tail" title="Its sale">
                  {shortDay(parcel.saleDate)}
                </span>
              </button>
            ))}
            {opened.length === 0 && <p>Parcels you open show here.</p>}
          </Part>
        </div>
      )}
      <div className="home-menu-foot">
        {!closed && datesOpen && dates && <DataDates {...dates} />}
        {dates && (
          <button
            type="button"
            className="home-item"
            aria-label="Data dates, under review"
            title="Data dates, under review"
            aria-expanded={!closed && datesOpen}
            onClick={() => {
              setDatesOpen(closed || !datesOpen);
              onClosed(false);
            }}
          >
            <Icon d={HOME_PATHS.about} />
            <span className="home-label">Data dates</span>
            <span className="home-tag home-tag-review">Under review</span>
          </button>
        )}
        <button
          type="button"
          className="home-item home-collapse"
          aria-label={collapseLabel}
          aria-keyshortcuts="Control+B"
          title={`${collapseLabel} (Ctrl B)`}
          onClick={() => {
            onClosed(!closed);
          }}
        >
          <Icon d={closed ? HOME_PATHS.expand : HOME_PATHS.collapse} />
          <span className="home-label">Collapse</span>
        </button>
      </div>
    </aside>
  );
}
