import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BaseMap, type MapHandle } from './BaseMap';

type Handler = (event?: unknown) => void;

/** A stand-in for Mapbox's map: it only remembers its handlers, and the test fires them. */
class FakeMap {
  static last: FakeMap | null = null;
  handlers = new Map<string, Handler[]>();
  removed = false;
  constructor() {
    FakeMap.last = this;
  }
  on(event: string, handler: Handler) {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler]);
    return this;
  }
  once(event: string, handler: Handler) {
    return this.on(event, handler);
  }
  fire(event: string) {
    for (const handler of this.handlers.get(event) ?? []) handler({});
  }
  addControl() {
    return this;
  }
  remove() {
    this.removed = true;
  }
  getLayer = vi.fn(() => undefined);
  setPaintProperty = vi.fn();
  zoomIn = vi.fn();
  zoomOut = vi.fn();
  setStyle = vi.fn();
}

vi.mock('mapbox-gl', () => ({
  default: {
    Map: FakeMap,
    AttributionControl: vi.fn(),
    ScaleControl: vi.fn(),
  },
}));
vi.mock('mapbox-gl/dist/mapbox-gl.css', () => ({}));

beforeEach(() => {
  FakeMap.last = null;
});

async function drawn(onReady: (handle: MapHandle | null) => void) {
  render(<BaseMap token="pk.made-up" kind="light" onReady={onReady} />);
  await vi.waitFor(() => {
    expect(FakeMap.last).not.toBeNull();
  });
  const map = FakeMap.last;
  if (!map) throw new Error('no map');
  return map;
}

describe('the base map', () => {
  it('without a token, says so and loads nothing from Mapbox', () => {
    render(<BaseMap token={null} kind="light" onReady={vi.fn()} />);
    expect(screen.getByText('The map cannot be shown: no map token.')).toBeVisible();
    expect(FakeMap.last).toBeNull();
  });

  it('the controls work only once the first style has loaded', async () => {
    const onReady = vi.fn();
    const map = await drawn(onReady);
    expect(onReady).not.toHaveBeenCalledWith(expect.anything());
    act(() => {
      map.fire('load');
    });
    const handle = onReady.mock.lastCall?.[0] as MapHandle | null | undefined;
    expect(typeof handle?.zoomIn).toBe('function');
  });

  it('a style refused before it loads says the map could not be loaded (F-456-4-R1-03)', async () => {
    const onReady = vi.fn();
    const map = await drawn(onReady);
    act(() => {
      map.fire('error');
    });
    expect(
      screen.getByText('The map could not be loaded. Reload the page to try again.'),
    ).toBeVisible();
    expect(map.removed).toBe(true);
    expect(onReady).not.toHaveBeenCalledWith(expect.anything());
  });

  it('a tile that fails once the style is in, before the first load, leaves the map (F-456-4-R2-02)', async () => {
    const onReady = vi.fn();
    const map = await drawn(onReady);
    act(() => {
      map.fire('style.load');
      map.fire('error');
    });
    expect(screen.queryByText(/could not be loaded/)).toBeNull();
    expect(map.removed).toBe(false);
    act(() => {
      map.fire('load');
    });
    const handle = onReady.mock.lastCall?.[0] as MapHandle | null | undefined;
    expect(typeof handle?.zoomIn).toBe('function');
  });

  it('a tile that fails after the map loaded leaves the map as it is', async () => {
    const map = await drawn(vi.fn());
    act(() => {
      map.fire('load');
      map.fire('error');
    });
    expect(screen.queryByText(/could not be loaded/)).toBeNull();
    expect(map.removed).toBe(false);
  });
});
