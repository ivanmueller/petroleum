// Which thing a click picks first: the topmost in the column's order (F-495-D1-01). Made-up
// records only.

import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { LAND_SALES_DOTS, LAND_SALES_FILL } from '../landSales/mapLayer';
import { usePickParcel } from '../landSales/pick';
import { PIPELINES_HIT } from '../pipelines/mapLayer';
import { usePickSegment } from '../pipelines/pick';
import { FakeHost } from '../pipelines/testHost';
import { WELLS_LAYER } from '../wells/mapLayer';
import { usePickOnMap } from '../wells/pick';
import type { LayerKey } from './column';
import { coveredAbove } from './pick';

const at = (id: unknown) => ({
  features: [{ properties: { id, uwi: '100010100101W400' } }],
  point: { x: 5, y: 5 },
});

/** A map with a well's mark, a pipeline and a parcel all drawn at the click's point. */
const crowded = () => {
  const host = new FakeHost();
  for (const id of [WELLS_LAYER, PIPELINES_HIT, LAND_SALES_FILL, LAND_SALES_DOTS])
    host.gl.addLayer({ id });
  for (const id of [WELLS_LAYER, PIPELINES_HIT, LAND_SALES_FILL]) host.rendered.set(id, 1);
  // The well's mark found at the point names its well.
  const query = host.pick.queryRenderedFeatures.bind(host.pick);
  host.pick.queryRenderedFeatures = (p, o) =>
    query(p, o).map((f) => ({ properties: { ...f.properties, uwi: '100010100101W400' } }));
  return host;
};

/** Which of the three a click at the shared point opens, for a column's order. */
const picked = (order: readonly LayerKey[], host = crowded()) => {
  const opened: string[] = [];
  renderHook(() => {
    usePickParcel(
      host,
      () => opened.push('sales'),
      (h, e) => coveredAbove(h, e, order, 'sales'),
    );
    usePickSegment(
      host,
      () => opened.push('pipes'),
      (h, e) => coveredAbove(h, e, order, 'pipes'),
    );
    usePickOnMap(
      host,
      () => opened.push('wells'),
      (h, e) => coveredAbove(h, e, order, 'wells'),
    );
  });
  // Mapbox tells each layer with something at the point of the click.
  const fire = (layer: string, e: ReturnType<typeof at>) => {
    if (host.rendered.get(layer)) host.fire('click', layer, e);
  };
  fire(LAND_SALES_FILL, at('5001'));
  fire(PIPELINES_HIT, at(7));
  fire(WELLS_LAYER, at('x'));
  return opened;
};

describe('a click picks the topmost in the column (F-495-D1-01)', () => {
  it('in a new workspace’s order, the well', () => {
    expect(picked(['wells', 'pipes', 'forms', 'sales'])).toEqual(['wells']);
  });

  it('a line whose kind is switched off is not in the hit line: the parcel under it is picked (F-515)', () => {
    const host = crowded();
    host.rendered.set(PIPELINES_HIT, 0);
    expect(picked(['pipes', 'sales', 'wells', 'forms'], host)).toEqual(['sales']);
  });

  it('with the land sales on top, the parcel; with the pipelines on top, the line', () => {
    expect(picked(['sales', 'pipes', 'wells', 'forms'])).toEqual(['sales']);
    expect(picked(['forms', 'pipes', 'sales', 'wells'])).toEqual(['pipes']);
  });

  it('passes to the next one down where the top one has nothing at the point', () => {
    const host = crowded();
    host.rendered.set(LAND_SALES_FILL, 0);
    expect(picked(['sales', 'wells', 'pipes', 'forms'], host)).toEqual(['wells']);
  });

  it('keeps the old fixed order where no order is given', () => {
    const host = crowded();
    const onPick = vi.fn();
    renderHook(() => {
      usePickParcel(host, onPick);
    });
    host.fire('click', LAND_SALES_FILL, at('5001'));
    expect(onPick).not.toHaveBeenCalled();
  });

  it('lights a well only where a click would pick it (F-495-R2-03)', () => {
    const host = crowded();
    const order: LayerKey[] = ['sales', 'wells', 'pipes', 'forms'];
    renderHook(() => {
      usePickOnMap(host, vi.fn(), (h, e) => coveredAbove(h, e, order, 'wells'));
    });
    host.fire('mousemove', WELLS_LAYER, at('x'));
    expect(host.canvas.style.cursor).toBe('');
    host.rendered.set(LAND_SALES_FILL, 0);
    host.fire('mousemove', WELLS_LAYER, at('x'));
    expect(host.canvas.style.cursor).toBe('pointer');
  });
});
