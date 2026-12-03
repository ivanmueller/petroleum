import { CircleAlert, House, Map as MapIcon, Menu, Users, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import { cn } from '../lib/utils';
import { Link } from '../lib/router';
import type { ApiHealth } from '../lib/useApiHealth';
import { useMediaQuery } from '../lib/useMediaQuery';
import { Brand, BrandMark } from './Brand';
import { ConnectionStatus } from './ConnectionStatus';
import { ProfileMenu, type ProfileUser } from './ProfileMenu';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Callout } from './ui/callout';
import { Sheet, SheetContent, SheetTrigger } from './ui/sheet';

export type NavSection = 'home' | 'map' | 'team';

interface NavItem {
  id: NavSection;
  href: string;
  label: string;
  Icon: LucideIcon;
}

/** The left menu. Add a page here to give it a place in the menu. */
const NAV: readonly NavItem[] = [
  { id: 'home', href: '/', label: 'Home', Icon: House },
  { id: 'map', href: '/map', label: 'Map', Icon: MapIcon },
  { id: 'team', href: '/team', label: 'Team', Icon: Users },
];

const itemClass = 'flex h-9 items-center gap-3 rounded-control px-3 text-sm font-medium';

/** A count beside a menu item, e.g. follow-ups overdue or due today; nothing when zero. */
export type NavCounts = Partial<Record<NavSection, number>>;

function SidebarContent({
  current,
  counts,
  onNavigate,
}: {
  current: NavSection | null;
  counts: NavCounts;
  onNavigate?: () => void;
}) {
  return (
    <>
      <div className="flex h-topbar shrink-0 items-center border-b border-sidebar-border px-4">
        <Brand />
      </div>
      <nav aria-label="Main" className="flex flex-1 flex-col gap-6 overflow-y-auto p-3">
        <ul className="flex flex-col gap-0.5">
          {NAV.map(({ id, href, label, Icon }) => (
            <li key={id}>
              <Link
                href={href}
                aria-current={current === id ? 'page' : undefined}
                aria-label={
                  (counts[id] ?? 0) > 0
                    ? `${label}, ${String(counts[id])} overdue or due today`
                    : undefined
                }
                onClick={onNavigate}
                className={`${itemClass} text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground aria-[current=page]:bg-sidebar-accent aria-[current=page]:text-sidebar-accent-foreground`}
              >
                <Icon aria-hidden="true" className="size-4 shrink-0" />
                {label}
                {(counts[id] ?? 0) > 0 && (
                  <>
                    <Badge variant="danger" className="ml-auto" aria-hidden="true">
                      {counts[id]}
                    </Badge>
                  </>
                )}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}

/**
 * The slim menu of a wide screen (F-426, the frame drawing; Linear's rail): the mark, then one
 * icon a page, each named for screen readers and on hover. The current page is filled.
 */
function Rail({ current, counts }: { current: NavSection | null; counts: NavCounts }) {
  return (
    <>
      <div className="flex h-topbar shrink-0 items-center justify-center">
        <Link href="/" aria-label="Petroleum, home" className="rounded-control">
          <BrandMark />
        </Link>
      </div>
      <nav aria-label="Main" className="flex flex-1 flex-col items-center gap-1 pt-1">
        {NAV.map(({ id, href, label, Icon }) => {
          const count = counts[id] ?? 0;
          return (
            <Link
              key={id}
              href={href}
              title={label}
              aria-current={current === id ? 'page' : undefined}
              aria-label={count > 0 ? `${label}, ${String(count)} overdue or due today` : label}
              className="relative flex size-10 items-center justify-center rounded-control text-muted-foreground transition-colors hover:bg-accent hover:text-foreground aria-[current=page]:bg-accent aria-[current=page]:text-foreground"
            >
              <Icon aria-hidden="true" className="size-4.5" />
              {count > 0 && (
                <Badge
                  variant="danger"
                  className="absolute -top-0.5 -right-0.5 px-1 py-0"
                  aria-hidden="true"
                >
                  {count}
                </Badge>
              )}
            </Link>
          );
        })}
      </nav>
    </>
  );
}

/**
 * The frame around every signed-in page: the menu on the left (a slide-over panel on
 * screens narrower than 1024 px) and a top bar with the connection dot and the profile menu.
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
  /**
   * The map's page (F-427): on a wide screen the rail and the page filling the rest, with no
   * top bar and no page margins; below 1024 px the top bar stays, with its menu button.
   */
  fullBleed?: boolean;
  children: ReactNode;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  // Tailwind's `lg`: from here the menu is always shown, so the slide-over closes, and stays
  // closed if the window narrows again (state adjusted during render, as React advises).
  const wide = useMediaQuery('(min-width: 1024px)', false);
  const [wasWide, setWasWide] = useState(wide);
  if (wide !== wasWide) {
    setWasWide(wide);
    if (wide) setMenuOpen(false);
  }
  return (
    <div className={cn('bg-page text-foreground', fullBleed ? 'h-dvh' : 'min-h-dvh')}>
      <a
        href="#main"
        className="sr-only z-(--z-popover) rounded-control bg-primary px-3 py-2 text-sm text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <div className="fixed inset-y-0 left-0 z-(--z-sidebar) hidden w-rail flex-col border-r bg-card lg:flex">
        <Rail current={current} counts={counts} />
      </div>
      <div className={cn('flex flex-col lg:pl-rail', fullBleed ? 'h-dvh' : 'min-h-dvh')}>
        <header
          className={cn(
            'sticky top-0 z-(--z-topbar) flex h-topbar shrink-0 items-center gap-2 border-b bg-card px-4 lg:px-8',
            fullBleed && 'lg:hidden',
          )}
        >
          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="-ml-2 lg:hidden">
                <Menu aria-hidden="true" className="size-5!" />
                <span className="sr-only">Open menu</span>
              </Button>
            </SheetTrigger>
            <SheetContent title="Menu">
              <SidebarContent
                current={current}
                counts={counts}
                onNavigate={() => {
                  setMenuOpen(false);
                }}
              />
            </SheetContent>
          </Sheet>
          <div className="lg:hidden">
            <Brand />
          </div>
          <div className="ml-auto flex items-center gap-2">
            {/* The map one click away from every page (F-426); on a phone the home page has it. */}
            {user && (
              <Button asChild size="sm" className="mr-2 hidden lg:inline-flex">
                <Link href="/map">
                  <MapIcon aria-hidden="true" />
                  Open the map
                </Link>
              </Button>
            )}
            <ConnectionStatus health={health} />
            {user && <ProfileMenu {...user} />}
          </div>
        </header>
        <main
          id="main"
          tabIndex={-1}
          className={cn(
            'flex w-full flex-1 flex-col outline-none',
            fullBleed ? 'min-h-0' : 'mx-auto max-w-content gap-6 px-4 py-6 lg:px-8 lg:py-8',
          )}
        >
          {user?.check === 'error' && (
            <Callout variant="danger" icon={CircleAlert} role="alert">
              <p>
                <strong>The server could not confirm your session.</strong> Reload the page to try
                again. If this keeps happening, sign out and sign in again.
              </p>
            </Callout>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
