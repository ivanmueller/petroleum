// What the rankings and What changed read (F-540), kept as useComingSales.ts keeps the sales: one
// answer in the open page's memory, asked for at the start, on Try again and on a new day in Alberta;
// a failure of any part drops it all, so no ranking is made from part of its measures.

import { useCallback, useEffect, useState } from 'react';

import type { Activity, AskActivity } from '../api/activity';
import type { AskLandSales, SaleParcel } from '../api/landSales';
import type { AskSites, Sites } from '../api/sites';
import type { Day } from './model';
import { PAST_YEARS } from './nearby';

export type Surroundings =
  | { phase: 'loading' }
  | { phase: 'failed' }
  | {
      phase: 'ready';
      past: readonly SaleParcel[];
      /** Each past sale's results on the department's site, by its day. */
      results: ReadonlyMap<string, string>;
      activity: Activity;
      /** Null when no list of them has been loaded. */
      sites: Sites | null;
      cut: boolean;
    };

/** The same day some years before; 29 February is 1 March where the year has none. */
export function yearsBefore(day: Day, years: number): Day {
  const [y = 0, m = 1, d = 1] = day.split('-').map(Number);
  return new Date(Date.UTC(y - years, m - 1, d)).toISOString().slice(0, 10);
}

export function useNearby(
  askSales: AskLandSales,
  askActivity: AskActivity,
  askSites: AskSites,
  today: Day,
) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<Surroundings>({ phase: 'loading' });
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void Promise.all([
      askSales(yearsBefore(today, PAST_YEARS), signal, today),
      askActivity(signal),
      askSites(signal),
    ]).then(([past, activity, sites]) => {
      if (signal.aborted) return;
      setState(
        past.kind === 'ok' && activity && sites
          ? {
              phase: 'ready',
              past: past.answer.parcels,
              results: past.answer.results,
              activity,
              sites: sites === 'none' ? null : sites,
              cut: past.answer.truncated || activity.truncated,
            }
          : { phase: 'failed' },
      );
    });
    return () => {
      controller.abort();
    };
  }, [askSales, askActivity, askSites, today, attempt]);
  const retry = useCallback(() => {
    setState({ phase: 'loading' });
    setAttempt((n) => n + 1);
  }, []);
  return { state, retry };
}
