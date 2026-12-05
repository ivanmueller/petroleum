import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { WELLS_LAYER, type LayerEvent, type LayerHost } from './mapLayer';
import { usePickOnMap, uwiOf } from './pick';

type Listener = (e: LayerEvent) => void;

function fakeHost() {
  const listeners = new Map<string, Listener>();
  const canvas = { style: { cursor: '' } };
  const host = {
    pick: {
      on: (type: string, layer: string, l: Listener) => {
        listeners.set(`${type}:${layer}`, l);
      },
      off: (type: string, layer: string) => {
        listeners.delete(`${type}:${layer}`);
      },
      getCanvas: () => canvas,
    },
  } as unknown as LayerHost;
  const fire = (type: string, e: LayerEvent = {}) => {
    listeners.get(`${type}:${WELLS_LAYER}`)?.(e);
  };
  return { host, listeners, canvas, fire };
}

describe('picking a well on the map (F-456-8)', () => {
  it('reads the UWI of the first feature, and nothing else', () => {
    expect(uwiOf({ features: [{ properties: { uwi: '100/00-00-001-01W0/00' } }] })).toBe(
      '100/00-00-001-01W0/00',
    );
    expect(uwiOf({ features: [{ properties: { uwi: 7 } }] })).toBeNull();
    expect(uwiOf({ features: [{ properties: null }] })).toBeNull();
    expect(uwiOf({ features: [] })).toBeNull();
    expect(uwiOf({})).toBeNull();
  });

  it('a click on a mark names its UWI; the pointer is a hand over a mark', () => {
    const { host, canvas, fire } = fakeHost();
    const onPick = vi.fn();
    renderHook(() => {
      usePickOnMap(host, onPick);
    });
    fire('click', { features: [{ properties: { uwi: 'a' } }] });
    expect(onPick).toHaveBeenCalledWith('a');
    fire('click', { features: [] });
    expect(onPick).toHaveBeenCalledTimes(1);
    fire('mouseenter');
    expect(canvas.style.cursor).toBe('pointer');
    fire('mouseleave');
    expect(canvas.style.cursor).toBe('');
  });

  it('stops listening when the map goes', () => {
    const { host, listeners, canvas, fire } = fakeHost();
    const { unmount } = renderHook(() => {
      usePickOnMap(host, () => undefined);
    });
    fire('mouseenter');
    unmount();
    expect(listeners.size).toBe(0);
    expect(canvas.style.cursor).toBe('');
  });
});
