// The one rule for what a parcel's page keeps of the records around it (F-550): one parcel's, in the
// open page's memory only. Another parcel, Try again, or leaving the page stops what is being asked
// and drops what was kept; sign-out takes the page away, and all of it. The wells are asked for once
// around the parcel; then the production of some (`chosen.ts`), a few at a time, shown together when all have
// answered, so no middle is of part of them. One that failed is said, and never read as no production.

import { useCallback, useEffect, useState } from 'react';

import type { AroundWells, AskAround } from '../api/around';
import type { ProductionAnswer } from '../wells/production';
import type { Point } from '../home/nearby';
import { askedFor } from './chosen';
import { boxAround, sitesNear, wellsNear, type NearWell } from './around';

const AT_ONCE = 6;

export type WellsState =
  | { phase: 'loading' }
  | { phase: 'failed' }
  | {
      phase: 'ready';
      answer: AroundWells;
      wells: NearWell[];
      /** Of the wells asked for (`askedFor`), those that answered; null until all have. */
      production: ReadonlyMap<string, ProductionAnswer> | null;
      /** How many of them did not. */
      failed: number;
    };

export type SitesState =
  | { phase: 'loading' }
  | { phase: 'failed' }
  /** Null when no list of them has been loaded. */
  | { phase: 'ready'; fileDate: string | null; found: ReturnType<typeof sitesNear> | null };

export function useAround(
  ask: AskAround,
  x: number | null,
  y: number | null,
  /** The zones whose first year is looked for (`zonesCounted`); the same one while the parcel is. */
  zones: ReadonlySet<number>,
) {
  const [attempt, setAttempt] = useState(0);
  const [wells, setWells] = useState<WellsState>({ phase: 'loading' });
  const [sites, setSites] = useState<SitesState>({ phase: 'loading' });
  useEffect(() => {
    setWells({ phase: 'loading' });
    setSites({ phase: 'loading' });
    if (x === null || y === null) return;
    const at: Point = [x, y];
    const controller = new AbortController();
    const { signal } = controller;
    const box = boxAround(at);
    const stopped = () => signal.aborted;

    const readWells = async () => {
      const answer = await ask.wells(box, signal);
      if (stopped()) return;
      if (!answer) {
        setWells({ phase: 'failed' });
        return;
      }
      const near = wellsNear(at, answer);
      const ready = { phase: 'ready' as const, answer, wells: near };
      setWells({ ...ready, production: null, failed: 0 });
      const waiting = askedFor(near, answer, zones).map((w) => w.uwi);
      const found = new Map<string, ProductionAnswer>();
      let failed = 0;
      const next = async () => {
        for (let uwi = waiting.shift(); uwi !== undefined; uwi = waiting.shift()) {
          const months = await ask.production(uwi, signal);
          if (stopped()) return;
          if (months) found.set(uwi, months);
          else failed += 1;
        }
      };
      await Promise.all(Array.from({ length: AT_ONCE }, next));
      if (stopped()) return;
      // A load that ended meanwhile: months of two loads are not set side by side.
      const loads = new Set([...found.values()].map((a) => a.source.revision));
      if (loads.size > 1) setWells({ phase: 'failed' });
      else setWells({ ...ready, production: found, failed });
    };

    const readSites = async () => {
      const answer = await ask.sites(box, signal);
      if (stopped()) return;
      setSites(
        answer === null
          ? { phase: 'failed' }
          : answer === 'none'
            ? { phase: 'ready', found: null, fileDate: null }
            : { phase: 'ready', found: sitesNear(at, answer), fileDate: answer.fileDate },
      );
    };

    void readWells();
    void readSites();
    return () => {
      controller.abort();
    };
  }, [ask, x, y, zones, attempt]);
  const retry = useCallback(() => {
    setAttempt((n) => n + 1);
  }, []);
  return { wells, sites, retry };
}
