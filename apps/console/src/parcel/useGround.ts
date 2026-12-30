// The same rule as useAround.ts for what Rights and geology reads: one parcel's, in the open page's
// memory only. The ground's layers and the land held are asked for with the page (Overview says a line
// of each; the land held with the 2 km around it, which Land lists), the rock's samples once the part is first opened. Another parcel, Try again, or leaving the
// page stops what is being asked and drops what was kept.

import { useCallback, useEffect, useState } from 'react';

import type { AskAround } from '../api/around';
import type { GroundLayers, HeldLand, RockSamples } from '../api/ground';
import type { Box } from '../wells/answer';
import { LAND_KM, widened } from './holders';

export type Asked<T> = { phase: 'loading' } | { phase: 'failed' } | { phase: 'ready'; answer: T };
export interface GroundState {
  layers: Asked<GroundLayers>;
  held: Asked<HeldLand>;
  samples: Asked<RockSamples>;
}
const LOADING = { phase: 'loading' } as const;
/** The one play with samples of its rock. */
const PLAY = 'duvernay';

export function useAsked<T>(
  ask: ((signal: AbortSignal) => Promise<T | null>) | null,
  attempt: number,
) {
  const [state, setState] = useState<Asked<T>>(LOADING);
  useEffect(() => {
    setState(LOADING);
    if (!ask) return;
    const controller = new AbortController();
    void ask(controller.signal).then((answer) => {
      if (controller.signal.aborted) return;
      setState(answer === null ? { phase: 'failed' } : { phase: 'ready', answer });
    });
    return () => {
      controller.abort();
    };
  }, [ask, attempt]);
  return state;
}

/** `box` must be the same object while the parcel is. */
export function useGround(ask: AskAround, box: Box | null, rock: boolean) {
  const [attempt, setAttempt] = useState(0);
  const layers = useCallback(
    (signal: AbortSignal) => (box ? ask.layers(box, signal) : Promise.resolve(null)),
    [ask, box],
  );
  const held = useCallback(
    (signal: AbortSignal) =>
      box ? ask.held(widened(box, LAND_KM), signal) : Promise.resolve(null),
    [ask, box],
  );
  const samples = useCallback((signal: AbortSignal) => ask.samples(PLAY, signal), [ask]);
  const retry = useCallback(() => {
    setAttempt((n) => n + 1);
  }, []);
  return {
    layers: useAsked(layers, attempt),
    held: useAsked(held, attempt),
    samples: useAsked(rock ? samples : null, attempt),
    retry,
  };
}
