import { Map as MapIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from '../components/ui/button';
import { MAP_STARTS } from '../lib/mapStarts';
import { Link } from '../lib/router';

/**
 * The home page (F-426), drawn after the approved frame drawing (Main): GitHub's home for what
 * it holds, Felt's look (a light page, white cards, a small map picture on each). The first
 * version shows only what works (the owner, 2026-12-03, "What works now, grow it"); saved maps,
 * alerts, figures and search join it as each is built.
 */
export function HomePage() {
  return (
    <section aria-labelledby="home-heading" className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 id="home-heading" className="text-2xl font-semibold tracking-tight">
          Home
        </h1>
        {/* The map one click away (F-426), on every screen since the top bar no longer has it (F-444). */}
        <Button asChild>
          <Link href="/map">
            <MapIcon aria-hidden="true" />
            Open the map
          </Link>
        </Button>
      </div>
      <section aria-labelledby="start-heading" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 id="start-heading" className="text-base font-semibold">
            Start from
          </h2>
          <p className="text-sm text-muted-foreground">
            Maps set up for a question. Each opens on the map, ready to change.
          </p>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {MAP_STARTS.map((start) => (
            <li key={start.key}>
              <Link
                href={`/map?start=${start.key}`}
                className="flex h-full flex-col overflow-hidden rounded-card border bg-card transition-colors duration-(--duration-instant) hover:bg-accent"
              >
                <StartPicture which={start.key} />
                <span className="flex flex-col gap-1 border-t px-3 py-2.5">
                  <span className="text-sm font-semibold">{start.name}</span>
                  <span className="text-xs text-muted-foreground">{start.description}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </section>
  );
}

const WELL_DOTS: readonly (readonly [number, number])[] = [
  [96, 50],
  [112, 44],
  [124, 56],
  [140, 48],
  [150, 60],
  [108, 62],
];
const RIG_MARKS: readonly (readonly [number, number])[] = [
  [70, 30],
  [118, 26],
  [150, 34],
  [96, 50],
  [164, 58],
];

/**
 * A small drawn map for a starting point: land, a band of water, a few grid lines and the kind
 * of thing the map will show. A picture of the idea, not of any data.
 */
function StartPicture({ which }: { which: string }) {
  const marks: Record<string, ReactNode> = {
    duvernay: (
      <>
        <path
          d="M70 52 C 80 28, 150 22, 178 40 C 196 54, 168 76, 120 74 C 92 73, 64 70, 70 52 Z"
          className="fill-card stroke-muted-foreground"
          strokeWidth="1"
        />
        {WELL_DOTS.map(([x, y]) => (
          <circle
            key={`${String(x)}-${String(y)}`}
            cx={x}
            cy={y}
            r="2"
            className="fill-foreground"
          />
        ))}
      </>
    ),
    'land-expiring': (
      <>
        <rect x="62" y="22" width="22" height="16" className="fill-info-subtle stroke-info" />
        <rect x="84" y="22" width="22" height="16" className="fill-info stroke-info" />
        <rect x="62" y="38" width="22" height="16" className="fill-info-subtle stroke-info" />
        <rect x="132" y="44" width="22" height="16" className="fill-info-subtle stroke-info" />
        <rect x="154" y="44" width="22" height="16" className="fill-info stroke-info" />
      </>
    ),
    'recent-rigs': (
      <>
        {RIG_MARKS.map(([x, y]) => (
          <path
            key={`${String(x)}-${String(y)}`}
            d={`M${String(x)} ${String(y - 5)} L${String(x + 5)} ${String(y + 4)} L${String(x - 5)} ${String(y + 4)} Z`}
            className="fill-warning"
          />
        ))}
      </>
    ),
    'gas-pipelines': (
      <>
        <path
          d="M20 60 C 70 50, 90 30, 140 34 S 200 20, 230 26"
          className="fill-none stroke-success"
          strokeWidth="2"
        />
        <path
          d="M60 80 C 90 60, 110 56, 150 58"
          className="fill-none stroke-success"
          strokeWidth="1.5"
        />
      </>
    ),
    'gas-prices': (
      <path
        d="M16 70 L 46 58 L 76 64 L 106 40 L 136 48 L 166 30 L 196 36 L 226 22"
        className="fill-none stroke-foreground"
        strokeWidth="1.5"
      />
    ),
  };
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 240 96"
      preserveAspectRatio="xMidYMid slice"
      className="h-24 w-full bg-muted"
    >
      <path d="M0 74 C 60 64, 130 88, 240 70 L240 96 L0 96 Z" className="fill-info-border" />
      <path d="M60 0 V96 M120 0 V96 M180 0 V96" className="stroke-input" strokeWidth="1" />
      {marks[which]}
    </svg>
  );
}
