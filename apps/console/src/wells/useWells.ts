// The one rule for what the wells layer keeps (F-456-5; the plan's rule, with F-456-5-D1-01 and
// D1-03):
// - It keeps in memory one answer only: the last one for the map's current view, while the layer
//   is on. Nothing goes to the browser's storage or cache.
// - Every change of the view (the first load, each `moveend`) first stops the request before,
//   drops its answer and clears the points and the counts; then asks for the new view's boxes, or,
//   when the view gives none, asks nothing. An answer of an older view, or of a stopped request,
//   is never drawn or counted.
// - Switched off: the request is stopped, the answer dropped, the points cleared. Switched on: the
//   current view is asked for afresh. Unmounted (sign-out unmounts the workspace): the same.
// - A failure clears the points and the counts and says so, with Try again.
// - The answer is accepted whatever the map's style; the map is written only while a style is
//   loaded, and each style load draws what is kept.
// - The filters (F-456-6) choose which of the kept wells are drawn. A change of the filters
//   redraws from memory and asks for nothing; they never reach a request. The state keeps every
//   drawable well of the answer, and the panel filters them with the same function, so the map
//   and the legend cannot disagree.
// - How the wells are drawn (F-475-3: dots or legs, planned lines) is a setting like the filters: a
//   change redraws from memory and asks for nothing. What the legs came to (planned lines drawn,
//   legs left to their dots by the vertex budget) is kept for the legend and cleared with the points.
// - The picked well (F-456-8) is drawn larger; a change of it redraws from memory, asking for
//   nothing.

import { useCallback, useEffect, useRef, useState } from 'react';

import { WELLS_LIMIT, type WellRow, type WellsAnswer, type WellsSource } from './answer';
import { viewBoxes } from './box';
import { drawable } from './counts';
import { applyFilters, type AppliedFilter } from './filters';
import {
  DEFAULT_DISPLAY,
  DETAIL_GONE,
  type Backdrop,
  drawWells,
  paintLook,
  sameWays,
  type LayerHost,
  type LegsSummary,
  type WellsDisplay,
} from './mapLayer';

export type WellsState =
  | { phase: 'off' }
  | { phase: 'no-map' }
  | { phase: 'loading' }
  | { phase: 'no-view' }
  | { phase: 'failed' }
  | { phase: 'ready'; source: WellsAnswer['source']; truncated: boolean; wells: WellRow[] };

/** One answer from the answers of a view's boxes: each well once, at most the route's limit. */
export function mergeAnswers(answers: readonly WellsAnswer[]): {
  source: WellsAnswer['source'];
  truncated: boolean;
  wells: WellRow[];
} {
  const first = answers[0];
  if (!first) throw new Error('no answer to merge');
  const seen = new Set<string>();
  const wells: WellRow[] = [];
  let truncated = answers.some((a) => a.truncated);
  for (const a of answers)
    for (const w of a.wells) {
      if (seen.has(w.uwi)) continue;
      if (wells.length >= WELLS_LIMIT) {
        truncated = true;
        break;
      }
      seen.add(w.uwi);
      wells.push(w);
    }
  return { source: first.source, truncated, wells };
}

const NO_FILTERS: readonly AppliedFilter[] = [];

const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';

export function useWells(
  host: LayerHost | null,
  source: WellsSource,
  on: boolean,
  filters: readonly AppliedFilter[] = NO_FILTERS,
  picked: string | null = null,
  display: WellsDisplay = DEFAULT_DISPLAY,
  backdrop: Backdrop = 'light',
) {
  const [state, setState] = useState<WellsState>({ phase: on ? 'no-map' : 'off' });
  const [attempt, setAttempt] = useState(0);
  const [legs, setLegs] = useState<LegsSummary | null>(null);
  // The map's zoom after its last move, for the legend's key (F-502-2b-R1-01); null while off.
  const [zoom, setZoom] = useState<number | null>(null);
  const retry = useCallback(() => {
    setAttempt((n) => n + 1);
  }, []);
  // The latest filters, read by every paint; and the paint of the view in force, if any.
  const filtersRef = useRef(filters);
  const repaint = useRef<(() => void) | null>(null);
  const pickedRef = useRef(picked);
  const displayRef = useRef(display);
  const backdropRef = useRef(backdrop);
  useEffect(() => {
    // Only a look changed (a slider's step, a colour): its paint alone, no wells drawn again
    // (F-502-2b). Anything else draws them in full.
    const lookOnly =
      filtersRef.current === filters &&
      pickedRef.current === picked &&
      backdropRef.current === backdrop &&
      sameWays(displayRef.current, display);
    filtersRef.current = filters;
    pickedRef.current = picked;
    displayRef.current = display;
    backdropRef.current = backdrop;
    if (lookOnly && repaint.current) {
      if (host?.isStyled()) paintLook(host.gl, display, picked, backdrop);
    } else repaint.current?.();
  }, [host, filters, picked, display, backdrop]);

  useEffect(() => {
    if (!on) {
      setState({ phase: 'off' });
      setLegs(null);
      setZoom(null);
      if (host?.isStyled()) drawWells(host.gl, [], null, displayRef.current, backdropRef.current);
      return;
    }
    if (!host) {
      setState({ phase: 'no-map' });
      return;
    }
    let generation = 0;
    let controller: AbortController | null = null;
    let shown: WellRow[] = [];
    const paint = () => {
      if (!host.isStyled()) return;
      const made = drawWells(
        host.gl,
        applyFilters(filtersRef.current, shown),
        pickedRef.current,
        displayRef.current,
        backdropRef.current,
      );
      setLegs((prev) =>
        prev?.paths === made.paths && prev.planned === made.planned && prev.omitted === made.omitted
          ? prev
          : made,
      );
    };
    repaint.current = paint;
    const ask = () => {
      setZoom(host.gl.getZoom());
      generation += 1;
      const mine = generation;
      controller?.abort();
      controller = null;
      shown = [];
      paint();
      const bounds = host.gl.getBounds();
      const boxes = bounds
        ? viewBoxes({
            west: bounds.getWest(),
            south: bounds.getSouth(),
            east: bounds.getEast(),
            north: bounds.getNorth(),
          })
        : [];
      if (boxes.length === 0) {
        setState({ phase: 'no-view' });
        return;
      }
      setState({ phase: 'loading' });
      const c = new AbortController();
      controller = c;
      Promise.all(boxes.map((b) => source.wellsInBox(b, c.signal))).then(
        (answers) => {
          if (mine !== generation || c.signal.aborted) return;
          const merged = mergeAnswers(answers);
          shown = drawable(merged.wells);
          paint();
          setState({
            phase: 'ready',
            source: merged.source,
            truncated: merged.truncated,
            wells: shown,
          });
        },
        (error: unknown) => {
          if (mine !== generation || c.signal.aborted || isAbort(error)) return;
          shown = [];
          paint();
          setState({ phase: 'failed' });
        },
      );
    };
    ask();
    host.gl.on('moveend', ask);
    // During a zoom gesture the map hides or shows the laterals as it crosses DETAIL_GONE: the
    // legend follows at once, rendered again only at the crossing (F-502-2b-R2-01).
    const onZoom = () => {
      const z = host.gl.getZoom();
      setZoom((was) => (was === null || was > DETAIL_GONE !== z > DETAIL_GONE ? z : was));
    };
    host.gl.on('zoom', onZoom);
    const stopStyled = host.onStyled(paint);
    return () => {
      generation += 1;
      repaint.current = null;
      controller?.abort();
      host.gl.off('moveend', ask);
      host.gl.off('zoom', onZoom);
      stopStyled();
      if (host.isStyled()) drawWells(host.gl, [], null, displayRef.current, backdropRef.current);
    };
  }, [host, source, on, attempt]);

  return { state, retry, legs, zoom };
}
