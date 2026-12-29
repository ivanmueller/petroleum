import { render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { expect, it, vi } from 'vitest';

import type { MapHandle } from '../map/BaseMap';
import { FakeHost } from '../pipelines/testHost';
import { AROUND_COLOURS } from '../styles/tokens';
import { madeUpWell, madeUpWells } from '../test/around';
import { JAN_13, madeUpParcel } from '../test/landSales';
import { wellsNear } from './around';
import { LICENCES, PIPES, WELL_HEADS, WELL_LINES } from './mapLayer';
import { ParcelMap } from './ParcelMap';
import type { PipesState } from './useAround';

const fit = vi.fn();
const host = new FakeHost();
vi.mock('../map/BaseMap', async (original) => ({
  ...(await original<typeof import('../map/BaseMap')>()),
  BaseMap: ({ onReady }: { onReady: (m: MapHandle) => void }) => {
    useEffect(() => {
      const noop = () => undefined;
      onReady({ zoomIn: noop, zoomOut: noop, zoomTo: noop, fit, layers: host });
    }, [onReady]);
    return null;
  },
}));

it('draws the wells, licences and pipelines, picks a well, and draws again in a new style', () => {
  const at = madeUpWell(0).surface;
  const wells = wellsNear(at, madeUpWells());
  const onPick = vi.fn();
  const parcel = madeUpParcel(5, JAN_13, null, null);
  const line = { id: 1, line: 'X1-1', status: null, substance: null, licensee: null };
  const parts: [number, number][][] = [
    [
      [-115, 53],
      [-114.9, 53.1],
    ],
  ];
  const map = (picked: string | null, pipes: PipesState) => (
    <ParcelMap
      token="pk.made-up"
      parcel={parcel}
      at={at}
      wells={wells}
      licences={[at]}
      pipes={pipes}
      picked={picked}
      onPick={onPick}
    />
  );
  const ready: PipesState = {
    phase: 'ready',
    lines: [{ ...line, diameterMm: null, parts }],
    fileDate: null,
    truncated: false,
  };
  const { rerender } = render(map(null, ready));
  // All of the circle, wider than the parcel.
  const [box] = fit.mock.lastCall as [{ west: number; east: number }];
  expect(box.east - box.west).toBeGreaterThan(0.25);
  expect(host.features(WELL_LINES)).toHaveLength(5);
  expect(host.features(LICENCES)).toHaveLength(1);
  expect(host.features(PIPES)).toHaveLength(1);
  expect(screen.getByText('Pipeline')).toBeVisible();
  const [first] = wells;
  if (!first) throw new Error('no well');
  host.fire('click', WELL_HEADS, { features: [{ properties: { uwi: first.uwi } }] });
  expect(onPick).toHaveBeenCalledExactlyOnceWith(first.uwi);
  // One press where a head lies over a line, even another well's: the head's well, once.
  onPick.mockClear();
  const originalEvent = new MouseEvent('click');
  const over = (uwi: string | undefined) => ({
    features: [{ properties: { uwi } }],
    originalEvent,
  });
  host.fire('click', WELL_HEADS, over(first.uwi));
  host.fire('click', WELL_LINES, over(wells[1]?.uwi));
  expect(onPick).toHaveBeenCalledExactlyOnceWith(first.uwi);

  rerender(map(first.uwi, { phase: 'not-loaded' }));
  expect(host.features(WELL_HEADS)[0]).toMatchObject({
    properties: { picked: true, colour: AROUND_COLOURS.oil },
  });
  expect(host.features(PIPES)).toHaveLength(0);
  expect(screen.getByText('Pipelines are not loaded here.')).toBeVisible();
  host.restyle();
  expect(host.features(WELL_HEADS)).toHaveLength(5);
});
