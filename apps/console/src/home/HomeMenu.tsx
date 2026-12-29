import { useCallback, useRef, useState, type ReactNode } from 'react';

import type { Me } from '../api/me';
import { displayName, initials } from '../frame/AccountMenu';
import { Icon } from '../frame/icons';
import { menuProperties, type MenuTheme } from '../styles/tokens';
import { DataDates } from './DataDates';
import { HOME_PATHS } from './icons';
import { count, regionName, regionOf, shortDay, type Region, type Sale, type View } from './model';
import { regionColour } from './sections';
import { useDismiss } from './useDismiss';

const PAGES = [
  { name: 'Home', icon: HOME_PATHS.home },
  { name: 'Find land', icon: HOME_PATHS.search },
  { name: 'Map', icon: HOME_PATHS.map },
  { name: 'Coming up', icon: HOME_PATHS.coming },
  { name: 'Companies', icon: HOME_PATHS.company },
  { name: 'My land', icon: HOME_PATHS.land },
  { name: 'My list', icon: HOME_PATHS.list },
  { name: 'Alerts', icon: HOME_PATHS.alerts },
] as const;

const THEMES: readonly { theme: MenuTheme; name: string }[] = [
  { theme: 'white', name: 'White' },
  { theme: 'black', name: 'Black' },
];

const sameView = (a: View, b: View) => a.sale === b.sale && a.region === b.region;

/** A part of the menu that folds behind its own heading. */
function Fold({
  name,
  note,
  action,
  children,
}: {
  name: string;
  note?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  return (
    <section className="home-fold" aria-label={name}>
      <div className="home-fold-head">
        <button
          type="button"
          className="home-item home-fold-button"
          aria-expanded={open}
          onClick={() => {
            setOpen((o) => !o);
          }}
        >
          <Icon d={open ? 'M2 3.5 5 6.5l3-3' : 'M3.5 2 6.5 5l-3 3'} size={10} box={10} />
          {name}
          {note !== undefined && <span>{note}</span>}
        </button>
        {action}
      </div>
      {open && children}
    </section>
  );
}

function SmallButton({
  label,
  icon,
  onClick,
}: {
  label: string;
  icon: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="home-item home-small"
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <Icon d={icon} />
    </button>
  );
}

interface Dates {
  lastSale: string | null;
  loadedAt: string | null;
  activity: string | null;
}

/** The account button, its menu colour and Sign out. */
function Account({
  me,
  theme,
  onTheme,
  onSignOut,
}: {
  me: Me;
  theme: MenuTheme;
  onTheme: (theme: MenuTheme) => void;
  onSignOut: () => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => {
    setOpen(false);
  }, []);
  useDismiss(open, box, button, close);
  return (
    <div className="home-account" ref={box}>
      <button
        ref={button}
        type="button"
        className="home-avatar"
        aria-label="Your account"
        title="Your account"
        aria-expanded={open}
        onClick={() => {
          setOpen((o) => !o);
        }}
      >
        <span aria-hidden="true">{initials(me)}</span>
      </button>
      {open && (
        <div className="home-popover home-account-menu" role="group" aria-label="Your account">
          <p className="home-account-name">{displayName(me)}</p>
          {me.email && displayName(me) !== me.email && <p className="quiet">{me.email}</p>}
          <div role="group" aria-label="Menu colour">
            <p className="quiet home-account-label">Menu colour</p>
            <div className="home-themes">
              {THEMES.map((t) => (
                <button
                  key={t.theme}
                  type="button"
                  aria-pressed={t.theme === theme}
                  onClick={() => {
                    onTheme(t.theme);
                  }}
                >
                  <span className={`home-theme-swatch ${t.theme}`} aria-hidden="true" />
                  {t.name}
                </button>
              ))}
            </div>
          </div>
          <button type="button" className="button" onClick={onSignOut}>
            Sign out
          </button>
        </div>
      )}
    </div>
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
        <div className="home-popover home-about-text" role="note">
          The sales, their parcels and past prices are read from Alberta Energy and Minerals’ public
          offering notices and results. They cover the area loaded, not the whole province. Shapes
          are placed on the township grid from each parcel’s land, so an edge can be a few metres
          off. A sale posted after the last load is not here yet. Licences and rigs are from the
          Alberta Energy Regulator’s daily lists, which are preliminary; one whose place is not
          known is not counted. Under review: our own check of this data against its sources is not
          finished.
        </div>
      )}
    </div>
  );
}

/**
 * The home page's side menu (F-539; docs/design/console/home-1798509787-42cb.dc.html): always open
 * beside the page, or folded to its icons. Only Home and Map are built; the rest say so.
 */
export function HomeMenu({
  me,
  sales,
  regions,
  dates,
  view,
  views,
  recent,
  closed,
  theme,
  onTheme,
  onClosed,
  onRegion,
  onView,
  onViews,
  onOpenParcel,
  onClearRecent,
  onNotBuilt,
  onSignOut,
}: {
  me: Me;
  sales: readonly Sale[];
  regions: readonly Region[];
  /** Null until the sale notices have been read. */
  dates: Dates | null;
  /** What the page shows; null while no sale is. */
  view: View | null;
  views: readonly View[];
  recent: readonly string[];
  closed: boolean;
  theme: MenuTheme;
  onTheme: (theme: MenuTheme) => void;
  onClosed: (closed: boolean) => void;
  onRegion: (region: Region | null) => void;
  onView: (view: View) => void;
  onViews: (views: readonly View[]) => void;
  onOpenParcel: (id: string) => void;
  onClearRecent: () => void;
  onNotBuilt: (what: string) => void;
  onSignOut: () => void;
}) {
  const organization = me.organizations[0]?.name ?? 'Your organization';
  const parcels = sales.flatMap((s) => s.parcels);
  const inRegion = (r: Region) =>
    (sales.find((s) => s.day === view?.sale)?.parcels ?? []).filter((p) => regionOf(p) === r);
  const collapseLabel = closed ? 'Open the menu' : 'Collapse the menu';
  return (
    <aside
      className={closed ? 'home-menu home-menu-closed' : 'home-menu'}
      aria-label="Menu"
      style={menuProperties(theme)}
    >
      <div className="home-menu-head">
        <span className="home-org-mark" aria-hidden="true">
          {(organization.trim()[0] ?? '').toUpperCase()}
        </span>
        <span className="home-org home-label" title={organization}>
          {organization}
        </span>
        <Account me={me} theme={theme} onTheme={onTheme} onSignOut={onSignOut} />
      </div>
      <div className="home-menu-middle">
        <form
          className="home-search home-wide-only home-label"
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            onNotBuilt('The search on this page is not built yet.');
          }}
        >
          <Icon d={HOME_PATHS.search} />
          <input
            type="search"
            aria-label="Search parcels, wells and companies"
            placeholder="Search"
          />
        </form>
        <nav className="home-pages" aria-label="Pages">
          {PAGES.map((page) => {
            const inside = (
              <>
                <Icon d={page.icon} />
                <span className="home-label">{page.name}</span>
              </>
            );
            const named = { className: 'home-item', title: page.name, 'aria-label': page.name };
            if (page.name === 'Home')
              return (
                <a key={page.name} {...named} href="#home" aria-current="page">
                  {inside}
                </a>
              );
            if (page.name === 'Map')
              return (
                <a key={page.name} {...named} href="#map">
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
          <div className="home-folds home-wide-only">
            <Fold name="Regions" note={String(regions.length)}>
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
                  <span
                    className="home-area-square"
                    aria-hidden="true"
                    style={{ background: regionColour(regions, r) }}
                  />
                  <span className="home-pin">{regionName(r)}</span>
                  <span
                    className="home-new"
                    title={`${count(inRegion(r).length, 'parcel')} in the sale chosen`}
                  >
                    {inRegion(r).length}
                  </span>
                </button>
              ))}
            </Fold>
            <Fold
              name="Saved views"
              action={
                <SmallButton
                  label="Save this view"
                  icon={HOME_PATHS.plus}
                  onClick={() => {
                    if (view && !views.some((v) => sameView(v, view))) onViews([...views, view]);
                  }}
                />
              }
            >
              {views.map((v) => {
                const where = v.region === null ? 'All regions' : regionName(v.region);
                const when = `Sale of ${shortDay(v.sale)}`;
                return (
                  <div className="home-saved" key={`${v.sale}:${v.region ?? 'all'}`}>
                    <button
                      type="button"
                      className="home-item home-two-lines"
                      aria-pressed={view !== null && sameView(v, view)}
                      onClick={() => {
                        onView(v);
                      }}
                    >
                      <Icon d={HOME_PATHS.view} />
                      <span>
                        <span className="home-pin">{where}</span>
                        <span className="home-second">{when}</span>
                      </span>
                    </button>
                    <SmallButton
                      label={`Remove ${where}, ${when}`}
                      icon={HOME_PATHS.close}
                      onClick={() => {
                        onViews(views.filter((o) => !sameView(o, v)));
                      }}
                    />
                  </div>
                );
              })}
              {views.length === 0 && (
                <p className="home-empty">None saved. Press + to save this view.</p>
              )}
            </Fold>
            <Fold
              name="Recent"
              action={
                recent.length > 0 && (
                  <SmallButton
                    label="Clear recent"
                    icon={HOME_PATHS.close}
                    onClick={onClearRecent}
                  />
                )
              }
            >
              {recent.map((id) => {
                const parcel = parcels.find((p) => p.id === id);
                if (!parcel) return null;
                return (
                  <button
                    key={id}
                    type="button"
                    className="home-item home-two-lines"
                    onClick={() => {
                      onOpenParcel(id);
                    }}
                  >
                    <span className="home-recent-dot" aria-hidden="true">
                      <span style={{ background: regionColour(regions, regionOf(parcel)) }} />
                    </span>
                    <span>
                      <span className="home-pin">{parcel.contractNo}</span>
                      <span className="home-second">
                        {shortDay(parcel.saleDate)}, {regionName(regionOf(parcel))}
                      </span>
                    </span>
                  </button>
                );
              })}
              {recent.length === 0 && <p className="home-empty">Nothing opened yet.</p>}
            </Fold>
          </div>
        )}
      </div>
      <div className="home-menu-foot home-wide-only">
        {!closed && dates && <AboutTheData dates={dates} />}
        <button
          type="button"
          className="home-item"
          aria-label={collapseLabel}
          aria-keyshortcuts="Control+B"
          title={`${collapseLabel} (Ctrl B)`}
          onClick={() => {
            onClosed(!closed);
          }}
        >
          <Icon d={HOME_PATHS.collapse} />
          <span className="home-label home-collapse-name">Collapse</span>
          <kbd className="home-label">Ctrl B</kbd>
        </button>
      </div>
    </aside>
  );
}
