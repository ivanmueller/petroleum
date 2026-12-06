// The one rule for what the Formations layer keeps (F-475-5a), the wells' and pipelines' rule
// (wells/useWells.ts) applied to formations asked for one at a time:
// - It keeps in memory only the answers of the formations switched on, while the layer is on, for
//   the workspace in force. Nothing goes to the browser's storage or cache.
// - A formation switched on is asked for once; its answer is drawn only while still wanted. Each
//   ask has its own AbortController; a formation switched off stops its ask and drops its answer.
// - The layer switched off, a change of the workspace in force (its id is an input: two workspaces
//   with the same settings still keep nothing of each other, F-475-5a-D1-02), a new source or map,
//   or unmount stops every ask, drops every answer and clears the map.
// - One formation's failure (a refusal, or an answer that is not valid or over budget: shapes.ts)
//   is that formation's alone, with Try again for it; the others are drawn. Nothing is ever drawn
//   cut short.
// - The map is written only while a style is loaded; each style load draws what is kept, asking
//   for nothing; the colours follow the map's type.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { LayerHost } from '../wells/mapLayer';
import type { FormationAnswer, FormationsSource, Tone } from './answer';
import { drawFormations } from './mapLayer';
import { checkAnswer, toOutlineFeatures, toZoneFeatures } from './shapes';

export type FormationItem =
  { phase: 'loading' } | { phase: 'failed' } | { phase: 'ready'; answer: FormationAnswer };

export type FormationsState =
  | { phase: 'off' }
  | { phase: 'no-map' }
  | { phase: 'on'; items: Readonly<Record<string, FormationItem>> };

const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';

interface Owner {
  host: LayerHost | null;
  source: FormationsSource | null;
  spaceId: string;
}
const NO_OWNER: Owner = { host: null, source: null, spaceId: '' };
const NO_ITEMS: Readonly<Record<string, FormationItem>> = {};

interface Session {
  asks: Map<string, AbortController>;
  answers: Map<string, FormationAnswer>;
  failed: Set<string>;
}

export function useFormations(
  host: LayerHost | null,
  source: FormationsSource,
  on: boolean,
  shown: readonly string[],
  zonesOn: boolean,
  tone: Tone,
  spaceId: string,
) {
  // What is held, with the session it belongs to: after a change of workspace, source or map the
  // first render must not show the previous session's answers while the new one is pending
  // (F-475-5b-D1-03), so they are used only for the session that made them.
  const [held, setHeld] = useState<{
    owner: Owner;
    items: Readonly<Record<string, FormationItem>>;
  }>({ owner: NO_OWNER, items: {} });
  const [tick, setTick] = useState(0);
  const session = useRef<Session | null>(null);
  const shownKey = shown.join('\u0000');
  const wanted = useMemo(() => (shownKey === '' ? [] : shownKey.split('\u0000')), [shownKey]);
  const live = on && host !== null;
  // What is wanted now: a late answer publishes against this, not against what was wanted when
  // its own ask began (F-475-5a-BOT-01).
  const wantedNow = useRef<readonly string[]>(wanted);
  wantedNow.current = wanted;

  // Only what the current session made counts (the first render after a change still holds the last).
  const items = useMemo(
    () =>
      held.owner.host === host && held.owner.source === source && held.owner.spaceId === spaceId
        ? held.items
        : NO_ITEMS,
    [held, host, source, spaceId],
  );

  // The session: one per (map, source, switch, workspace); its end drops everything.
  useEffect(() => {
    if (!live) return;
    const mine: Session = { asks: new Map(), answers: new Map(), failed: new Set() };
    session.current = mine;
    setHeld({ owner: { host, source, spaceId }, items: {} });
    return () => {
      for (const c of mine.asks.values()) c.abort();
      mine.asks.clear();
      mine.answers.clear();
      mine.failed.clear();
      if (session.current === mine) session.current = null;
      setHeld({ owner: NO_OWNER, items: {} });
    };
  }, [live, host, source, spaceId]);

  // The asks: what is wanted and not held is asked for; what is held and not wanted is dropped.
  useEffect(() => {
    const s = session.current;
    if (!live || !s) return;
    const publish = () => {
      const next: Record<string, FormationItem> = {};
      for (const key of wantedNow.current) {
        const answer = s.answers.get(key);
        next[key] = answer
          ? { phase: 'ready', answer }
          : s.failed.has(key)
            ? { phase: 'failed' }
            : { phase: 'loading' };
      }
      setHeld({ owner: { host, source, spaceId }, items: next });
    };
    for (const key of [...s.asks.keys(), ...s.answers.keys(), ...s.failed]) {
      if (wanted.includes(key)) continue;
      s.asks.get(key)?.abort();
      s.asks.delete(key);
      s.answers.delete(key);
      s.failed.delete(key);
    }
    for (const key of wanted) {
      if (s.asks.has(key) || s.answers.has(key) || s.failed.has(key)) continue;
      const c = new AbortController();
      s.asks.set(key, c);
      source.formation(key, c.signal).then(
        (raw) => {
          if (c.signal.aborted || session.current !== s || s.asks.get(key) !== c) return;
          s.asks.delete(key);
          const answer = checkAnswer(raw);
          if (answer) s.answers.set(key, answer);
          else s.failed.add(key);
          publish();
        },
        (error: unknown) => {
          if (c.signal.aborted || isAbort(error) || session.current !== s || s.asks.get(key) !== c)
            return;
          s.asks.delete(key);
          s.failed.add(key);
          publish();
        },
      );
    }
    publish();
  }, [live, host, source, spaceId, wanted, tick]);

  const retry = useCallback((key: string) => {
    session.current?.failed.delete(key);
    setTick((n) => n + 1);
  }, []);

  // The drawing: the answers of the formations wanted, the zones only while their switch is on.
  const view = useMemo(() => {
    const held = new Map<string, FormationAnswer>();
    for (const key of wanted) {
      const item = items[key];
      if (item?.phase === 'ready') held.set(key, item.answer);
    }
    return {
      outlines: toOutlineFeatures(held),
      zones: zonesOn ? toZoneFeatures(held) : toZoneFeatures(new Map()),
    };
  }, [items, wanted, zonesOn]);
  useEffect(() => {
    if (!host) return;
    const paint = () => {
      if (host.isStyled()) drawFormations(host.gl, live ? view : null, tone);
    };
    paint();
    const stop = host.onStyled(paint);
    return () => {
      stop();
      if (host.isStyled()) drawFormations(host.gl, null, tone);
    };
  }, [host, live, view, tone]);

  const state: FormationsState = !on
    ? { phase: 'off' }
    : !host
      ? { phase: 'no-map' }
      : { phase: 'on', items };
  return { state, retry };
}
