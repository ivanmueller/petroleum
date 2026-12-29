import { render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';

import type { MapHandle } from '../map/BaseMap';
import { FakeHost } from '../pipelines/testHost';
import { madeUpLastSale } from '../test/landSales';
import { boundsOf, LAST_SALE } from './model';
import { SaleMap } from './sections';

const fit = vi.fn();
const host = { current: new FakeHost() };

vi.mock('../map/BaseMap', async (original) => ({
  ...(await original<typeof import('../map/BaseMap')>()),
  BaseMap: ({ onReady }: { onReady: (m: MapHandle) => void }) => {
    useEffect(() => {
      const noop = () => undefined;
      onReady({ zoomIn: noop, zoomOut: noop, zoomTo: noop, fit, layers: host.current });
    }, [onReady]);
    return null;
  },
}));

beforeEach(() => {
  fit.mockReset();
  host.current = new FakeHost();
});

const parcels = madeUpLastSale();
const map = (shown = parcels) =>
  render(
    <SaleMap
      token="pk.made-up"
      sale={LAST_SALE}
      held="2026-12-30"
      parcels={shown}
      shown={shown}
      region={null}
      picked={null}
      detail={null}
      zoomTo={null}
      full={false}
      onFull={() => undefined}
      onPick={() => undefined}
    />,
  );

it('the last sale’s map fits every parcel, those not sold too, and counts the sold', () => {
  map();
  expect(boundsOf(parcels)).not.toEqual(boundsOf(parcels.slice(0, 2)));
  expect(fit).toHaveBeenLastCalledWith(boundsOf(parcels), expect.any(Number));
  expect(screen.getByText('2 sold, in blue')).toBeVisible();
});

it('fits the parcels of a sale where nothing sold', () => {
  const unsold = parcels.filter((p) => p.status !== 'ACCEPTED');
  map(unsold);
  expect(fit).toHaveBeenLastCalledWith(boundsOf(unsold), expect.any(Number));
  expect(screen.getByText('0 sold, in blue')).toBeVisible();
});
