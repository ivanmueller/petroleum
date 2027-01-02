import { act, renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { boundsOf } from '../home/model';
import { middleOf } from '../home/nearby';
import { answeringAround, madeUpWell, madeUpWells } from '../test/around';
import { JAN_13, madeUpParcel } from '../test/landSales';
import { AROUND_COLOURS, WELL_LEFT, WELL_MIXED, WELL_MIXED_LINE } from '../styles/tokens';
import type { Part } from './Overview';
import { MAIN_ZONES } from './ground';
import { useAround } from './useAround';
import { useTabView } from './useTabView';
import { zoneChoices, firstZone } from './zones';

const parcel = madeUpParcel(5, JAN_13, null, null);

const NO_ZONES: ReadonlySet<number> = new Set();

it('names every wellhead Access draws, whatever state its well is in', async () => {
  const idle = madeUpWell(1, { uwi: '00/77-00-000-00W0/0', statusClass: 'suspended' });
  const ask = answeringAround({
    wells: () => Promise.resolve(madeUpWells({ wells: [madeUpWell(0), idle] })),
  });
  const [box, middle] = [boundsOf([parcel]), middleOf(parcel)];
  const { result } = renderHook(() => {
    const { wells: around } = useAround(ask, middle?.[0] ?? null, middle?.[1] ?? null, NO_ZONES);
    const tab: Part = 'Access';
    return useTabView({
      tab,
      parcel,
      box,
      middle,
      ask,
      rights: null,
      around,
      coming: [],
      closed: null,
    });
  });
  await waitFor(() => {
    expect(result.current.heads).toBe(2);
  });
  // The ground was read, so its pads show where the wells are: they are drawn once ticked.
  await waitFor(() => {
    expect(result.current.ground).not.toBeNull();
  });
  expect(result.current.view?.wells).toEqual([]);
  expect(result.current.find('cleared:0')?.what).toMatch(
    /^1\.8 ha, on the parcel, seen Aug\s16,\s2026$/,
  );
  act(() => {
    result.current.setHeaded(true);
  });
  const drawn = result.current.view?.wells ?? [];
  const said = drawn.map((w) => result.current.find(w.id)?.what);
  expect(said).toEqual([
    expect.stringMatching(/^Oil well, .+ away$/),
    expect.stringMatching(/^Suspended, .+ away$/),
  ]);
});

it('draws the producing wells and the closed land on Overview, and asks for nothing more (F-558)', async () => {
  const wells = [madeUpWell(1), madeUpWell(2, { statusClass: 'suspended' })];
  const more = { landMap: vi.fn(), pipes: vi.fn(), onGround: vi.fn() };
  const ask = answeringAround({ wells: () => Promise.resolve(madeUpWells({ wells })), ...more });
  const closed = { shape: parcel.shape, whole: true };
  const [box, middle] = [boundsOf([parcel]), middleOf(parcel)];
  const { result } = renderHook(() => {
    const { wells: around } = useAround(ask, middle?.[0] ?? null, middle?.[1] ?? null, NO_ZONES);
    const tab: Part = 'Overview';
    return useTabView({
      ...{ tab, parcel, box, middle, ask, around, closed },
      ...{ rights: null, coming: [] },
    });
  });
  await waitFor(() => {
    expect(result.current.view?.wells).toHaveLength(1);
  });
  expect(result.current.view).toMatchObject({ satellite: false, closed: parcel.shape });
  expect(result.current.picture).toBeNull();
  const [well] = result.current.view?.wells ?? [];
  expect(well && result.current.find(well.id)?.what).toMatch(/^Oil well, .+ away$/);
  for (const asked of Object.values(more)) expect(asked).not.toHaveBeenCalled();
});

it('lists the zones on offer though the model is not loaded there, and opens on one', () => {
  const offering = madeUpParcel(5, JAN_13, null, null, {
    tractRights: null,
    zone: 'PETROLEUM AND NATURAL GAS IN THE MONTNEY FM(D7)',
  });
  const choices = zoneChoices(offering, null);
  const others = choices.filter((c) => c.other);
  expect(others.some((c) => c.name.includes('Montney'))).toBe(true);
  expect(others.every((c) => c.offered)).toBe(true);
  // The best known stay, and no two are called the same.
  expect(choices.filter((c) => !c.other)).toHaveLength(MAIN_ZONES.size);
  expect(new Set(choices.map((c) => c.name)).size).toBe(choices.length);
  expect(choices.find((c) => c.zone === firstZone(choices))?.offered).toBe(true);
  expect(choices.map((c) => c.zone)).toEqual([...choices.map((c) => c.zone)].sort((a, b) => a - b));
});

it('draws the wells of the zone compared in their colours, over every other in grey (F-558-9)', async () => {
  const ask = answeringAround({
    wells: () =>
      Promise.resolve(
        madeUpWells({
          wells: [madeUpWell(1), madeUpWell(2), madeUpWell(3, { fluid: 'Shale gas only' })],
        }),
      ),
  });
  const [box, middle] = [boundsOf([parcel]), middleOf(parcel)];
  const shown = (
    compared: ReadonlySet<string> | null,
    mixed: ReadonlySet<string> | null = null,
  ) => {
    const { result } = renderHook(() => {
      const { wells: around } = useAround(ask, middle?.[0] ?? null, middle?.[1] ?? null, NO_ZONES);
      const tab: Part = 'Wells';
      return useTabView({
        ...{ tab, parcel, box, middle, ask, around, compared, mixed },
        ...{ rights: null, coming: [], closed: null },
      });
    });
    return result;
  };
  const zone = new Set([madeUpWell(1).uwi, madeUpWell(3).uwi]);
  const [some, none] = [shown(zone), shown(null)];
  const colours = (of: typeof some) => of.current.view?.wells?.map((w) => w.colour);
  await waitFor(() => {
    expect(colours(some)).toEqual([WELL_LEFT, AROUND_COLOURS.oil, AROUND_COLOURS.gas]);
    expect(colours(none)).toEqual([WELL_LEFT, WELL_LEFT, WELL_LEFT]);
  });
  // One that mixes zones is a ring, between the two (F-569-5c).
  const rings = shown(new Set([madeUpWell(3).uwi]), new Set([madeUpWell(1).uwi]));
  await waitFor(() => {
    expect(colours(rings)).toEqual([WELL_LEFT, WELL_MIXED_LINE, AROUND_COLOURS.gas]);
  });
  const ring = rings.current.view?.wells?.[1];
  expect(ring?.ring).toBe(WELL_MIXED);
  expect(ring && rings.current.find(ring.id)).toMatchObject({ hollow: true, colour: WELL_MIXED });
});
