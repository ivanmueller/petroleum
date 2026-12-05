// The one rule for what the Township grid layer keeps (F-456-12), the pipelines' rule
// (pipelines/usePipelines.ts) word for word:
// - It keeps in memory one view's edges only: the last answers for the map's current view, while
//   the layer is on. Nothing goes to the browser's storage or cache.
// - Every change of the view (the first load, each `moveend`) first stops the requests before,
//   drops their edges and clears the map; then asks for the new view's squares together, or, when
//   the view gives none, asks nothing. An answer of an older view, or of a stopped request, is
//   never drawn.
// - The squares of one view are one answer: one failure fails the view, clears the edges and says
//   so, with Try again.
// - Switched off: the requests are stopped, the edges dropped, the map cleared. Switched on: the
//   current view is asked for afresh. Unmounted (sign-out unmounts the workspace): the same.
// - The answers are accepted whatever the map's style; the map is written only while a style is
//   loaded, and each style load draws what is kept, in the map type's colour, asking for nothing.

import { useCallback, useEffect, useRef, useState } from 'react';

import type { GridLevel } from '@grain/domain';

import type { BaseMapKind } from '../map/baseMap';
import type { LayerHost } from '../wells/mapLayer';
import type { GridSource } from './answer';
import { gridLines, type GridEdge } from './lines';
import { drawGrid } from './mapLayer';
import { gridViewSquares } from './squares';

export type GridState =
  | { phase: 'off' }
  | { phase: 'no-map' }
  | { phase: 'loading'; level: GridLevel }
  | { phase: 'zoom-in' }
  | { phase: 'no-view' }
  | { phase: 'too-wide' }
  | { phase: 'failed' }
  | { phase: 'ready'; level: GridLevel; truncated: boolean; edges: number };

const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';

export function useGrid(
  host: LayerHost | null,
  source: GridSource,
  on: boolean,
  kind: BaseMapKind,
) {
  const [state, setState] = useState<GridState>({ phase: on ? 'no-map' : 'off' });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => {
    setAttempt((n) => n + 1);
  }, []);
  // The map type, read when the edges are drawn; a change of type reloads the style, and that
  // load draws again in the new colour, so the type is not a reason to ask again.
  const kindRef = useRef(kind);
  kindRef.current = kind;

  useEffect(() => {
    if (!on) {
      setState({ phase: 'off' });
      if (host?.isStyled()) drawGrid(host.gl, [], kindRef.current);
      return;
    }
    if (!host) {
      setState({ phase: 'no-map' });
      return;
    }
    let generation = 0;
    let controller: AbortController | null = null;
    let shown: GridEdge[] = [];
    const paint = () => {
      if (host.isStyled()) drawGrid(host.gl, shown, kindRef.current);
    };
    const ask = () => {
      generation += 1;
      const mine = generation;
      controller?.abort();
      controller = null;
      shown = [];
      paint();
      const bounds = host.gl.getBounds();
      const squares = bounds
        ? gridViewSquares(
            {
              west: bounds.getWest(),
              south: bounds.getSouth(),
              east: bounds.getEast(),
              north: bounds.getNorth(),
            },
            host.gl.getZoom(),
          )
        : ({ kind: 'none' } as const);
      if (squares.kind !== 'squares') {
        setState({
          phase:
            squares.kind === 'too-many'
              ? 'too-wide'
              : squares.kind === 'zoom-in'
                ? 'zoom-in'
                : 'no-view',
        });
        return;
      }
      const { level } = squares;
      setState({ phase: 'loading', level });
      const c = new AbortController();
      controller = c;
      Promise.all(squares.tiles.map((t) => source.square(t, level, c.signal))).then(
        (answers) => {
          if (mine !== generation || c.signal.aborted) return;
          const merged = gridLines(answers);
          shown = merged.edges;
          paint();
          setState({
            phase: 'ready',
            level,
            truncated: merged.truncated,
            edges: merged.edges.length,
          });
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
      controller?.abort();
      host.gl.off('moveend', ask);
      stopStyled();
      if (host.isStyled()) drawGrid(host.gl, [], kindRef.current);
    };
  }, [host, source, on, attempt]);

  return { state, retry };
}
