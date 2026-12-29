// A stand-in for the map for the Pipelines layer's tests: it keeps what is written to it, its
// layers in order, and the test moves it, zooms it and changes its style. Made-up records only.

import type { LayerEvent, LayerHost, WellsMap } from '../wells/mapLayer';

type Listener = (e: LayerEvent) => void;

export class FakeHost implements LayerHost {
  styled = true;
  zoom = 10;
  bounds = { west: -114.2, south: 53.4, east: -113.8, north: 53.6 };
  moveListeners = new Set<() => void>();
  /** Told of each change to the style, as Mapbox's 'styledata' (the column's order, F-491-2). */
  styleDataListeners = new Set<() => void>();
  styledListeners = new Set<() => void>();
  sources = new Map<string, unknown>();
  /** The layers' ids, bottom first. */
  order: string[] = [];
  layers = new Map<string, Record<string, unknown>>();
  pickListeners = new Map<string, Listener>();
  /** What a query at a point finds, by layer. */
  rendered = new Map<string, number>();
  canvas = { style: { cursor: '' } };
  pick: LayerHost['pick'] = {
    // Without a layer, under the type alone.
    on: (type: string, layer: string | Listener, l?: Listener) => {
      if (typeof layer !== 'string') this.pickListeners.set(type, layer);
      else if (l) this.pickListeners.set(`${type}:${layer}`, l);
    },
    off: (type: string, layer: string | Listener) =>
      this.pickListeners.delete(typeof layer === 'string' ? `${type}:${layer}` : type),
    getCanvas: () => this.canvas,
    queryRenderedFeatures: (_p, { layers }) =>
      layers.flatMap((l) =>
        Array.from({ length: this.rendered.get(l) ?? 0 }, () => ({
          properties: { status: 'licensed' },
        })),
      ),
  };
  private styleChanged() {
    for (const l of [...this.styleDataListeners]) l();
  }
  gl: WellsMap & {
    getStyle(): { layers: { id: string }[] };
    moveLayer(id: string, beforeId?: string): void;
  } = {
    getBounds: () => ({
      getWest: () => this.bounds.west,
      getSouth: () => this.bounds.south,
      getEast: () => this.bounds.east,
      getNorth: () => this.bounds.north,
    }),
    getZoom: () => this.zoom,
    on: (t: string, l: () => void) =>
      (t === 'styledata' ? this.styleDataListeners : this.moveListeners).add(l),
    off: (t: string, l: () => void) =>
      (t === 'styledata' ? this.styleDataListeners : this.moveListeners).delete(l),
    getStyle: () => ({ layers: this.order.map((id) => ({ id })) }),
    moveLayer: (id: string, beforeId?: string) => {
      this.order = this.order.filter((x) => x !== id);
      const at = beforeId === undefined ? -1 : this.order.indexOf(beforeId);
      if (at < 0) this.order.push(id);
      else this.order.splice(at, 0, id);
      this.styleChanged();
    },
    hasImage: () => true,
    addImage: () => undefined,
    getSource: (id) =>
      this.sources.has(id)
        ? {
            setData: (d: unknown) => {
              this.sources.set(id, d);
            },
          }
        : undefined,
    addSource: (id, s) => {
      this.sources.set(id, s.data);
    },
    getLayer: (id) => this.layers.get(id),
    addLayer: (layer, beforeId) => {
      const id = String(layer.id);
      this.layers.set(id, layer);
      const at = beforeId === undefined ? -1 : this.order.indexOf(beforeId);
      if (at < 0) this.order.push(id);
      else this.order.splice(at, 0, id);
      this.styleChanged();
    },
    setLayoutProperty: (layer, name, value) => {
      const l = this.layers.get(layer);
      if (l) l.layout = { ...(l.layout as Record<string, unknown> | undefined), [name]: value };
    },
    setFilter: (layer, filter) => {
      const l = this.layers.get(layer);
      if (l) l.filter = filter;
    },
    setPaintProperty: (layer, name, value) => {
      const l = this.layers.get(layer);
      if (l) l.paint = { ...(l.paint as Record<string, unknown> | undefined), [name]: value };
    },
  };
  isStyled = () => this.styled;
  onStyled(l: () => void) {
    this.styledListeners.add(l);
    return () => {
      this.styledListeners.delete(l);
    };
  }
  move(bounds: typeof this.bounds, zoom = this.zoom) {
    this.bounds = bounds;
    this.zoom = zoom;
    for (const l of [...this.moveListeners]) l();
  }
  /** A change of map type: everything written is dropped, then the new style loads. */
  restyle() {
    this.styled = false;
    this.sources.clear();
    this.layers.clear();
    this.order = [];
    this.styled = true;
    for (const l of [...this.styledListeners]) l();
  }
  features(id: string): unknown[] {
    const d = this.sources.get(id) as { features: unknown[] } | undefined;
    return d?.features ?? [];
  }
  fire(type: string, layer: string, e: LayerEvent) {
    this.pickListeners.get(`${type}:${layer}`)?.(e);
  }
}
