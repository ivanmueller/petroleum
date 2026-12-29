import { useEffect, useRef, useState } from 'react';

import type { AskActivity } from './api/activity';
import type { AskAround } from './api/around';
import type { AskLandSales } from './api/landSales';
import type { Me } from './api/me';
import type { AskSites } from './api/sites';
import { Home } from './home/Home';
import { usePage, type Page } from './page';
import { Workspace } from './Workspace';

/**
 * The console's two pages (F-539): Home, which it opens on, and the map workspace as it was. Each
 * is started the first time it is opened; after that the page behind keeps its state (the workspaces,
 * the sale chosen) and its size, out of sight and out of the keyboard's reach.
 */
export function Pages({
  me,
  askSales,
  askActivity,
  askSites,
  askAround,
  onSignOut,
  mapboxToken,
}: {
  me: Me;
  askSales: AskLandSales;
  askActivity: AskActivity;
  askSites: AskSites;
  askAround: AskAround;
  onSignOut: () => void;
  mapboxToken?: string | null;
}) {
  const page = usePage();
  const [started, setStarted] = useState<readonly Page[]>([page]);
  if (!started.includes(page)) setStarted([...started, page]);
  const front = useRef<HTMLDivElement>(null);
  const last = useRef<Page>(page);

  // A page opened from the other takes the focus, whose control is now behind it.
  useEffect(() => {
    if (last.current === page) return;
    last.current = page;
    front.current?.focus();
  }, [page]);

  const frame = (name: Page) => ({
    className: 'page',
    tabIndex: -1,
    inert: page !== name,
    style: { visibility: page === name ? ('visible' as const) : ('hidden' as const) },
    ref: page === name ? front : null,
  });

  return (
    <div className="pages">
      {started.includes('home') && (
        <div {...frame('home')}>
          <Home
            me={me}
            shown={page === 'home'}
            askSales={askSales}
            askActivity={askActivity}
            askSites={askSites}
            askAround={askAround}
            onSignOut={onSignOut}
            {...(mapboxToken === undefined ? {} : { mapboxToken })}
          />
        </div>
      )}
      {started.includes('map') && (
        <div {...frame('map')}>
          <Workspace
            me={me}
            onSignOut={onSignOut}
            {...(mapboxToken === undefined ? {} : { mapboxToken })}
          />
        </div>
      )}
    </div>
  );
}
