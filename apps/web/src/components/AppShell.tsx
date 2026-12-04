import {
  ChevronDown,
  CircleAlert,
  House,
  Keyboard,
  Map as MapIcon,
  Search,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { createContext, useRef, useState, type ReactNode } from 'react';

import { useDemoData } from '../lib/demo';
import { useFrameKeys } from '../lib/frameKeys';
import { useLetterKeys } from '../lib/letterKeys';
import { cn } from '../lib/utils';
import { Link, navigate } from '../lib/router';
import type { ApiHealth } from '../lib/useApiHealth';
import { useMediaQuery } from '../lib/useMediaQuery';
import { BrandMark } from './Brand';
import { ConnectionStatus } from './ConnectionStatus';
import { FrameSearch, Kbd, KeysList, type SearchEntry } from './FrameSearch';
import { ProfileMenu, type ProfileUser } from './ProfileMenu';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Callout } from './ui/callout';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';

/**
 * Where the map page draws its tools on a wide screen: the middle of the top bar (F-440, the
 * map's anchor: one bar across the top with the tools in its middle). Null on every other page
 * and below 1024 px, where the map keeps its tools in a row of its own.
 */
export const FrameTools = createContext<HTMLElement | null>(null);

export type NavSection = 'home' | 'map' | 'team';

interface NavItem {
  id: NavSection;
  href: string;
  label: string;
  Icon: LucideIcon;
}

/** The pages of the menu. Add a page here to give it a place in the menu and the search box. */
const NAV: readonly NavItem[] = [
  { id: 'home', href: '/', label: 'Home', Icon: House },
  { id: 'map', href: '/map', label: 'Map', Icon: MapIcon },
  { id: 'team', href: '/team', label: 'Team', Icon: Users },
];

/** A count beside a menu item, e.g. follow-ups overdue or due today; nothing when zero. */
export type NavCounts = Partial<Record<NavSection, number>>;

function countLabel(label: string, count: number): string | undefined {
  return count > 0 ? `${label}, ${String(count)} overdue or due today` : undefined;
}

/** The logo's place (24 by 24 until there is a logo) and the product's name, linking home. */
function BrandLink({ withName }: { withName: boolean }) {
  const [demo] = useDemoData();
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Link
        href="/"
        aria-label={withName ? undefined : 'Petroleum'}
        className="flex shrink-0 items-center gap-2 rounded-control"
      >
        <BrandMark className="size-6 [&>svg]:size-3.5" />
        {withName && <span className="text-dense font-semibold">Petroleum</span>}
      </Link>
      {demo && (
        <Badge
          variant="caution"
          title="Demo data is on: the workspace shows made-up sellers, buyers and prices. Turn it off in the profile menu."
        >
          Demo
        </Badge>
      )}
    </span>
  );
}

/**
 * The left menu of a wide screen (F-444, direction A; Linear's sidebar, on the window's ground,
 * set off from the page by one line, F-450):
 * the pages, then the saved areas, which arrive with the map's Save area.
 */
function Sidebar({ current, counts }: { current: NavSection | null; counts: NavCounts }) {
  return (
    <nav
      aria-label="Main"
      className="sticky top-topbar flex h-[calc(100dvh-var(--spacing-topbar))] w-sidebar shrink-0 flex-col gap-px overflow-y-auto border-r px-2 pt-1.5 pb-2"
    >
      <ul className="flex flex-col gap-px">
        {NAV.map(({ id, href, label, Icon }) => {
          const count = counts[id] ?? 0;
          return (
            <li key={id}>
              <Link
                href={href}
                aria-current={current === id ? 'page' : undefined}
                aria-label={countLabel(label, count)}
                className="group flex h-7 items-center gap-2 rounded-control px-2 text-dense text-foreground transition-colors duration-(--duration-instant) hover:bg-accent aria-[current=page]:bg-accent aria-[current=page]:font-medium"
              >
                <Icon
                  aria-hidden="true"
                  className="size-4 shrink-0 text-muted-foreground group-aria-[current=page]:text-foreground"
                />
                {label}
                {count > 0 && (
                  <Badge variant="danger" className="ml-auto" aria-hidden="true">
                    {count}
                  </Badge>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
      <h2 className="mt-3 flex h-7 items-center px-2 text-xs font-normal text-muted-foreground">
        Saved areas
      </h2>
      <p className="px-2 text-xs text-muted-foreground">{SAVED_AREAS_NONE}</p>
    </nav>
  );
}

const SAVED_AREAS_NONE = 'None yet. An area is saved from the map once its Save area is built.';

/**
 * The left menu folded into the top bar, on the map page of a wide screen (F-440; the owner,
 * 2026-12-04: the map's anchor has no left menu): the logo's place and the product's name open
 * the pages and the saved areas.
 */
function PagesMenu({ current, counts }: { current: NavSection | null; counts: NavCounts }) {
  const [demo] = useDemoData();
  return (
    <nav aria-label="Main" className="flex min-w-0 items-center gap-2">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="w-auto gap-2 px-1 text-dense">
            <BrandMark className="size-6 [&>svg]:size-3.5" />
            <span className="font-semibold">Petroleum</span>
            <span className="sr-only">: pages and saved areas</span>
            <ChevronDown aria-hidden="true" className="text-muted-foreground" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-60">
          {NAV.map(({ id, href, label, Icon }) => {
            const count = counts[id] ?? 0;
            return (
              <DropdownMenuItem key={id} asChild>
                <Link
                  href={href}
                  aria-current={current === id ? 'page' : undefined}
                  aria-label={countLabel(label, count)}
                  className="aria-[current=page]:font-medium"
                >
                  <Icon aria-hidden="true" />
                  {label}
                  {count > 0 && (
                    <Badge variant="danger" className="ml-auto" aria-hidden="true">
                      {count}
                    </Badge>
                  )}
                </Link>
              </DropdownMenuItem>
            );
          })}
          <DropdownMenuSeparator />
          <DropdownMenuLabel>Saved areas</DropdownMenuLabel>
          <p className="px-2 pb-2 text-xs text-muted-foreground">{SAVED_AREAS_NONE}</p>
        </DropdownMenuContent>
      </DropdownMenu>
      {demo && (
        <Badge
          variant="caution"
          title="Demo data is on: the workspace shows made-up sellers, buyers and prices. Turn it off in the profile menu."
        >
          Demo
        </Badge>
      )}
    </nav>
  );
}

/**
 * The phone's tabs along the bottom (F-444: direction A's bottom, under B's top), one a page;
 * the current one marked with a line above it and in bold, not by colour alone.
 */
function TabBar({ current, counts }: { current: NavSection | null; counts: NavCounts }) {
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-(--z-topbar) flex h-tabbar border-t bg-card"
    >
      {NAV.map(({ id, href, label, Icon }) => {
        const count = counts[id] ?? 0;
        return (
          <Link
            key={id}
            href={href}
            aria-current={current === id ? 'page' : undefined}
            aria-label={countLabel(label, count)}
            className="relative flex flex-1 flex-col items-center justify-center gap-0.5 border-t-2 border-transparent text-2xs text-muted-foreground aria-[current=page]:border-foreground aria-[current=page]:font-semibold aria-[current=page]:text-foreground"
          >
            <Icon aria-hidden="true" className="size-5" />
            {label}
            {count > 0 && (
              <Badge
                variant="danger"
                className="absolute top-1 left-[calc(50%+0.5rem)] px-1 py-0"
                aria-hidden="true"
              >
                {count}
              </Badge>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

/**
 * The frame around every signed-in page (F-444, the owner's choice of 2026-12-04; the design
 * record `docs/design/screens/frame.md`). From 1024 px: a bar across the top on the window's
 * tinted ground (the logo and name, the page's name, search in the middle, the keys, the server's
 * state and the person), the left menu under it on the same ground, each set off by one line, and
 * the page white and flush to the window's edges (F-450, the owner's choice of 2026-12-04). Below
 * 1024 px: a header (the logo, the page's name, search, the person) and tabs along the bottom.
 */
export function AppShell({
  current,
  health,
  user,
  counts = {},
  fullBleed = false,
  children,
}: {
  current: NavSection | null;
  health: ApiHealth;
  user?: ProfileUser;
  counts?: NavCounts;
  /** The map's page: the panel holds the map edge to edge, with no page margins. */
  fullBleed?: boolean;
  children: ReactNode;
}) {
  // Tailwind's `lg`: from here the left menu and the full top bar; below it the phone's frame.
  const wide = useMediaQuery('(min-width: 1024px)', false);
  // The map page of a wide screen (F-440): one white bar with the map's tools in its middle, no
  // left menu, the map to the window's edges.
  const bar = wide && fullBleed;
  const [tools, setTools] = useState<HTMLElement | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [keysOpen, setKeysOpen] = useState(false);
  const signedIn = user !== undefined;
  const page = NAV.find((item) => item.id === current);

  const [letters] = useLetterKeys();
  // Where the keyboard was when search or the list of keys opened, to go back to when it closes;
  // after a page was chosen in search, the new page's content instead (F-444-R1-01).
  const returnTo = useRef<HTMLElement | null>(null);
  const toPage = useRef(false);

  function remember() {
    const active = document.activeElement;
    returnTo.current = active instanceof HTMLElement ? active : null;
  }
  function openSearch() {
    remember();
    setSearchOpen(true);
  }
  function openKeys() {
    remember();
    setKeysOpen(true);
  }
  function go(href: string) {
    toPage.current = true;
    navigate(href);
  }
  function restoreFocus(event: Event) {
    event.preventDefault();
    if (toPage.current) {
      toPage.current = false;
      document.getElementById('main')?.focus();
    } else if (returnTo.current?.isConnected) {
      returnTo.current.focus();
    }
  }

  useFrameKeys(signedIn && !searchOpen && !keysOpen, letters, (act) => {
    if (act === 'search') openSearch();
    else if (act === 'keys') openKeys();
    else navigate(act === 'home' ? '/' : '/map');
  });

  const entries: SearchEntry[] = [
    ...NAV.map(({ id, href, label, Icon }) => ({
      id,
      label,
      Icon,
      run: () => {
        go(href);
      },
    })),
    {
      id: 'keys',
      label: 'Keys',
      Icon: Keyboard,
      // From search to the keys, the keyboard goes back where it was before search opened.
      run: () => {
        setKeysOpen(true);
      },
    },
  ];

  return (
    <div
      className={cn(
        'flex flex-col bg-page text-foreground',
        fullBleed ? 'h-dvh' : 'min-h-dvh',
        // Room under the page for the phone's tabs, which stay at the foot of the screen.
        !wide && 'pb-tabbar',
      )}
    >
      <a
        href="#main"
        className="sr-only z-(--z-popover) rounded-control bg-primary px-3 py-2 text-sm text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      {bar ? (
        <header className="sticky top-0 z-(--z-topbar) grid h-topbar shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 border-b bg-card px-2">
          <div className="flex min-w-0 items-center gap-2">
            <PagesMenu current={current} counts={counts} />
            <p className="min-w-0 truncate text-dense text-muted-foreground">{page?.label}</p>
          </div>
          <div ref={setTools} className="flex min-w-0 items-center justify-center" />
          <div className="flex items-center justify-end gap-1">
            {signedIn && (
              <Button
                variant="ghost"
                size="icon-sm"
                aria-keyshortcuts={letters ? '/ Control+K Meta+K' : 'Control+K Meta+K'}
                onClick={openSearch}
              >
                <Search aria-hidden="true" />
                <span className="sr-only">Search</span>
              </Button>
            )}
            {signedIn && (
              <Button
                variant="ghost"
                size="icon-sm"
                {...(letters && { 'aria-keyshortcuts': '?' })}
                onClick={openKeys}
              >
                <Keyboard aria-hidden="true" />
                <span className="sr-only">Keys</span>
              </Button>
            )}
            <ConnectionStatus health={health} />
            {user && <ProfileMenu {...user} showName />}
          </div>
        </header>
      ) : (
        <header
          className={cn(
            'sticky top-0 z-(--z-topbar) flex h-topbar shrink-0 items-center gap-1 bg-page',
            wide
              ? 'grid grid-cols-[var(--spacing-sidebar)_1fr_minmax(0,var(--spacing-search))_1fr] gap-0 border-b pr-2.5'
              : 'border-b bg-card pr-1 pl-3',
          )}
        >
          <div className={cn('flex items-center', wide && 'px-3.5')}>
            <BrandLink withName={wide} />
          </div>
          <p
            className={cn(
              'min-w-0 truncate text-dense font-semibold',
              wide ? 'pl-2' : 'flex-1 pl-2 text-sm',
            )}
          >
            {page?.label}
          </p>
          {signedIn &&
            (wide ? (
              <button
                type="button"
                aria-label="Search"
                // The keys shown are the ones that work: "/" only while single-key shortcuts are on.
                aria-keyshortcuts={letters ? '/ Control+K Meta+K' : 'Control+K Meta+K'}
                onClick={openSearch}
                className="flex h-7.5 items-center gap-2 rounded-control border bg-card px-2.5 text-left text-dense text-muted-foreground transition-colors duration-(--duration-instant) hover:text-foreground"
              >
                <Search aria-hidden="true" className="size-3.5 shrink-0" />
                Search
                <Kbd className="ml-auto">{letters ? '/' : 'Ctrl K'}</Kbd>
              </button>
            ) : (
              <Button variant="ghost" size="icon" className="size-10" onClick={openSearch}>
                <Search aria-hidden="true" className="size-5!" />
                <span className="sr-only">Search</span>
              </Button>
            ))}
          <div className="flex items-center justify-end gap-1.5">
            <ConnectionStatus health={health} />
            {signedIn && wide && (
              <Button
                variant="ghost"
                size="icon-sm"
                {...(letters && { 'aria-keyshortcuts': '?' })}
                onClick={openKeys}
              >
                <Keyboard aria-hidden="true" />
                <span className="sr-only">Keys</span>
              </Button>
            )}
            {user && <ProfileMenu {...user} showName={wide} />}
          </div>
        </header>
      )}
      <div className={cn('flex flex-1', fullBleed && 'min-h-0')}>
        {wide && !bar && <Sidebar current={current} counts={counts} />}
        <main
          id="main"
          tabIndex={-1}
          className={cn(
            // White and flush to the window's edges, under the bar and beside the menu (F-450).
            'flex min-w-0 flex-1 flex-col bg-card outline-none',
            fullBleed && 'min-h-0 overflow-hidden',
          )}
        >
          <div
            className={cn(
              'flex w-full flex-1 flex-col',
              fullBleed ? 'min-h-0' : 'mx-auto max-w-content gap-6 px-4 py-6 lg:px-8 lg:py-8',
            )}
          >
            {user?.check === 'error' && (
              <Callout
                variant="danger"
                icon={CircleAlert}
                role="alert"
                className={cn(fullBleed && 'm-3')}
              >
                <p>
                  <strong>The server could not confirm your session.</strong> Reload the page to try
                  again. If this keeps happening, sign out and sign in again.
                </p>
              </Callout>
            )}
            <FrameTools value={bar ? tools : null}>{children}</FrameTools>
          </div>
        </main>
      </div>
      {!wide && <TabBar current={current} counts={counts} />}
      {signedIn && (
        <>
          <FrameSearch
            open={searchOpen}
            onOpenChange={setSearchOpen}
            entries={entries}
            onCloseAutoFocus={restoreFocus}
          />
          <KeysList
            open={keysOpen}
            onOpenChange={setKeysOpen}
            letters={letters}
            onCloseAutoFocus={restoreFocus}
          />
        </>
      )}
    </div>
  );
}
