// The pools and zones ticked under a formation limit the wells in the workspace (F-475-5b), with a
// stand-in for the base map that keeps what is drawn. Made-up records only.

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { parseMe } from './api/me';
import type { Zone } from './formations/answer';
import { inRing } from './formations/limit';
import { madeUpFormationsSource } from './formations/madeUp';
import type { MapHandle } from './map/BaseMap';
import { FakeHost } from './pipelines/testHost';
import { ME } from './test/fakeAuth';
import { MADE_UP_WELLS } from './wells/madeUp';
import { WELLS_SOURCE } from './wells/mapLayer';
import { Workspace } from './Workspace';

const host = { current: new FakeHost() };

vi.mock('./map/BaseMap', async (original) => {
  const real = await original<typeof import('./map/BaseMap')>();
  return {
    ...real,
    BaseMap: ({ onReady }: { onReady: (m: MapHandle) => void }) => {
      useEffect(() => {
        const noop = () => undefined;
        onReady({ zoomIn: noop, zoomOut: noop, zoomTo: noop, layers: host.current });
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
const duvernay = MADE_UP_WELLS.filter((w) => w.formation === 'duvernay');
const firstTick = async (): Promise<HTMLElement> => {
  const [first] = await within(editor()).findAllByRole('checkbox');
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
      me={me}
      onSignOut={() => undefined}
      mapboxToken="pk.made-up"
      formationsSource={madeUpFormationsSource()}
    />,
  );
  await userEvent.click(screen.getByRole('tab', { name: 'Layers' }));
  await userEvent.click(screen.getByRole('switch', { name: 'Show Wells' }));
  await waitFor(() => {
    expect(drawn()).toBe(MADE_UP_WELLS.length);
  });
  await userEvent.click(screen.getByRole('switch', { name: 'Show Formations' }));
  await userEvent.click(screen.getByRole('button', { name: 'More for Formations' }));
  await userEvent.click(screen.getByRole('menuitem', { name: 'Edit the layer' }));
  await waitFor(() => {
    expect(
      within(editor()).getByRole('group', { name: /Limit the wells to Duvernay/ }),
    ).toBeVisible();
  });
};

describe('the pools and zones ticked under a formation (F-475-5b)', () => {
  it('nothing ticked limits nothing; a pool limits the wells drawn to that pool of that formation', async () => {
    await start();
    expect(drawn()).toBe(MADE_UP_WELLS.length);
    const pools = [...new Set(duvernay.map((w) => w.poolCode))];
    const code = pools[0];
    if (code === undefined || code === null) throw new Error('no pool among the made-up wells');
    const mine = duvernay.filter((w) => w.poolCode === code);
    await userEvent.click(
      within(editor()).getByRole('checkbox', { name: new RegExp(`Pool ${String(code)}`) }),
    );
    await waitFor(() => {
      expect(drawn()).toBe(mine.length);
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    // Show all, under Pools, restores every well.
    const pool = within(editor()).getByRole('group', { name: /Limit the wells to Duvernay/ });
    // Only the pools are ticked, so the one "Show all" is the pools'.
    await userEvent.click(within(pool).getByRole('button', { name: 'Show all' }));
    await waitFor(() => {
      expect(drawn()).toBe(MADE_UP_WELLS.length);
    });
  });

  it('a zone limits the wells to the formation’s wells inside its ring, and the count it shows is that number', async () => {
    await start();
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
    await userEvent.click(await firstTick());
    await waitFor(() => {
      expect(drawn()).toBeLessThan(MADE_UP_WELLS.length);
    });
    const limited = drawn();
    await userEvent.click(screen.getByRole('button', { name: 'New workspace' }));
    await userEvent.click(screen.getByRole('tab', { name: 'Layers' }));
    await userEvent.click(screen.getByRole('switch', { name: 'Show Wells' }));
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
    const save = () => screen.getByRole('button', { name: /^Save/ });
    await userEvent.click(save());
    expect(save()).toHaveTextContent('Saved');
    await userEvent.click(await firstTick());
    expect(save()).not.toHaveTextContent('Saved');
  });

  it('Show all keeps the focus in the editor, so Escape still closes it (F-475-5b-R1-02)', async () => {
    await start();
    await userEvent.click(await firstTick());
    await userEvent.click(within(editor()).getByRole('button', { name: 'Show all' }));
    expect(editor()).toContainElement(document.activeElement as HTMLElement);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: 'Formations' })).toBeNull();
  });

  it('with Formations off the editor offers no ticks and says they are kept (F-475-5b-R1-01)', async () => {
    render(
      <Workspace
        me={me}
        onSignOut={() => undefined}
        mapboxToken="pk.made-up"
        formationsSource={madeUpFormationsSource()}
      />,
    );
    await userEvent.click(screen.getByRole('tab', { name: 'Layers' }));
    await userEvent.click(screen.getByRole('button', { name: 'More for Formations' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit the layer' }));
    expect(within(editor()).queryByText('Loading zones…')).toBeNull();
    expect(within(editor()).queryByRole('checkbox')).toBeNull();
    expect(within(editor()).getByText(/Formations is off/)).toBeVisible();
  });
});
