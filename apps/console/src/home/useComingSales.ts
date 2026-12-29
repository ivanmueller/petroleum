// The one rule for what the home page keeps of the land sales (F-540): one answer, in the open page's
// memory only. It is asked for when the page starts, on Try again, and on a new day in Alberta; the
// answer before stays on show until the new one is in, and a failure drops it and says so. Unmounted
// (sign-out unmounts the pages): the request is stopped and the answer dropped.

import { useCallback, useEffect, useMemo, useState } from 'react';

import type { AskLandSales, LandSales, LandSalesResult } from '../api/landSales';
import { useToday } from '../wells/useToday';
import { comingSales, lastSale, type Sale } from './model';
import { daysBefore } from './nearby';

/** The last sale is asked for with the coming ones: sales are two to three weeks apart, four at New Year. */
const LAST_WITHIN_DAYS = 45;

export type ComingSales =
  | { phase: 'loading' }
  | { phase: 'failed' }
  | { phase: 'no-access' }
  | { phase: 'second-factor' }
  | { phase: 'ready'; answer: LandSales; sales: readonly Sale[]; last: Sale | null };

export function useComingSales(ask: AskLandSales) {
  const today = useToday();
  const [attempt, setAttempt] = useState(0);
  const [got, setGot] = useState<LandSales | 'loading' | Exclude<LandSalesResult['kind'], 'ok'>>(
    'loading',
  );
  useEffect(() => {
    const controller = new AbortController();
    void ask(daysBefore(today, LAST_WITHIN_DAYS), controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setGot(result.kind === 'ok' ? result.answer : result.kind);
    });
    return () => {
      controller.abort();
    };
  }, [ask, today, attempt]);
  const state = useMemo<ComingSales>(
    () =>
      typeof got === 'string'
        ? { phase: got }
        : {
            phase: 'ready',
            answer: got,
            sales: comingSales(got, today),
            last: lastSale(got, today),
          },
    [got, today],
  );
  const retry = useCallback(() => {
    setGot('loading');
    setAttempt((n) => n + 1);
  }, []);
  return { state, today, retry };
}
