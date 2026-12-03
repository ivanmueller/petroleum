import { Map as MapIcon } from 'lucide-react';

import { PageHeader } from '../components/PageHeader';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { MAP_STARTS, startLayers } from '../lib/mapStarts';
import { Link } from '../lib/router';

/**
 * The home page (F-426; GitHub's home with Linear's calm, Felt's look): the map one click away
 * and where to start from. The first version shows only what works (the owner, 2026-12-03,
 * "What works now, grow it"); saved maps, alerts and figures join it as each is built.
 */
export function HomePage() {
  return (
    <section aria-labelledby="home-heading" className="flex flex-col gap-8">
      <PageHeader
        id="home-heading"
        title="Home"
        description="Open the map, or start from a view that is already set up."
        actions={
          <Button asChild>
            <Link href="/map">
              <MapIcon aria-hidden="true" />
              Open the map
            </Link>
          </Button>
        }
      />
      <section aria-labelledby="start-heading" className="flex flex-col gap-3">
        <h2 id="start-heading" className="text-base font-semibold">
          Start from
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {MAP_STARTS.map((start) => (
            <li key={start.key}>
              <Link
                href={`/map?start=${start.key}`}
                className="flex h-full flex-col gap-2 rounded-card border bg-card p-4 shadow-xs transition-colors hover:bg-accent"
              >
                <span className="text-sm font-semibold">{start.name}</span>
                <span className="text-sm text-muted-foreground">{start.description}</span>
                <span className="mt-auto flex flex-wrap gap-1 pt-1">
                  {startLayers(start).map((layer) => (
                    <Badge key={layer} variant="outline">
                      {layer}
                    </Badge>
                  ))}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </section>
  );
}
