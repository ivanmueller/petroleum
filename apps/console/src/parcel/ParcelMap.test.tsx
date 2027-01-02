import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { expect, it, vi } from 'vitest';

import { PARCEL_SHAPES } from '../home/parcelLayer';
import type { MapHandle } from '../map/BaseMap';
import { FakeHost } from '../pipelines/testHost';
import { AROUND_COLOURS, PARCEL_COLOURS, SATELLITE_DIM } from '../styles/tokens';
import { madeUpGround, madeUpNearSites, madeUpWell, madeUpWells } from '../test/around';
import { JAN_13, madeUpParcel } from '../test/landSales';
import { wellsNear } from './around';
import { SHOWN_DOTS, SHOWN_LINE } from './mapLayer';
import { ParcelMap, viewOf } from './ParcelMap';
import { showSite, showSold, showWell, type Shown } from './shown';
import {
  slantImage,
  VIEW_DIM,
  VIEW_HEADS,
  VIEW_LAND,
  VIEW_PARCEL,
  VIEW_PICTURE,
  VIEW_RESERVE_NAMES,
  VIEW_ROADS,
  VIEW_SEEN,
  VIEW_SITES,
  VIEW_TRAILS,
  VIEW_WELLS,
  type View,
} from './viewLayer';

const fit = vi.fn();
const zoomIn = vi.fn();
const zoomOut = vi.fn();
const host = new FakeHost();
let corners: [number, number][] = [[-115, 54]];
vi.mock('../map/BaseMap', async (original) => ({
  ...(await original<typeof import('../map/BaseMap')>()),
  BaseMap: ({ onReady }: { onReady: (m: MapHandle) => void }) => {
    useEffect(() => {
      const noop = () => undefined;
      onReady({ zoomIn, zoomOut, zoomTo: noop, fit, corners: () => corners, layers: host });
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
  // Two buttons only where there is room for them, over the map made larger; else the wheel or keys.
  expect(screen.queryByRole('button', { name: 'Zoom in' })).toBeNull();
  rerender(map(null, true));
  await userEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
  expect([zoomIn.mock.calls.length, zoomOut.mock.calls.length]).toEqual([1, 0]);
  await userEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
  expect(zoomOut).toHaveBeenCalledOnce();
  rerender(map(null));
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
  expect(screen.getByRole('status')).toHaveTextContent('Mock Battery 2 Gas battery, 4.7 km away');

  // A parcel sold is its outline, in grey beside this one's black.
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

it('draws a part’s view, finds what is pressed in it, and stays where it is for that', () => {
  const parcel = madeUpParcel(5, JAN_13, null, null);
  const at = madeUpWell(0).surface;
  const view: View = {
    satellite: false,
    wells: [{ id: 'well:M1', at, path: [at, [at[0] + 0.01, at[1]]], colour: AROUND_COLOURS.gas }],
  };
  const onPress = vi.fn();
  const map = (props: Partial<Parameters<typeof ParcelMap>[0]>) => (
    <ParcelMap
      token="pk.made-up"
      parcel={parcel}
      shown={null}
      wide={false}
      onPress={onPress}
      onClear={vi.fn()}
      {...props}
    />
  );
  host.restyle();
  const { rerender } = render(map({}));
  // The parcel alone asks for none of a view's layers.
  expect(host.order).not.toContain(VIEW_PARCEL);
  rerender(map({ view, beside: 208 }));
  expect(fit.mock.lastCall?.[2]).toBe(208);
  const drawn = () =>
    [PARCEL_SHAPES, VIEW_PARCEL, VIEW_WELLS, VIEW_HEADS].map((s) => host.features(s).length);
  // A well that mixes zones is a ring: white inside, its colour round it (F-569-5c).
  const ringed = { id: 'well:M2', at, path: null, colour: '#A3A69F', ring: '#8A8D86' };
  rerender(map({ view: { ...view, wells: [...(view.wells ?? []), ringed] }, beside: 208 }));
  const heads = (host.features(VIEW_HEADS) as { properties: object }[]).map((f) => f.properties);
  expect(heads[0]).not.toHaveProperty('fill');
  expect(heads[1]).toMatchObject({ fill: '#FFFFFF', edge: '#8A8D86' });
  rerender(map({ view, beside: 208 }));
  // The view draws the parcel, by its edge alone.
  expect(drawn()).toEqual([0, 1, 1, 1]);
  expect(host.layers.get(VIEW_DIM)).toMatchObject({ paint: { 'background-opacity': 0 } });
  // Over the land and the wells, under what is picked.
  expect(host.order.indexOf(VIEW_LAND)).toBeLessThan(host.order.indexOf(VIEW_PARCEL));
  expect(host.order.indexOf(VIEW_PARCEL)).toBeLessThan(host.order.indexOf(SHOWN_LINE));

  const press = (id: string) => {
    const under = vi
      .spyOn(host.pick, 'queryRenderedFeatures')
      .mockReturnValue([{ properties: { id } }]);
    host.pickListeners.get('click')?.({ point: { x: 1, y: 1 } });
    under.mockRestore();
  };
  press('well:M1');
  expect(onPress).toHaveBeenCalledWith('well:M1');
  const [near] = wellsNear(at, madeUpWells());
  if (!near) throw new Error('no well');
  const fits = fit.mock.calls.length;
  rerender(map({ view, beside: 208, shown: { ...showWell(near), still: true } }));
  expect(fit.mock.calls.length).toBe(fits);

  // A change to the Satellite picture drops everything; the next style has it again, dimmed.
  rerender(map({ view: { ...view, satellite: true }, beside: 208 }));
  host.restyle();
  expect(drawn()).toEqual([0, 1, 1, 1]);
  expect(host.layers.get(VIEW_DIM)).toMatchObject({
    paint: { 'background-opacity': SATELLITE_DIM },
  });
  rerender(map({ view: null }));
  expect(drawn()).toEqual([1, 0, 0, 0]);
  expect(host.pickListeners.has('click')).toBe(false);
});

it('stripes repeat without a seam', () => {
  const { width, data } = slantImage('#1F9D6B', 16, 8, 0.5);
  const on = (x: number, y: number) => data[((y % 16) * width + (x % 16)) * 4 + 3];
  for (let y = 0; y < 16; y += 1) expect(on(16, y)).toBe(on(15, y + 1));
  expect(data.filter((_, i) => i % 4 === 3 && data[i] === 128)).toHaveLength(128);
});

it('lays the dated picture under the ground’s roads, sites and reserves, and takes it off again', () => {
  const parcel = madeUpParcel(5, JAN_13, null, null);
  const ground = madeUpGround();
  const sites = ground.sites.map((s, i) => ({ ...s, id: `cleared:${String(i)}` }));
  const view: View = {
    satellite: true,
    ground: { ...ground, sites, reserves: ground.reserves.map((r) => ({ ...r, id: 'r' })) },
    picture: {
      url: 'blob:made-up',
      corners: [
        [-116, 55],
        [-114, 55],
        [-114, 54],
        [-116, 54],
      ],
    },
  };
  const map = (now: View) => (
    <ParcelMap
      token="pk.made-up"
      parcel={parcel}
      shown={null}
      wide={false}
      view={now}
      onPress={vi.fn()}
      onClear={vi.fn()}
    />
  );
  host.restyle();
  const { rerender } = render(map(view));
  expect(host.order.indexOf(VIEW_PICTURE)).toBeLessThan(host.order.indexOf(VIEW_DIM));
  expect(host.order.indexOf(VIEW_DIM)).toBeLessThan(host.order.indexOf(VIEW_ROADS));
  expect(
    [VIEW_ROADS, VIEW_TRAILS, VIEW_SEEN, VIEW_SITES].map((s) => host.features(s).length),
  ).toEqual([1, 0, 1, 2]);
  expect(host.features(VIEW_RESERVE_NAMES)[0]).toMatchObject({
    properties: { text: 'Made-up Reserve 1' },
  });
  rerender(map({ ...view, picture: null }));
  expect(host.layers.get(VIEW_PICTURE)).toMatchObject({ layout: { visibility: 'none' } });
});

it('says what land is in view, when it is ready and each time it has moved (F-558-7)', () => {
  const onSeen = vi.fn();
  const parcel = madeUpParcel(5, JAN_13, null, null);
  const { unmount } = render(
    <ParcelMap
      {...{ token: 'pk.made-up', parcel, shown: null, wide: false, onSeen }}
      onClear={() => undefined}
    />,
  );
  expect(onSeen).toHaveBeenLastCalledWith(corners);
  corners = [[-114, 55]];
  for (const moved of host.moveListeners) moved();
  expect(onSeen).toHaveBeenLastCalledWith(corners);
  unmount();
  expect(host.moveListeners.size).toBe(0);
});
