import { useCallback, useRef, useState, type ReactNode } from 'react';

import type { SaleParcel } from '../api/landSales';
import type { Me } from '../api/me';
import { Icon } from '../frame/icons';
import { menuProperties, type MenuTheme } from '../styles/tokens';
import { DataDates, type Dates } from './DataDates';
import { HOME_PATHS } from './icons';
import { ALL_SALES, LAST_SALE, regionName, shortDay, type Region, type View } from './model';
import { useDismiss } from './useDismiss';

const PAGES = [
  { name: 'Home', icon: HOME_PATHS.home },
  { name: 'Find land', icon: HOME_PATHS.search },
  { name: 'Map', icon: HOME_PATHS.map },
  { name: 'Coming up', icon: HOME_PATHS.coming },
  { name: 'Companies', icon: HOME_PATHS.company },
  { name: 'My land', icon: HOME_PATHS.land },
  { name: 'My list', icon: HOME_PATHS.list },
] as const;

export const sameView = (a: View, b: View) => a.sale === b.sale && a.region === b.region;

/** 'Jan 13, Plains': a saved view's name. */
const viewName = (v: View) =>
  `${v.sale === ALL_SALES ? 'All sales' : v.sale === LAST_SALE ? 'Last sale' : shortDay(v.sale)}, ${v.region === null ? 'all regions' : regionName(v.region)}`;

function Part({
  name,
  action,
  children,
}: {
  name: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="home-part" aria-label={name}>
      <div className="home-part-head">
        <h2>{name}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Remove({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className="home-remove"
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <Icon d={HOME_PATHS.close} size={12} />
    </button>
  );
}

function AboutTheData({ dates }: { dates: Dates }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => {
    setOpen(false);
  }, []);
  useDismiss(open, box, button, close);
  return (
    <div className="home-about" ref={box}>
      <button
        ref={button}
        type="button"
        className="home-item"
        aria-expanded={open}
        onClick={() => {
          setOpen((o) => !o);
        }}
      >
        <Icon d={HOME_PATHS.about} />
        <span>About the data</span>
      </button>
      <DataDates {...dates} />
      {open && (
        <div className="home-about-text" role="note">
          The sales, their parcels and past prices are read from Alberta Energy and Minerals’ public
          offering notices and results. They cover the area loaded, not the whole province. Shapes
          are placed on the township grid from each parcel’s land, so an edge can be a few metres
          off. A sale posted after the last load is not here yet. Licences and rigs are from the
          Alberta Energy Regulator’s daily lists, which are preliminary; one whose place is not
          known is not counted. Oil and gas sites are the active batteries in the regulator’s list
          of facilities: places where wells’ production is gathered, not a count of wells. Under
          review: our own check of this data against its sources is not finished.
        </div>
      )}
    </div>
  );
}

/**
 * The home page's side menu (F-541; docs/design/console/home-1798522178-89ab.dc.html): always open
 * beside the page, or folded to its icons; on a phone it opens under the top row. Only Home and Map
 * are built; the rest say so.
 */
export function HomeMenu({
  me,
  parcels,
  regions,
  dates,
  view,
  views,
  recent,
  closed,
  open,
  theme,
  onClosed,
  onRegion,
  onView,
  onViews,
  onOpenParcel,
  onClearRecent,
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
  views: readonly View[];
  recent: readonly string[];
  /** Folded to its icons, on a screen wide enough to keep it. */
  closed: boolean;
  /** Opened on a phone. */
  open: boolean;
  theme: MenuTheme;
  onClosed: (closed: boolean) => void;
  onRegion: (region: Region | null) => void;
  onView: (view: View) => void;
  onViews: (views: readonly View[]) => void;
  onOpenParcel: (id: string) => void;
  onClearRecent: () => void;
  onNotBuilt: (what: string) => void;
}) {
  const organization = me.organizations[0]?.name ?? 'Your organization';
  // One opened before may have left the answer since.
  const opened = recent.flatMap((id) => parcels.find((p) => p.id === id) ?? []);
  const collapseLabel = closed ? 'Open the menu' : 'Collapse the menu';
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
        <>
          {regions.length > 0 && (
            <Part name="Regions">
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
                  <span className="home-label">{regionName(r)}</span>
                </button>
              ))}
            </Part>
          )}
          <Part name="Saved views">
            {views.map((v) => (
              <div className="home-saved" key={`${v.sale}:${v.region ?? 'all'}`}>
                <button
                  type="button"
                  className="home-item"
                  aria-pressed={view !== null && sameView(v, view)}
                  onClick={() => {
                    onView(v);
                  }}
                >
                  <span className="home-label">{viewName(v)}</span>
                </button>
                <Remove
                  label={`Remove ${viewName(v)}`}
                  onClick={() => {
                    onViews(views.filter((o) => !sameView(o, v)));
                  }}
                />
              </div>
            ))}
            {views.length === 0 && <p>None yet. The blue + saves this view.</p>}
          </Part>
          <Part
            name="Recent"
            action={opened.length > 0 && <Remove label="Clear recent" onClick={onClearRecent} />}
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
                <span className="home-label">{parcel.contractNo}</span>
              </button>
            ))}
            {opened.length === 0 && <p>Nothing opened yet.</p>}
          </Part>
        </>
      )}
      <div className="home-menu-foot">
        {!closed && dates && <AboutTheData dates={dates} />}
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
          <Icon d={HOME_PATHS.collapse} />
          <span className="home-label">Collapse</span>
        </button>
      </div>
    </aside>
  );
}
