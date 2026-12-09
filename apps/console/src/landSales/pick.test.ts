// Picking a land sale parcel on the map (F-456-11): the topmost first, so the wells' marks and the
// pipelines take a click before the parcels under them. Made-up records only.

import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { PIPELINES_HIT, PIPELINES_LAYER } from '../pipelines/mapLayer';
import { FakeHost } from '../pipelines/testHost';
import { WELLS_LAYER } from '../wells/mapLayer';
import { LAND_SALES_DOTS, LAND_SALES_FILL } from './mapLayer';
import { parcelIdOf, usePickParcel } from './pick';

const at = (id: unknown) => ({ features: [{ properties: { id } }], point: { x: 5, y: 5 } });

describe('picking a land sale parcel on the map (F-456-11)', () => {
  it('reads a whole number’s text only', () => {
    expect(parcelIdOf(at('5001'))).toBe('5001');
    for (const bad of ['0', '-3', '1.5', 'X1', '', 5001, null, '1234567890123456789'])
      expect(parcelIdOf(at(bad))).toBeNull();
    expect(parcelIdOf({})).toBeNull();
  });

  it('a click on a parcel’s fill or its dot names it, with a hand over it', () => {
    const host = new FakeHost();
    const onPick = vi.fn();
    renderHook(() => {
      usePickParcel(host, onPick);
    });
    for (const layer of [LAND_SALES_FILL, LAND_SALES_DOTS]) {
      host.fire('mouseenter', layer, {});
      expect(host.canvas.style.cursor).toBe('pointer');
      host.fire('click', layer, at('5001'));
      host.fire('mouseleave', layer, {});
      expect(host.canvas.style.cursor).toBe('');
    }
    expect(onPick).toHaveBeenCalledTimes(2);
    expect(onPick).toHaveBeenCalledWith('5001');
  });

  it('a click with a well’s mark or a pipeline over it is theirs', () => {
    const host = new FakeHost();
    host.gl.addLayer({ id: WELLS_LAYER });
    host.gl.addLayer({ id: PIPELINES_HIT });
    const onPick = vi.fn();
    renderHook(() => {
      usePickParcel(host, onPick);
    });
    host.rendered.set(WELLS_LAYER, 1);
    host.fire('click', LAND_SALES_FILL, at('5001'));
    host.rendered.set(WELLS_LAYER, 0);
    host.rendered.set(PIPELINES_HIT, 1);
    host.fire('click', LAND_SALES_DOTS, at('5001'));
    expect(onPick).not.toHaveBeenCalled();
    host.rendered.set(PIPELINES_HIT, 0);
    host.fire('click', LAND_SALES_FILL, at('5001'));
    expect(onPick).toHaveBeenCalledWith('5001');
  });

  it('near a line, off its drawn stroke but in its wider hit line, the click is the line’s (F-515)', () => {
    const host = new FakeHost();
    host.gl.addLayer({ id: PIPELINES_LAYER });
    host.gl.addLayer({ id: PIPELINES_HIT });
    const onPick = vi.fn();
    renderHook(() => {
      usePickParcel(host, onPick);
    });
    host.rendered.set(PIPELINES_LAYER, 0);
    host.rendered.set(PIPELINES_HIT, 1);
    host.fire('click', LAND_SALES_FILL, at('5001'));
    expect(onPick).not.toHaveBeenCalled();
  });

  it('stops listening when the map goes', () => {
    const host = new FakeHost();
    const { unmount } = renderHook(() => {
      usePickParcel(host, vi.fn());
    });
    unmount();
    expect(host.pickListeners.size).toBe(0);
  });
});
