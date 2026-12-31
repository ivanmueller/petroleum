import { useEffect, useRef, useState } from 'react';
import type { Map as MapboxMap } from 'mapbox-gl';

import type { LayerHost, PickMap, WellsMap } from '../wells/mapLayer';
import type { Padding } from './padding';
import {
  LIGHT_PAINT,
  MAP_STYLES,
  OPENING_VIEW,
  paintLight,
  QUIET_PAINT,
  SOFT_PAINT,
  type BaseMapKind,
} from './baseMap';

/** What the workspace's controls and layers may do to the map. */
export interface MapHandle {
  zoomIn(): void;
  zoomOut(): void;
  /**
   * Flies to a point, close enough to see the well (F-456-8, Zoom to well), in the middle of the
   * part of the map the padding leaves free (F-456-8-R1-01). Another zoom may be given (Show where
   * I am, F-456-13); the map never zooms out for it.
   */
  zoomTo(lon: number, lat: number, padding?: Padding, zoom?: number): void;
  /** Shows a box of degrees whole, no closer than `maxZoom` (the home page's map, F-540). */
  /** `left`: how much of the map's left a key lies over (F-554): the box is shown beside it. */
  fit(
    box: { west: number; south: number; east: number; north: number },
    maxZoom: number,
    left?: number,
  ): void;
  layers: LayerHost;
}

/** The zoom Zoom to well flies to, unless the map is already closer. */
export const WELL_ZOOM = 13;

/** Leaves one finger to the page, or gives it to the map. */
function shareTouch(m: MapboxMap, shares: boolean) {
  m.setCooperativeGestures(shares);
  // Mapbox leaves this on, and with it the browser keeps one finger for the page.
  m.getCanvasContainer().classList.toggle('mapboxgl-scrollable-page', shares);
}

/**
 * The one map component. Loads Mapbox only when there is a token, so without one (CI's checks,
 * this repository's tests) nothing is fetched from Mapbox and the map says why it is missing.
 */
export function BaseMap({
  token,
  kind,
  embedded = false,
  soft = false,
  free = false,
  onReady,
  onFailed,
}: {
  token: string | null;
  kind: BaseMapKind;
  /**
   * A map inside a page that scrolls, drawn in greys (F-541). The wheel zooms it (F-548); on a
   * touch screen one finger moves the page and two the map, as Mapbox then says over it.
   */
  embedded?: boolean;
  /** An embedded map in soft colours, not in greys: a parcel's own (F-561). */
  soft?: boolean;
  /** An embedded map whose page does not scroll for now: one finger moves it too (F-544). */
  free?: boolean;
  onReady: (handle: MapHandle | null) => void;
  /** Told once the map has failed to start, so the layers stop waiting for it (F-456-7-R1-03). */
  onFailed?: (() => void) | undefined;
}) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapboxMap | null>(null);
  const [failed, setFailed] = useState(false);
  /** The map type on show, which the style's load reads to know whether to paint the Light map. */
  const shown = useRef(kind);
  /** Whether the style on show has loaded, so the layers may write to the map (F-456-5-D1-03). */
  const styled = useRef(false);

  const [touch] = useState(
    () => typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches,
  );
  /** Whether a finger on the map moves the page. A mouse has its own way to scroll past it. */
  const shares = embedded && touch && !free;
  const shared = useRef(shares);

  useEffect(() => {
    if (!token || !box.current) return;
    const container = box.current;
    let gone = false;
    let watch: ResizeObserver | null = null;
    void Promise.all([import('mapbox-gl'), import('mapbox-gl/dist/mapbox-gl.css')])
      .then(([{ default: mapboxgl }]) => {
        if (gone) return;
        const m = new mapboxgl.Map({
          container,
          accessToken: token,
          style: MAP_STYLES[shown.current],
          center: OPENING_VIEW.center,
          zoom: OPENING_VIEW.zoom,
          attributionControl: false,
          // Mapbox makes what it says over the map only when it starts with this on.
          cooperativeGestures: embedded && touch,
        });
        m.addControl(new mapboxgl.AttributionControl({ compact: false }), 'bottom-left');
        m.addControl(new mapboxgl.ScaleControl({ unit: 'metric' }), 'bottom-left');
        const onStyled = new Set<() => void>();
        m.on('style.load', () => {
          if (gone) return;
          styled.current = true;
          if (shown.current === 'light')
            paintLight(m, embedded ? (soft ? SOFT_PAINT : QUIET_PAINT) : LIGHT_PAINT);
          for (const listener of onStyled) listener();
        });
        // The controls work only once the map has loaded (F-456-4-R1-03). A failure before the
        // first style has loaded (a token refused, the style unreachable) is said, not left as a
        // blank map; a tile or source that fails once the style is in is Mapbox's to retry, before
        // the map's first load too (F-456-4-R2-02), and nothing of it is shown as data.
        let loaded = false;
        m.once('load', () => {
          if (gone) return;
          loaded = true;
          onReady({
            zoomIn: () => m.zoomIn(),
            zoomOut: () => m.zoomOut(),
            zoomTo: (lon, lat, padding, zoom = WELL_ZOOM) => {
              m.flyTo({
                center: [lon, lat],
                zoom: Math.max(m.getZoom(), zoom),
                // Mapbox would keep the padding for every later move, after the panel has gone
                // (F-456-8-R2-01).
                ...(padding ? { padding, retainPadding: false } : {}),
              });
            },
            fit: ({ west, south, east, north }, maxZoom, left = 0) => {
              // Its box may have just changed size, before Mapbox was told.
              m.resize();
              m.fitBounds(
                [
                  [west, south],
                  [east, north],
                ],
                { padding: { top: 40, right: 40, bottom: 40, left: 40 + left }, maxZoom },
              );
            },
            layers: {
              gl: m as unknown as WellsMap,
              pick: m as unknown as PickMap,
              isStyled: () => !gone && styled.current,
              onStyled(listener) {
                onStyled.add(listener);
                return () => {
                  onStyled.delete(listener);
                };
              },
            },
          });
        });
        m.on('error', () => {
          if (gone || loaded || styled.current) return;
          gone = true;
          m.remove();
          map.current = null;
          setFailed(true);
          onFailed?.();
        });
        // Mapbox follows the window's size only; the table under the map changes the map's own
        // box (F-456-7-D1-01). A resize ends with Mapbox's 'moveend', so the layers ask again for
        // the view as it now is.
        if (typeof ResizeObserver !== 'undefined') {
          watch = new ResizeObserver(() => {
            if (!gone) m.resize();
          });
          watch.observe(container);
        }
        map.current = m;
        shareTouch(m, shared.current);
      })
      .catch(() => {
        if (gone) return;
        setFailed(true);
        onFailed?.();
      });
    return () => {
      gone = true;
      watch?.disconnect();
      styled.current = false;
      onReady(null);
      map.current?.remove();
      map.current = null;
    };
  }, [token, embedded, soft, touch, onReady, onFailed]);

  useEffect(() => {
    const changed = shown.current !== kind;
    shown.current = kind;
    if (changed && map.current) {
      // The new style drops the layers' sources and images; nothing is written until it loads.
      // Without diffing, the whole style reloads, so 'style.load' always comes and the layers
      // draw again (F-456-5-R1-01): a diffed change can end without it.
      styled.current = false;
      // Mapbox reads `diff` at run time; its types no longer list it (as apps/web does).
      const reload = { diff: false } as Parameters<MapboxMap['setStyle']>[1];
      map.current.setStyle(MAP_STYLES[kind], reload);
    }
  }, [kind]);

  useEffect(() => {
    shared.current = shares;
    if (map.current) shareTouch(map.current, shares);
  }, [shares]);

  if (!token)
    return (
      <div className="map-missing" role="note" tabIndex={-1}>
        The map cannot be shown: no map token.
      </div>
    );
  if (failed)
    return (
      <div className="map-missing" role="note" tabIndex={-1}>
        The map could not be loaded. Reload the page to try again.
      </div>
    );
  // The map's region, and the note in its place, can take focus: where focus goes back to when the
  // control that moved it is gone (F-456-8-D1-05).
  return <div ref={box} className="map" aria-label="Map" role="region" tabIndex={-1} />;
}
