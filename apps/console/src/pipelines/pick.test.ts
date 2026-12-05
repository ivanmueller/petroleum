import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { WELLS_LAYER } from '../wells/mapLayer';
import { PIPELINES_LAYER } from './mapLayer';
import { segmentIdOf, usePickSegment } from './pick';
import { FakeHost } from './testHost';

const at = (id: unknown) => ({ features: [{ properties: { id } }], point: { x: 5, y: 5 } });

describe('picking a pipeline segment on the map (F-456-10)', () => {
  it('reads a positive whole id only', () => {
    expect(segmentIdOf(at(12))).toBe(12);
    for (const bad of [0, -3, 1.5, '12', null, Number.NaN, 2 ** 60])
      expect(segmentIdOf(at(bad))).toBeNull();
    expect(segmentIdOf({})).toBeNull();
  });

  it('a click on a line names its segment, with a hand over the line', () => {
    const host = new FakeHost();
    const onPick = vi.fn();
    renderHook(() => {
      usePickSegment(host, onPick);
    });
    host.fire('mouseenter', PIPELINES_LAYER, {});
    expect(host.canvas.style.cursor).toBe('pointer');
    host.fire('click', PIPELINES_LAYER, at(12));
    expect(onPick).toHaveBeenCalledWith(12);
    host.fire('mouseleave', PIPELINES_LAYER, {});
    expect(host.canvas.style.cursor).toBe('');
  });

  it('a click with a well’s mark under it is the well’s: the topmost first', () => {
    const host = new FakeHost();
    host.gl.addLayer({ id: WELLS_LAYER });
    host.rendered.set(WELLS_LAYER, 1);
    const onPick = vi.fn();
    renderHook(() => {
      usePickSegment(host, onPick);
    });
    host.fire('click', PIPELINES_LAYER, at(12));
    expect(onPick).not.toHaveBeenCalled();
    host.rendered.set(WELLS_LAYER, 0);
    host.fire('click', PIPELINES_LAYER, at(12));
    expect(onPick).toHaveBeenCalledWith(12);
  });

  it('stops listening when the map goes', () => {
    const host = new FakeHost();
    const { unmount } = renderHook(() => {
      usePickSegment(host, vi.fn());
    });
    unmount();
    expect(host.pickListeners.size).toBe(0);
  });
});

describe('the pointer over the wells and the pipelines together (F-456-10-R1-02)', () => {
  it('leaving a well’s mark on a line keeps the hand while the pointer is on the line', async () => {
    const { usePickOnMap } = await import('../wells/pick');
    const host = new FakeHost();
    renderHook(() => {
      usePickOnMap(host, vi.fn());
      usePickSegment(host, vi.fn());
    });
    host.fire('mouseenter', PIPELINES_LAYER, {});
    host.fire('mouseenter', WELLS_LAYER, {});
    host.fire('mouseleave', WELLS_LAYER, {});
    expect(host.canvas.style.cursor).toBe('pointer');
    host.fire('mouseleave', PIPELINES_LAYER, {});
    expect(host.canvas.style.cursor).toBe('');
  });
});
