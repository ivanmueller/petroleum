import { cleanup, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';

import type { MapHandle } from '../map/BaseMap';
import { FakeHost } from '../pipelines/testHost';
import { madeUpLastSale } from '../test/landSales';
import { CHANGE_PLACES, CHANGES_FAR, CHANGES_NEAR } from './changeLayer';
import { boundsOf, LAST_SALE } from './model';
import type { Change } from './nearby';
import { PARCEL_DOTS, PARCEL_FILL } from './parcelLayer';
import { SaleMap } from './sections';

const fit = vi.fn();
const onMark = vi.fn();
const onPick = vi.fn();
const onNothing = vi.fn();
const host = { current: new FakeHost() };

vi.mock('../map/BaseMap', async (original) => ({
  ...(await original<typeof import('../map/BaseMap')>()),
  BaseMap: ({ onReady, free }: { onReady: (m: MapHandle) => void; free?: boolean }) => {
    useEffect(() => {
      const noop = () => undefined;
      onReady({ zoomIn: noop, zoomOut: noop, zoomTo: noop, fit, layers: host.current });
    }, [onReady]);
    return <div data-testid="map" data-free={free} />;
  },
}));

beforeEach(() => {
  fit.mockReset();
  onMark.mockReset();
  onPick.mockReset();
  onNothing.mockReset();
  host.current = new FakeHost();
});

const parcels = madeUpLastSale();
const map = (shown = parcels, changes: readonly Change[] | null = null) =>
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
      onPick={onPick}
      onNothing={onNothing}
      changes={changes}
      marked={null}
      onMark={onMark}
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

it('draws what changed in place of the dots: each line once far out, each of its places close in', () => {
  const [parcel] = parcels;
  if (!parcel) throw new Error('no parcel');
  const line = { name: 'Sample Energy', what: '', detail: '', km: 1, day: '2027-01-02', parcel };
  const changes: Change[] = [
    { ...line, id: 'a', kind: 'rig', places: [[-114, 54]] },
    {
      ...line,
      id: 'b',
      kind: 'licence',
      places: [
        [-115, 55],
        [-116, 56],
      ],
    },
    // On the rig's own spot.
    { ...line, id: 'c', kind: 'result', places: [[-114, 54]] },
  ];
  map(parcels, changes);
  const h = host.current;
  expect(fit).toHaveBeenLastCalledWith(
    { west: -116, south: 54, east: -114, north: 56 },
    expect.any(Number),
  );
  const drawn = h.features(CHANGE_PLACES) as { properties: object }[];
  expect(drawn.map((f) => f.properties)).toMatchObject([
    { id: 'a', kind: 'rig', first: true, far: 0, near: 0 },
    { id: 'b', kind: 'licence', first: true, near: 0 },
    { id: 'b', kind: 'licence', first: false, near: 0 },
    { id: 'c', kind: 'result', first: true, far: 1, near: 1 },
  ]);
  expect(h.layers.get(CHANGES_FAR)).toMatchObject({ filter: ['get', 'first'] });
  expect(h.layers.get(PARCEL_DOTS)?.layout).toMatchObject({ visibility: 'none' });
  h.fire('click', CHANGES_NEAR, { features: [{ properties: { id: 'b' } }] });
  expect(onMark).toHaveBeenCalledExactlyOnceWith('b');
  // The mark lies over a parcel's shape, which the same click also reaches.
  h.rendered.set(CHANGES_NEAR, 1);
  h.fire('click', PARCEL_FILL, { features: [{ properties: { id: '1' } }], point: { x: 1, y: 1 } });
  expect(onPick).not.toHaveBeenCalled();
});

it('puts the dots back when What changed is small again', () => {
  const changes: Change[] = [];
  const { unmount } = map(parcels, changes);
  unmount();
  map();
  expect(host.current.layers.get(PARCEL_DOTS)?.layout).toMatchObject({ visibility: 'visible' });
});

it('the map is free to move by one finger while what changed fills the page, and not before (F-548)', () => {
  map();
  expect(screen.getByTestId('map')).toHaveAttribute('data-free', 'false');
  cleanup();
  map(parcels, []);
  expect(screen.getByTestId('map')).toHaveAttribute('data-free', 'true');
});

it('a click where nothing is drawn lets go of the parcel; one on a dot does not (F-549)', () => {
  map();
  const empty = host.current.pickListeners.get('click');
  host.current.rendered.set(PARCEL_DOTS, 1);
  empty?.({ point: { x: 1, y: 1 } });
  expect(onNothing).not.toHaveBeenCalled();
  host.current.rendered.clear();
  empty?.({ point: { x: 1, y: 1 } });
  expect(onNothing).toHaveBeenCalledOnce();
});
