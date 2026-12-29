// The limit of the wells to a formation, its pools and zones, in the workspace (F-475-5b, F-484), with a
// stand-in for the base map that keeps what is drawn. Made-up records only.

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { parseMe } from './api/me';
import type { Polygon, Zone } from './formations/answer';
import { inOutline, inRing, poolKey } from './formations/limit';
import { madeUpFormationsSource } from './formations/madeUp';
import type { MapHandle } from './map/BaseMap';
import { FakeHost } from './pipelines/testHost';
import { ME } from './test/fakeAuth';
import { MADE_UP_WELLS } from './wells/madeUp';
import { WELLS_SOURCE } from './wells/mapLayer';
import { Workspace } from './Workspace';
import { FOUR_ROWS } from './test/rows';

const host = { current: new FakeHost() };

vi.mock('./map/BaseMap', async (original) => {
  const real = await original<typeof import('./map/BaseMap')>();
  return {
    ...real,
    BaseMap: ({ onReady }: { onReady: (m: MapHandle) => void }) => {
      useEffect(() => {
        const noop = () => undefined;
        onReady({ zoomIn: noop, zoomOut: noop, zoomTo: noop, fit: noop, layers: host.current });
      }, [onReady]);
      return <div className="map" role="region" aria-label="Map" tabIndex={-1} />;
    },
  };
});

const me = parseMe(ME('a'));
if (!me) throw new Error('the made-up account does not parse');

const fetchSpy = vi.fn();
beforeEach(() => {
  host.current = new FakeHost();
  host.current.bounds = { west: -120, south: 49, east: -110, north: 60 };
  host.current.zoom = 5;
  fetchSpy.mockReset();
  vi.stubGlobal('fetch', fetchSpy);
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([
    new DOMRect(0, 0, 10, 10),
  ] as unknown as DOMRectList);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const drawn = () => host.current.features(WELLS_SOURCE).length;
// The wells inside the made-up Duvernay's outline: a well is of a formation by where it lies.
let duvernay: typeof MADE_UP_WELLS = [];
beforeAll(async () => {
  const a = (await madeUpFormationsSource().formation(
    'duvernay',
    new AbortController().signal,
  )) as { outline: Polygon[] };
  duvernay = MADE_UP_WELLS.filter((w) => w.surface && inOutline(w.surface, a.outline));
});
const limitTick = () =>
  within(editor()).findByRole('checkbox', { name: 'Limit the wells to Duvernay' });
/** The first tick of a zone or a pool, once the limit tick is on. */
const firstTick = async (): Promise<HTMLElement> => {
  const [first] = (await within(editor()).findAllByRole('checkbox')).filter(
    (c) => c.getAttribute('aria-label') !== 'Limit the wells to Duvernay',
  );
  if (!first) throw new Error('nothing to tick');
  return first;
};
const editor = () => screen.getByRole('region', { name: 'Formations' });

async function zonesOfDuvernay(): Promise<Zone[]> {
  const a = (await madeUpFormationsSource().formation(
    'duvernay',
    new AbortController().signal,
  )) as { zones: Zone[] };
  return a.zones;
}

/** Wells on, Formations on (the Duvernay), and the Formations editor open. */
const start = async () => {
  render(
    <Workspace
      startColumn={FOUR_ROWS}
      me={me}
      onSignOut={() => undefined}
      mapboxToken="pk.made-up"
      formationsSource={madeUpFormationsSource()}
    />,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Show Wells' }));
  await waitFor(() => {
    expect(drawn()).toBe(MADE_UP_WELLS.length);
  });
  await userEvent.click(screen.getByRole('button', { name: 'Show Formations' }));
  await userEvent.click(screen.getByRole('button', { name: 'More for Formations' }));
  await userEvent.click(screen.getByRole('menuitem', { name: 'Edit the layer' }));
  await waitFor(() => {
    expect(within(editor()).getByRole('group', { name: 'Wells of Duvernay' })).toBeVisible();
  });
};

describe('the limit to a formation, and the pools and zones ticked under it (F-475-5b, F-484)', () => {
  it('the formation drawn limits nothing, and its lists show at once; the limit tick limits the wells to the outline', async () => {
    await start();
    expect(drawn()).toBe(MADE_UP_WELLS.length);
    // The lists are there with the limit tick off (F-487).
    expect(within(editor()).getByText('Pools')).toBeVisible();
    expect(within(editor()).getAllByRole('checkbox', { name: /^Pool / }).length).toBeGreaterThan(1);
    expect(duvernay.length).toBeGreaterThan(0);
    expect(duvernay.length).toBeLessThan(MADE_UP_WELLS.length);
    // The tick limits the wells to those inside the outline, found by where they lie.
    await userEvent.click(await limitTick());
    await waitFor(() => {
      expect(drawn()).toBe(duvernay.length);
    });
    // Off again: every well is back, and the lists stay.
    await userEvent.click(await limitTick());
    await waitFor(() => {
      expect(drawn()).toBe(MADE_UP_WELLS.length);
    });
    expect(within(editor()).getByText('Pools')).toBeVisible();
  });

  it('the pools are listed with the Wells layer off, and ticking one limits the wells once Wells is on', async () => {
    render(
      <Workspace
        startColumn={FOUR_ROWS}
        me={me}
        onSignOut={() => undefined}
        mapboxToken="pk.made-up"
        formationsSource={madeUpFormationsSource()}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Show Formations' }));
    await userEvent.click(screen.getByRole('button', { name: 'More for Formations' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit the layer' }));
    await waitFor(() => {
      expect(within(editor()).getAllByRole('checkbox', { name: /^Pool / }).length).toBeGreaterThan(
        1,
      );
    });
    expect(within(editor()).queryByText(/Pools show once/)).toBeNull();
    const [box] = within(editor()).getAllByRole('checkbox', { name: /^Pool / });
    if (!box) throw new Error('no pool checkbox');
    // The zone counts stay those of the wells in view: with Wells off there is none to show.
    const [zone] = await within(editor()).findAllByRole('checkbox', { name: /^Zone / });
    expect(zone?.closest('label')?.textContent).not.toMatch(/\d+ wells/);
    const label = box.closest('label')?.textContent ?? '';
    await userEvent.click(box);
    expect(await limitTick()).toBeChecked();
    // Wells on: the map draws only the wells of that pool inside the formation, as with Wells on first.
    await userEvent.click(screen.getByRole('button', { name: 'Show Wells' }));
    const expected = duvernay.filter(
      (w) =>
        label.includes(`Pool ${String(w.poolCode)} ${String(w.poolName)}`) &&
        (!label.includes(', ') || label.includes(String(w.fieldName))),
    );
    await waitFor(() => {
      expect(drawn()).toBe(expected.length);
    });
    expect(expected.length).toBeGreaterThan(0);
    expect(expected.length).toBeLessThan(duvernay.length);
  });

  it('ticking a pool switches the limit on; a pool limits to it, and Show all restores', async () => {
    await start();
    const first = duvernay.find((w) => poolKey(w) !== null);
    if (!first) throw new Error('no pool among the made-up wells');
    const key = poolKey(first);
    const mine = duvernay.filter((w) => poolKey(w) === key);
    const boxes = within(editor()).getAllByRole('checkbox', {
      name: new RegExp(`^Pool ${String(first.poolCode)} `),
    });
    const box =
      boxes.find((b) => b.closest('label')?.textContent.includes(String(first.fieldName))) ??
      boxes[0];
    if (!box) throw new Error('no pool checkbox');
    expect(await limitTick()).not.toBeChecked();
    await userEvent.click(box);
    expect(await limitTick()).toBeChecked();
    await waitFor(() => {
      expect(drawn()).toBe(mine.length);
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    const group = within(editor()).getByRole('group', { name: 'Wells of Duvernay' });
    await userEvent.click(within(group).getByRole('button', { name: 'Show all' }));
    await waitFor(() => {
      expect(drawn()).toBe(duvernay.length);
    });
  });

  it('unticking a pool kept while the limit is off leaves the limit off', async () => {
    await start();
    const first = duvernay.find((w) => poolKey(w) !== null);
    if (!first) throw new Error('no pool among the made-up wells');
    const [box] = within(editor()).getAllByRole('checkbox', { name: /^Pool / });
    if (!box) throw new Error('no pool checkbox');
    await userEvent.click(box);
    expect(await limitTick()).toBeChecked();
    // The limit is turned off by the person; the pool stays ticked, and unticking it changes no more.
    await userEvent.click(await limitTick());
    await waitFor(() => {
      expect(drawn()).toBe(MADE_UP_WELLS.length);
    });
    await userEvent.click(box);
    expect(box).not.toBeChecked();
    expect(await limitTick()).not.toBeChecked();
    expect(drawn()).toBe(MADE_UP_WELLS.length);
  });

  it('a zone limits the wells to the formation’s wells inside its ring, and the count it shows is that number', async () => {
    await start();
    await userEvent.click(await limitTick());
    const zones = await zonesOfDuvernay();
    const first = zones.findIndex((z) =>
      duvernay.some((w) => w.surface && inRing(w.surface, z.ring)),
    );
    expect(first).toBeGreaterThanOrEqual(0);
    const zone = zones[first];
    if (!zone) throw new Error('no zone');
    const expected = duvernay.filter((w) => w.surface && inRing(w.surface, zone.ring)).length;
    const box = await within(editor()).findByRole('checkbox', {
      name: new RegExp(`Zone ${String(first + 1)}\\b`),
    });
    // The label's own count is the number ticking it shows.
    expect(box.closest('label')).toHaveTextContent(`${String(expected)} wells`);
    await userEvent.click(box);
    await waitFor(() => {
      expect(drawn()).toBe(expected);
    });
  });

  it('the formation switched off, or the layer off, lifts the limit; switched on again brings it back', async () => {
    await start();
    await userEvent.click(await limitTick());
    const zones = await zonesOfDuvernay();
    const zone = zones.find((z) => duvernay.some((w) => w.surface && inRing(w.surface, z.ring)));
    if (!zone) throw new Error('no zone');
    const expected = duvernay.filter((w) => w.surface && inRing(w.surface, zone.ring)).length;
    await userEvent.click(await firstTick());
    await waitFor(() => {
      expect(drawn()).toBeLessThan(MADE_UP_WELLS.length);
    });
    const limited = drawn();
    expect(limited).toBeGreaterThan(0);
    expect(expected).toBeGreaterThan(0);
    await userEvent.click(within(editor()).getByRole('switch', { name: 'Show Duvernay' }));
    await waitFor(() => {
      expect(drawn()).toBe(MADE_UP_WELLS.length);
    });
    await userEvent.click(within(editor()).getByRole('switch', { name: 'Show Duvernay' }));
    await waitFor(() => {
      expect(drawn()).toBe(limited);
    });
  });

  it('a new workspace has no ticks; the first keeps its own', async () => {
    await start();
    await userEvent.click(await limitTick());
    await userEvent.click(await firstTick());
    await waitFor(() => {
      expect(drawn()).toBeLessThan(MADE_UP_WELLS.length);
    });
    const limited = drawn();
    await userEvent.click(screen.getByRole('button', { name: 'New workspace' }));
    await userEvent.click(screen.getByRole('button', { name: 'Show Wells' }));
    await waitFor(() => {
      expect(drawn()).toBe(MADE_UP_WELLS.length);
    });
    const [firstTab] = screen.getAllByRole('tab', { name: /workspace/i });
    if (!firstTab) throw new Error('no tab');
    await userEvent.click(firstTab);
    await waitFor(() => {
      expect(drawn()).toBe(limited);
    });
  });

  it('marks the workspace not saved when a tick changes', async () => {
    await start();
    await userEvent.click(await limitTick());
    const save = () => screen.getByRole('button', { name: /^Save/ });
    await userEvent.click(save());
    expect(save()).toHaveTextContent('Saved');
    await userEvent.click(await firstTick());
    expect(save()).not.toHaveTextContent('Saved');
  });

  it('Show all keeps the focus in the editor, so Escape still closes it (F-475-5b-R1-02)', async () => {
    await start();
    await userEvent.click(await limitTick());
    await userEvent.click(await firstTick());
    await userEvent.click(within(editor()).getByRole('button', { name: 'Show all' }));
    expect(editor()).toContainElement(document.activeElement as HTMLElement);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: 'Formations' })).toBeNull();
  });

  it('with Formations off the editor offers no ticks and says they are kept (F-475-5b-R1-01)', async () => {
    render(
      <Workspace
        startColumn={FOUR_ROWS}
        me={me}
        onSignOut={() => undefined}
        mapboxToken="pk.made-up"
        formationsSource={madeUpFormationsSource()}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'More for Formations' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit the layer' }));
    expect(within(editor()).queryByText('Loading zones…')).toBeNull();
    expect(within(editor()).queryByRole('checkbox')).toBeNull();
    expect(within(editor()).getByText(/Formations is off/)).toBeVisible();
  });

  it('with Formations hidden by its group the editor offers no ticks and the limit lifts (F-495-R2-01)', async () => {
    await start();
    await userEvent.click(await limitTick());
    await userEvent.click(await firstTick());
    await waitFor(() => {
      expect(drawn()).toBeLessThan(MADE_UP_WELLS.length);
    });
    // Into a new group, at the bottom of the column, then the group hidden.
    const column = screen.getByRole('complementary', { name: 'Layers' });
    await userEvent.click(within(column).getByRole('button', { name: 'Add a layer or a group' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Add a group' }));
    await userEvent.keyboard('{Enter}');
    within(column).getByRole('button', { name: 'Move Formations' }).focus();
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    await userEvent.click(within(column).getByRole('button', { name: 'Show the group Group 1' }));
    expect(within(editor()).queryByText('Loading zones…')).toBeNull();
    expect(within(editor()).queryByRole('checkbox')).toBeNull();
    expect(within(editor()).getByText(/Formations is hidden with its group/)).toBeVisible();
    await waitFor(() => {
      expect(drawn()).toBe(MADE_UP_WELLS.length);
    });
  });
});

describe('an outline that is not held while the limit is on (F-484)', () => {
  it('limits to no well and says so beside the formation, not that no pool was found', async () => {
    const failing = { madeUp: true, formation: () => Promise.reject(new Error('refused')) };
    render(
      <Workspace
        startColumn={FOUR_ROWS}
        me={me}
        onSignOut={() => undefined}
        mapboxToken="pk.made-up"
        formationsSource={failing}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Show Wells' }));
    await waitFor(() => {
      expect(drawn()).toBe(MADE_UP_WELLS.length);
    });
    await userEvent.click(screen.getByRole('button', { name: 'Show Formations' }));
    await userEvent.click(screen.getByRole('button', { name: 'More for Formations' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit the layer' }));
    await userEvent.click(await limitTick());
    await waitFor(() => {
      expect(drawn()).toBe(0);
    });
    expect(within(editor()).getAllByText('Could not be loaded').length).toBeGreaterThan(0);
    expect(within(editor()).queryByText('No pool among the wells in view.')).toBeNull();
  });

  it('a pool kept from before shows no count while the outline is not held', async () => {
    const real = madeUpFormationsSource();
    let asked = 0;
    const flaky = {
      madeUp: true,
      formation: (key: string, signal: AbortSignal) =>
        (asked += 1) === 1 ? real.formation(key, signal) : Promise.reject(new Error('refused')),
    };
    render(
      <Workspace
        startColumn={FOUR_ROWS}
        me={me}
        onSignOut={() => undefined}
        mapboxToken="pk.made-up"
        formationsSource={flaky}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Show Wells' }));
    await waitFor(() => {
      expect(drawn()).toBe(MADE_UP_WELLS.length);
    });
    await userEvent.click(screen.getByRole('button', { name: 'Show Formations' }));
    await userEvent.click(screen.getByRole('button', { name: 'More for Formations' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit the layer' }));
    await userEvent.click(await limitTick());
    const [pool] = await within(editor()).findAllByRole('checkbox', { name: /^Pool \d+/ });
    if (!pool) throw new Error('no pool listed');
    await userEvent.click(pool);
    // Off and on again: the second ask is refused, the pool tick is kept without a count.
    await userEvent.click(within(editor()).getByRole('switch', { name: 'Show Duvernay' }));
    await userEvent.click(within(editor()).getByRole('switch', { name: 'Show Duvernay' }));
    await waitFor(() => {
      expect(within(editor()).getAllByText('Could not be loaded').length).toBeGreaterThan(0);
    });
    expect(within(editor()).getByRole('checkbox', { name: /^Pool \d+/ })).toBeChecked();
    expect(within(editor()).queryByText(/\d+ wells/)).toBeNull();
  });
});
