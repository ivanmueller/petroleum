import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { expect, it, vi } from 'vitest';

import { PARCEL_SHAPES } from '../home/parcelLayer';
import type { MapHandle } from '../map/BaseMap';
import { FakeHost } from '../pipelines/testHost';
import { AROUND_COLOURS, PARCEL_COLOURS } from '../styles/tokens';
import { madeUpNearSites, madeUpWell, madeUpWells } from '../test/around';
import { JAN_13, madeUpParcel } from '../test/landSales';
import { wellsNear } from './around';
import { SHOWN_DOTS, SHOWN_LINE } from './mapLayer';
import { ParcelMap, viewOf } from './ParcelMap';
import { showSite, showSold, showWell, type Shown } from './shown';

const fit = vi.fn();
const zoomIn = vi.fn();
const zoomOut = vi.fn();
const host = new FakeHost();
vi.mock('../map/BaseMap', async (original) => ({
  ...(await original<typeof import('../map/BaseMap')>()),
  BaseMap: ({ onReady }: { onReady: (m: MapHandle) => void }) => {
    useEffect(() => {
      const noop = () => undefined;
      onReady({ zoomIn, zoomOut, zoomTo: noop, fit, layers: host });
    }, [onReady]);
    return null;
  },
}));

it('shows the parcel alone, then with the one thing picked, in a new style too', async () => {
  const parcel = madeUpParcel(5, JAN_13, null, null);
  const [well] = wellsNear(madeUpWell(0).surface, madeUpWells());
  const [site] = madeUpNearSites().sites;
  if (!well || !site) throw new Error('nothing to pick');
  const onClear = vi.fn();
  const map = (shown: Shown | null, wide = false) => (
    <ParcelMap token="pk.made-up" parcel={parcel} shown={shown} wide={wide} onClear={onClear} />
  );
  const width = () => {
    const [box] = fit.mock.lastCall as [{ west: number; east: number }];
    return box.east - box.west;
  };
  const drawn = () => [PARCEL_SHAPES, SHOWN_LINE, SHOWN_DOTS].map((s) => host.features(s).length);

  const { rerender } = render(map(null));
  expect(drawn()).toEqual([1, 0, 0]);
  await userEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
  expect([zoomIn.mock.calls.length, zoomOut.mock.calls.length]).toEqual([1, 0]);
  await userEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
  expect(zoomOut).toHaveBeenCalledOnce();
  expect(screen.queryByRole('button', { name: 'Show the parcel only' })).toBeNull();
  // Its box has changed: it fits it again.
  const before = fit.mock.calls.length;
  rerender(map(null, true));
  expect(fit.mock.calls.length).toBe(before + 1);
  rerender(map(null));
  const alone = width();

  const [x, y] = well.at;
  rerender(map(showWell({ ...well, at: [x + 0.2, y] })));
  expect(drawn()).toEqual([1, 1, 1]);
  expect(host.features(SHOWN_LINE)[0]).toMatchObject({
    properties: { colour: AROUND_COLOURS.oil },
  });
  // The map goes out far enough for both.
  expect(width()).toBeGreaterThan(alone);
  expect(screen.getByRole('status')).toHaveTextContent('01-00-000-00W0 Oil well,');
  host.restyle();
  expect(drawn()).toEqual([1, 1, 1]);

  rerender(map(showSite(site, 4.7)));
  expect(drawn()).toEqual([1, 0, 1]);
  expect(host.features(SHOWN_DOTS)[0]).toMatchObject({ properties: { edge: AROUND_COLOURS.gas } });
  expect(screen.getByRole('status')).toHaveTextContent('Mock Battery 2 Gas site, 4.7 km away');

  // A parcel sold is its outline, in grey beside this one's blue.
  rerender(map(showSold(madeUpParcel(6, JAN_13, null, null), 6.4)));
  expect(drawn()).toEqual([2, 0, 0]);
  expect(host.features(PARCEL_SHAPES)[1]).toMatchObject({
    properties: { colour: PARCEL_COLOURS.other, picked: false },
  });

  await userEvent.setup().click(screen.getByRole('button', { name: 'Show the parcel only' }));
  expect(onClear).toHaveBeenCalledOnce();
  rerender(map(null));
  expect(drawn()).toEqual([1, 0, 0]);
  expect(width()).toBe(alone);
});

it('leaves about 2 km around a parcel of one section, the margin of the map included', () => {
  const [w, s] = [-115, 54];
  const up = 1.6 / 111.2;
  const e = w + up / Math.cos((s * Math.PI) / 180);
  const ring = [
    [w, s],
    [e, s],
    [e, s + up],
    [w, s + up],
    [w, s],
  ] as [number, number][];
  const parcel = { ...madeUpParcel(5, JAN_13, null, null), shape: [[ring]] };
  const box = viewOf(parcel, null);
  if (!box) throw new Error('no box');
  // The map is 280 px high and keeps 40 px clear at the top and the foot.
  const high = (box.north - box.south) * 111.2 * (280 / 200);
  expect((high - 1.6) / 2).toBeCloseTo(2, 1);
});
