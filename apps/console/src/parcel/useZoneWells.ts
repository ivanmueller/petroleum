// The one rule for what the Wells page keeps of the production it compares and lists (F-558-9; useAround.ts has
// the page's other). It is asked for once the part is first opened, one zone's wells at a time, closest
// first, WELLS_TOGETHER in a request and two requests at once, and shown only when all have answered.
// What is kept belongs to the one list of wells it was asked for and is in the open page's memory
// only: a new list, whoever asked for it, Try again, another parcel or leaving the page stops what is
// being asked and drops it all. The wells compared and those only listed (F-575) are asked for
// together. One request refused, or answers of two loads, is "failed", and never read as no production.

import { useCallback, useEffect, useMemo, useState } from 'react';

import { WELLS_TOGETHER, type AroundWells, type AskAround, type PlayMonths } from '../api/around';
import type { ProductionAnswer } from '../wells/production';
import { listedRead, sideBySide } from './chosen';
import type { Asked } from './useGround';
import type { ZoneWells } from './wellsPage';

const AT_ONCE = 2;
export type Production = ReadonlyMap<string, ProductionAnswer>;

/** Every one of them, all of one load; else null. */
async function productionOf(
  ask: AskAround,
  uwis: readonly string[],
  signal: AbortSignal,
): Promise<Production | null> {
  const batches: string[][] = [];
  for (let i = 0; i < uwis.length; i += WELLS_TOGETHER)
    batches.push(uwis.slice(i, i + WELLS_TOGETHER));
  const found = new Map<string, ProductionAnswer>();
  // One refused is enough: the rest are not asked for.
  const refuse = () => batches.splice(0);
  const next = async () => {
    for (let batch = batches.shift(); batch; batch = batches.shift()) {
      const answer = await ask.productions(batch, signal);
      if (!answer || signal.aborted) refuse();
      else for (const [uwi, months] of answer) found.set(uwi, months);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, next));
  const loads = new Set([...found.values()].map((a) => a.source.revision));
  // Short of one: a request was refused.
  return found.size < uwis.length || loads.size > 1 ? null : found;
}

interface Kept<T> {
  list: unknown;
  attempt: number;
  /** Null for what could not be read: it is asked for again only by Try again. */
  found: ReadonlyMap<string, T | null>;
}

/** Answers by key, for as long as the list and the attempt are the same; null with nothing to ask. */
function useKept<T>(
  key: string | null,
  load: (key: string, signal: AbortSignal) => Promise<T | null>,
  list: unknown,
  attempt: number,
): Asked<T> | null {
  const [kept, setKept] = useState<Kept<T>>({ list, attempt, found: new Map() });
  const mine = kept.list === list && kept.attempt === attempt;
  const answer = key !== null && mine ? kept.found.get(key) : undefined;
  const asked = answer !== undefined;
  useEffect(() => {
    if (key === null || asked) return;
    const controller = new AbortController();
    void load(key, controller.signal).then((next) => {
      if (controller.signal.aborted) return;
      setKept((before) => ({
        ...{ list, attempt },
        found: new Map([
          ...(before.list === list && before.attempt === attempt ? before.found : []),
          [key, next],
        ]),
      }));
    });
    return () => {
      controller.abort();
    };
  }, [key, asked, load, list, attempt]);
  return useMemo(
    () =>
      key === null
        ? null
        : answer === undefined
          ? { phase: 'loading' }
          : answer === null
            ? { phase: 'failed' }
            : { phase: 'ready', answer },
    [key, answer],
  );
}

export interface Compared {
  /** Of the wells compared alone. Null with no well of the zone that makes oil or gas; with none to compare, ready and empty. */
  production: Asked<Production> | null;
  /** Of every well asked for, those only listed too: for their latest rates, and no middle or chart. */
  listed: Asked<Production> | null;
  /** How many are compared; null before any is asked for. */
  comparing: number | null;
  /** The play's own middle; null where the zone is not a play loaded whole. */
  play: Asked<PlayMonths> | null;
  /** The wells whose production is asked for; null before any is. */
  asked: ReadonlySet<string> | null;
  retry: () => void;
}

const NOTHING = { phase: 'ready', answer: new Map<string, ProductionAnswer>() } as const;
const FAILED = { phase: 'failed' } as const;

export function useZoneWells(
  ask: AskAround,
  /** The part has been opened. */
  opened: boolean,
  /** The one answer the zone's wells are of. */
  list: AroundWells | null,
  zone: Pick<ZoneWells, 'wells' | 'play'> | null,
  /** The page's 24 closest wells' production (Overview), and what asks for the page's wells again. */
  beside: { production: Production | null; retry: () => void },
): Compared {
  const [attempt, setAttempt] = useState(0);
  const wells = opened && zone ? zone.wells : null;
  const side = useMemo(
    () => (wells && list ? new Set(sideBySide(wells, list).map((w) => w.uwi)) : null),
    [wells, list],
  );
  const asked = useMemo(() => {
    if (!wells || !list || !side) return null;
    const also = new Set(listedRead(wells, list));
    return new Set(wells.filter((w) => side.has(w.uwi) || also.has(w)).map((w) => w.uwi));
  }, [wells, list, side]);
  const uwis = [...(asked ?? [])];
  // Oil or gas wells, and none that can be compared: that is known, with nothing to wait for.
  const none = side?.size === 0 && wells?.some((w) => w.type !== null) === true;
  const load = useCallback(
    (key: string, signal: AbortSignal) => productionOf(ask, JSON.parse(key) as string[], signal),
    [ask],
  );
  const loadPlay = useCallback(
    (key: string, signal: AbortSignal) => ask.playMonths(key, signal),
    [ask],
  );
  const listed = useKept(uwis.length === 0 ? null : JSON.stringify(uwis), load, list, attempt);
  const production = useMemo(
    (): Compared['production'] =>
      none
        ? NOTHING
        : listed?.phase === 'ready'
          ? {
              phase: 'ready',
              answer: new Map([...listed.answer].filter(([uwi]) => side?.has(uwi))),
            }
          : listed,
    [none, listed, side],
  );
  const play = useKept(
    (side?.size ?? 0) === 0 ? null : (zone?.play ?? null),
    loadPlay,
    list,
    attempt,
  );
  // A load that ended between them: months of two loads are not set side by side, be it the play's line
  // over the wells' or this part's beside the page's other figures.
  const [first] = listed?.phase === 'ready' ? [...listed.answer.values()] : [undefined];
  const revision = first?.source.revision;
  const [closest] = beside.production?.values() ?? [];
  const older =
    first !== undefined && closest !== undefined && closest.source.revision !== revision;
  const mixed =
    older || (first !== undefined && play?.phase === 'ready' && play.answer.revision !== revision);
  const { retry: again } = beside;
  const retry = useCallback(() => {
    // The page's own are of another load: the page's wells are asked for again, and so all of it.
    if (older) again();
    else setAttempt((n) => n + 1);
  }, [older, again]);
  const comparing = side?.size ?? null;
  return mixed
    ? { production: FAILED, listed: FAILED, play: FAILED, comparing, asked, retry }
    : { production, listed, play, comparing, asked, retry };
}
