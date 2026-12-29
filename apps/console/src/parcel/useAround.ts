// The one rule for what a parcel's page keeps of the records around it (F-550): one parcel's, in the
// open page's memory only. Another parcel, Try again, or leaving the page stops what is being asked
// and drops what was kept; sign-out takes the page away, and all of it. The wells are asked for once
// around the parcel; then the production of the closest, a few at a time, shown together when all have
// answered, so no middle is of part of them. One that failed is said, and never read as no production.

import { PIPELINE_LEVELS } from '@grain/domain';
import { useCallback, useEffect, useState } from 'react';

import type { AroundWells, AskAround } from '../api/around';
import { mergeSquares, type PipelineLine } from '../pipelines/lines';
import { viewSquares } from '../pipelines/squares';
import type { ProductionAnswer } from '../wells/production';
import type { Point } from '../home/nearby';
import { boxAround, wellsNear, type NearWell } from './around';

/** The most wells whose production is asked for, one request each. */
export const WELLS_ASKED = 24;
const AT_ONCE = 6;

export type WellsState =
  | { phase: 'loading' }
  | { phase: 'failed' }
  | {
      phase: 'ready';
      answer: AroundWells;
      wells: NearWell[];
      /** Of the closest wells, those that answered; null until all have. */
      production: ReadonlyMap<string, ProductionAnswer> | null;
      /** How many of the closest did not. */
      failed: number;
    };

export type PipesState =
  | { phase: 'loading' }
  | { phase: 'failed' }
  /** No pipeline is loaded here, or not for the whole of it. */
  | { phase: 'not-loaded' }
  | { phase: 'ready'; lines: PipelineLine[]; fileDate: string | null; truncated: boolean };

export function useAround(ask: AskAround, x: number | null, y: number | null) {
  const [attempt, setAttempt] = useState(0);
  const [wells, setWells] = useState<WellsState>({ phase: 'loading' });
  const [pipes, setPipes] = useState<PipesState>({ phase: 'loading' });
  useEffect(() => {
    setWells({ phase: 'loading' });
    setPipes({ phase: 'loading' });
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
      const waiting = near.slice(0, WELLS_ASKED).map((w) => w.uwi);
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

    const readPipes = async () => {
      const squares = viewSquares(box, PIPELINE_LEVELS.near.from);
      if (squares.kind !== 'squares') {
        setPipes({ phase: 'not-loaded' });
        return;
      }
      const answers = await Promise.all(
        squares.tiles.map((tile) => ask.pipelines(tile, squares.level, signal)),
      );
      if (stopped()) return;
      try {
        const sound = answers.filter((a) => a !== null);
        if (sound.length < answers.length) throw new Error('A square did not answer.');
        const { load, lines, truncated } = mergeSquares(sound);
        const whole =
          load !== null &&
          load.area.west <= box.west &&
          load.area.south <= box.south &&
          load.area.east >= box.east &&
          load.area.north >= box.north;
        setPipes(
          whole
            ? { phase: 'ready', lines, truncated, fileDate: load.fileDate }
            : { phase: 'not-loaded' },
        );
      } catch {
        setPipes({ phase: 'failed' });
      }
    };

    void readWells();
    void readPipes();
    return () => {
      controller.abort();
    };
  }, [ask, x, y, attempt]);
  const retry = useCallback(() => {
    setAttempt((n) => n + 1);
  }, []);
  return { wells, pipes, retry };
}
