// The one rule for what the Pipelines layer keeps (F-456-10), the wells' rule (wells/useWells.ts)
// applied to squares:
// - It keeps in memory one view's lines only: the last answers for the map's current view, while
//   the layer is on. Nothing goes to the browser's storage or cache.
// - Every change of the view (the first load, each `moveend`) first stops the requests before,
//   drops their lines and clears the map; then asks for the new view's squares together, or, when
//   the view gives none, asks nothing. An answer of an older view, or of a stopped request, is
//   never drawn.
// - The squares of one view are one answer: one failure, or squares from two loads
//   (F-456-10-D1-04), fails the view, clears the lines and says so, with Try again.
// - Switched off: the requests are stopped, the lines dropped, the map cleared. Switched on: the
//   current view is asked for afresh. Unmounted (sign-out unmounts the workspace): the same.
// - The answers are accepted whatever the map's style; the map is written only while a style is
//   loaded, and each style load draws what is kept, asking for nothing.
// - A kind switched on or off, or a segment picked (F-515), draws the kept lines again, asking for
//   nothing.

import type { PipelineLevel } from '@grain/domain';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { Box } from '../wells/answer';
import type { LayerHost } from '../wells/mapLayer';
import type { PipelineLoad, PipelinesSource } from './answer';
import { mergeSquares, type PipelineLine } from './lines';
import type { PipelineColourBy, PipelineFilters } from './filters';
import type { PipelineKind } from './kinds';
import { drawPipelines, NO_PIPELINES_DISPLAY, type PipelinesDisplay } from './mapLayer';
import { viewSquares } from './squares';

export type PipelinesState =
  | { phase: 'off' }
  | { phase: 'no-map' }
  | { phase: 'loading' }
  | { phase: 'no-view' }
  | { phase: 'too-wide' }
  | { phase: 'failed' }
  | {
      phase: 'ready';
      load: PipelineLoad | null;
      level: PipelineLevel;
      truncated: boolean;
      lines: PipelineLine[];
      /** The view the lines were asked for: the legend and the column count the lines in it. */
      view: Box;
    };

const NO_BOX: Box = { west: 0, south: 0, east: 0, north: 0 };

const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';

const NONE_HIDDEN: readonly PipelineKind[] = [];

export function usePipelines(
  host: LayerHost | null,
  source: PipelinesSource,
  on: boolean,
  hiddenKinds: readonly PipelineKind[] = NONE_HIDDEN,
  picked: number | null = null,
  filters: PipelineFilters = NO_PIPELINES_DISPLAY.filters,
  colourBy: PipelineColourBy = 'carries',
) {
  const [state, setState] = useState<PipelinesState>({ phase: on ? 'no-map' : 'off' });
  // What the lines are drawn with, read by every paint; and the paint of the view in force.
  const display = useRef<PipelinesDisplay>({ hiddenKinds, picked, filters, colourBy });
  const repaint = useRef<(() => void) | null>(null);
  useEffect(() => {
    display.current = { hiddenKinds, picked, filters, colourBy };
    repaint.current?.();
  }, [hiddenKinds, picked, filters, colourBy]);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => {
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!on) {
      setState({ phase: 'off' });
      if (host?.isStyled()) drawPipelines(host.gl, []);
      return;
    }
    if (!host) {
      setState({ phase: 'no-map' });
      return;
    }
    let generation = 0;
    let controller: AbortController | null = null;
    let shown: PipelineLine[] = [];
    const paint = () => {
      if (host.isStyled()) drawPipelines(host.gl, shown, display.current);
    };
    repaint.current = paint;
    const ask = () => {
      generation += 1;
      const mine = generation;
      controller?.abort();
      controller = null;
      shown = [];
      paint();
      const bounds = host.gl.getBounds();
      const view: Box | null = bounds
        ? {
            west: bounds.getWest(),
            south: bounds.getSouth(),
            east: bounds.getEast(),
            north: bounds.getNorth(),
          }
        : null;
      const squares = view ? viewSquares(view, host.gl.getZoom()) : ({ kind: 'none' } as const);
      if (squares.kind !== 'squares') {
        setState({ phase: squares.kind === 'too-many' ? 'too-wide' : 'no-view' });
        return;
      }
      setState({ phase: 'loading' });
      const c = new AbortController();
      controller = c;
      Promise.all(squares.tiles.map((t) => source.square(t, squares.level, c.signal)))
        .then((answers) => mergeSquares(answers))
        .then(
          (merged) => {
            if (mine !== generation || c.signal.aborted) return;
            shown = merged.lines;
            paint();
            setState({ phase: 'ready', ...merged, view: view ?? merged.load?.area ?? NO_BOX });
          },
          (error: unknown) => {
            if (mine !== generation || c.signal.aborted || isAbort(error)) return;
            // The other squares' requests are stopped: their answers are not wanted.
            c.abort();
            shown = [];
            paint();
            setState({ phase: 'failed' });
          },
        );
    };
    ask();
    host.gl.on('moveend', ask);
    const stopStyled = host.onStyled(paint);
    return () => {
      generation += 1;
      repaint.current = null;
      controller?.abort();
      host.gl.off('moveend', ask);
      stopStyled();
      if (host.isStyled()) drawPipelines(host.gl, []);
    };
  }, [host, source, on, attempt]);

  return { state, retry };
}
