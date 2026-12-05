// The one rule for what the Land sales layer keeps (F-456-11), the wells' and the pipelines' rule
// with the layer's two forms:
// - It keeps in memory one answer only, while the layer is on: far out, the dots (every parcel,
//   not tied to a view); close in, the outlines of the current view. Nothing goes to the
//   browser's storage or cache.
// - Far out (zoom under OUTLINES_FROM), the dots are asked for once, on switching on or on coming
//   out from close in, and kept while the map stays far out: a move far out asks nothing.
// - Close in, every change of the view (each `moveend`) first stops the request before, drops its
//   parcels and clears the map; then asks for the view's boxes together (a view across 180° is
//   two), or, when the view gives none, asks nothing. The answers are one: each parcel once, and
//   they must come from one load, or the view fails (as F-456-10-D1-04).
// - Crossing OUTLINES_FROM either way drops what is kept, clears the map and asks for the other
//   form. An answer of a form or a view left, or of a stopped request, is never drawn.
// - A failure clears the map and says so, with Try again. Switched off: the request stopped, the
//   answer dropped, the map cleared. Switched on: asked afresh. Unmounted (sign-out unmounts the
//   workspace): the same.
// - The answer is accepted whatever the map's style; the map is written only while a style is
//   loaded, and each style load draws what is kept, asking for nothing.

import { useCallback, useEffect, useState } from 'react';

import { viewBoxes } from '../wells/box';
import type { LayerHost } from '../wells/mapLayer';
import {
  LAND_SALES_MAX,
  type LandSaleParcel,
  type LandSalesAnswer,
  type LandSalesSource,
  type LandSalesSourceMeta,
} from './answer';
import { drawLandSales } from './mapLayer';

/** The zoom from which the parcels' outlines replace their dots (the old page's, F-312). */
export const OUTLINES_FROM = 9;

export type LandSalesForm = 'dots' | 'outlines';

export const formAt = (zoom: number): LandSalesForm =>
  zoom >= OUTLINES_FROM ? 'outlines' : 'dots';

export type LandSalesState =
  | { phase: 'off' }
  | { phase: 'no-map' }
  | { phase: 'loading' }
  | { phase: 'no-view' }
  | { phase: 'failed' }
  | {
      phase: 'ready';
      form: LandSalesForm;
      source: LandSalesSourceMeta;
      truncated: boolean;
      parcels: LandSaleParcel[];
    };

export class MixedLandLoads extends Error {
  constructor() {
    super('The boxes of this view come from different loads.');
  }
}

/** One answer from a view's answers: each parcel once, at most the route's limit, one load. */
export function mergeLandAnswers(answers: readonly LandSalesAnswer[]): {
  source: LandSalesSourceMeta;
  truncated: boolean;
  parcels: LandSaleParcel[];
} {
  const first = answers[0];
  if (!first) throw new Error('no answer to merge');
  if (
    answers.some(
      (a) =>
        a.source.loadedAt !== first.source.loadedAt || a.source.lastSale !== first.source.lastSale,
    )
  )
    throw new MixedLandLoads();
  const seen = new Set<string>();
  const parcels: LandSaleParcel[] = [];
  let truncated = answers.some((a) => a.truncated);
  for (const a of answers)
    for (const p of a.parcels) {
      if (seen.has(p.id)) continue;
      if (parcels.length >= LAND_SALES_MAX) {
        truncated = true;
        break;
      }
      seen.add(p.id);
      parcels.push(p);
    }
  return { source: first.source, truncated, parcels };
}

const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';

export function useLandSales(host: LayerHost | null, source: LandSalesSource, on: boolean) {
  const [state, setState] = useState<LandSalesState>({ phase: on ? 'no-map' : 'off' });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => {
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!on) {
      setState({ phase: 'off' });
      if (host?.isStyled()) drawLandSales(host.gl, 'dots', []);
      return;
    }
    if (!host) {
      setState({ phase: 'no-map' });
      return;
    }
    let generation = 0;
    let controller: AbortController | null = null;
    // The form kept, null until the first ask; and its parcels.
    let form: LandSalesForm | null = null;
    let shown: LandSaleParcel[] = [];
    const paint = () => {
      if (host.isStyled()) drawLandSales(host.gl, form ?? 'dots', shown);
    };
    const ask = () => {
      const now = formAt(host.gl.getZoom());
      // Far out, the dots kept (or asked for) stay through every move.
      if (now === 'dots' && form === 'dots') return;
      generation += 1;
      const mine = generation;
      controller?.abort();
      controller = null;
      form = now;
      shown = [];
      paint();
      let asked: Promise<LandSalesAnswer[]>;
      const c = new AbortController();
      if (now === 'dots') asked = source.dots(c.signal).then((a) => [a]);
      else {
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
        asked = Promise.all(boxes.map((b) => source.inBox(b, c.signal)));
      }
      controller = c;
      setState({ phase: 'loading' });
      asked
        .then((answers) => mergeLandAnswers(answers))
        .then(
          (merged) => {
            if (mine !== generation || c.signal.aborted) return;
            shown = merged.parcels;
            paint();
            setState({ phase: 'ready', form: now, ...merged });
          },
          (error: unknown) => {
            if (mine !== generation || c.signal.aborted || isAbort(error)) return;
            c.abort();
            shown = [];
            // A failed form is asked for again on the next move, far out too.
            form = null;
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
      if (host.isStyled()) drawLandSales(host.gl, 'dots', []);
    };
  }, [host, source, on, attempt]);

  return { state, retry };
}
