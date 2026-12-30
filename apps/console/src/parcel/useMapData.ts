// What only a parcel's map reads (F-554): the land held and the rock for MAP_KM around it, and the
// pipelines, which Access lists too, each asked for once the part that needs it is first on show, by the
// rule of useGround.ts.

import { useCallback, useState } from 'react';

import type { AskAround } from '../api/around';
import type { GroundLayers, LandMap } from '../api/ground';
import type { NearPipes } from '../api/pipelines';
import type { Box } from '../wells/answer';
import { MAP_KM } from './landView';
import { widened } from './holders';
import { useAsked, type Asked } from './useGround';

export interface MapData {
  land: Asked<LandMap>;
  rock: Asked<GroundLayers>;
  pipes: Asked<NearPipes | 'none'>;
  retry: () => void;
}
export type Wanted = Record<'land' | 'rock' | 'pipes', boolean>;

/** `box` must be the same object while the parcel is. */
export function useMapData(ask: AskAround, box: Box | null, wanted: Wanted): MapData {
  const [attempt, setAttempt] = useState(0);
  const [asked, setAsked] = useState<Wanted>(wanted);
  // Once asked for it is kept while the page is open.
  const land = asked.land || wanted.land;
  const rock = asked.rock || wanted.rock;
  const pipes = asked.pipes || wanted.pipes;
  if (land !== asked.land || rock !== asked.rock || pipes !== asked.pipes)
    setAsked({ land, rock, pipes });
  const askLand = useCallback(
    (signal: AbortSignal) =>
      box ? ask.landMap(widened(box, MAP_KM), signal) : Promise.resolve(null),
    [ask, box],
  );
  const askRock = useCallback(
    (signal: AbortSignal) =>
      box ? ask.layers(widened(box, MAP_KM), signal) : Promise.resolve(null),
    [ask, box],
  );
  const askPipes = useCallback(
    (signal: AbortSignal) =>
      box ? ask.pipes(widened(box, MAP_KM), signal) : Promise.resolve(null),
    [ask, box],
  );
  const retry = useCallback(() => {
    setAttempt((n) => n + 1);
  }, []);
  return {
    land: useAsked(land ? askLand : null, attempt),
    rock: useAsked(rock ? askRock : null, attempt),
    pipes: useAsked(pipes ? askPipes : null, attempt),
    retry,
  };
}
